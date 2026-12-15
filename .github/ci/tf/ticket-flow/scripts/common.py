"""ticket-flow の共通部分：設定・git・チケット・状態の読み書き（ここ 1 か所だけが読む・書く）。

どの部品も、設定・チケット・状態を自分で読まずに、ここを使う（前のスキルは読み方が 8 か所に散ってずれた）。
"""
from __future__ import annotations
import tf_paths  # noqa: E402,F401  5 つのスキルの台本を道に足す（scripts/tf_paths.py）

import contextlib
import datetime as dt
import fcntl
import fnmatch
import json
import os
import pathlib
import re
import subprocess
import time
import sys

VERSION = r"v\d+(?:\.\d+)+"   # 版の形（v1.0.5・v1.0.5.1）。版の形を読む所はここ 1 か所から（3 桁だけの形が残って 4 桁の版を落とした・R-333）

DEFAULTS = {
    "remote": "origin",
    "weight": {"groups": {}, "max": 0},   # 重い組（例 web: [apps/web/**]・db: [packages/db/**]）と 1 本が触ってよい数
    "changes_ignore": [],
    # 切る段（cutcheck.py・design.md「作る段からの戻りを切る段で無くす」）。どれも空なら何もしない
    "cut": {"take": "",       # 切る段の枝から 1 本の分を持ち込むプロジェクトの台本（{ticket}・{ref}）。空ならファイルごと写す
            "carry_field": "carry",   # チケットと一緒に運ぶファイルの頭の欄（親のチケット・共有の台帳など）
            "scope_cmd": "", "scope_fields": ["affects", "ci_wide"],   # 運ぶ物（changes:・tests:・carry:）から頭の欄の範囲を出す命令（{files}）と、比べる欄
            "prior_tests_cmd": "", "prior_heading": "前からの試験を替えた所",   # changes: を使う前からの試験を出す命令（{files}）
            "smoke": "", "setup_red": "", "hook_rx": "",
            "steps_heading": "外に影響する手順", "require_steps": False,   # 失敗の道の行（手順ごと・[残る] は後片付けの失敗まで 1 段）
            "fail_rx": "", "cleanup_rx": ""},   # 失敗の行・後片付けの行と見なす言葉（空なら cutcheck.py の既定）   # 新しい試験を本物の DB で流す命令（{tests}・{junit}）と、準備の赤と見なす文
    "ticket_checks": [],      # プロジェクトの追加の検査（.github/ の下の台本・check(tid, md, t) → 赤の文の並び・R-337）
    "touch_rules": [],        # 足す物 → 要る登録先：[{when: {field|changes|tests|rows: …}, needs: [glob…], why: …}]
    "state": ".ticket-flow/state.json",
    "tickets": {"dir": "tickets", "file": "{id}.md", "row_pattern": r"{nodash}-[A-Z0-9]+-\d+",
                "fields": {"tests": "tests", "changes": "changes", "depends_on": "depends_on", "parent": "parent"}},
    "ci": {"workflow": "ci.yml", "artifact": "junit", "timeout_min": 30,
           "inputs": {"scope": "scope", "ticket": "ticket", "base": "base"}},
    "decider": "決める人",
}


class FlowError(Exception):
    """止める理由（人に見せる文）"""


def die(msg: str, code: int = 1):
    print(f"止めた — {msg}", file=sys.stderr)
    sys.exit(code)


def now() -> str:
    t = os.environ.get("TICKET_FLOW_NOW")
    return t or dt.datetime.now().astimezone().isoformat(timespec="seconds")


GLOB_CHAR = re.compile(r"[*?\[]")


def path_hits(path: str, pat: str) -> bool:
    """道（ファイルかフォルダ）が設定の glob に当たるか（当て方はここ 1 つ・design.md「段の設計図は机に全部置く」）。まず字のままでそれ自身・その下・その上のフォルダ（[id]・[slug] など [ ] を字に持つ道が、glob として読まれて自分に当たらず持ち物から落ちた・2026-12-04 v1.0.4K-1404・K-1408・K-1409）。当たらなければ glob の字のある pat を glob 全体（* は / もまたぐ）か、glob の字より前のフォルダとその上だけで見る"""
    p, g = path.rstrip("/"), pat.rstrip("/")
    if p == g or p.startswith(g + "/") or g.startswith(p + "/"):
        return True
    m = GLOB_CHAR.search(g)
    if not m:
        return False
    if fnmatch.fnmatchcase(p, g):
        return True
    head = g[:m.start()].rpartition("/")[0]
    return bool(head) and (p == head or head.startswith(p + "/"))


class Cat:
    """git cat-file --batch を 1 本だけ開いて「枝:道」の中身を読む（無ければ None）。git を葉と枝の数だけ起こさない"""
    def __init__(self, root: pathlib.Path):
        self.p = subprocess.Popen(["git", "-C", str(root), "cat-file", "--batch"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    def __call__(self, spec: str) -> str | None:
        self.p.stdin.write(spec.encode() + b"\n")
        self.p.stdin.flush()
        head = self.p.stdout.readline().split()
        if not head or not head[-1].isdigit():       # missing・ambiguous
            return None
        body = self.p.stdout.read(int(head[-1]) + 1)
        return body[:-1].decode("utf-8", "replace") if head[1] == b"blob" else None

    def close(self) -> None:
        self.p.stdin.close()
        self.p.wait()


def prior_section(c, md: str) -> str:
    """チケットの「## 前からの試験を替えた所」（設定 cut.prior_heading）の中身"""
    heading = (c.cfg.get("cut") or {}).get("prior_heading") or "前からの試験を替えた所"
    return next(iter(md_sections(md, re.escape(heading))), "")


PRIOR_WORD = re.compile(r"^[\s`*）)」]*[:：]?\s*(替えない|替える)")


def prior_verdict(c, md: str, name: str) -> tuple[str | None, str]:
    """「## 前からの試験を替えた所」の name（ファイルか行 ID）の行の判定：name の直後（区切りの後）の最初の語だけで「替える／替えない」を決め、訳の中の字は見ない（「…ほかの行は替えない」を替えないと読んで止めた・2026-12-04 K-1408）。(判定か None, その後の字)"""
    head = re.compile(rf"^\s*[-*]\s*`?{re.escape(name)}`?\s*[:：]")   # 「- <道>:」の判定の行を先に（説明・search の塊の道で読まない・fx1545）
    for line in sorted((x for x in prior_section(c, md).splitlines() if name in x), key=lambda x: not head.match(x)):
        if name in line:
            rest = line.split(name, 1)[1]
            m = PRIOR_WORD.match(rest)
            return (m.group(1), rest[m.end():]) if m else (None, rest)
    return None, ""


def prior_changed(c, md: str, name: str) -> bool:
    """「## 前からの試験を替えた所」に name を「替える」と書いた行がある＝この葉の実装に合わせて替えた前からの試験"""
    return prior_verdict(c, md, name)[0] == "替える"


def _merge(a: dict, b: dict) -> dict:
    out = dict(a)
    for k, v in (b or {}).items():
        out[k] = _merge(a[k], v) if isinstance(v, dict) and isinstance(a.get(k), dict) else v
    return out


def _yaml(text: str) -> dict:
    try:
        import yaml  # noqa: PLC0415
    except ImportError:
        raise FlowError("PyYAML が要る（pip install pyyaml）")
    return yaml.safe_load(text) or {}


def workflow_yaml(text: str, where: str) -> tuple[dict, list[str]]:
    """.github/workflows の 1 つを読む 1 つの道（中身は yaml.safe_load と同じ）と、赤の文。同じ鍵が 2 回ある定義は、safe_load は後の物で黙って上書きして通すが GitHub は workflow file issue で回を 1 つも動かさない（engine-base-ci/Kaname#3・TF-37）ので、道・鍵・行を出して赤にする"""
    import yaml  # noqa: PLC0415
    dups: list[tuple[int, str]] = []

    class Loader(yaml.SafeLoader):
        def construct_mapping(self, node, deep=False):
            seen: dict = {}
            for k, _ in node.value:
                key = self.construct_object(k, deep=True) if k.tag != "tag:yaml.org,2002:merge" else None
                if key is None or not isinstance(key, (str, int, float, bool)):
                    continue
                if key in seen:
                    dups.append((k.start_mark.line, f"workflow {where} の鍵 {k.value} が 2 回（{k.start_mark.line + 1} 行・前は {seen[key]} 行）。"
                                 "yaml は後の物で黙って上書きし、GitHub は workflow file issue で回を 1 つも動かさない"))
                seen.setdefault(key, k.start_mark.line + 1)
            return super().construct_mapping(node, deep)
    try:
        d = yaml.load(text, Loader=Loader) or {}  # noqa: S506  SafeLoader の子（重なりを数えるだけ）
    except yaml.YAMLError as e:
        return {}, [f"workflow {where} が yaml として読めない：{str(e)[:200]}"]
    return (d if isinstance(d, dict) else {}), [m for _, m in sorted(dups)]   # 書いた順


# 上げる先が同時の push を一時的に断る文（並べて上げると出る・2026-11-22 GitHub で実測）。当たれば間を空けて上げ直す
PUSH_RETRY = re.compile(r"cannot lock ref|unable to rename temporary|remote rejected|failed to push some refs|RPC failed|Connection reset|timed out", re.I)


def git(root: pathlib.Path, *args: str, check: bool = True) -> str:
    for n in range(4 if args[:1] == ("push",) else 1):
        with _worktree_lock(root, args):
            r = subprocess.run(["git", "-C", str(root), "-c", "core.quotepath=off", *args], capture_output=True, text=True, encoding="utf-8", errors="replace")
        if r.returncode == 0 or not PUSH_RETRY.search(r.stderr) or "workflow" in r.stderr:   # workflow で断られた push は出し直しても同じ
            break
        time.sleep(5 * (n + 1))
    if check and r.returncode != 0:
        raise FlowError(f"git {' '.join(args)}：{r.stderr.strip()[:300]}")
    return r.stdout.strip()


@contextlib.contextmanager
def _worktree_lock(root: pathlib.Path, args: tuple):
    """git worktree の足す・消す・片付けを、同じリポジトリの中で 1 つずつにする（段ごとの取り込みが同時に回る。片方が消している作業場所の記録を、もう片方の add が読みに行って落ちた：failed to read .git/worktrees/<名>/commondir）。worktree の命令は全部 git() を通す"""
    if args[:1] != ("worktree",):
        yield
        return
    common = subprocess.run(["git", "-C", str(root), "rev-parse", "--path-format=absolute", "--git-common-dir"],
                            capture_output=True, text=True).stdout.strip() or str(root)
    with open(pathlib.Path(common) / "ticket-flow-worktree.lock", "a") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        yield


def repo_root(start: str | os.PathLike = ".") -> pathlib.Path:
    """主の作業場所（作業場所の枝からでも、同じ状態ファイルを指すため）"""
    common = git(pathlib.Path(start), "rev-parse", "--path-format=absolute", "--git-common-dir")
    return pathlib.Path(common).parent


def use_account(account: str | None) -> None:
    """gh のアカウントを使い分ける人：このプロジェクトでは github_account のアカウントで gh も git の上げ下ろしも動かす。鍵（token）はこの命令の間だけ環境に置き、画面にもファイルにも出さない（git は gh の資格の受け渡しで同じ鍵を使う）"""
    if not account or os.environ.get("GH_TOKEN"):
        return
    r = subprocess.run(["gh", "auth", "token", "-u", account], capture_output=True, text=True)
    tok = r.stdout.strip()
    if r.returncode != 0 or not tok:
        raise FlowError(f"gh のアカウント {account}（設定 github_account）でログインしていない。gh auth login -h github.com で足す")
    os.environ["GH_TOKEN"] = tok


TICKET_ID = r"[A-Za-z]\w*-\d+"   # チケットの番号の形（英字で始まり「-数字」で終わる）。どの案件でも同じで、設定に切り替えは無い（R-351）


def ticket_id(cfg: dict, path) -> str | None:
    """ファイルの名前（道でもよい）からチケットの番号。名前が設定 tickets.file の形でない・番号の形でない物（README.md・index.md ほか）は None＝チケットでない。名前から番号を取る所はここだけ（R-351）"""
    m = re.fullmatch(re.escape(cfg["tickets"]["file"]).replace(re.escape("{id}"), f"({TICKET_ID})"), str(path).rpartition("/")[2])
    return m.group(1) if m else None


def ticket_ids_in(cfg: dict, root) -> list[str]:
    """作業場所 root のチケットの置き場に在るチケットの番号"""
    d = pathlib.Path(root) / cfg["tickets"]["dir"]
    return sorted(i for n in (d.iterdir() if d.is_dir() else []) if n.is_file() and (i := ticket_id(cfg, n.name)))


class Ctx:
    """設定・状態・チケットの読み書き。config は主の作業場所の ticket-flow.yaml"""

    def __init__(self, start: str | os.PathLike = "."):
        self.root = repo_root(start)
        path = self.root / "ticket-flow.yaml"
        if not path.is_file():
            raise FlowError(f"設定 {path} が無い。references/setup.md の手順で置く（assets/ticket-flow.example.yaml が雛形）")
        self.cfg = _merge(DEFAULTS, _yaml(path.read_text(encoding="utf-8")))
        local = self.root / pathlib.Path(self.cfg.get("state") or ".ticket-flow/state.json").parent / "local.yaml"
        if local.is_file():   # この台だけの上書き（同時の本数など）。版に入れない置き場（状態と同じ所）に置く
            self.cfg = _merge(self.cfg, _yaml(local.read_text(encoding="utf-8")))
        if not self.cfg.get("mainline"):
            raise FlowError("設定に mainline（取り込む先の枝）が無い")
        self.mainline = self.cfg["mainline"]
        self.state_path = self.root / self.cfg["state"]
        use_account(self.cfg.get("github_account"))
        import tf_gate  # noqa: PLC0415  試験の道は持ち主の一覧と同じ 1 つ（tf_gate.test_globs）
        self.tests_globs = tf_gate.test_globs(self.cfg)

    # ── 状態 ──
    @contextlib.contextmanager
    def locked(self):
        """状態を読んで書く間だけ鍵を持つ（同時に動く TS と PM が壊さないように）"""
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        with open(self.state_path.with_suffix(".lock"), "a") as lk:
            fcntl.flock(lk, fcntl.LOCK_EX)
            st = self.load()
            yield st
            self.save(st)

    def load(self) -> dict:
        if not self.state_path.is_file():
            return {"tickets": {}, "queue": [], "log": []}
        return json.loads(self.state_path.read_text(encoding="utf-8"))

    def save(self, st: dict) -> None:
        tmp = self.state_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(st, ensure_ascii=False, indent=1), encoding="utf-8")
        tmp.replace(self.state_path)

    # ── チケット ──
    def ticket_path(self, tid: str, root: pathlib.Path | None = None) -> pathlib.Path:
        t = self.cfg["tickets"]
        return (root or self.root) / t["dir"] / t["file"].format(id=tid)

    def ticket(self, tid: str, root: pathlib.Path | None = None) -> dict:
        p = self.ticket_path(tid, root)
        if not p.is_file():
            raise FlowError(f"チケット {p} が無い")
        md = p.read_text(encoding="utf-8")
        return parse_ticket(md, tid, self.cfg, self.ancestors(md, root))

    def ancestors(self, md: str, root: pathlib.Path | None = None) -> list[str]:
        """親・祖父…の ID（子や孫のチケットは、祖先の行 ID の表を分けて持つことがある）"""
        key = {**DEFAULTS["tickets"]["fields"], **self.cfg["tickets"].get("fields", {})}["parent"]
        out: list[str] = []
        while (pid := header_scalar(md, key)) and pid not in out and len(out) < 10:
            out.append(pid)
            pp = self.ticket_path(pid, root)
            md = pp.read_text(encoding="utf-8") if pp.is_file() else ""
        return out

    def is_test(self, path: str) -> bool:
        """試験の道（CODEOWNERS の形の 1 つの一覧・tf_gate.test_globs。作る段から先で変えない）"""
        import tf_gate  # noqa: PLC0415
        return tf_gate.hits(self.tests_globs, path)

    def out_dir(self, tid: str) -> pathlib.Path:
        d = self.root / ".ticket-flow" / "out" / tid
        d.mkdir(parents=True, exist_ok=True)
        return d


def heading_rx(head_rx: str, *, marks: str = "#+", gap: str = r"\s*", tail: str = r"\s*") -> str:
    """見出しの行の形（md の見出しを読む決まりはここ 1 つ）：marks＝# の数・gap＝# と名前の間・tail＝名前の後ろに許す字"""
    return rf"^{marks}{gap}(?:{head_rx}){tail}$"


def md_sections(md: str, head_rx: str, *, marks: str = "#+", gap: str = r"\s*", tail: str = r"\s*", stop: str = "#") -> list[str]:
    """見出し head_rx（正規表現）の節の中身を出た順に全部。節は stop で始まる行の手前まで。
    読み方の違い（# の数・名前の後ろ・どの見出しで切るか）は呼ぶ所が引数で言う：台本ごとに正規表現を持たない"""
    return [m.group(1) for m in re.finditer(heading_rx(head_rx, marks=marks, gap=gap, tail=tail) + rf"(.*?)(?=^{stop}|\Z)", md, re.M | re.S)]


def section(md: str, heading: str) -> str | None:
    """「## <heading>」の中身（次の ## まで）。節が無ければ None（fixflow・cutstage・ticket_rules が同じこの 1 つを使う）"""
    got = md_sections(md, re.escape(heading), marks="##", stop=r"##\s")
    return got[0].strip() if got else None


def header_list(md: str, key: str) -> list[str] | None:
    m = re.search(rf"^{re.escape(key)}:\s*\[(.*?)\]\s*$", md, re.M)
    if not m:
        return None
    return [x.strip().strip("'\"") for x in m.group(1).split(",") if x.strip().strip("'\"")]


def header_scalar(md: str, key: str) -> str | None:
    m = re.search(rf"^{re.escape(key)}:[ \t]*([^\s\[\]#]+)[ \t]*$", md, re.M)
    return m.group(1).strip("'\"") if m else None


def parse_ticket(md: str, tid: str, cfg: dict, ancestors: list[str] | tuple = ()) -> dict:
    """行 ID は自分の番号か祖先の番号を頭に持つもの（孫は親の表の行を分けて持つ）"""
    f = cfg["tickets"]["fields"]
    heads = "|".join(re.escape(x.replace("-", "")) for x in [tid, *ancestors])
    rx = re.compile(r"\b" + cfg["tickets"]["row_pattern"].replace("{nodash}", f"(?:{heads})") + r"\b")
    rows = sorted(set(rx.findall(md)))
    # ```judge-skip の囲みに「- <行>: <訳>」と書いた行は、段の CI では判定しない（その CI では流せない行。訳が無い行は外さない）
    skipped: set[str] = set()
    for block in re.findall(r"^```judge-skip[ \t]*\n(.*?)^```", md, re.M | re.S):
        for line in block.splitlines():
            m = re.match(r"\s*-\s*(\S+?)\s*[:：]\s*(\S.*)$", line)
            if m and rx.fullmatch(m.group(1)):
                skipped.add(m.group(1))
    rows = [r for r in rows if r not in skipped]
    return {"id": tid, "rows": rows, "judge_skip": sorted(skipped), "tests": header_list(md, f["tests"]), "changes": header_list(md, f["changes"]),
            "depends_on": header_list(md, f["depends_on"]) or [], "ancestors": list(ancestors), "text": md}


def remove_worktree(root: pathlib.Path, wt: str | os.PathLike | None, force: bool = False) -> str:
    """作業場所を消す（枝は残す・作業場所を消すのはここだけ）。消せなければ git の訳を返す（消えた・無かったら空）"""
    if wt and pathlib.Path(wt).is_dir():
        try:
            git(root, "worktree", "remove", *(["--force"] if force else []), str(wt))
        except FlowError as e:
            return str(e)[:300]
    git(root, "worktree", "prune", check=False)
    return ""


def tree_files(root: pathlib.Path, rev: str, paths) -> dict[str, str]:
    """rev の木のファイルのうち、設定の道（ファイル・フォルダ・glob：path_hits）に当たる物 → 版（blob）。設定の道を 1 ファイルと決め打ちしないための唯一の広げ方（下絵の置き場・錠と連れ・消す決め。フォルダの道を 1 ファイルとして見て黙って落とした・2026-12-06 類 B）"""
    pats = [str(p) for p in paths or []]
    out = {}
    for ln in git(root, "ls-tree", "-r", rev, check=False).splitlines() if pats else []:
        meta, _, f = ln.partition("\t")
        if f and any(path_hits(f, g) for g in pats):
            out[f] = meta.split()[2]
    return out


def merge3(root: pathlib.Path, base: str, ours: str, theirs: str) -> tuple[str, str]:
    """類 A の 1 つの規則の芯（design.md「葉が足した物は 3 方向の合わせで決める」）：元 base・相手 ours・こちら theirs（blob の印・無い物は ""）を3 方向で合わせる。("", ours) 足した物が無い（合わせの結果が相手と同じ）／("add", 合わせた版)／("clash", "") ぶつかる（同じ所を違う形に・片方が消した）。ほかのチケットと合わさった版（r/<版>・本線）と blob の一致で比べると、同じファイルを何本ものチケットが触ったとき誤る（2026-12-06 v1.0.4 の 40 本）"""
    if theirs in (base, ours):
        return "", ours
    if ours == base:
        return "add", theirs
    if not (ours and theirs):
        return "clash", ""
    if not base:
        base = subprocess.run(["git", "-C", str(root), "hash-object", "-w", "--stdin"], input=b"", capture_output=True).stdout.decode().strip()
    r = subprocess.run(["git", "-C", str(root), "merge-file", "--object-id", ours, base, theirs], capture_output=True, text=True)
    if r.returncode != 0:   # こちらが相手の行を 1 つも消さず足すだけなら、合わせた版はこちら（同じ所に相手の行を取り込んで足した形）
        gone = subprocess.run(["git", "-C", str(root), "diff", "--numstat", ours, theirs], capture_output=True, text=True).stdout.split()
        return ("add", theirs) if gone[1:2] == ["0"] else ("clash", "")
    out = r.stdout.strip()
    return ("", ours) if out == ours else ("add", out)


def adds(root: pathlib.Path, files, base, onto, leaf) -> dict[str, tuple[str, str]]:
    """類 A の 1 つの規則：「葉 leaf が onto に足した物が有るか」を、元 base・相手 onto・こちら leaf の 3 方向の合わせの結果が onto と同じかで決める。足した物が有るファイル → (add か clash, 合わせた版)。base・onto・leaf は rev か {ファイル: blob}"""
    v = lambda src, f: ((src.get(f) or "") if isinstance(src, dict)  # noqa: E731
                        else git(root, "rev-parse", "-q", "--verify", f"{src}:{f}", check=False) if src else "")
    out = {}
    for f in files:
        kind, merged = merge3(root, v(base, f), v(onto, f), v(leaf, f))
        if kind:
            out[f] = (kind, merged)
    return out


# ── 枝を進める（合わせる先 r/<版> と本線を進めるのは GitHub の PR だけ。手元は写しをそろえる）──

def marks(root: pathlib.Path, *revs: str) -> list[tuple[str, dict]]:
    """コミットの印（trailer の TF-…）を読む 1 つの所（手元の流れの目印。合わせてよいかは GitHub が決める）"""
    out = []
    for rec in git(root, "log", "--format=%H%x00%(trailers:only,unfold)%x1e", *revs, check=False).split("\x1e"):
        sha, _, tr = rec.strip().partition("\x00")
        if sha:
            out.append((sha, dict(ln.split(": ", 1) for ln in tr.splitlines() if ": " in ln)))
    return out


def is_ancestor(root: pathlib.Path, anc: str, rev: str) -> bool:
    return subprocess.run(["git", "-C", str(root), "merge-base", "--is-ancestor", anc, rev], capture_output=True).returncode == 0


def cut_head(v: str) -> str:
    """切る段の PR（cut/<版> → r/<版>・bundle.py plan --write）の head。切る段の 2 つの PR の枝の形はここと check_head だけ（38）"""
    return f"cut/{v}"


def check_head(name: str) -> str:
    """切る段の検査の PR（cutcheck/<名前> → c/<版>・flow.py cut-review --check・合わせない）の head。名前は版か係の枝（c/ を除いた物）。切る段の PR と同じ枝を使えば、片方が上げるたびにもう片方の PR の中身が替わる（38：#2 が +54,946 行で壊れた）"""
    return f"cutcheck/{name}"


def sync_head(v: str) -> str:
    """追いつきの PR（tf-sync/<版> → r/<版>・bundle.py catchup）の head：r/<版> の先頭と GitHub の本線の先頭を親に持つ合わせのコミット（tf-redesign 44）"""
    return f"tf-sync/{v}"


def merge_tree(root: pathlib.Path, a: str, b: str) -> tuple[str, list[str]]:
    """a と b を合わせた木（git merge-tree）と、ぶつかった道（無ければ空）。合わせのコミットを作る側（catchup）と見る側（tf-gate ⑦）の 1 つの規則"""
    r = subprocess.run(["git", "-C", str(root), "-c", "core.quotepath=off", "merge-tree", "--write-tree", "--name-only", "--no-messages", a, b],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode not in (0, 1) or not r.stdout.strip():
        raise FlowError(f"git merge-tree {a[:12]} {b[:12]}：{r.stderr.strip()[:300]}")
    tree, *clash = r.stdout.splitlines()
    return tree, [f for f in clash if f] if r.returncode else []


def head_name(head, ref: str) -> str | None:
    """枝 ref が head（cut_head か check_head）の形なら名前（版か係の枝）、違えば None。名前は字を確かめる（任意の字を命令に混ぜない）"""
    pre = head("")
    name = ref[len(pre):] if ref.startswith(pre) else ""
    return name if re.fullmatch(r"[A-Za-z0-9._-]+", name) and ".." not in name else None


def advance_ref(root: pathlib.Path, ref: str, new: str, old: str | None = None) -> None:
    """枝 ref を new へ（old から早送りだけ。old が無ければ作る）"""
    if old and not is_ancestor(root, old, new):
        raise FlowError(f"{ref} を早送りで進められない（{new[:8]} が今の先頭 {old[:8]} を含まない）")
    r = subprocess.run(["git", "-C", str(root), "update-ref", f"refs/heads/{ref}", new, *([old] if old else [])], capture_output=True, text=True)
    if r.returncode != 0:
        raise FlowError(f"{ref} を進められない：{r.stderr.strip()[:300]}")


class Clash(FlowError):
    """機械で解けないぶつかり（作った人が束の枝で直す）"""
    def __init__(self, msg: str, files: list[str] | None = None):
        super().__init__(msg)
        self.files = files or []


def run_regen(c, wt: pathlib.Path) -> str | None:
    """生成物の作り直し（設定 catch_up.regen）を wt で流す 1 つの所。落ちたらその訳"""
    v = (c.cfg.get("catch_up") or {}).get("regen")
    for cmd in ([v] if isinstance(v, str) else list(v or [])):
        r = subprocess.run(["bash", "-c", str(cmd)], cwd=wt, env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1"},
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
        if r.returncode != 0:
            return f"作り直しの命令（catch_up.regen：{cmd}）が落ちた：{(r.stdout + r.stderr).strip()[-300:]}"
    return None


def merge_onto(c, tip: str, onto: str, msg: str) -> str:
    """tip に onto を合わせたコミット（親は tip と onto）。機械で解けるのは生成物（changes_ignore：相手の版に作り直し）・足すだけの台帳（catch_up.union：両方の行）・段の設計図（cut.shared）だけ。ほかのぶつかりは Clash（作った人が束の枝で直す）。onto をもう含むなら tip のまま"""
    import shared  # noqa: PLC0415
    if is_ancestor(c.root, onto, tip):
        return tip
    wt = c.root / ".ticket-flow" / "wt" / f"m-{tip[:12]}"
    remove_worktree(c.root, wt, force=True)
    git(c.root, "worktree", "add", "-q", "--detach", str(wt), tip)
    try:
        run = lambda *a: subprocess.run(["git", "-C", str(wt), "-c", "rerere.enabled=false", *a], capture_output=True, text=True)  # noqa: E731
        run("merge", "--no-ff", "--no-commit", onto)
        base = run("merge-base", "HEAD", onto).stdout.strip()
        union = (c.cfg.get("catch_up") or {}).get("union") or []
        bad = []
        for f in [x for x in run("diff", "--name-only", "--diff-filter=U").stdout.splitlines() if x.strip()]:
            b, o, t = shared.show(wt, base, f), shared.show(wt, "HEAD", f), shared.show(wt, onto, f)
            if any(path_hits(f, g) for g in c.cfg.get("changes_ignore") or []):
                body = t
            elif any(path_hits(f, g) for g in union) and o is not None and t is not None:
                seen = set(t.splitlines())
                body = t + (b"" if t.endswith(b"\n") or not t else b"\n") + b"".join(ln + b"\n" for ln in o.splitlines() if ln not in seen)
            elif shared.is_shared(c, f) and (got := shared.merge_path(c, f, b, o, t))[1] != "clash":
                body = got[0]
            else:
                bad.append(f)
                continue
            if body is None:
                (wt / f).unlink(missing_ok=True)
            else:
                (wt / f).write_bytes(body)
            run("add", "--", f)
        if bad:
            raise Clash(f"合わせると同じ所がぶつかる：{', '.join(bad[:8])}", bad)
        why = run_regen(c, wt)
        if why:
            raise Clash(why)
        run("add", "-A")
        r = run("commit", "-q", "-m", msg)
        if r.returncode != 0:
            raise Clash(f"合わせのコミットができない：{(r.stdout + r.stderr).strip()[:300]}")
        return git(wt, "rev-parse", "HEAD")
    finally:
        remove_worktree(c.root, wt, force=True)


def fast_forward(c, sha: str) -> str:
    """手元の本線を sha（GitHub が合わせた本線）へ早送り。主の作業場所に足すだけの台帳（catch_up.union）の変更だけがあれば控えて戻す"""
    if git(c.root, "rev-parse", "--abbrev-ref", "HEAD") != c.mainline:
        raise FlowError(f"主の作業場所が本線（{c.mainline}）にいない")
    union = (c.cfg.get("catch_up") or {}).get("union") or []
    dirty = sorted({ln for ln in (git(c.root, "diff", "--name-only") + "\n" + git(c.root, "diff", "--name-only", "--cached")).splitlines() if ln.strip()})
    if not all(any(path_hits(f, g) for g in union) for f in dirty):
        raise FlowError("主の作業場所にコミットしていない変更がある。片付けてから")
    held = {f: (c.root / f).read_text(encoding="utf-8") for f in dirty}
    for f in held:
        (c.root / f).write_text(git(c.root, "show", f"HEAD:{f}") + "\n", encoding="utf-8")
    r = subprocess.run(["git", "-C", str(c.root), "merge", "--ff-only", "-q", sha], capture_output=True, text=True)
    for f, text in held.items():
        now_ = (c.root / f).read_text(encoding="utf-8") if (c.root / f).exists() else ""
        extra = [ln for ln in text.splitlines() if ln and ln not in set(now_.splitlines())]
        (c.root / f).write_text(now_ + ("" if now_.endswith("\n") or not now_ else "\n") + "".join(ln + "\n" for ln in extra), encoding="utf-8")
    if r.returncode != 0:
        raise FlowError(f"本線を早送りできない：{r.stderr.strip()[:300]}")
    return git(c.root, "rev-parse", "HEAD")
