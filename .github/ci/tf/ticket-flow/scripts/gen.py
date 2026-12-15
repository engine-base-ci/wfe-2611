#!/usr/bin/env python3
"""手元で流す重い物の 1 つの入口（R-250 のフックが通すのはこの台本だけ）：生成器（R-301）と前の回の赤の流し直し（R-319）を、設定の一覧の命令だけ・借りた部品と使い捨ての DB の箱（設定 box）で流す。

  gen.py run <版> <束|cut> [--only <名前>,…]   使い捨ての作業場所で一覧の生成器だけを流し、出力だけを積む（PM か作る人）
  gen.py check [--junit <道>] [--only …]       CI の台で：流し直して、出力が木と同じかを JUnit の行 tf-regen-<名前> に出す
  gen.py rerun <束>                            作る人：前の回の赤の試験を直した束の作業場所で設定 rerun の命令で流して記録する（tf-regen-<名前> の行は生成器の確かめ・redpaper.rerun）

設定 generators（持ち主の物）：list: [{name, cmd, outputs: [<glob>], needs: [deps, db], sources: [<生成器の台本の道>]}]。使わないなら "none: <訳>"
run の形：
  - 積む先（束は b/<束>・cut は切る段の PR の枝）の先頭で、使い捨ての作業場所（.ticket-flow/wt/gen-*）を作る。部品は錠の印ごとの置き場
    （.ticket-flow/gen-deps/<印>・install を 1 回）から借り（リンク）、DB は使い捨ての箱（{name} は毎回新しい・終われば stop）で流す。
    プロジェクトの手元の DB・主の作業場所・作る人の作業場所の書きかけには触らない
  - 出力（outputs の外を書いたら赤）のうち .github の外は 1 つのコミット（trailer TF-Gen）にして積む：束は作る人の作業場所に ff で、
    cut は GitHub の枝に（前の先頭を確かめて）上げる。.github の下は本線の直しの PR（tf-fix/gen-<印> → 本線）にそのまま上げる（人が写さない）。
    置き場のルールか資格で上げられなければ、その文と、上げられる人が流す命令（コミットは手元に在る）を赤の文で出す
束の PR が出力（持ち主の物も）を変えたら、tf-gate は行 tf-regen-<名前> の pass を求める（CI が gen.py check を流す・references/ci-contract.md）。
切る段の PR も出力（持ち主の付かない物も）を積め、そのときだけ CI を流して同じ行を求める（R-320）。
"""
from __future__ import annotations

import argparse
import contextlib
import fcntl
import glob
import hashlib
import os
import pathlib
import re
import subprocess
import sys
import time
import uuid
import xml.etree.ElementTree as ET

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）
from common import Ctx, FlowError, cut_head, git, path_hits, remove_worktree  # noqa: E402

NAME = re.compile(r"^[a-z0-9][a-z0-9-]{0,40}$")
GITHUB = ".github/"


def config(cfg: dict, strict: bool = True) -> dict | None:
    """設定 generators の中身（使わない none は None・strict でなければ無いも None）。形が違えば赤"""
    v = cfg.get("generators")
    if v is None and not strict:
        return None
    if isinstance(v, str) and v.strip().lower().startswith("none:") and len(v.split(":", 1)[1].strip()) >= 4:
        return None
    if not isinstance(v, dict) or not isinstance(v.get("list"), list) or not v["list"]:
        raise FlowError("設定 generators（生成器の一覧 list）が無いか形が違う。使わないなら generators: \"none: <訳>\"（R-301）")
    return v


def problems(cfg: dict, root: pathlib.Path, tests: list[str] | None = None) -> list[str]:
    """setup.py check の照らし：形・名前・要る物・道（出力が試験とチケットに当たらない・生成器の台本が木に在る）"""
    try:
        v = config(cfg)
    except FlowError as e:
        return [str(e)]
    if v is None:
        return []
    out, seen = [], set()
    tdir = ((cfg.get("tickets") or {}).get("dir") or "").strip("/")
    for i, g in enumerate(v["list"]):
        n = str((g or {}).get("name") or "")
        where = f"generators.list の {i + 1} 本目（{n or '名前なし'}）"
        if not NAME.match(n) or n in seen:
            out.append(f"{where}：名前は英小文字・数字・- で、重ならない物")
        seen.add(n)
        if not str(g.get("cmd") or "").strip():
            out.append(f"{where}：cmd（流す命令）が無い")
        outs = g.get("outputs")
        if not isinstance(outs, list) or not outs or not all(isinstance(x, str) and x.strip() for x in outs):
            out.append(f"{where}：outputs（書く物の glob の一覧）が無い（出力の外を書いたら赤にする元）")
            outs = []
        import tf_gate  # noqa: PLC0415
        bad = [x for x in outs if (tests and tf_gate.hits(tests, x)) or (tdir and path_hits(x, tdir + "/")) or x.rstrip("/") in ("", "*", "**")]
        if bad:
            out.append(f"{where}：outputs {', '.join(bad)} が試験・チケットに当たるか広すぎる（束が試験を変えられる穴になる）")
        out += need_problems(cfg, where, g.get("needs") or [])
        out += [f"{where}：sources の道 {s} が無い" for s in g.get("sources") or [] if not re.search(r"[*?\[]", s) and not (root / s).exists()]
    names = sorted(seen)
    out += [f"生成器の名前 {a} が {b} の頭と重なる（CI の行 tf-regen-{a} が tf-regen-{b} にも当たる）。名前を替える"
            for a in names for b in names if a != b and b.startswith(a) and b[len(a):][:1] in "-_"]
    return out


def sources(cfg: dict) -> list[str]:
    """本線の直しの PR が .github と一緒に変えてよい生成器の台本の道（tf_gate.generators・gate.json）"""
    v = config(cfg, strict=False)
    return [] if v is None else list(dict.fromkeys(s for g in v["list"] for s in g.get("sources") or []))


def outputs(cfg: dict) -> dict[str, list[str]]:
    """名前 → .github の外の出力（gate.json の gen_outputs：束の PR が変えてよく、tf-regen-<名前> の pass を求める）"""
    v = config(cfg, strict=False)
    return {} if v is None else {g["name"]: [x for x in g.get("outputs") or [] if not x.startswith(GITHUB)] for g in v["list"]}


def pick(v: dict, only: str) -> list[dict]:
    want = [x for x in (only or "").split(",") if x]
    gens = [g for g in v["list"] if not want or g["name"] in want]
    if miss := sorted(set(want) - {g["name"] for g in v["list"]}):
        raise FlowError(f"生成器 {', '.join(miss)} は一覧（generators.list）に無い。流せるのは一覧の物だけ（R-301）")
    return gens


NEEDS, DB_KEYS = ("deps", "db"), ("start", "port", "ready", "stop")
box_of = lambda cfg: v if isinstance(v := cfg.get("box"), dict) else {}  # noqa: E731  設定 box（部品 deps・使い捨ての DB db・生成器と流し直しが共に使う 1 つの欄）


def need_problems(cfg: dict, where: str, need) -> list[str]:
    """needs（deps・db）の形と、box にその欄があるか。無ければ「欄を書く」赤（黙って通さない・手元の DB は使わない）"""
    if not isinstance(need, list) or any(x not in NEEDS for x in need):
        return [f"{where}：needs は {', '.join(NEEDS)} の一覧"]
    b = box_of(cfg)
    return [f"{where}：needs に {n} があるのに設定 box.{n} の {'・'.join(ks)} がそろっていない。ticket-flow.yaml に使い捨ての箱 box.{n} を書く（手元の DB は使わない）"
            for n, ks in (("deps", ["install"]), ("db", DB_KEYS)) if n in need and any(not (b.get(n) or {}).get(k) for k in ks)]


def sh(cmd: str, cwd: pathlib.Path, env: dict, what: str) -> str:
    r = subprocess.run(cmd, shell=True, cwd=cwd, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise FlowError(f"{what}（{cmd[:120]}）が落ちた（終わり {r.returncode}）：{(r.stdout + r.stderr).strip()[-800:]}")
    return r.stdout


@contextlib.contextmanager
def db_box(cfg: dict, cwd: pathlib.Path, env: dict):
    """使い捨ての DB の箱（毎回新しい名前・終われば stop）。プロジェクトの手元の DB には触らない"""
    d, name = box_of(cfg)["db"], f"tfbox-{uuid.uuid4().hex[:10]}"
    fill = lambda s, **k: str(s).format(name=name, **k)  # noqa: E731
    try:
        sh(fill(d["start"]), cwd, env, "DB の箱を立てる")
        port = (re.findall(r":(\d+)\s*$", sh(fill(d["port"]), cwd, env, "DB の箱の口を読む"), re.M) or [""])[0]
        if not port:
            raise FlowError("DB の箱の口（box.db.port の出力の末の :<番号>）が読めない")
        for _ in range(90):
            if subprocess.run(fill(d["ready"]), shell=True, cwd=cwd, env=env, capture_output=True).returncode == 0:
                break
            time.sleep(1)
        else:
            raise FlowError("DB の箱が 90 秒で立たない（box.db.ready）")
        out = {**env, **{k: fill(x, port=port) for k, x in (d.get("env") or {}).items()}}
        for s in d.get("setup") or []:
            sh(str(s), cwd, out, "DB の箱の準備")
        yield out
    finally:
        subprocess.run(fill(d["stop"]), shell=True, cwd=cwd, env=env, capture_output=True)


def deps_dir(root: pathlib.Path, cfg: dict, sha: str) -> pathlib.Path:
    """錠のファイル（box.deps.key）の中身の印ごとの部品の置き場。無ければ sha の木で 1 回 install（同時に流しても 1 回）"""
    d = box_of(cfg)["deps"]
    h = hashlib.sha256()
    for k in d.get("key") or []:
        h.update(k.encode() + b"\0" + subprocess.run(["git", "-C", str(root), "show", f"{sha}:{k}"], capture_output=True).stdout)
    h.update(str(d["install"]).encode())
    p = root / ".ticket-flow" / "gen-deps" / h.hexdigest()[:12]
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p.parent / f"{p.name}.lock", "a") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        if not (p / ".tf-installed").is_file():
            if p.exists():
                remove_worktree(root, p, force=True)
            git(root, "worktree", "add", "-q", "--detach", str(p), sha)
            sh(str(d["install"]), p, dict(os.environ), "部品を入れる（box.deps.install）")
            (p / ".tf-installed").write_text(sha + "\n", encoding="utf-8")
    return p


def borrow(src: pathlib.Path, wt: pathlib.Path, links: list[str]) -> set[str]:
    """部品の置き場の links（glob）を作業場所にリンクで借りる（在る物は置き換えない）。作ったリンクの道"""
    made = set()
    for pat in links:
        for m in sorted(glob.glob(pat, root_dir=src)):
            dst = wt / m
            if dst.parent.is_dir() and not dst.exists() and not dst.is_symlink():
                dst.symlink_to(src / m)
                made.add(m)
    return made


@contextlib.contextmanager
def lend(root: pathlib.Path, cfg: dict, wt: pathlib.Path, sha: str, needs: set[str], borrow_deps: bool = True):
    """作業場所 wt に要る物を貸す：deps は錠の印ごとの置き場からリンクで借り（終われば外す）、db は使い捨ての箱。(env, 作ったリンク)"""
    if probs := need_problems(cfg, "要る物", sorted(needs)):
        raise FlowError("；".join(probs))
    made = borrow(deps_dir(root, cfg, sha), wt, list(box_of(cfg)["deps"].get("links") or [])) if borrow_deps and "deps" in needs else set()
    try:
        with db_box(cfg, wt, dict(os.environ)) if "db" in needs else contextlib.nullcontext(dict(os.environ)) as env:
            yield env, made
    finally:
        for m in made:
            (wt / m).unlink(missing_ok=True)


def changed(wt: pathlib.Path, skip: set[str]) -> list[str]:
    out = subprocess.run(["git", "-C", str(wt), "status", "--porcelain", "-z", "--untracked-files=all", "--no-renames"],
                         capture_output=True, text=True, check=True).stdout          # 頭の空白を削らない（git() は削る）
    return sorted({e[3:] for e in out.split("\0") if len(e) > 3} - skip)


def generate(c: Ctx, v: dict, gens: list[dict], wt: pathlib.Path, sha: str, borrow_deps: bool) -> list[str]:
    """作業場所 wt で生成器を流し、変わったファイル（作ったリンクを除く）。outputs の外を書いたら赤。要る物は設定 box（lend）"""
    with lend(c.root, c.cfg, wt, sha, {n for g in gens for n in g.get("needs") or []}, borrow_deps) as (env, made):
        for g in gens:
            sh(str(g["cmd"]), wt, env, f"生成器 {g['name']}")
    files = changed(wt, made)
    stray = [f for f in files if not any(path_hits(f, o) for g in gens for o in g["outputs"])]
    if stray:
        raise FlowError(f"生成器が outputs の外を書いた（{', '.join(stray[:8])}{' ほか' if len(stray) > 8 else ''}）。" "generators.list[].outputs に足す（持ち主の承認）か、生成器を直す。積まない")
    return files


def drift(c: Ctx, v: dict, gens: list[dict], wt: pathlib.Path, sha: str, borrow_deps: bool) -> tuple[dict[str, list[str]], str]:
    """生成器を流し直した (名前 → 木と違う出力, 流れない訳)。CI の gen.py check と作る人の gen.py rerun が同じこの 1 つで決める（R-329）"""
    try:
        files, err = generate(c, v, gens, wt, sha, borrow_deps), ""
    except FlowError as e:
        files, err = [], str(e)
    return {g["name"]: [f for f in files if any(path_hits(f, o) for o in g["outputs"])] for g in gens}, err


@contextlib.contextmanager
def scratch(c: Ctx, sha: str):
    """sha の木の使い捨ての作業場所（終われば消す）"""
    wt = c.root / ".ticket-flow" / "wt" / f"gen-{uuid.uuid4().hex[:8]}"
    git(c.root, "worktree", "add", "-q", "--detach", str(wt), sha)
    try:
        yield wt
    finally:
        remove_worktree(c.root, wt, force=True)


def fix_pr(c: Ctx, wt: pathlib.Path, files: list[str], why: str) -> str:
    """.github の下の出力を、本線の先頭に重ねた 1 つのコミットにして本線の直しの PR に上げる（人が写さない）"""
    import bundle  # noqa: PLC0415
    import tempfile  # noqa: PLC0415
    rm, main = c.cfg["remote"], bundle.remote_main(c)
    git(c.root, "fetch", "-q", rm, f"+refs/heads/{main}:refs/remotes/{rm}/{main}")
    base = git(c.root, "rev-parse", f"refs/remotes/{rm}/{main}")
    with tempfile.TemporaryDirectory() as d:
        env = {**os.environ, "GIT_INDEX_FILE": str(pathlib.Path(d) / "index")}
        run = lambda *x: subprocess.run(["git", "-C", str(c.root), *x], env=env, capture_output=True, text=True, check=True).stdout.strip()  # noqa: E731
        run("read-tree", base)
        for f in files:
            p = wt / f
            if not p.exists():
                run("update-index", "--force-remove", "--", f)
                continue
            blob = run("hash-object", "-w", "--", str(p))
            run("update-index", "--add", "--cacheinfo", f"{'100755' if os.access(p, os.X_OK) else '100644'},{blob},{f}")
        tree = run("write-tree")
        if tree == run("rev-parse", f"{base}^{{tree}}"):
            return "本線の .github は生成器の出力と同じ（直しの PR は要らない）"
        head = f"tf-fix/gen-{tree[:10]}"
        new = run("commit-tree", tree, "-p", base, "-m", f"chore: 生成器の .github の出力を本線へ（gen.py・{why}）")
    git(c.root, "update-ref", f"refs/heads/{head}", new)
    try:
        pr = bundle.open_pr(c, head, main, f"{why.split()[0]} chore: 生成器の .github の出力を本線へ（{why}）", auto=False, tr={})   # 件名の頭は束か版の印（R-332）
    except FlowError as e:
        raise FlowError(f"生成器の .github の出力（{', '.join(files[:5])}）を本線の直しの PR に上げられない（置き場のルールか資格・{str(e)[:300]}）。"
                        f"コミット {new[:12]} は手元の枝 {head} に在る。.github/workflows を上げられる資格の人が "
                        f"git push {rm} {head} と gh pr create --base {main} --head {head} を流す（中身は写さない）") from e
    return f"本線の直しの PR：{pr['url']}（持ち主の承認で入る）"


def target(c: Ctx, v: str, where: str) -> tuple[str, str, pathlib.Path | None]:
    """(積む枝, 今の先頭, 束の作業場所)。束は作る人の作業場所が書きかけ無しで枝の先頭に居ること"""
    import bundle  # noqa: PLC0415
    if where == "cut":
        br, rm = cut_head(v), c.cfg["remote"]
        git(c.root, "fetch", "-q", rm, f"+refs/heads/{br}:refs/remotes/{rm}/{br}", check=False)
        sha = git(c.root, "rev-parse", "-q", "--verify", f"refs/remotes/{rm}/{br}", check=False) or bundle.rev(c, br)
        if not sha:
            raise FlowError(f"切る段の PR の枝 {br} が無い")
        return br, sha, None
    if not where.startswith(v + "-"):
        raise FlowError(f"積む先 {where} は版 {v} の束（{v}-<番>）でも cut でもない")
    br, wt = f"b/{where}", bundle.wt_of(c, where)
    sha = bundle.rev(c, br)
    if not sha or not wt.is_dir():
        raise FlowError(f"束 {where} は始まっていない（bundle.py start {where} --by <名前>）")
    if git(wt, "status", "--porcelain") or git(wt, "rev-parse", "HEAD") != sha:
        raise FlowError(f"束 {where} の作業場所 {wt} に書きかけがあるか先頭が {br} でない。コミットしてから流す（書きかけを混ぜない）")
    return br, sha, wt


def cmd_run(c: Ctx, a) -> int:
    v = config(c.cfg)
    if v is None:
        raise FlowError("設定 generators が none（生成器を使わないプロジェクト）")
    gens = pick(v, a.only)
    br, sha, home = target(c, a.version, a.target)
    names = ",".join(g["name"] for g in gens)
    with scratch(c, sha) as wt:
        files = generate(c, v, gens, wt, sha, True)
        gh_files = [f for f in files if f.startswith(GITHUB)]
        mine = [f for f in files if f not in gh_files]
        if gh_files:
            print(fix_pr(c, wt, gh_files, f"{a.target if a.target != 'cut' else a.version} {sha[:8]}"), flush=True)
        if not mine:
            print(f"生成物の差なし（{br} {sha[:8]}・{names}）")
            return 0
        git(wt, "add", "-A", "--", *mine)
        tree = git(wt, "write-tree")
        who = a.target if a.target != "cut" else a.version
        new = git(wt, "commit-tree", tree, "-p", sha, "-m", f"{who} chore: 生成物を作る（gen.py：{names}）", "-m", f"TF-Gen: {names}")
    if home is not None:
        git(home, "merge", "-q", "--ff-only", new)            # 作る人の作業場所を ff で進める（共有の枝を別の場所で書かない）
    else:
        import ci as ci_mod  # noqa: PLC0415
        ci_mod.secret_scan(c, new, br)
        git(c.root, "push", "-q", f"--force-with-lease=refs/heads/{br}:{sha}", c.cfg["remote"], f"{new}:refs/heads/{br}")
        local = git(c.root, "rev-parse", "-q", "--verify", f"refs/heads/{br}", check=False)
        if local == sha and br not in git(c.root, "worktree", "list", "--porcelain"):
            git(c.root, "update-ref", f"refs/heads/{br}", new, sha)
    print(f"生成物を {br} に積んだ（{new[:8]}・{len(mine)} 本・{names}）")
    return 0


def cmd_check(root: pathlib.Path, cfg: dict, a) -> int:
    """CI の台：一覧の生成器を今の木で流し直し、出力が木と同じかを行 tf-regen-<名前> にする（部品は CI が入れた物・DB は箱）"""
    v = config(cfg)
    gens = pick(v, a.only) if v else []
    c = type("C", (), {"root": root, "cfg": cfg})()
    diff, err = drift(c, v, gens, root, "", False) if gens else ({}, "")
    files = sorted({f for x in diff.values() for f in x})
    suite = ET.Element("testsuite", name="tf-regen", tests=str(len(gens)))
    bad = 0
    for g in gens:
        mine = diff[g["name"]]
        tc = ET.SubElement(suite, "testcase", classname="tf-regen", name=f"tf-regen-{g['name']}")
        if err or mine:
            bad += 1
            ET.SubElement(tc, "failure", message="生成器の出力が木と違う" if mine else "生成器が流れない").text = err or "\n".join(mine)
    if a.junit:
        pathlib.Path(a.junit).parent.mkdir(parents=True, exist_ok=True)
        ET.ElementTree(suite).write(a.junit, encoding="utf-8", xml_declaration=True)
    for x in ([err] if err else []) + files:
        print(f"赤 — {x}")
    print(f"生成器 {len(gens)} 本：" + ("全部の出力が木と同じ" if not bad else f"{bad} 本が違う"))
    return 1 if bad else 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("version")
    r.add_argument("target", help="束（<版>-<番>）か cut")
    r.add_argument("--only", default="")
    k = sub.add_parser("check")
    k.add_argument("--junit", default="")
    k.add_argument("--only", default="")
    k.add_argument("--root", default=".")
    rr = sub.add_parser("rerun")
    rr.add_argument("bundle")
    a = ap.parse_args()
    try:
        if a.cmd == "check":
            import yaml  # noqa: PLC0415
            root = pathlib.Path(a.root).resolve()
            return cmd_check(root, yaml.safe_load((root / "ticket-flow.yaml").read_text(encoding="utf-8")) or {}, a)
        if a.cmd == "rerun":
            import redpaper  # noqa: PLC0415
            return redpaper.rerun(Ctx("."), a.bundle)
        return cmd_run(Ctx("."), a)
    except FlowError as e:
        print(f"止めた — {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
