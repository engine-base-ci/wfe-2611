"""Bash の命令のうち、実際に流す物が重い確かめか（R-250 を pm_guard が当てる所・2026-12-05 PM11）。

前は命令の文字の全部に重い命令の形（project_rules.patterns）を当てたので、heredoc の中身・echo・クォートの中の字・ファイルに書くだけの
命令でも止まった。今は流す命令の頭だけを見る：
  - heredoc の中身は見ない。命令は ; && || | と改行で分け、頭の VAR=値 と包み（sudo・env・time・nohup・exec・command・timeout N・
    xargs）を外し、頭の道は名前だけにする。クォートの中の字は見ない（git commit -m "…" の字には当てない）。
    頭が読むだけ・書くだけの命令（echo・printf・grep・cat・git・gh など）は見ない
  - 頭が bash／sh の -c "<命令>" はその命令を同じに見る
  - 台本（.sh などの道を流す・bash <台本>）は、その中の行を同じに見る（3 段まで）。python・node などの台本は、中の字に形が在れば止める
    （台本の中から重い命令を流す形を止める）
"""
from __future__ import annotations

import pathlib
import re
import shlex

WRAP = {"sudo", "env", "time", "nohup", "exec", "command", "xargs", "nice"}
SHELLS = {"bash", "sh", "zsh", "dash"}
INTERP = {"python", "python3", "node", "deno", "ruby", "perl", "bun", "tsx", "ts-node"}
SCRIPT = (".sh", ".bash", ".zsh", ".py", ".mjs", ".cjs", ".js", ".ts", ".rb", ".pl")
OPS = {";", "&&", "||", "|", "&", "|&", "(", ")"}
QUIET = {"echo", "printf", ":", "true", "cat", "grep", "egrep", "rg", "sed", "awk", "head", "tail", "less", "wc", "ls", "find", "tee",
         "git", "gh", "diff", "sort", "uniq", "cut", "tr", "jq", "test", "["}   # 読むだけ・書くだけの頭（重い確かめを流さない）


def _quoted(t: str) -> bool:
    return "'" in t or '"' in t


def _unq(t: str) -> str:
    return t[1:-1] if len(t) >= 2 and t[0] == t[-1] and t[0] in "'\"" else t


def strip_heredocs(text: str) -> str:
    """<<WORD・<<'WORD'・<<-WORD の中身を消す（流すのは頭の命令だけ）"""
    out, lines, i = [], text.split("\n"), 0
    while i < len(lines):
        ln = lines[i]
        out.append(ln)
        ends = re.findall(r"<<-?\s*['\"]?([A-Za-z_][\w]*)['\"]?", ln)
        i += 1
        for word in ends:
            while i < len(lines) and lines[i].strip() != word:
                i += 1
            i += 1
    return "\n".join(out)


def _tokens(line: str) -> list[str]:
    lx = shlex.shlex(line, posix=False, punctuation_chars=";&|()")
    lx.whitespace_split = True
    lx.commenters = "#"
    return list(lx)


def segments(text: str) -> list[list[str]]:
    """流す命令ごとの字の並び（クォートは外した物）"""
    body = strip_heredocs(text).replace("\\\n", " ")
    try:
        toks = [t for ln in body.split("\n") for t in (_tokens(ln) + [";"])]
    except ValueError:                                # 行をまたぐクォート：全部を 1 つで読む
        try:
            toks = _tokens(body.replace("\n", " ; "))
        except ValueError:
            return [body.split()]
    out, cur = [], []
    for t in toks:
        if t in OPS or set(t) <= set(";&|()"):
            if cur:
                out.append(cur)
            cur = []
        else:
            cur.append(t)
    if cur:
        out.append(cur)
    return out


def _unwrap(seg: list[str]) -> list[str]:
    i = 0
    while i < len(seg):
        t = seg[i]
        if re.fullmatch(r"[A-Za-z_]\w*=.*", t):
            i += 1
        elif t in WRAP:
            i += 1
            if t == "env":
                while i < len(seg) and (seg[i].startswith("-") or "=" in seg[i]):
                    i += 1
        elif t == "timeout":
            i += 2 if i + 1 < len(seg) else 1
        else:
            break
    rest = seg[i:]
    if rest and "/" in rest[0] and not _unq(rest[0]).endswith(SCRIPT):
        rest = [pathlib.PurePosixPath(rest[0]).name, *rest[1:]]
    return rest


def find(pats: list[str], text: str, cwd: pathlib.Path, depth: int = 0, where: str = "") -> tuple[str, str] | None:
    """(当たった形, どこ)。無ければ None"""
    if depth > 3:
        return None
    for seg in segments(text):
        seg = _unwrap(seg)
        if not seg:
            continue
        head = _unq(seg[0])
        name = pathlib.PurePosixPath(head).name
        if name in QUIET:
            continue
        line = " ".join(t for t in seg if not _quoted(t))
        hit = next((rx for rx in pats if re.search(rx, line)), None)
        if hit:
            return hit, where or line[:80]
        if name in SHELLS and "-c" in seg[1:-1]:
            got = find(pats, _unq(seg[seg.index("-c") + 1]), cwd, depth + 1, where)
            if got:
                return got
        script = next((_unq(a) for a in (seg if head.endswith(SCRIPT) else seg[1:] if name in SHELLS | INTERP else [])
                       if _unq(a).endswith(SCRIPT)), None)
        if script:
            p = (cwd / script).expanduser()
            if p.is_file():
                body = p.read_text(encoding="utf-8", errors="replace")
                if p.suffix in (".sh", ".bash", ".zsh"):
                    got = find(pats, body, p.parent, depth + 1, f"{script} の中")
                else:
                    hit = next((rx for rx in pats if re.search(rx, body)), None)
                    got = (hit, f"{script} の中") if hit else None
                if got:
                    return got
    return None
