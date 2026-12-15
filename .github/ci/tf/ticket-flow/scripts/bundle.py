#!/usr/bin/env python3
"""束で作り、束ごとに PR を出す（references/design.md）。合わせてよいかは GitHub が決める（置き場のルール＋必須の確かめ tf-gate＋GitHub の承認の仕組み：持ち主の物を変えた PR はコード所有者の承認・本線は承認 1 件）。
手元は PR を作り・結果を読み・見せるだけ。手元の記録（印・精査・人の確認の表・答え）は早めに止めるか見せるだけで、合わせてよいかを決めない。
毎回の初めに置き場の守りの実体を読んで照らし（trust.py）、赤なら PR を作らない。

  bundle.py plan <版> [--write]               版のチケットを、重なる物が同じ束になるよう束に組む（--write で切る段の PR cut/<版> → r/<版> を出す：
                                              チケット・試験・束の並び。持ち主が Mac の外の端末で承認すると GitHub が入れる。r/<版> は代表が本線から作る）
  bundle.py start <束> --by <名前>            作る人：束の枝 b/<束> を r/<版> の先頭から作る（試験とチケットは r/<版> に在る）
  bundle.py done <束> --report <報告>         作る人：実装済みの印（tf-gate と同じ確かめを手元で先に・写したコミット・足した行の決まり）
  bundle.py review <束> --by <名前> --report <報告>   レビューの人：合格か差し戻しの印（報告の「対象 <束> 先頭 <sha>」と「判定」）
  bundle.py run <版> [--once]                 機械：合格した束の PR を計画の順に出し（GitHub が tf-gate の緑で squash で合わせる）、結果を読んで赤を全部の箱が終わってから
                                              紙にする。全部入ったら r/<版> → 本線の PR（全部の CI）→ staging と人の確認を PR に書く → 持ち主の承認で GitHub が入れる
  bundle.py status [<版>]                     束ごとの段・次にすること・誰が
  bundle.py catchup <版>                      r/<版> の .github が本線と違えば、追いつきの PR（tf-sync/<版> → r/<版>・head は r/<版> と本線の先頭の合わせのコミット）
                                              を開く（ぶつかれば赤・持ち主の承認で入る・auto-merge は頼まない）

版が開いている間（r/<版> があり本線に入っていない間）は、plan・start・run の初めにスキル本体の印を版の始めの印と照らし、違えば止める（R-300）。
"""
from __future__ import annotations

import argparse
import fcntl
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）
import pin  # noqa: E402,I001
import redpaper  # noqa: E402,I001
import tf_gate  # noqa: E402,I001
from common import Ctx, FlowError, _yaml, advance_ref, cut_head, fast_forward, git, is_ancestor, marks, merge_tree, now, remove_worktree, sync_head  # noqa: E402

ME = pathlib.Path(__file__).resolve()
FIELDS = {"ci_fields": "R-268", "full_fields": "R-269"}
GH_SYNC = (".github/workflows", ".github/actions", ".github/ticket-flow", ".github/CODEOWNERS", ".github/ci")   # r/<版> が本線と同じに持つ .github
BAD = {"FAILURE", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"}


# ── 設定と名前 ──

def cfg(c: Ctx) -> dict:
    b = c.cfg.get("bundle") or {}
    return {"max": int(b.get("max") or 10), "file": b.get("file") or f"{c.cfg['tickets']['dir'].rstrip('/')}/bundles/{{version}}.yaml", **b}


def need_fields(c: Ctx) -> None:
    """束の CI と全部の CI の入力（bundle.ci_fields・bundle.full_fields・gate.json に入る）。無ければ止める（decided の表）"""
    import decided  # noqa: PLC0415
    for rid in FIELDS.values():
        decided.need(c, rid)


def version_of(b: str) -> str:
    if not re.fullmatch(r".+-\d+", b):
        raise FlowError(f"束の番号は <版>-<番>（例 v1.0.6-2）：{b}")
    return b.rsplit("-", 1)[0]


def wt_of(c: Ctx, b: str) -> pathlib.Path:
    return c.root / ".ticket-flow" / "wt" / f"b-{b}"


def rev(c: Ctx, ref: str) -> str:
    return git(c.root, "rev-parse", "-q", "--verify", f"refs/heads/{ref}", check=False)


def trailers(c: Ctx, sha: str) -> dict:
    return (marks(c.root, "-1", sha) or [("", {})])[0][1] if sha else {}


def commit_mark(c: Ctx, b: str, subject: str, tr: dict) -> str:
    """束の枝の目印の空のコミット（start・built・review）。手元の流れの目印で、合わせてよいかは決めない"""
    wt = wt_of(c, b)
    git(wt, "commit", "-q", "--allow-empty", "-m", subject, "-m", "\n".join(f"{k}: {v}" for k, v in {**tr, "TF-Bundle": b}.items()))
    return git(wt, "rev-parse", "HEAD")


def clean(wt: pathlib.Path) -> None:
    if git(wt, "status", "--porcelain"):
        raise FlowError("コミットしていない変更がある（ステージした物も）。コミットするか戻してから")


def remote_main(c: Ctx) -> str:
    return c.cfg.get("remote_mainline") or c.mainline


def sync(c: Ctx) -> None:
    """手元の r/* を GitHub の物にそろえる（枝の正は GitHub の 1 つ・r/<版> を進めるのは GitHub の PR だけ・手元は写し・消えた枝は手元も消す）"""
    rm, main = c.cfg["remote"], remote_main(c)
    git(c.root, "fetch", "-q", "--prune", rm, f"+refs/heads/r/*:refs/remotes/{rm}/r/*", f"+refs/heads/{main}:refs/remotes/{rm}/{main}", check=False)
    there = dict(ln.split()[::-1] for ln in git(c.root, "for-each-ref", "--format=%(objectname) %(refname)", f"refs/remotes/{rm}/r/").splitlines())
    for ref in git(c.root, "for-each-ref", "--format=%(refname)", "refs/heads/r/").split():
        if f"refs/remotes/{rm}/{ref[11:]}" not in there:
            git(c.root, "update-ref", "-d", ref)
    for ref, sha in there.items():
        git(c.root, "update-ref", "refs/heads/" + ref.split("/", 3)[3], sha)


def behind(c: Ctx, v: str) -> list[str]:
    """r/<版> がまだ持たない本線の .github（GH_SYNC）の直し：分かれ目から GitHub の本線が変えた道のうち、r/<版> の中身が本線と違う物（sync の後に呼ぶ）。
    本線が r/<版> の祖先なら空（版の切る段が足した生成物の .github が本線と違っても止めない）。追いつきを squash で入れた後は中身が同じなので空（R-328）"""
    r, main = f"refs/heads/r/{v}", f"refs/remotes/{c.cfg['remote']}/{remote_main(c)}"
    moved = git(c.root, "diff", "--name-only", f"{r}...{main}", "--", *GH_SYNC).splitlines()
    return git(c.root, "diff", "--name-only", r, main, "--", *moved).splitlines() if moved else []


def cmd_catchup(c: Ctx, a) -> None:
    """追いつきの PR（tf-sync/<版> → r/<版>）を開く。head は r/<版> の先頭と GitHub の本線の先頭を親に持つ合わせのコミット（strict の下でBEHIND にならない・tf-redesign 44）。ぶつかれば赤（手で解かない）。同じ親の物を上げてあれば作り直さない・auto-merge は merge で頼む（持ち主の承認がそろえば GitHub が入れる）"""
    v, r, head = a.version, f"r/{a.version}", sync_head(a.version)
    trusted(c)
    sync(c)
    if probs := ([] if rev(c, r) else [f"{r} が GitHub に無い"]) + redpaper.open_rows(c, f"{v}-full"):   # 足りない物は 1 回で全部出す（R-354）
        raise FlowError("\n".join(probs))
    if not behind(c, v):
        print(f"{r} は本線の .github の直しを全部持つ（本線と同じか、本線が祖先）。追いつかせる物は無い")
        return
    head_free(c, head, r)
    parents = [rev(c, r), git(c.root, "rev-parse", f"refs/remotes/{c.cfg['remote']}/{remote_main(c)}")]
    tip = pushed(c, head)
    if not tip or git(c.root, "rev-list", "--parents", "-n1", tip).split()[1:] != parents:
        tree, clash = merge_tree(c.root, *parents)
        if clash:
            raise FlowError(f"{r} と本線がぶつかる：{', '.join(clash[:8])}{' ほか' if len(clash) > 8 else ''}（追いつきは手で解かない・決める人に出す）")
        tip = git(c.root, "commit-tree", tree, "-p", parents[0], "-p", parents[1], "-m", f"{v} chore: {r} を本線の .github に追いつかせる")
    git(c.root, "update-ref", f"refs/heads/{head}", tip)
    pr = open_pr(c, head, r, f"{v} chore: {r} を本線の .github に追いつかせる", auto=True, tr={}, how="--merge")   # 合わせのコミットのまま入れる（squash だと本線が r の祖先にならず、版の PR が毎回 BEHIND・R-334）
    print(f"追いつきの PR を出した（{pr['url']}）。持ち主が Mac の外の端末で承認して合わせる（auto-merge は頼まない）")


def trusted(c: Ctx) -> None:
    """置き場の守りの実体（規則・鍵・workflow）を読むだけで照らす。赤なら PR を作らない（trust.py）"""
    import trust  # noqa: PLC0415
    from setup import repo_slug  # noqa: PLC0415
    slug, url = repo_slug(c.root), git(c.root, "remote", "get-url", c.cfg["remote"], check=False)
    if (m := re.search(r"github\.com[:/](.+?)(?:\.git)?$", url)) and m.group(1) != slug:   # 枝を上げる所と PR を作る所は 1 つ（R-316）
        raise FlowError(f"gh が見る置き場 {slug} が設定 remote（{c.cfg['remote']}）の置き場 {m.group(1)} と違う。gh repo set-default {m.group(1)} で 1 つにする")
    probs = trust.problems(c.root, c.cfg, slug)
    if probs:
        raise FlowError("置き場の守りが効いていない。PR を作らない（setup.py protect）：\n  " + "\n  ".join(probs))


# ── 版のチケットと束の並び ──

def version_ids(c: Ctx, v: str) -> list[str]:
    st = c.load()
    ids = ((st.get("frozen") or {}).get(v) or {}).get("ids") or ((st.get("blueprints") or {}).get(v) or {}).get("ids")
    if not ids:
        raise FlowError(f"版 {v} のチケットの並びが無い（flow.py freeze {v} と flow.py blueprint <設計図> を先に）")
    return list(ids)


def plan_path(c: Ctx, v: str) -> str:
    return cfg(c)["file"].format(version=v)


class Unplanned(FlowError):
    """版のチケットが束の並びに入っていない（版の途中でチケットを足した・切る段の続き）。plan --write で直る＝run は落ちずに待つ"""


def read_plan(c: Ctx, v: str) -> list[dict]:
    """r/<版> の束の並び。版のチケットが束のどれにも入らない・2 つに入るなら止める"""
    text = git(c.root, "show", f"refs/heads/r/{v}:{plan_path(c, v)}", check=False) if rev(c, f"r/{v}") else ""
    if not text:
        raise FlowError(f"版 {v} の束の並びが無い（python3 {ME} plan {v} --write）")
    items = (_yaml(text) or {}).get("bundles") or []
    seen: dict[str, str] = {}
    for it in items:
        for t in it.get("tickets") or []:
            if t in seen:
                raise FlowError(f"{t} が 2 つの束（{seen[t]}・{it['id']}）に入っている")
            seen[t] = it["id"]
    lost = [t for t in version_ids(c, v) if t not in seen]
    if lost:
        raise Unplanned(f"版 {v} のチケットが束のどれにも入っていない：{', '.join(lost)}（plan {v} --write をやり直す）")
    return items


def find_item(c: Ctx, b: str) -> dict:
    it = next((x for x in read_plan(c, version_of(b)) if x["id"] == b), None)
    if not it:
        raise FlowError(f"束 {b} は版 {version_of(b)} の束の並びに無い")
    return it


def make_plan(c: Ctx, v: str) -> list[dict]:
    """重なる物（changes:・tests:・carry:・設計図の touches・同じ unit）を同じ束に（union-find）。上限 bundle.max。束は依存の順・同じ順なら大きい束から"""
    import cutcheck  # noqa: PLC0415
    import cutstage  # noqa: PLC0415
    import starting  # noqa: PLC0415
    st = c.load()
    if not (st.get("asked") or {}).get(v):
        raise FlowError(f"版 {v} の問いを出し切った記録が無い。切る前に決める人に聞くことを全部聞き、flow.py asked {v} --answer <答えの番号…> で記録してから組む")
    ids, mx = version_ids(c, v), cfg(c)["max"]
    rows = {str(r["id"]): r for r in ((st.get("blueprints") or {}).get(v) or {}).get("rows") or []}
    touch, deps, unit = {}, {}, {}
    for t in ids:
        md, tk = cutcheck.ticket_at(c, t, f"c/{v}")
        bp = rows.get(t) or {}
        touch[t] = starting.touch_set(c, md, {**tk, "changes": [*(tk["changes"] or []), *(bp.get("touches") or [])]})
        deps[t] = sorted({str(d) for d in [*tk["depends_on"], *(bp.get("depends_on") or [])] if str(d) in ids})
        unit[t] = bp.get("unit")
    top = {t: t for t in ids}

    def find(x: str) -> str:
        while top[x] != x:
            top[x] = top[top[x]]
            x = top[x]
        return x
    for i, a in enumerate(ids):
        for b in ids[i + 1:]:
            if (unit[a] and unit[a] == unit[b]) or starting.overlapping(touch[a], touch[b]) or __import__("vermore").linked(c, v, a, b):   # 読む関係・同じ生成器の入力も同じ束（R-364）
                top[find(a)] = find(b)
    comps: dict[str, list[str]] = {}
    for t in ids:
        comps.setdefault(find(t), []).append(t)
    big = [sorted(m) for m in comps.values() if len(m) > mx]
    if big:
        raise FlowError("重なって分けられないチケットが束の上限 bundle.max（" + str(mx) + "）を超える：" + " ／ ".join(", ".join(m) for m in big) + "。切る段でファイルを分けるか、bundle.max を見直す")
    key = {k: min(m) for k, m in comps.items()}
    cdeps = {key[k]: {key[find(d)] for t in m for d in deps[t]} - {key[k]} for k, m in comps.items()}
    cyc = cutstage.cycles(cdeps)
    if cyc:
        raise FlowError("束どうしの依存が輪になる：" + " ／ ".join(" → ".join(x) for x in cyc))
    members = {key[k]: sorted(m) for k, m in comps.items()}
    order, done = [], set()
    while len(order) < len(members):
        ready = sorted((k for k in members if k not in done and cdeps[k] <= done), key=lambda k: (-len(members[k]), k))
        order.append(ready[0])
        done.add(ready[0])
    packs: list[list[str]] = []
    for k in order:                                   # 依存の順のまま、上限までまとめる（束の中の依存はよい）
        if not packs or len(packs[-1]) + len(members[k]) > mx:
            packs.append([])
        packs[-1] += members[k]
    of = {t: i for i, p in enumerate(packs) for t in p}
    return [{"id": f"{v}-{i + 1}", "tickets": sorted(p), "depends_on": sorted({f"{v}-{of[d] + 1}" for t in p for d in deps[t] if of[d] != i})}
            for i, p in enumerate(packs)]


# ── 版の途中で本体のスキルを入れ替えない（R-300） ──

def pin_version(c: Ctx, v: str) -> None:
    """版が開いている間、スキル本体の印が版の始めの印と違えば止める（R-300・pin.py）。本線に入った版は照らさない"""
    if rev(c, f"r/{v}"):
        pin.check(c, v, lambda: (pr_of(c, f"r/{v}", remote_main(c)) or {}).get("state") != "MERGED")


def cmd_plan(c: Ctx, a) -> None:
    v, items = a.version, make_plan(c, a.version)
    pin_version(c, v)                                 # 置き場の守りの照らしより先：写しが古い元（版の途中の入れ替え）を先に言う
    for it in items:
        print(f"{it['id']}：{len(it['tickets'])} 本 {', '.join(it['tickets'])}" + (f"（後：{', '.join(it['depends_on'])}）" if it["depends_on"] else ""))
    if not a.write:
        return
    text = json.dumps({"version": v, "bundles": items}, ensure_ascii=False, indent=1) + "\n"   # JSON（YAML としても読める・tf-gate は JSON で読む）
    r, path = f"r/{v}", plan_path(c, v)
    import flow_take  # noqa: PLC0415
    st = c.load()
    for t in [t for it in items for t in it["tickets"]]:   # 精査の記録が今の中身の物か（束の start と同じ物）。古いまま切る段の PR を出せば tf-gate の ⑨ が赤にする（R-338）：出す前に手元で言う
        flow_take.check_cut_review(c, st, t, f"c/{v}")
    trusted(c)
    sync(c)
    pin_version(c, v)                                 # GitHub の r/<版> を初めて見た時に始めの印を残す
    import planpre  # noqa: PLC0415  台の写し（CHECK_SCRIPTS）には要らない
    planpre.stop(c, v)                # 束を組む前提（問いの記録・GitHub の r/<版>・本線の .github への追いつき）は 1 か所：cut-run も同じ関数で先に見る（R-353）
    new = desk(c, v, items, text, path, rev(c, r))
    if git(c.root, "rev-parse", f"{new}^{{tree}}") == git(c.root, "rev-parse", f"refs/heads/{r}^{{tree}}"):
        print(f"切る段の中身と束の並びは {r} の物と同じ")
        return
    head_free(c, cut_head(v), r)                      # 検査の PR（cutcheck/<版> → c/<版>）は別の枝・同じ枝を別の PR に使わない（38）
    cut_pre(c, v, new)
    advance_ref(c.root, cut_head(v), new)
    pr = open_pr(c, cut_head(v), r, f"{v} chore: 切る段のチケットと試験・束の並び（{len(items)} 束）", auto=True, tr={"TF-Step": "plan", "TF-Cut": rev(c, f"c/{v}")})
    print(f"切る段の PR を出した（{pr['url']}）。持ち主が Mac の外の端末で中身を見て承認すると、GitHub が {r} に入れる")


def cut_pre(c: Ctx, v: str, new: str) -> None:   # 切る段の PR を開く前に、台の tf-gate と同じ関数で ①②・型を見る。全部の CI を呼ぶ形（生成器の出力を積んだ・R-320）も開かない。赤なら開かない（飛ばす口は無い・R-350）
    probs, info = tf_gate.scope_problems(c.root, tf_gate.gate_config(c.cfg), f"refs/heads/r/{v}", new, f"r/{v}", cut_head(v))
    if probs := probs + (["切る段の PR が生成器の出力を積んでいて、台で全部の CI が流れる（出力は束で作り直す・R-345）：" + ", ".join(info.get("regen") or [])] if tf_gate.runs_ci(info) else []):
        raise FlowError("切る段の PR は出さない（台の tf-gate が赤にする物を、開く前に手元で見た）：\n  " + "\n  ".join(probs))


def desk(c: Ctx, v: str, items: list[dict], text: str, path: str, parent: str) -> str:
    """切る段の PR のコミット（親は r/<版> の先頭）：段の設計図（前の段の物も）・依存と親のチケットの文・全部の束のチケットの持ち込み（md・試験・carry:・cut.take）を置き、束の並びを足す（入った後は tf-gate が束の PR をこの版と比べる）。置くのは持ち主の物だけ（実装＝code_paths の中は束の start が机に置く・TF-43）"""
    import flow_take  # noqa: PLC0415
    import shared  # noqa: PLC0415
    cut = f"c/{v}"
    wt = c.root / ".ticket-flow" / "wt" / f"p-{v}"
    remove_worktree(c.root, wt, force=True)
    git(c.root, "worktree", "add", "-q", "--detach", str(wt), parent)
    try:
        tids = [t for it in items for t in it["tickets"]]
        shared.place(c, wt, cut, skip=[c.ticket_path(t, pathlib.Path(".")).as_posix() for t in tids])
        for t in tids:
            shared.need_md(c, wt, t, cut)
            flow_take.take(c, t, wt, cut)
        (wt / path).parent.mkdir(parents=True, exist_ok=True)
        (wt / path).write_text(text, encoding="utf-8")
        git(wt, "add", "-A")
        own = flow_take.owned(c)                       # 実装（code_paths の中）は切る段の PR に入れない（台本 cut.take・carry: が置いても）。束の start が机に置く（TF-43）
        staged = [f for f in git(wt, "diff", "--cached", "--name-only", "-z", parent).split("\0") if f]
        impl = [f for f in staged if not own(f)]
        import gen  # noqa: PLC0415
        gens = {"gen_outputs": tf_gate.gen_outputs(c.cfg)}
        made = [f for f in staged if f not in impl and f != path and (f.startswith(".github/") or tf_gate.gen_output(gens, f))]
        if hub := [f for f in made if f.startswith(".github/")]:   # 守りのファイルは切る段の PR に積めない（tf-gate ②）：本線の直しの PR に自分で回す
            print(f"切る段の PR に積まない .github の替え {len(hub)} 個：" + gen.fix_pr(c, wt, hub, f"{v} 切る段"), flush=True)
        if made:                                       # 生成器の出力は束が作り直す（切る段の PR が積むと、葉の無い CI が流れて止まる）
            print(f"切る段の PR に積まない生成器の出力 {len(made)} 個（束の gen.py run が作り直す）：{', '.join(made[:5])}", flush=True)
        if impl + made:
            git(wt, "reset", "-q", parent, "--", *impl, *made)
        if not git(wt, "diff", "--cached", "--name-only"):
            return parent
        git(wt, "commit", "-q", "--no-verify", "-m", f"{v} chore: 束の並び（{len(items)} 束）と机", "-m", f"TF-Step: plan\nTF-Cut: {rev(c, cut)}")
        return git(wt, "rev-parse", "HEAD")
    finally:
        remove_worktree(c.root, wt, force=True)


# ── 束の進み（git と GitHub の PR から出す）──

def start_of(c: Ctx, b: str) -> tuple[str, dict]:
    """束の枝の始めの印（TF-Step: start）とその印。r/<版> から分かれた後の一番古い物"""
    own = marks(c.root, "--first-parent", f"refs/heads/b/{b}", f"^refs/heads/r/{version_of(b)}") or marks(c.root, "--first-parent", "-n", "500", f"refs/heads/b/{b}")
    starts = [x for x in own if x[1].get("TF-Step") == "start" and x[1].get("TF-Bundle") == b]
    if not starts:
        raise FlowError(f"束の枝 b/{b} に始めの印（TF-Step: start）が無い（bundle.py start で作り直す）")
    return starts[-1]


def merged_before(c: Ctx, b: str) -> list[str]:
    """束の PR を GitHub が合わせ、その合わせのコミットが r/<版> に在る物（束の枝を消した後も PR で見る・文（trailer）は担当が書けるので読まない）"""
    return [m for p in json.loads(gh("pr", "list", "--head", f"b/{b}", "--base", f"r/{version_of(b)}", "--state", "merged", "--json", "mergeCommit", "--limit", "20").stdout or "[]") if (m := (p.get("mergeCommit") or {}).get("oid")) and is_ancestor(c.root, m, f"refs/heads/r/{version_of(b)}")]


def entered(c: Ctx, b: str) -> bool:
    """入った＝合わせのコミットが束の枝の先頭の祖先でない（束の枝を作った後の物）。合わせの後に r/<版> を取り込んだだけの枝（合わせが枝を始めた後で、r/<版> から変えた物 touched が残っていない）も入った（v1.0.5-3・R-321）。入った後のやり直しは始めの印が合わせの後なので入っていない"""
    ms = merged_before(c, b) if (tip := rev(c, f"b/{b}")) else []
    if any(not is_ancestor(c.root, m, tip) for m in ms):
        return True
    return bool(ms) and not touched(c, version_of(b), b) and any(not is_ancestor(c.root, m, start_of(c, b)[0]) for m in ms)


def gh(*a: str, check: bool = True) -> subprocess.CompletedProcess:
    import ci as ci_mod  # noqa: PLC0415
    return ci_mod.gh(*a, check=check)


PR_FIELDS = "number,state,url,headRefOid,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup,autoMergeRequest"


def pr_of(c: Ctx, head: str, base: str) -> dict | None:
    """head → base の PR（開いている物、無ければ合わせた物）"""
    got = json.loads(gh("pr", "list", "--head", head, "--base", base, "--state", "all", "--json", "number,state", "--limit", "20").stdout or "[]")
    pick = next((p for p in got if p["state"] == "OPEN"), None) or next((p for p in got if p["state"] == "MERGED"), None)
    return json.loads(gh("pr", "view", str(pick["number"]), "--json", PR_FIELDS).stdout) if pick else None


def head_free(c: Ctx, head: str, base: str) -> None:
    """同じ枝を別の PR の head に使わない（38）：head を head に持つ開いた PR の base が違えば止める。PR を開く・枝を進める・上げる前に呼ぶ"""
    got = json.loads(gh("pr", "list", "--head", head, "--state", "open", "--json", "number,baseRefName").stdout or "[]")
    if bad := next((p for p in got if p.get("baseRefName") != base), None):
        raise FlowError(f"{head} は {bad.get('baseRefName')} への PR #{bad.get('number')} の head。別の PR に使わない")


def pushed(c: Ctx, head: str) -> str:
    """手元から最後に上げた版（GitHub が最新に載せ直すと PR の版は変わる）。上げ直すかどうかだけに使う"""
    return git(c.root, "rev-parse", "-q", "--verify", f"refs/tf/pushed/{c.cfg['remote']}/{head}", check=False)


def open_pr(c: Ctx, head: str, base: str, title: str, auto: bool, tr: dict, how: str = "--squash", body: str | None = None) -> dict:
    """head を上げて PR を作る（あれば上げ直すだけ）。auto なら、開いている PR に GitHub の「必須の確かめと承認がそろえば squash で合わせる」が無いたびに頼み直す（作った時だけでない・手で出した PR・外れた auto-merge も・何度でも同じ・tf-redesign 24 B7。合わせのコミットの印 tr）。r/<版> は上げない（GitHub の物）。CI は待たない"""
    import ci as ci_mod  # noqa: PLC0415
    head_free(c, head, base)
    tip = rev(c, head)
    pr = pr_of(c, head, base)
    if not head.startswith("r/") and tip != pushed(c, head):
        ci_mod.secret_scan(c, tip, base)
        git(c.root, "push", "-q", "--force", c.cfg["remote"], f"{tip}:refs/heads/{head}")
        git(c.root, "update-ref", f"refs/tf/pushed/{c.cfg['remote']}/{head}", tip)
        pr = pr_of(c, head, base)                      # 上げ直した版の結果を読む（前の版のぶつかり・前に合わせた PR を残さない）
        pr = None if pr and pr["state"] == "MERGED" else pr
        if pr and pr.get("headRefOid") != tip:
            pr["stale"] = True                         # GitHub がまだ前の先頭を見せている（結果も前の回の物）：この回は結果を読まない
    if pr and pr["state"] == "MERGED":
        return pr
    if not pr:
        gh("pr", "create", "--base", base, "--head", head, "--title", title, "--body", body or (__import__("bundlesheet").of_bundle(c, head[2:]) + "\n" if head.startswith("b/") else "") + f"ticket-flow：{title}。合わせてよいかは必須の確かめ tf-gate と GitHub の承認の仕組み（コード所有者）が決める")
        pr = pr_of(c, head, base)
    if auto and pr["state"] == "OPEN" and not pr.get("autoMergeRequest"):
        gh("pr", "merge", str(pr["number"]), "--auto", how, "--subject", f"{title} (#{pr['number']})", "--body", "\n".join(f"{k}: {v}" for k, v in tr.items()), check=False)
        pr = pr_of(c, head, base)
    return pr


def look(c: Ctx, name: str, pr: dict, head: str, of: dict[str, str] | None = None, mine: set[str] | None = None) -> str:
    """PR の結果を読む：merged・clash・green・red・running。赤は全部の箱が終わってから紙に書いて 1 回で呼ぶ（R-354）。合わせる先が進んで古い PR は GitHub に最新の上へ載せ直させる（strict・rebase）"""
    if pr["state"] == "MERGED":
        return __import__("rerunci").accept(c, name, pr, rev(c, head) or "") or "merged"
    if pr.get("mergeable") == "CONFLICTING":
        call(c, "clash", name, f"{name} の PR（{pr['url']}）が合わせる先とぶつかる。作る人が束の枝で git merge <合わせる先> を流して直し、コミット → done → レビュー")
        return "clash"
    if pr.get("mergeStateStatus") == "BEHIND":
        if head.startswith("r/"):
            call(c, "main", name, f"{name} の PR（{pr['url']}）の後に本線が進んだ。r/<版> は担当が動かせないので、管理者が r/<版> を本線の上に載せ直す")
            return "running"
        gh("pr", "update-branch", str(pr["number"]), "--rebase", check=False)
        return "running"
    if pr.get("stale"):
        return "running"                                # 上げた直後：GitHub の PR はまだ前の先頭の結果を持つ。前の回の赤を今の先頭の名前で紙に書かない
    checks = pr.get("statusCheckRollup") or []
    gates = [x for x in checks if x.get("name") == "tf-gate"]   # 必須の確かめは一番新しい回だけを見る・だから再実行の回は赤にする（tf_gate.check の attempt）
    red = next((x for x in gates if x.get("status") == "COMPLETED" and x.get("conclusion") != "SUCCESS"), None)
    if gates and not red and all(x.get("status") == "COMPLETED" for x in gates):
        return __import__("rerunci").accept(c, name, pr, rev(c, head) or "") or "green"   # 承認待ちは GitHub の承認の仕組み（持ち主が承認すると GitHub が合わせる・試験は流し直さない）
    finished = red is not None
    bad = [x.get("name") or "?" for x in checks if x.get("conclusion") in BAD and x.get("name") != "tf-gate"]
    if redpaper.no_runner(checks):                 # 台が始まらずに落ちた（支払い・上限・台の止まり）：赤の紙を書かず直す人も起こさない（R-310）
        call(c, "infra", name, f"{name} の PR（{pr['url']}）の箱が台で始まらずに落ちた。GitHub の回の注記（支払い・上限）を見て、台を直してから流し直す")
        return "infra"
    if not finished:                               # 全部の箱が終わるまで呼ばない・紙も渡さない（1 つ出たら 1 つ直す、を繰り返さない・R-354）
        return "running"
    vd = verdict_of(red.get("detailsUrl") or "")
    paper = redpaper.write(c, name, pr, rev(c, head) or pr["headRefOid"], bad, vd, finished, mine)
    back = sorted({of[t] for t in vd.get("reds") or {} if t in of}) if of else []
    if finished and mine is not None:              # 担当の指示を機械で作る（全部起こすまで PM は止まれない・R-317）
        redpaper.prompts(c, name, version_of(name), paper, start_of(c, name)[1].get("TF-By") or f"maker-{name}",
                         sorted(t for t in vd.get("reds") or {} if t not in mine))
    call(c, "red", name, f"{name} の PR（{pr['url']}）に赤が出た（全部の箱が終わった）"
         + f"。赤の紙 {paper}（担当の指示 {paper[:-3]}.*.prompt を全部そのまま貼って同時に起こす）" + (f"・やり直す束 {', '.join(back)}" if back else ""))
    return "red"


def verdict_of(url: str) -> dict:
    """tf-gate の回の記録（artifact tf-gate の verdict.json）"""
    m = re.search(r"/runs/(\d+)", url)
    if not m:
        return {}
    d = pathlib.Path(tempfile.mkdtemp(prefix="tf-gate-"))
    try:
        gh("run", "download", m.group(1), "-n", "tf-gate", "-D", str(d), check=False)
        f = next(d.rglob("verdict.json"), None)
        return json.loads(f.read_text(encoding="utf-8")) if f else {}
    finally:
        shutil.rmtree(d, ignore_errors=True)


def progress(c: Ctx, b: str) -> tuple[str, str, str]:
    """(段, 次にすること, 誰が)"""
    tip = rev(c, f"b/{b}")
    if not tip:
        return "未着手", f"bundle.py start {b} --by <名前>", "作る人"
    by = start_of(c, b)[1].get("TF-By", "?")
    if entered(c, b):
        return "入った", "—", "—"
    tr = trailers(c, tip)
    if tr.get("TF-Step") == "built":
        return "実装済み", f"bundle.py review {b} --by <名前> --report <報告>", "レビューの人"
    if tr.get("TF-Review") == "back":
        return "差し戻し", f"直して bundle.py done {b} --report <報告>", by
    if tr.get("TF-Review") != "pass":
        return "作成中", f"実装して bundle.py done {b} --report <報告>", by
    pr = pr_of(c, f"b/{b}", f"r/{version_of(b)}")
    if not pr or pr["state"] == "MERGED" or pushed(c, f"b/{b}") != tip:
        return "合格", f"PR を出す（bundle.py run {version_of(b)}・前の束が入ってから）", "機械"
    if pr.get("mergeable") == "CONFLICTING":
        return "ぶつかり", f"束の枝で git merge r/{version_of(b)} を流して直し → done → review", by
    red = c.root / ".ticket-flow" / "out" / "bundles" / b / f"red-{tip[:8]}.md"
    if red.is_file():
        return "赤", f"赤の紙 {red.relative_to(c.root)} を全部直して → done → review", by
    return "PR・CI 中", f"GitHub が tf-gate の緑で合わせる（{pr['url']}）", "GitHub"


# ── 作る人とレビューの人 ──

def cmd_start(c: Ctx, a) -> None:
    import flow_take  # noqa: PLC0415
    import project_rules  # noqa: PLC0415
    b, by = a.bundle, (a.by or "").strip()
    if not by:
        raise FlowError("start には --by <作る人の名前> が要る")
    sync(c)
    v, it = version_of(b), find_item(c, b)
    pin_version(c, v)
    br, wt = f"b/{b}", wt_of(c, b)
    if rev(c, br) and not entered(c, b):
        who = start_of(c, b)[1].get("TF-By")
        if who != by:
            raise FlowError(f"束 {b} は {who} がもう始めている（書き合いになる）")
        if not wt.is_dir():
            git(c.root, "worktree", "add", "-q", str(wt), br)
        print(f"{b} を続ける（{by}）\n作業場所：{wt}")
        return
    project_rules.need_setup_ok(c)
    st = c.load()
    for t in it["tickets"]:
        flow_take.check_cut_review(c, st, t, f"c/{v}")     # 精査の記録・下絵・控え帳・関門（切る段と同じ物）
    if rev(c, br):                                         # 入った束をやり直す（全部の CI の赤）：r/<版> の今の先頭から作り直す
        remove_worktree(c.root, wt, force=True)
        git(c.root, "branch", "-D", br)
    wt.parent.mkdir(parents=True, exist_ok=True)
    git(c.root, "worktree", "add", "-q", "-b", br, str(wt), f"refs/heads/r/{v}")   # 試験とチケットは r/<版> の物だけ（切る段で直したら切る段の PR で）
    try:
        for t in [] if merged_before(c, b) else it["tickets"]:   # 切る段で置いた実装を c/<版> から机に（TF-43）。やり直しは置かない：前の回に置いて直した版が r に在る
            flow_take.take_impl(c, t, wt, f"c/{v}")
        git(wt, "add", "-A")
        commit_mark(c, b, f"{b} test: 束を始める（{by}・r/{v} の試験とチケット・切る段の実装）", {"TF-Step": "start", "TF-By": by})
    except BaseException:
        remove_worktree(c.root, wt, force=True)
        git(c.root, "branch", "-D", br, check=False)
        raise
    print(f"{b} を始めた（{by}・{len(it['tickets'])} 本：{', '.join(it['tickets'])}）\n作業場所：{wt}\n\n" + __import__("bundlesheet").of_bundle(c, b))


def copied(c: Ctx, b: str) -> list[str]:
    """束を始める前に書かれたコミット（写した物）の訳"""
    start, _tr = start_of(c, b)
    t0 = int(git(c.root, "log", "-1", "--format=%at", start))
    out = []
    for ln in git(c.root, "log", "--first-parent", "--no-merges", "--format=%H%x09%at%x09%s", f"{start}..refs/heads/b/{b}").splitlines():
        sha, at, subj = ln.split("\t", 2)
        if int(at) < t0:
            out.append(f"{sha[:8]} は束を始める前（{time.strftime('%Y-%m-%d %H:%M', time.localtime(int(at)))}）に書かれたコミット：{subj[:60]}")
    return out


def mine_from(c: Ctx, v: str, b: str, tip: str) -> str:
    """作る人のコミットを数える元：束を始めたコミットか、束の枝が r/<版> を取り込んだ後なら r/<版> と枝の合わせの基（取り込んだ r/<版> の物を作る人の物に数えない・2026-12-09 PM14）"""
    start = start_of(c, b)[0]
    base = git(c.root, "merge-base", f"refs/heads/r/{v}", tip, check=False)
    return base if base and not is_ancestor(c.root, base, start) else start


def cmd_done(c: Ctx, a) -> None:
    import code_rules  # noqa: PLC0415
    b = a.bundle
    it, wt = find_item(c, b), wt_of(c, b)
    rep = pathlib.Path(a.report or "")
    if not a.report or not rep.is_file() or not rep.read_text(encoding="utf-8").strip():
        raise FlowError(f"作る人の報告が無い（--report <報告>：{a.report or '—'}）")
    if not rev(c, f"b/{b}") or not wt.is_dir():
        raise FlowError(f"束 {b} は始まっていない（bundle.py start {b} --by <名前>）")
    clean(wt)
    v, tip = version_of(b), rev(c, f"b/{b}")
    probs, _mds = tf_gate.scope_problems(c.root, tf_gate.gate_config(c.cfg), f"refs/heads/r/{v}", tip, f"r/{v}", f"b/{b}")   # GitHub の tf-gate と同じ確かめ（① ②）
    probs += copied(c, b) + code_rules.problems(c, b, it["tickets"], mine_from(c, v, b, tip), tip)   # 足した行を決まりに照らす（R-021・161・163・169・178・182・183）
    probs += redpaper.problems(c, b, tip)
    base, start = mine_from(c, v, b, tip), start_of(c, b)[0]
    if base != start:                              # r/<版> を取り込んだ：その差で変わった束のチケットを報告の表に（R-311）
        paths = {str(c.ticket_path(t).relative_to(c.root)): t for t in it["tickets"]}
        moved = [paths[f] for f in git(c.root, "diff", "--name-only", start, base, "--", *paths).split() if f in paths]
        probs += redpaper.took_problems(moved, rep.read_text(encoding="utf-8"))
    if probs:
        raise FlowError(f"{b} は実装済みにできない：\n  " + "\n  ".join(probs))
    sha = commit_mark(c, b, f"{b} chore: 実装済み", {"TF-Step": "built", "TF-Report": str(rep.resolve())})
    print(f"{b} を実装済みにした（{sha[:8]}）。レビューの人を起こす")


REVIEW_TARGET = re.compile(r"対象\s*[:：]?\s*(\S+)\s*[・ ]?\s*先頭\s*[:：]?\s*([0-9a-f]{7,40})")
REVIEW_VERDICT = re.compile(r"判定\s*[:：]\s*(合格|差し戻し)")


def cmd_review(c: Ctx, a) -> None:
    b, by = a.bundle, (a.by or "").strip()
    p = pathlib.Path(a.report or "")
    text = p.read_text(encoding="utf-8") if a.report and p.is_file() else ""
    m, v = REVIEW_TARGET.search(text), REVIEW_VERDICT.search(text)
    if not (m and v):
        raise FlowError(f"レビューの報告 {a.report or '—'} に「対象 {b} 先頭 <sha>」と「判定: 合格|差し戻し」が要る")
    tip = rev(c, f"b/{b}")
    if m.group(1) != b or not tip or not tip.startswith(m.group(2)):
        raise FlowError(f"報告の対象（{m.group(1)} {m.group(2)}）が束 {b} の枝の今の先頭（{tip[:12] or '無し'}）でない。今の先頭を読み直す")
    if trailers(c, tip).get("TF-Step") != "built":
        raise FlowError(f"束 {b} の先頭に実装済みの印が無い（作る人が bundle.py done {b} を流してから）")
    maker = start_of(c, b)[1].get("TF-By")
    if not by or by == maker:
        raise FlowError(f"レビューは作った人（{maker}）と別の人が --by <名前> で（軸 A3）")
    if probs := redpaper.problems(c, b, tip):              # 前の回の赤の紙：行き先と、直した木で流した緑の記録（R-304・R-319）
        raise FlowError(f"{b} のレビューを記録できない：\n  " + "\n  ".join(probs))
    if v.group(1) == "差し戻し" and (left := redpaper.open_findings(text)):   # 各指摘に赤になる試験の名（R-312）
        raise FlowError(f"差し戻しの「## 指摘」の行に「→ 試験：<試験の名前>」が無い（{len(left)} 行：{left[0]}）。その誤りで赤になる試験を書く")
    clean(wt_of(c, b))                                     # レビューのコミットは空（読むだけ・ステージした物を混ぜない）
    kind = "pass" if v.group(1) == "合格" else "back"
    commit_mark(c, b, f"{b} chore: レビュー{v.group(1)}", {"TF-Review": kind, "TF-Reviewed": tip, "TF-By": by, "TF-Report": str(p.resolve())})
    print(f"{b}：レビュー{v.group(1)}（{by}・{tip[:8]}）" + ("。run が PR を出す" if kind == "pass" else "。作る人が直して done"))


# ── PR を出して結果を読む ──

def call(c: Ctx, kind: str, b: str, why: str) -> None:
    import pmcall  # noqa: PLC0415
    pmcall.raise_call(c, kind, b, why)
    print(why, flush=True)


def for_approver(c: Ctx, v: str, sha: str, ids: list[str]) -> str | None:
    """承認する人に見せる物（staging の回・人が通す確認・残った問い）。見せるだけで、合わせてよいかは持ち主の承認が決める。staging が終わっていなければ None（終わるまで書かない・release.before_main）"""
    import human  # noqa: PLC0415
    import release  # noqa: PLC0415
    import ticket_rules  # noqa: PLC0415
    if (rec := __import__("stagegate").seen(c, v, sha, release.before_main(c, v, sha))) is None:
        return None
    out = [f"staging の統合テスト（GitHub の回・中身は回の画面で見る）：{'緑' if rec['ok'] else '赤（' + rec['why'] + '）'} {rec['url']}"] if rec else []
    path, mds = human.group_path(c, v), human.tickets_at(c, f"refs/heads/r/{v}")
    if not path.is_file():
        human.write_table(path, f"人が通す確認：{v}", f"版 {v} のチケット：{', '.join(ids)}", human.draft(c, v, mds, ids, ""))
    n = human.counted(c, v, path, mds, ids)
    out.append(f"人が通す確認：{human.summary(n)}（{path.relative_to(c.root)}・--export で承認する人に送る）")
    q = ticket_rules.stage_questions(c, f"refs/heads/r/{v}", ids)
    return "\n".join(out + ([f"残った問い：{q}"] if q else []))


def close(c: Ctx, v: str, items: list[dict]) -> bool:
    """全部の束が入った版：r/<版> → 本線の PR（tf-gate が全部の CI）。緑なら staging（本物の置き場に配って回す）が終わるのを待って、その回と人の確認を PR に書き、持ち主の承認を待つ（承認は Mac の外の端末で・GitHub が合わせる）。本線に入ったら本物の置き場の本線を早送りし（release.after_main）True"""
    r, main, rm = f"r/{v}", remote_main(c), c.cfg["remote"]
    sha = rev(c, r)
    if not is_ancestor(c.root, sha, f"refs/remotes/{rm}/{main}"):
        if __import__("vermore").hold(c, v, sha): return False   # noqa: E701  守りのファイルの生成物が古い間は版の PR を出さない（R-364）
        ids = [t for it in items for t in it["tickets"]]
        pr = open_pr(c, r, main, f"{v} chore: 版を本線へ", auto=__import__("stagegate").ready(c, v, sha), tr={"TF-Version": v})   # staging が緑になるまで「そろえば合わせる」を頼まない（R-363）
        st = look(c, f"{v}-full", pr, r, {t: it["id"] for it in items for t in it["tickets"]})
        if st != "merged":
            note = c.root / ".ticket-flow" / "out" / "bundles" / f"{v}-full" / f"approver-{sha[:12]}.md"
            if st == "green" and not (note.is_file() and __import__("stagegate").ready(c, v, sha)) and (seen := for_approver(c, v, sha, ids)) is not None \
                    and (body := f"版 {v}（{sha[:12]}）は全部の CI が緑。承認する人へ：\n{seen}\n") != (note.read_text(encoding="utf-8") if note.is_file() else ""):
                note.parent.mkdir(parents=True, exist_ok=True) or note.write_text(body, encoding="utf-8")
                gh("pr", "comment", str(pr["number"]), "--body", body, check=False)
                __import__("stagegate").ready(c, v, sha) and call(c, "main", v, f"版 {v} は全部の CI が緑。持ち主の承認待ち（{pr['url']}・承認は Mac の外の端末で）")
            return False
        sync(c)
    main_sha = fast_forward(c, f"refs/remotes/{rm}/{main}")
    print(f"版 {v} は本線に入った（{main_sha[:8]}）", flush=True)
    import release  # noqa: PLC0415
    return release.after_main(c, v, main_sha)


def touched(c: Ctx, v: str, b: str) -> set[str]:
    """束の枝が r/<版> から変えたファイル（分かれ目から）"""
    return set(git(c.root, "diff", "--name-only", f"refs/heads/r/{v}...refs/heads/b/{b}").split())


def one_pass(c: Ctx, v: str) -> bool:
    """1 回：合格した束の PR を出し、結果を読む。待たない。依存の束が入っていて、開いている束の PR と触るファイルが重ならない束は同時に出す。重なる束は前の束が入ってから（作る人が最新の r/<版> を取り込んでから）出す。開いている束の PR どうしが重なれば赤で止める（r/** は strict でない：同時の PR を片方が入るたびに流し直させない・answer=b5c2e28aa31c・R-303）"""
    sync(c)
    items = read_plan(c, v)
    inside = {it["id"] for it in items if entered(c, it["id"])}
    flying = {it["id"]: touched(c, v, it["id"]) for it in items
              if it["id"] not in inside and rev(c, f"b/{it['id']}") and (pr_of(c, f"b/{it['id']}", f"r/{v}") or {}).get("state") == "OPEN"}
    ids = sorted(flying)
    if both := [(a, b, flying[a] & flying[b]) for i, a in enumerate(ids) for b in ids[i + 1:] if flying[a] & flying[b]]:
        a, b, f = both[0]
        raise FlowError(f"開いている束の PR {a} と {b} が同じファイルを触る（{', '.join(sorted(f)[:5])}）。重なる束は前が入ってから出す："
                        f"後の束の PR を閉じ、前の束が入ったら作る人が git merge r/{v} を流して done → review → run")
    for it in items:
        b = it["id"]
        tip = rev(c, f"b/{b}")
        if __import__("rerunci").entered(c, b, b in inside) or not tip or trailers(c, tip).get("TF-Review") != "pass" or not set(it["depends_on"]) <= inside:
            continue
        if b not in flying:
            mine = touched(c, v, b)
            if any(mine & f for f in flying.values()):
                continue                                   # 重なる束の PR が開いている：前が入ってから
            flying[b] = mine
        if pushed(c, f"b/{b}") != tip and (probs := redpaper.problems(c, b, tip)):   # 出し直しの前に前の回の赤を確かめる（R-304・R-319）
            call(c, "rerun", b, f"{b} の PR を出し直せない：" + "；".join(probs))
            continue
        if d := behind(c, v):                      # 追いつきの PR が入るまで待つ（run は止まらない・R-314）
            print(f"版 {v}：r/{v} が本線の .github の直し（{', '.join(d[:3])}）を持たない。bundle.py catchup {v} の PR が入るまで待つ", flush=True)
            return False
        pr = open_pr(c, f"b/{b}", f"r/{v}", f"{b} feat: 束 {len(it['tickets'])} 本（{', '.join(it['tickets'])}）", auto=True, tr={"TF-Bundle": b})
        if look(c, b, pr, f"b/{b}", mine=set(it["tickets"])) == "merged":
            print(f"{b} は r/{v} に入った（{pr['url']}）", flush=True)
            flying.pop(b, None)
    sync(c)
    if not all(entered(c, it["id"]) for it in items):
        return False
    return close(c, v, items)


def planned(c: Ctx, v: str) -> bool:
    """r/<版> に束の並びが在れば真。無くて切る段の PR（cut/<版> → r/<版>）が開いていれば、承認待ちの行を出して偽（待つ）。PR も無ければ束の並びが無いで止める（plan --write を流す）"""
    try:
        read_plan(c, v)
        return True
    except Unplanned as e:                        # 版の途中でチケットを足した：切る段の続き。落ちずに待つ（PM の Stop が run の印を求める）
        print(f"版 {v}：切る段の続きを待つ（{e}）", flush=True)
        return False
    except FlowError:
        pr = pr_of(c, cut_head(v), f"r/{v}")
        if not pr or pr.get("state") != "OPEN":
            raise
        print(f"版 {v}：切る段の PR の持ち主の承認待ち（{pr['url']}）。承認されると GitHub が r/{v} に入れ、束を始められる", flush=True) or __import__("stagegate").nudge(c, v, pr)
        return False


def cmd_run(c: Ctx, a) -> int:
    import pmcall  # noqa: PLC0415
    need_fields(c)
    pin_version(c, a.version)                     # 置き場の守りの照らしより先：写しが古い元（版の途中の入れ替え）を先に言う
    trusted(c)
    sync(c)
    pin_version(c, a.version)                     # GitHub の r/<版> を初めて見た時に始めの印を残す
    poll = float(os.environ.get("TICKET_FLOW_CI_POLL") or 60)
    lock = open(c.state_path.parent / f"run-{a.version}.lock", "a")   # 同じ版の run は 1 つだけ（2 つ動くと同じ PR を 2 本出す）
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        print(f"版 {a.version}：bundle.py run はもう動いている（2 つ目は何もしないで終わる）")
        return 0
    try:
        while not planned(c, a.version):          # 切る段の PR の承認待ち：待ち続けて印を打つ（止まらない・PM の Stop が run の印を求める）
            pmcall.beat(c, f"run-{a.version}")
            if a.once:
                return 0
            time.sleep(poll)
            sync(c)
        while True:
            pmcall.beat(c, f"run-{a.version}") or __import__("assign").deal(c, a.version)   # 設定 pm.assign が machine なら空いた担当に配る（R-365）
            try:
                if one_pass(c, a.version):
                    print(f"版 {a.version}：本線に入った")
                    return 0
            except Unplanned as e:
                print(f"版 {a.version}：切る段の続きを待つ（{e}）", flush=True)
            if a.once:
                return 0
            time.sleep(poll)
    finally:
        pmcall.beat(c, f"run-{a.version}", ended=True)


def open_versions(c: Ctx) -> list[str]:
    """束の並びがあり、まだ本線に入っていない版。入ったかは GitHub の r/<版> → 本線の PR が合わさったか（mergedAt）で決める（版の PR は squash で入るので r/<版> は本線の祖先にならない・祖先で決めない・tf-redesign 24 B6）"""
    got = json.loads(gh("pr", "list", "--base", remote_main(c), "--state", "merged", "--json", "headRefName,mergedAt", "--limit", "200").stdout or "[]")
    done = {p["headRefName"] for p in got if p.get("mergedAt")}
    return [r[2:] for r in git(c.root, "for-each-ref", "--format=%(refname:short)", "refs/heads/r/").split() if r not in done]


def source_of(c: Ctx, tid: str) -> str:
    """チケットが作られた所：入った後は r/<版>、作っている間は b/<束>、束がまだ無ければ ''"""
    for v in open_versions(c):
        try:
            it = next((x for x in read_plan(c, v) if tid in x["tickets"]), None)
        except FlowError:
            continue
        if it and rev(c, f"b/{it['id']}"):
            return f"refs/heads/r/{v}" if entered(c, it["id"]) else f"refs/heads/b/{it['id']}"
    return ""


def cmd_status(c: Ctx, a) -> None:
    import pmcall  # noqa: PLC0415
    pmcall.beat(c, "status", ended=True)
    sync(c)
    for v in [a.version] if a.version else open_versions(c):
        if not planned(c, v):
            continue
        items = read_plan(c, v)
        print(f"版 {v}（r/{v} {rev(c, f'r/{v}')[:8]}）")
        for it in items:
            stage, nxt, who = progress(c, it["id"])
            maker = start_of(c, it["id"])[1].get("TF-By", "—") if rev(c, f"b/{it['id']}") else "—"
            print(f"  {it['id']:12} {stage:8} 作る人 {maker:10} 次：{nxt}（{who}）")
        if all(entered(c, it["id"]) for it in items):
            pr = pr_of(c, f"r/{v}", remote_main(c))
            say = "まだ（run が PR を出す）" if not pr else "本線に入った" if pr["state"] == "MERGED" else f"PR {pr['url']}"
            print(f"  版の PR（全部の CI）：{say}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("plan"); p.add_argument("version"); p.add_argument("--write", action="store_true")
    s = sub.add_parser("start"); s.add_argument("bundle"); s.add_argument("--by", required=True)
    d = sub.add_parser("done"); d.add_argument("bundle"); d.add_argument("--report", required=True)
    rv = sub.add_parser("review"); rv.add_argument("bundle"); rv.add_argument("--by", required=True); rv.add_argument("--report", required=True)
    rn = sub.add_parser("run"); rn.add_argument("version"); rn.add_argument("--once", action="store_true", help="1 回だけ回して終わる")
    st = sub.add_parser("status"); st.add_argument("version", nargs="?")
    cu = sub.add_parser("catchup"); cu.add_argument("version")
    pn = sub.add_parser("pin"); pn.add_argument("version"); pn.add_argument("--answer", required=True)
    a = ap.parse_args()
    try:
        c = Ctx(".")
        with __import__("cutrun").span(c, getattr(a, "version", None) or getattr(a, "bundle", ""), a.cmd):   # 段ごとの時間を実測する（R-353）
            out = {"plan": cmd_plan, "start": cmd_start, "done": cmd_done, "review": cmd_review, "run": cmd_run, "status": cmd_status, "catchup": cmd_catchup, "pin": pin.cmd}[a.cmd](c, a)
        return int(out or 0)
    except FlowError as e:
        print(f"止めた — {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
