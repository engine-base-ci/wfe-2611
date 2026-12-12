"""赤の紙（束の PR の tf-gate の赤・.ticket-flow/out/bundles/<束>/red-<sha8>.md）を書く・行き先の無い行と前の赤を流し直していない束を止める"""
from __future__ import annotations

import json
import pathlib
import re
import shlex
import subprocess
import time

from common import Ctx, FlowError, git, header_list, is_ancestor, path_hits

RERUN, UNKNOWN = "流し直す試験", "？"   # 赤の紙の節「流し直す試験」（gen.py rerun・R-319）・道の分からない行の頭
REGEN = re.compile(r"(?<![\w-])tf-regen-([a-z0-9][a-z0-9-]{0,40})$")   # 生成器の確かめの行（gen.py check の JUnit の名前）：スキル自身の組なので設定 rerun に書かせない（R-329）


def regen_name(line: str) -> str | None:
    """赤の行・JUnit の名前・紙の「流し直す試験」の行が生成器の確かめ tf-regen-<名前> なら、その生成器の名前（前の紙の「？tf-regen tf-regen-x」も）"""
    m = REGEN.search(line.split("：", 1)[0].strip())
    return m.group(1) if m else None


def write(c: Ctx, name: str, pr: dict, tip: str, bad: list[str], vd: dict, finished: bool, mine: set[str] | None = None) -> str:
    """赤の紙（手元の版ごとに 1 枚・箱が終わるたびに書き足す）。1 往復で全部直すため、行を受け持ちごとに分けて 1 枚に書く（R-309）：束のチケット（mine）の行は作る人、束の外の行と試験の誤りは切る段の直し手。mine が無い（版の回）は全部を作る人に"""
    d = c.root / ".ticket-flow" / "out" / "bundles" / name
    d.mkdir(parents=True, exist_ok=True)
    p = d / f"red-{tip[:8]}.md"
    reds = sorted((vd.get("reds") or {}).items())
    row = lambda own: [f"- {t}：{r}" for t, rs in reds if (not mine or t in mine) == own for r in rs]  # noqa: E731
    lines = [f"# {name} の赤（版 {pr['headRefOid'][:12]}・{pr['url']}）", "", "落ちた箱：" + ("・".join(bad) or "無し")
             + ("" if finished else "（まだ流れている箱がある。終われば書き足す）"), "", "## 確かめ（tf-gate）の赤"]
    lines += [f"- {x}" for x in vd.get("scope") or []] + row(True) + [f"- 行の外：{x}" for x in vd.get("outside") or []]
    lines += [f"- {x}" for x in vd.get("steps") or []] + ["", "### 束の外のチケットの赤（切る段の直し手）"] + row(False)
    lines += ["", "### 試験の誤り（作る人が書き足す・切る段の直し手が直す）"]
    lines += ["", "直し方：PM が作る人と切る段の直し手を同時に起こす（R-309）。作る人は束のチケットの行を束の枝で全部直し、試験の誤りと見た行を"
              "上の節に書き足す。直し手は束の外の行と試験の誤りを切る段の枝で直す。切る段の直しが r/<版> に入ってから、作る人が r/<版> を合わせて"
              " done → 同じレビューの人が直した差分を読む → run が 1 回だけ流し直す。全部の行の末に「→ 直した <コミット>」か「→ PR #<番号>」を書き、下の節の試験を gen.py rerun <束> で全部緑にしてから done（R-319）"]
    lines += ["", f"## {RERUN}（gen.py rerun）"] + [f"- {f}" for f in red_files(c, tip, vd)]
    new = "\n".join(lines) + "\n"
    p.write_text(keep(p.read_text(encoding="utf-8"), new) if p.is_file() else new, encoding="utf-8")
    return str(p.relative_to(c.root))


def red_files(c: Ctx, tip: str, vd: dict) -> list[str]:
    """赤の試験のファイル：赤の行のチケットの tests: のうち行 ID を含む物（無ければ全部）・行の外の赤は JUnit の名前の道（分からなければ「？<名前>」）"""
    tree, t, out = git(c.root, "ls-tree", "-r", "--name-only", tip, check=False).splitlines(), c.cfg["tickets"], []
    for tid, rows in (vd.get("reds") or {}).items():
        md = git(c.root, "show", f"{tip}:{t['dir']}/{t['file'].format(id=tid)}", check=False)
        pats = (header_list(md, (t.get("fields") or {}).get("tests", "tests")) or []) if md else []
        texts = {f: git(c.root, "show", f"{tip}:{f}", check=False) for f in tree if any(path_hits(f, x) for x in pats)}
        for rid in (r.split("：", 1)[0].strip() for r in rows):
            out += [f"tf-regen-{g}"] if (g := regen_name(rid)) else [f for f, x in texts.items() if rid in x or rid.replace("-", "_") in x] or list(texts)
    out += [f"tf-regen-{g}" if (g := regen_name(n)) else path_of(n, tree) or f"{UNKNOWN}{n}" for n in (x.rsplit("：", 1)[0].strip() for x in vd.get("outside") or [])]
    return list(dict.fromkeys(out))


def path_of(name: str, tree: list[str]) -> str | None:
    """JUnit の testcase の名前（classname と name）の語から木の試験のファイルの道（字のまま・末の一致が 1 つ・点で区切った名前は道に）"""
    for x in (y for t in re.split(r"\s+|::|›|>", name) if t for i in range(t.count(".") + 1, -1, -1) for y in [t if i > t.count(".") else "/".join(t.split(".")[:i + 1]) + ".py"]):
        if x in tree or len(ends := [f for f in tree if f.endswith("/" + x)]) == 1:
            return x if x in tree else ends[0]
    return None


def keep(old: str, new: str) -> str:
    """書き直しで人の書いた物を消さない：行の末の「→ …」の印と、機械が出さない「- 」の行（同じ節に）を残す（印と書き足しが消えた・2026-12-10 PM14）"""
    same = lambda o, n: o == n or (o.startswith(n) and o[len(n):].lstrip().startswith("→"))  # noqa: E731
    olds = [ln for ln in old.splitlines() if ln.startswith("- ")]
    lines = [next((o for o in olds if same(o, ln)), ln) if ln.startswith("- ") else ln for ln in new.splitlines()]
    extra, head, out = {}, "", []
    for ln in old.splitlines():
        head = ln if ln.startswith("#") else head
        extra.setdefault(head, []).extend([ln] if ln.startswith("- ") and not any(same(ln, n) for n in lines if n.startswith("- ")) else [])
    heads = [j for j, ln in enumerate(lines) if ln.startswith("#")]
    for a, z in zip([0, *heads], [*heads, len(lines)]):
        seg, h = lines[a:z], lines[a] if a in heads else ""
        at = max((k for k, x in enumerate(seg) if x.startswith("- ")), default=0 if h else -1) + 1
        out += seg[:at] + extra.pop(h, []) + seg[at:]
    return "\n".join(out + [x for h, rows in extra.items() if rows for x in ["", h, *rows]]).rstrip("\n") + "\n"


RED_ROW = re.compile(r"^- (?!.*→\s*(?:直した\s+[0-9a-f]{7,40}|PR\s*#\d+)\s*$)(.+)$", re.M)


def problems(c: Ctx, b: str, tip: str) -> list[str]:
    """前の回の赤の紙の確かめ（done・review・PR の出し直しが同じこの 1 つを使う）：行の全部に行き先（「→ 直した <束の枝のコミット>」か「→ PR #<番号>」・「r/ で同じ」「束の外」は理由にならない・R-304）と、前の回の赤の試験を直した木で流した緑の記録（R-319）が無ければ止める"""
    d = c.root / ".ticket-flow" / "out" / "bundles" / b
    out = []
    for p in sorted(d.glob("red-*.md")) if d.is_dir() else []:
        if tip.startswith(p.stem[4:]):
            continue                                       # 今の先頭の紙（直す前）
        body = p.read_text(encoding="utf-8").split("## 確かめ（tf-gate）の赤", 1)[-1].split("\n直し方：", 1)[0]
        out += [f"赤の紙 {p.name} の行に行き先が無い：{m.group(1)[:100]}（行の末に「→ 直した <コミット>」か「→ PR #<番号>」）" for m in RED_ROW.finditer(body)]
        out += [f"赤の紙 {p.name} の「直した {sha}」は束の枝 b/{b} に無い" for sha in re.findall(r"→\s*直した\s+([0-9a-f]{7,40})\s*$", body, re.M)
                if not is_ancestor(c.root, sha, tip)]
    return out + rerun_stops(c, b, tip)


# ── 前の回の赤は直した木で緑にしてから次を出す（R-319）：紙の「流し直す試験」を gen.py rerun が設定 rerun の命令で流し rerun-<先頭8>.json に記録 ──

def rerun_problems(cfg: dict, strict: bool = False) -> list:
    """設定 rerun（試験の種類ごとの name・match・cmd の {files}・needs）の形の赤（setup.py check）。strict なら赤で止めて一覧を返す"""
    import gen  # noqa: PLC0415
    v = cfg.get("rerun")
    out = [] if isinstance(v, list) and v else ["設定 rerun（試験の種類ごとの流し方：name・match・cmd の {files}・needs）が無い。ticket-flow.yaml に書く（DB が要るなら needs: [db] と使い捨ての DB の箱 box.db・R-319）"]
    for i, k in enumerate(x if isinstance(x, dict) else {} for x in (v if not out else [])):
        where, m = f"rerun の {i + 1} 本目（{k.get('name') or '名前なし'}）", k.get("match")
        out += [f"{where}：match（当てる試験のファイルの glob の一覧）が無い"] if not (isinstance(m, list) and m and all(isinstance(x, str) and x for x in m)) else []
        out += ([f"{where}：cmd に {{files}}（赤の試験のファイル）が無い"] if "{files}" not in str(k.get("cmd") or "") else []) + gen.need_problems(cfg, where, k.get("needs") or [])
    if strict and out:
        raise FlowError("；".join(out))
    return v if strict else out


def last_paper(c, b: str, tip: str) -> tuple[pathlib.Path | None, list[str]]:
    """前の回の赤の紙（今の先頭の紙は直す前なので除く・一番新しい物）と、その「流し直す試験」の道"""
    d = c.root / ".ticket-flow" / "out" / "bundles" / b
    p = max((x for x in d.glob("red-*.md") if not tip.startswith(x.stem[4:])), key=lambda x: x.stat().st_mtime, default=None) if d.is_dir() else None
    return p, list(dict.fromkeys(ln[2:].strip() for ln in (section(p.read_text(encoding="utf-8"), RERUN) if p else []) if ln.startswith("- ")))


def rerun_stops(c, b: str, tip: str) -> list[str]:
    """記録が無い・記録の先頭の木が束の先頭の木と違う・赤のファイルが 1 つでも記録に無いか赤なら止める訳"""
    paper, files = last_paper(c, b, tip)
    rp = paper.with_name(f"rerun-{paper.stem[4:]}.json") if files else None
    if not rp:
        return []
    how, rec = f"プロジェクトの根で python3 {pathlib.Path(__file__).resolve().parent / 'gen.py'} rerun {b}", json.loads(rp.read_text(encoding="utf-8")) if rp.is_file() else {}
    tree = lambda x: git(c.root, "rev-parse", "-q", "--verify", f"{x}^{{tree}}", check=False) if x else ""  # noqa: E731
    if not rec:
        return [f"前の回の赤（{paper.name}）の試験 {len(files)} 本を、直した後に手元で流した記録が無い。{how} を流して全部緑にしてから"]
    if not tree(rec.get("sha")) or tree(rec["sha"]) != tree(tip):
        return [f"流し直しの記録（{rp.name}・先頭 {str(rec.get('sha'))[:8]}）の木が束の先頭（{tip[:8]}）と違う。直した後にもう一度 {how}"]
    miss, red = [f for f in files if f not in rec["files"]], [f for f in files if rec["files"].get(f) not in (None, "pass")]
    return ([f"流し直しの記録に無い赤の試験：{', '.join(miss[:8])}。{how}"] if miss else []) + ([f"流し直しでまだ赤の試験：{', '.join(red[:8])}。直してもう一度 {how}"] if red else [])


def rerun(c: Ctx, b: str) -> int:
    """gen.py rerun <束>：前の回の赤の試験のファイルを、書きかけ無しの束の作業場所で設定 rerun の命令（要る物は box）で流して記録する。全部緑なら 0"""
    import bundle  # noqa: PLC0415
    import gen  # noqa: PLC0415
    _br, tip, wt = gen.target(c, bundle.version_of(b), b)
    paper, files = last_paper(c, b, tip)
    if not files:
        return print(f"{b}：前の回の赤の紙に流し直す試験が無い") or 0
    regen = {f: g for f in files if (g := regen_name(f))}
    kinds = rerun_problems(c.cfg, strict=True) if len(regen) < len(files) else []
    pick = {f: next((k for k in kinds if any(path_hits(f, m) for m in k["match"])), None) for f in files if f not in regen}
    if lost := [f for f, k in pick.items() if k is None]:
        raise FlowError(f"流し方の無い試験のファイル：{', '.join(lost[:8])}。ticket-flow.yaml の rerun にそのファイルに当たる種類を足す（「？」の行は試験のファイルの道に書き換える）")
    res = {f: "木に無い" for f in pick if not (wt / f).is_file()} | regen_run(c, tip, regen)
    groups = [(k, fs) for k in kinds if (fs := [f for f in pick if pick[f] is k and f not in res])]
    with gen.lend(c.root, c.cfg, wt, tip, {n for k, _ in groups for n in k.get("needs") or []}) as (env, _made):
        for k, fs in groups:
            r = subprocess.run(k["cmd"].replace("{files}", " ".join(map(shlex.quote, fs))), shell=True, cwd=wt, env=env, capture_output=True, text=True, errors="replace")
            res.update(dict.fromkeys(fs, "pass" if r.returncode == 0 else "red"))
            print(f"{k.get('name')}（{len(fs)} 本）：" + ("緑" if r.returncode == 0 else "赤\n" + (r.stdout + r.stderr).strip()[-1500:]))
    if git(wt, "status", "--porcelain", "--untracked-files=no"):
        raise FlowError(f"流し直しが束の作業場所 {wt} の木を書き換えた。戻してから（記録しない）")
    paper.with_name(f"rerun-{paper.stem[4:]}.json").write_text(json.dumps({"sha": tip, "files": res, "at": time.strftime("%FT%T")}, ensure_ascii=False))
    red = [f for f, x in res.items() if x != "pass"]
    print(f"{b}：前の回の赤 {len(files)} 本を {tip[:8]} で流した（" + (f"赤 {len(red)} 本：{', '.join(red[:8])}）" if red else "全部緑）"))
    return 1 if red else 0


def regen_run(c: Ctx, tip: str, regen: dict[str, str]) -> dict[str, str]:
    """紙の tf-regen-<名前> の行を、束の先頭の使い捨ての作業場所で CI の gen.py check と同じ確かめ（gen.drift）で流す。出力が木と同じなら pass"""
    import gen  # noqa: PLC0415
    if not regen:
        return {}
    v = gen.config(c.cfg)
    if v is None:
        raise FlowError(f"紙に生成器の行（{', '.join(regen)}）があるのに設定 generators が none")
    with gen.scratch(c, tip) as wt:
        diff, err = gen.drift(c, v, gen.pick(v, ",".join(dict.fromkeys(regen.values()))), wt, tip, True)
    for g, fs in diff.items():
        print(f"tf-regen-{g}：" + ("緑（出力が木と同じ）" if not (err or fs) else "赤 — " + (err or "木と違う出力：" + ", ".join(fs[:8]))))
    return {f: "red" if err or diff[g] else "pass" for f, g in regen.items()}


def no_runner(checks: list[dict], quick: float = 15) -> bool:
    """落ちた箱が全部 quick 秒未満で終わった＝台が始まらない（支払い・上限・台の止まり・試験の赤はもっと長い）なら真（R-310）"""
    from datetime import datetime as dt  # noqa: PLC0415
    bad = [[dt.fromisoformat(x[k].replace("Z", "+00:00")) for k in ("startedAt", "completedAt") if x.get(k)] for x in checks if x.get("conclusion") in {"FAILURE", "CANCELLED", "STARTUP_FAILURE"}]
    return bool(bad) and all(len(t) == 2 and (t[1] - t[0]).total_seconds() < quick for t in bad)


def section(text: str, head: str) -> list[str]:
    """「## <head>」の節（次の見出しまで）の空でない行。見出しは名前の完全一致（後ろの（…）は可・R-313）"""
    out, inside = [], False
    for ln in text.splitlines():
        inside = bool(re.fullmatch(rf"#+\s*(?:\d+\.\s*)?{head}\s*(?:[（(][^）)]*[）)])?\s*", ln)) if ln.startswith("#") else inside
        out += [ln.strip()] if inside and ln.strip() and not ln.startswith("#") else []
    return out


def open_findings(text: str) -> list[str]:
    """差し戻しの「## 指摘」の行のうち「→ 試験：<名>」の無い物（行が 1 つも無い時も 1 行返す・R-312）"""
    rows = [ln for ln in section(text, "指摘") if re.match(r"(?:\d+\.|[-*])\s", ln)]
    return [ln[:60] for ln in rows if not re.search(r"試験\s*[：:]\s*\S", ln)] if rows else ["（## 指摘 の節に行が無い）"]


def took_problems(moved: list[str], report: str) -> list[str]:
    """r/<版> の取り込みで変わった束のチケットが、作る人の報告の「## 取り込んだチケットの差」に無い物（R-311）"""
    rows = "\n".join(section(report, "取り込んだチケットの差"))
    return [f"取り込みで {t} のチケットが変わった。報告の「## 取り込んだチケットの差」に {t} の差と「実装に足した／要らない（訳）」を書く" for t in moved if t not in rows]


def card(head: str, fill: dict[str, str]) -> str:
    """roles.md の見出し head の下のカード（``` の中）を、<名> を fill で埋めて返す（PM が手で書かない）"""
    text = (pathlib.Path(__file__).resolve().parent.parent / "references" / "roles.md").read_text(encoding="utf-8")
    body = text.split("\n" + head, 1)[1].split("```", 2)[1].strip("\n")
    for k, v in fill.items():
        body = body.replace(f"<{k}>", v)
    return body


def prompts(c: Ctx, b: str, v: str, paper: str, maker: str, outside: list[str]) -> list[pathlib.Path]:
    """赤の紙から担当の指示を機械で作る：作る人 1 人＋束の外のチケットごとに直し手 1 人（R-309・R-317）。PM は中身をそのまま貼って同じ返事で全部を同時に起こす。全部起こすまで PM は止まれず、ほかの担当も起こせない（hooks/pm_guard.py）"""
    p = c.root / paper
    todo = {"maker": card("## 作る人", {"名前": maker, "束": b, "版": v}) + f"\n今回：赤の紙 {paper} の「確かめ（tf-gate）の赤」の行を全部直し、"
            "試験の誤りと見た行は「### 試験の誤り」に書き足す。全部の行の末に「→ 直した <コミット>」か「→ PR #<番号>」を書いて done"}
    for t in outside:
        name = f"fix-{t.lower()}"
        todo[name] = card("### 直し手", {"名前": name, "枝": f"c/{v}-{name}", "版": v, "ID": t, "報告": paper, "置き場": str(p.parent.relative_to(c.root)),
                                       "精査の名前": "PM", "連絡": paper})
    out = [p.with_name(f"{p.stem}.{role}.prompt") for role in todo]
    for f, text in zip(out, todo.values()):
        if not f.exists():
            f.write_text(text + "\n", encoding="utf-8")
    return out
