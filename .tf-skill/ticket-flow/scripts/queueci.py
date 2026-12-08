"""段の列（merge.py --queue）を CI の台で回す（設定 stage.queue_on: ci・2026-12-05 代表 answer=20f21e2b6951「GitHub でやるって話だったよね。
なんでいちいち PC でやるわけ」・R-251）。手元は出すと読むだけ。重い物（生成物の作り直し・写しの検査・型の検査・葉ごとの合わせ）は台の上だけで流れる。

  出す（send）    手元の merge.py --queue：本線の版に、列が読み書きする手元の物の写し（.tf-files：状態・解き方・控え・人が通す確認の表。手元の根の道は {root} に置き換え）・スキルの写し（.tf-skill）・
                  設定 cut.ci_root_files（.tf-root）・設定 stage.queue_workflow の workflow を載せた枝 qq/<8 桁> を作り、列が読む枝（本線・
                  済んでいない葉の枝・c/・i/・直した木）と一緒に置き場へ上げる。送った状態は手元の .ticket-flow/queue-ci.json に残す
  台（prep・pack）  queueci.py prep：写しを .ticket-flow に戻し（{root} は台の根）、上げた枝をローカルの枝にし、本線を出し、済んでいない葉の
                  作業場所を同じ道で作る。そのまま merge.py --queue を流す（台の中＝GITHUB_ACTIONS では今の列そのもの）。
                  queueci.py pack <dir>：流した後の状態・動いた枝を <dir>/result.json に置き、動いた枝を qr/<8 桁>/<枝> で上げる
                  workflow を変える版は台の資格では上げられない（GitHub が断る）：束（bundle）にして result.json で渡す（hand・秘密は足さない）
  読む（read）    次の手元の merge.py --queue：artifact queue-<8 桁> を読み、送った状態を元に 3 方向で合わせる（台だけが変えた所は台の値・
                  手元だけが変えた所は手元の値・両方が違う値に変えたら当てずに出し直す）。枝は手元で動いていなければ台の版に進める
                  （本線は早送りして上げる）。台が渡した workflow を変える木は人の資格で dk/<8 桁> に上げ、次の台の回はその枝で流す。台の回は 1 本ずつ：結果が来るまで次は出さない（stage.queue_wait_min 分で来なければ出し直す）
"""
from __future__ import annotations

import json
import os
import pathlib
import subprocess
import re
import sys
import time

from common import Ctx, FlowError, git, now

SENT = "queue-ci.json"                                # 手元だけ（送った記録）
LEAVES = "queue-ci-leaves.json"                       # 手元だけ（葉だけの回の送った記録・回ごと・R-264）
KINDS = {"state.json": "json", "resolutions.json": "json",                       # 3 方向で合わせる
         "clashes.jsonl": "add", "entries.jsonl": "add", "pm-call.jsonl": "add",   # 足すだけ（台で足した行を手元に足す）
         "local.yaml": "read", "drift.md": "read", "answers.jsonl": "read"}        # 台で読むだけ
ROOT = "{root}"
RECORD = re.compile(r"^[a-z][a-z0-9-]*-[0-9a-f]{40}\.json$")   # CI の記録の名前（<回>-<木>.json）
RECORD_DAYS = 3                                   # 行き来に載せる記録は最近の物だけ（古い木は流し直されない）
_GONE = object()


def on(c: Ctx) -> bool:
    return (c.cfg.get("stage") or {}).get("queue_on") == "ci" and not os.environ.get("GITHUB_ACTIONS")


def _sd(c: Ctx) -> pathlib.Path:
    return c.state_path.parent


def _text(p: pathlib.Path) -> str:
    return p.read_text(encoding="utf-8") if p.is_file() else ""


def _files(c: Ctx) -> dict[str, str]:
    """列が読み書きする手元の物（根からの道 → 種類）。人が通す確認の表は丸ごと（whole：片方だけが変えたらその版）"""
    import human  # noqa: PLC0415
    sd = _sd(c).relative_to(c.root).as_posix()
    out = {f"{sd}/{n}": k for n, k in KINDS.items()}
    td = human.table_dir(c)
    if td.is_dir():
        out.update({p.relative_to(c.root).as_posix(): "whole" for p in sorted(td.glob("*.md"))})
    for g in (c.cfg.get("stage") or {}).get("queue_carry") or []:   # 設定の命令が使う、版に入れていない手元の道具（台で読むだけ）
        out.update({p.relative_to(c.root).as_posix(): "read" for p in sorted(c.root.glob(str(g))) if p.is_file() and "__pycache__" not in p.parts})
    ci = c.root / ".ticket-flow" / "ci"               # 段の CI・葉の CI の記録（<回>-<木>.json・stageq）：台との行き来に載せないと、台は毎回
    if ci.is_dir():                                   # 記録が無いと見て同じ木の全部の CI を流し直す（2026-12-07 PM14：同じ 187e330 で 3 回流れた）
        since = time.time() - RECORD_DAYS * 86400
        out.update({p.relative_to(c.root).as_posix(): "whole" for p in sorted(ci.glob("*.json"))
                    if RECORD.match(p.name) and p.stat().st_mtime >= since})
    fix = c.root / ".ticket-flow" / "ci-fix"          # 段の CI の赤の直しの割り当てとログ（cifix.write）：台で書いた物を手元の PM に返す
    if fix.is_dir():
        since = time.time() - RECORD_DAYS * 86400
        out.update({p.relative_to(c.root).as_posix(): "whole" for p in sorted(fix.glob("*/*")) if p.is_file() and p.stat().st_mtime >= since})
    return out


def _snap(c: Ctx, kinds=("json", "add", "whole"), root: str | None = None) -> dict[str, str]:
    """今の手元の物の中身（root を渡せば道を {root} に置き換える）"""
    out = {}
    for f, k in _files(c).items():
        if k in kinds and (c.root / f).is_file():
            t = _text(c.root / f)
            out[f] = t.replace(root, ROOT) if root else t
    return out


def merge3(base, mine, theirs, path: str = ""):
    """(合わせた値, ぶつかった道)。台だけが変えた所は台・手元だけが変えた所は手元。並びは元が両方の頭なら足した分を手元の後に足す"""
    if theirs == base or mine == theirs:
        return mine, []
    if mine == base:
        return theirs, []
    if isinstance(base, dict) and isinstance(mine, dict) and isinstance(theirs, dict):
        out, bad = {}, []
        for k in dict.fromkeys([*mine, *theirs, *base]):
            v, b = merge3(base.get(k, _GONE), mine.get(k, _GONE), theirs.get(k, _GONE), f"{path}/{k}")
            bad += b
            if v is not _GONE:
                out[k] = v
        return out, bad
    if isinstance(base, list) and isinstance(mine, list) and isinstance(theirs, list) and mine[:len(base)] == base == theirs[:len(base)]:
        return mine + theirs[len(base):], []
    return mine, [path or "/"]


def _refs(c: Ctx, st: dict) -> dict[str, str]:
    """列が読む枝：本線・済んでいない葉の枝・切る段の枝 c/・段の枝 i/"""
    names = {c.mainline, *(y["branch"] for y in st["tickets"].values() if y.get("branch") and y.get("stage") != "done")}
    names |= set(git(c.root, "for-each-ref", "--format=%(refname:short)", "refs/heads/c/", "refs/heads/i/").split())
    out = {}
    for n in sorted(names):
        sha = git(c.root, "rev-parse", "-q", "--verify", f"refs/heads/{n}", check=False)
        if sha:
            out[n] = sha
    return out


def _keep(st: dict) -> list[str]:
    """枝に無いが列が読むコミット（段の側で直した木）"""
    shas = [((y.get("fixing") or {}).get("done") or {}).get("sha") for y in st["tickets"].values()]
    shas += [(v.get("done") or {}).get("sha") for v in (st.get("stage_fix") or {}).values()]
    return sorted({s for s in shas if s})


def _place(c: Ctx) -> dict:
    """台の列の置き場：ci.targets の容量の一番大きい物（台の鍵はその置き場にしか届かないので、列が出す葉の CI・段の CI もそこで流れる・
    2026-12-05 PM12：同時 20 の置き場で葉の CI 22 本が 364 組待ちになった）"""
    import cutstage  # noqa: PLC0415
    return cutstage.ci_place(c)


def _start(c: Ctx) -> dict:
    return json.loads(_text(_sd(c) / "queue-ci-start.json") or "{}")


def _bundle(c: Ctx, refs: dict[str, str]) -> str:
    """台の中：refs（{名前: 版}）を束にして文字で返す（手元が持つ送った本線の版より後だけ）"""
    import base64  # noqa: PLC0415
    import tempfile  # noqa: PLC0415
    for n, s in refs.items():
        git(c.root, "update-ref", n, s)
    base = (_start(c).get("refs") or {}).get(c.mainline) or c.mainline
    with tempfile.TemporaryDirectory() as d:
        git(c.root, "bundle", "create", f"{d}/b", *refs, f"^{base}")
        return base64.b64encode(pathlib.Path(f"{d}/b").read_bytes()).decode()


def _unbundle(c: Ctx, text: str, spec: str) -> None:
    import base64  # noqa: PLC0415
    import tempfile  # noqa: PLC0415
    with tempfile.TemporaryDirectory() as d:
        pathlib.Path(f"{d}/b").write_bytes(base64.b64decode(text))
        git(c.root, "fetch", "-q", f"{d}/b", spec)


def hand(c: Ctx, key: str, sha: str) -> None:
    """台の中：workflow（.github/workflows）を変える木は台の資格（github.token）では上げられない（GitHub が断る）。秘密（PAT）は足さず、
    結果で手元へ渡して手元の merge.py --queue が人の資格で dk/<8 桁> に上げる。次の台の回は同じ木を使う（handed・2026-12-07 PM14 の 13）"""
    with c.locked() as st:
        st.setdefault("hand", {})[key] = {"sha": sha, "ref": ""}


def handed(c: Ctx, key: str) -> str | None:
    """前の回で手元に渡した木（台に在るときだけ。無ければ作り直す）"""
    h = (c.load().get("hand") or {}).get(key)
    return h["sha"] if h and git(c.root, "rev-parse", "-q", "--verify", f"{h['sha']}^{{commit}}", check=False) else None


def hand_ref(c: Ctx, sha: str) -> str:
    """CI に出す木が手元に渡した物なら、手元が上げた枝（まだなら止める：台から上げると断られる）"""
    h = next((h for h in (c.load().get("hand") or {}).values() if h["sha"] == sha), None)
    if h and not h["ref"]:
        raise FlowError(f"木 {sha[:10]} は workflow を変える：台の資格では上げられないので、手元の merge.py --queue が上げる。上がった次の回で流す")
    return h["ref"] if h else ""


def send(c: Ctx, leaf: str = "") -> str:
    """台へ出す。上げた枝の名前"""
    import cutstage  # noqa: PLC0415
    wf = (c.cfg.get("stage") or {}).get("queue_workflow")
    src = c.root / str(wf or "")
    if not wf or not src.is_file():
        raise FlowError(f"stage.queue_on: ci には stage.queue_workflow（台で列を回す workflow のファイル）が要る：{wf or '無し'}")
    st = c.load()
    root = str(c.root)
    put = dict(cutstage.skill_files(c))
    snap = _snap(c, ("json", "add", "whole", "read"))   # 台へ運ぶ物と当てるときの元は同じ 1 枚（上げる間に手元で変えた所を、当てるときに台の古い値で消した・PM14 の 21）
    for f, t in snap.items():
        put[f".tf-files/{f}"] = t.replace(root, ROOT).encode()
    for f in (c.cfg.get("cut") or {}).get("ci_root_files") or []:
        if (c.root / f).is_file():
            put[f".tf-root/{f}"] = (c.root / f).read_bytes()
    put[f".github/workflows/{src.name}"] = src.read_bytes()
    if leaf:
        put[".tf-ci/leaf"] = leaf.encode()            # 葉だけの回（台の TF_LEAF）
    refs = _refs(c, st)
    sha = cutstage.carrier(c, c.mainline, put, f"台の{'葉 ' + leaf + ' だけの回' if leaf else '列の回'}（{c.mainline}）")
    name = f"{'ql' if leaf else 'qq'}/{sha[:8]}"
    t = _place(c)
    remote = t.get("remote") or c.cfg.get("remote") or "origin"
    gone = [r for r in (x.split("\t")[-1] for x in git(c.root, "ls-remote", remote, "refs/heads/i/*").splitlines()) if r[11:] not in refs]   # 手元で消した段の枝は台の置き場でも消す（残すと台が古い段の枝を取って入れ直した・PM14 の 24）
    push = [f"{sha}:refs/heads/{f'ql/{leaf}' if leaf else name}", *(f"{s}:refs/heads/{n}" for n, s in refs.items()), *(f"{k}:refs/heads/qk/{k}" for k in _keep(st)), *(f":{r}" for r in gone)]
    r = subprocess.run(["git", "-C", str(c.root), "push", "-q", "--force", remote, *push], capture_output=True, text=True,
                       env={**os.environ, "TICKET_FLOW_MERGE": "1"})
    if r.returncode != 0:
        raise FlowError(f"台の列の枝 {name} を {remote} に上げられない：{(r.stderr or r.stdout).strip()[-300:]}")
    sent = {"name": name, "at": time.time(), "refs": refs, "files": snap, **({"leaf": leaf, "ci": False} if leaf else {})}
    if leaf:
        both = _leaves(c)
        both[name] = sent
        _leaves(c, both)
    else:
        (_sd(c) / SENT).write_text(json.dumps(sent, ensure_ascii=False), encoding="utf-8")
    print(f"台の{'葉 ' + leaf + ' だけの回' if leaf else '列の回'}を出した：{name}（{t.get('repo')}・葉の枝 {len(refs)} 本）。結果は次の merge.py --queue が読む", flush=True)
    return name


def _leaves(c: Ctx, put: dict | None = None) -> dict:
    p = _sd(c) / LEAVES
    if put is not None:
        p.write_text(json.dumps(put, ensure_ascii=False), encoding="utf-8")
        return put
    return json.loads(_text(p) or "{}")


def send_leaf(c: Ctx, tid: str) -> None:
    """直しの済み（advance verify --self）：その葉だけの台の回をすぐ出す（列の回の終わりを待たない・R-264）。出せなくても進めは止めない"""
    if not on(c):
        return
    try:
        send(c, tid)
    except FlowError as e:
        print(f"注意：葉 {tid} だけの台の回を出せない（次の列の回が出す）：{e}", flush=True)


def read_leaves(c: Ctx) -> None:
    """葉だけの回の結果を当てる：直しの済みで出した回（queue-<8 桁>）と、その葉の CI の終わりで動いた回（queue-<8 桁>-ci）。
    当てたら、CI を出して待っている葉は終わりの回を待つ。ぶつかったら今の版で葉だけの回を出し直す"""
    both = _leaves(c)
    lim = float((c.cfg.get("stage") or {}).get("queue_wait_min", 45)) * 60
    for name, sent in sorted(both.items()):
        raw = _artifact(c, name + ("-ci" if sent.get("ci") else ""))
        if raw is None:
            if time.time() - sent["at"] > lim * (4 if sent.get("ci") else 1):   # 来ない：次の列の回が取る
                both.pop(name)
            continue
        res = json.loads(raw)
        print(res.get("out") or "", flush=True)
        both.pop(name)
        if not apply(c, sent, res):
            _leaves(c, both)
            send(c, sent["leaf"])
            both = _leaves(c)
            continue
        if res.get("ci_pending") and not sent.get("ci"):
            both[name] = {**sent, "ci": True, "at": time.time()}
    _leaves(c, both)


def _artifact(c: Ctx, name: str) -> bytes | None:
    import io  # noqa: PLC0415
    import zipfile  # noqa: PLC0415
    repo = _place(c)["repo"]
    gh = lambda *x: subprocess.run(["gh", "api", *x], cwd=c.root, capture_output=True)  # noqa: E731
    r = gh(f"repos/{repo}/actions/artifacts?name=queue-{name[3:]}&per_page=10")
    arts = [a for a in (json.loads(r.stdout or b"{}").get("artifacts") or [] if r.returncode == 0 else []) if not a.get("expired")]
    if not arts:
        return None
    z = gh(f"repos/{repo}/actions/artifacts/{arts[0]['id']}/zip")
    try:
        return zipfile.ZipFile(io.BytesIO(z.stdout)).read("result.json")
    except (zipfile.BadZipFile, KeyError) as e:
        raise FlowError(f"台の列の回 {name} の結果を読めない（{e}）") from e


def _running(c: Ctx, name: str) -> bool:
    """台の列の回 name（上げた枝の名前）がまだ終わっていない"""
    wf = pathlib.Path(str((c.cfg.get("stage") or {}).get("queue_workflow") or "")).name
    repo = _place(c).get("repo")
    r = subprocess.run(["gh", "run", "list", *(["-R", repo] if repo else []), "--workflow", wf, "--branch", name, "--json", "status"],
                       cwd=c.root, capture_output=True, text=True)
    return r.returncode == 0 and any(x.get("status") != "completed" for x in json.loads(r.stdout or "[]"))


def read(c: Ctx) -> tuple[str, int]:
    """("none"|"wait"|"applied"|"resend", 台の列の終わりの値)"""
    p = _sd(c) / SENT
    if not p.is_file():
        return "none", 0
    sent = json.loads(_text(p))
    raw = _artifact(c, sent["name"])
    if raw is None:
        lim = float((c.cfg.get("stage") or {}).get("queue_wait_min", 45)) * 60
        if time.time() - sent["at"] < lim or _running(c, sent["name"]):   # 台の回が動いている間は出し直さない（段の CI を待つ回は 45 分を超える・PM14 の 26）
            print(f"台の列の回 {sent['name']} の結果を待っている（{int((time.time() - sent['at']) // 60)} 分）。来るまで次は出さない", flush=True)
            return "wait", 0
        print(f"台の列の回 {sent['name']} の結果が {int(lim // 60)} 分で来なかった。出し直す", flush=True)
        return "resend", 0
    res = json.loads(raw)
    print(res.get("out") or "", flush=True)
    return ("applied" if apply(c, sent, res) else "resend"), int(res.get("rc") or 0)


def apply(c: Ctx, sent: dict, res: dict) -> bool:
    """台の結果を手元に当てる。ぶつかったら当てずに False（出し直す）"""
    root = str(c.root)
    load = lambda s: json.loads(s.replace(ROOT, root)) if s else {}  # noqa: E731
    bad, moves = [], {}
    for n, theirs in (res.get("refs") or {}).items():
        mine = git(c.root, "rev-parse", "-q", "--verify", f"refs/heads/{n}", check=False)
        if mine not in (sent["refs"].get(n, ""), theirs):
            bad.append(f"枝 {n}")
        elif mine != theirs:
            moves[n] = theirs
    sp = _sd(c).relative_to(c.root).as_posix() + "/state.json"
    was = lambda f: sent["files"].get(f)  # noqa: E731
    got = {f: t.replace(ROOT, root) for f, t in (res.get("files") or {}).items()}
    kinds = {**_files(c), **{f: "whole" for f in got if f not in _files(c)}}   # 台で新しく作った表
    with c.locked() as st:
        merged, b = merge3(load(was(sp) or ""), st, load(got.get(sp, "")))
        bad += [f"状態 {x}" for x in b]
        writes: dict[str, str] = {}
        for f, theirs in got.items():
            k, base, mine = kinds.get(f), was(f), (_text(c.root / f) if (c.root / f).is_file() else None)
            if f == sp or k == "read" or theirs == base:
                continue
            if k == "json":
                v, b = merge3(load(base or ""), load(mine or ""), load(theirs))
                bad += [f"{f} {x}" for x in b]
                writes[f] = json.dumps(v, ensure_ascii=False, indent=1)
            elif k == "add":
                if not theirs.startswith(base or ""):
                    bad.append(f"{f}（台で足すだけでなく書き換えた）")
                elif theirs[len(base or ""):]:
                    writes[f] = (mine or "") + theirs[len(base or ""):]
            elif mine in (base, theirs):
                writes[f] = theirs
            else:
                bad.append(f"{f}（台と手元の両方が変えた）")
        if bad:
            print(f"台の列の回 {sent['name']} の結果は当てない（台に出した後に手元でも変わった：{' ／ '.join(bad[:8])}）。今の版で出し直す", flush=True)
            return False
        me, remote = sent["name"][3:], _place(c).get("remote") or "origin"
        if res.get("qr_bundle"):                      # 台が workflow を変える枝を上げられなかった回：束から取る
            _unbundle(c, res["qr_bundle"], f"+refs/heads/qr/{me}/*:refs/tf-queue/{me}/*")
        elif moves or res.get("refs") is not None:
            fetched = subprocess.run(["git", "-C", str(c.root), "fetch", "-q", remote,
                                      f"+refs/heads/qr/{me}/*:refs/tf-queue/{me}/*"], capture_output=True, text=True)
            if fetched.returncode != 0:
                raise FlowError(f"台の列の回 {sent['name']} の枝を取れない：{fetched.stderr.strip()[-300:]}")
        if res.get("hand_bundle"):
            _unbundle(c, res["hand_bundle"], "+refs/tf-hand/*:refs/tf-hand/*")
        for h in (merged.get("hand") or {}).values():   # 台が渡した workflow を変える木を、人の資格で上げる（PM14 の 13）
            if not h.get("ref") and res.get("hand_bundle"):
                git(c.root, "push", "-q", "--force", remote, f"{h['sha']}:refs/heads/dk/{h['sha'][:8]}")
                h["ref"] = f"dk/{h['sha'][:8]}"
                print(f"workflow を変える木 {h['sha'][:10]} を手元から {remote} の dk/{h['sha'][:8]} に上げた（台の次の回で流す）", flush=True)
        merged = json.loads(json.dumps(merged))       # 手元の物をそのまま返した所も、st を空にする前に写す
        st.clear()
        st.update(merged)
        for f, t in writes.items():
            (c.root / f).parent.mkdir(parents=True, exist_ok=True)
            (c.root / f).write_text(t, encoding="utf-8")
    _move(c, sent, moves)
    _desks(c)
    if not sent.get("leaf"):
        (_sd(c) / SENT).unlink()
    print(f"台の列の回 {sent['name']} の結果を当てた（枝 {len(moves)} 本を進めた）", flush=True)
    return True


def _move(c: Ctx, sent: dict, moves: dict[str, str]) -> None:
    import merge as merge_mod  # noqa: PLC0415
    for n, sha in moves.items():
        if n == c.mainline:
            merge_mod.fast_forward(c, sha)
            why = merge_mod.push_mainline(c)
            if why:
                print(f"本線を上げられない：{why}", flush=True)
        else:                                         # 段の枝・切る段の枝を進めるのは列だけ（hook に列の印を見せる）
            r = subprocess.run(["git", "-C", str(c.root), "update-ref", f"refs/heads/{n}", sha, sent["refs"].get(n, "")],
                               env={**os.environ, "TICKET_FLOW_MERGE": "1"}, capture_output=True, text=True)
            if r.returncode != 0:
                raise FlowError(f"枝 {n} を台の版 {sha[:10]} に進められない：{r.stderr.strip()[-300:]}")


def _desks(c: Ctx) -> None:
    """台で作った段の側の作業場所は手元に無い：同じ道に作り直す（直す人は手元で直す）"""
    import stagefix  # noqa: PLC0415
    for tid, y in c.load()["tickets"].items():
        fx = y.get("fixing") or {}
        if fx.get("desk") and not fx.get("done") and not pathlib.Path(fx["desk"]).is_dir():
            desk, _leaf, _bad = stagefix.make_desk(c, tid, y["branch"], fx["onto"], "f", keep=True, theirs=fx.get("theirs"))
            with c.locked() as s2:
                s2["tickets"][tid]["fixing"].update({"desk": desk, "prepared": stagefix.desk_tree(desk)})


def local(c: Ctx) -> int:
    """手元の merge.py --queue：前の回の結果を読んで当て、来ていなければ待ち、当てたか無ければ次を出す（葉だけの回は別に読む）"""
    read_leaves(c)
    kind, rc = read(c)
    if kind == "wait":
        return 0
    send(c)
    return rc


# ── 台の中 ──
def prep(c: Ctx) -> None:
    """台の中：写しを戻し、上げた枝をローカルの枝にし、本線を出し、済んでいない葉の作業場所を同じ道で作る"""
    root = str(c.root)
    src = c.root / ".tf-files"
    keep = {p.relative_to(src).as_posix(): _text(p).replace(ROOT, root) for p in src.rglob("*") if p.is_file()}
    me = git(c.root, "rev-parse", "--short=8", "HEAD")
    for line in git(c.root, "for-each-ref", "--format=%(refname:strip=3) %(objectname)", "refs/remotes/origin/").splitlines():
        n, sha = line.split(" ", 1)
        if n != "HEAD" and not n.startswith(("qq/", "qr/", "qk/")):
            git(c.root, "update-ref", f"refs/heads/{n}", sha)
    git(c.root, "checkout", "-q", "-f", c.mainline)
    for f, t in keep.items():                         # 本線を出した後に置く（表が版にある形でも手元の版にする）
        (c.root / f).parent.mkdir(parents=True, exist_ok=True)
        (c.root / f).write_text(t, encoding="utf-8")
    c = Ctx(str(c.root))                              # 戻した設定（local.yaml）で読み直す（TF_CI_ONLY_REPO なら段の CI の置き場はこの置き場だけ）
    url = git(c.root, "remote", "get-url", "origin")
    have = set(git(c.root, "remote").split())
    for r in {str(t.get("remote")) for t in c.ci_targets if t.get("remote")} - have:   # 置き場の remote の名前は台では origin と同じ所
        git(c.root, "remote", "add", r, url)
    st = c.load()
    (_sd(c) / "queue-ci-start.json").write_text(json.dumps({"name": me, "refs": _refs(c, st)}), encoding="utf-8")
    for y in st["tickets"].values():
        wt = y.get("worktree")
        if wt and y.get("branch") and y.get("stage") != "done" and not pathlib.Path(wt).exists():
            pathlib.Path(wt).parent.mkdir(parents=True, exist_ok=True)
            git(c.root, "worktree", "add", "-q", wt, y["branch"])


def pack(c: Ctx, out: pathlib.Path, rc: int, log: str) -> None:
    """台の中：流した後の状態・動いた枝を out/result.json に置き、動いた枝を qr/<8 桁>/<枝> で上げる"""
    root = str(c.root)
    start = _start(c)
    now_refs = _refs(c, c.load())
    moved = {n: s for n, s in now_refs.items() if (start.get("refs") or {}).get(n) != s}
    me = start.get("name") or ""
    st = c.load()
    made = sorted({v for y in st["tickets"].values() for k, v in (y.get("fixing") or {}).items() if k in ("theirs", "onto", "leaf") and v})
    push = [*(f"{s}:refs/heads/qr/{me}/{n}" for n, s in moved.items()), *(f"{s}:refs/heads/qr/{me}/keep/{s}" for s in made)]   # 台で作った直しの元も手元へ
    extra = {}
    if push:
        r = subprocess.run(["git", "-C", str(c.root), "push", "-q", "--force", "origin", *push], capture_output=True, text=True)
        if r.returncode and "workflow" not in r.stderr:
            raise FlowError(f"台の列の回の枝を上げられない：{r.stderr.strip()[-300:]}")
        if r.returncode:                              # workflow を変える枝は台の資格で上げられない：束にして結果で渡す（PM14 の 13）
            extra["qr_bundle"] = _bundle(c, {x.split(":", 1)[1]: x.split(":", 1)[0] for x in push})
    hands = {f"refs/tf-hand/{h['sha']}": h["sha"] for h in (st.get("hand") or {}).values() if not h.get("ref")}
    if hands:
        extra["hand_bundle"] = _bundle(c, hands)
    files = _snap(c, root=root)
    out.mkdir(parents=True, exist_ok=True)
    leaf = os.environ.get("TF_LEAF") or ""
    y = st["tickets"].get(leaf) or {}
    if leaf and y.get("branch"):                       # 葉の CI を出して待っている：CI の終わりの回（-ci）を手元が待つ
        tip = git(c.root, "rev-parse", "-q", "--verify", y["branch"], check=False)
        extra["ci_pending"] = bool(tip) and (y.get("leaf_ci") or {}).get("leaf") != tip and y.get("leaf_sent") == tip
    (out / "result.json").write_text(json.dumps({"rc": rc, "refs": moved, "files": files, "out": log[-20000:], "at": now(), **extra}, ensure_ascii=False),
                                     encoding="utf-8")


def main(argv: list[str]) -> int:
    c = Ctx(".")
    if argv[:1] == ["prep"]:
        prep(c)
        return 0
    if argv[:1] == ["pack"] and len(argv) >= 3:
        log = pathlib.Path(argv[3]).read_text(encoding="utf-8", errors="replace") if len(argv) > 3 and pathlib.Path(argv[3]).is_file() else ""
        pack(c, pathlib.Path(argv[1]), int(argv[2]), log)
        return 0
    print("queueci.py prep ／ queueci.py pack <dir> <列の終わりの値> [列の出力]", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
