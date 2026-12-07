#!/usr/bin/env python3
"""取り込み（references/design.md の §2 merge・強制の検査 F2・F4）。本線を進めるのはこの台本だけ。

  merge.py --queue [--show]   merge の段に来た葉を段の枝に入れ、段の葉がそろったら段の全部の CI 1 回 → staging → 人の確認 → 本線
                              （scripts/mergeq.py・stageq.py）。葉ごとの CI は流さない

入れる関門は check_enter の 1 つ（段の枝に入れるとき）：Q が今の先頭で合格・写したコミットが無い・changes: の外を触らない・
F2 作る段に入った後（印 tests_sha）に試験を変えていない・コミットしていない変更が無い。入れる順（前提が先）は stageq.enter が見る
"""
from __future__ import annotations

import json
import os
import pathlib
import re
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from common import Ctx, FlowError, adds, fork_of, git, header_list, parse_ticket, path_hits, tree_files, tree_of  # noqa: E402
import flow as flow_mod  # noqa: E402


def own_test_changes(c: Ctx, wt: pathlib.Path, since: str, tid: str, cut_now: bool = True) -> list[str]:
    """F2（A1）：印 since の後に、この枝の自分のコミットと、段の枝と合わせて解いたコミットが変えた・足した試験のファイル
    （合わせで機械が入れた分は数えない・解いた所は数える）。
    数えないのは生成物と、印の時点のチケットの changes: に実装の対象として書いてあった物（名前が試験の形の検査の台本など）と、
    中身が印・切る段の枝の今の版・精査を通った版のどれかと同じ物（作る人が書いた版ではない・K-929・K-709）と、段の枝に足す物が無い物
    （1 つの規則 common.adds：ほかの葉の試験を段の枝にそろえただけの物は、その後ほかの葉が段の枝で同じ試験を変えても数えない・K-571）。
    作る段で changes: に足した試験は数える（足せば凍結を外せる道を残さない）。分かれ目の版に戻した物は数えない（段の枝に入らない・flow.net_changed）。
    ただし持ち物の試験（tests:・carry:）は、印か精査を通った版と違えば数える（flow.held_tests）"""
    out = flow_mod.own_changes(wt, f"{since}..HEAD")   # 段の枝と合わせて解いた所も数える
    md = subprocess.run(["git", "-C", str(wt), "show", f"{since}:{c.ticket_path(tid, pathlib.Path('.')).as_posix()}"],
                        capture_output=True, text=True).stdout
    gen = [*(c.cfg.get("changes_ignore") or []), *((parse_ticket(md, tid, c.cfg).get("changes") or []) if md else [])]
    st = c.load()
    x = (st.get("tickets") or {}).get(tid) or {}
    cut, seen = x.get("cut"), ((st.get("cut_reviews") or {}).get(tid) or {}).get("blobs") or {}
    ib = git(wt, "rev-parse", "-q", "--verify", f"refs/heads/i/{cut[2:]}", check=False) if cut and cut.startswith("c/") else ""   # 段の枝（stageq.branch_of と同じ名）
    blob = lambda rev, f: subprocess.run(["git", "-C", str(wt), "rev-parse", "-q", "--verify", f"{rev}:{f}"], capture_output=True, text=True).stdout.strip()  # noqa: E731
    held, fork = flow_mod.held_tests(c, wt, tid), git(wt, "merge-base", c.mainline, "HEAD")
    fixed = __import__("rangefix").accepted(x)   # 範囲の回の赤の直しで記録した版（R-255）
    stale = {f for f in held if flow_mod.stale_held(c, st, tid, f, blob("HEAD", f)) and blob("HEAD", f) != fixed.get(f)} if cut_now else set()

    def same(f: str) -> set:
        if fixed.get(f) and blob("HEAD", f) == fixed[f]:
            return {fixed[f]}
        if f in stale:          # 持ってきた版のまま、切る段の今の精査済みの版が新しい：触っていなくても止める（古い版で段の枝を戻さない）
            return set()
        if f in held:           # 持ち物の試験は印・精査を通った版・切る段が直した今の版とだけ比べる（分かれ目・段の枝の版に戻しても止める・A1）
            return {blob(since, f), seen.get(f), *([blob(cut, f)] if cut and blob(cut, f) != blob(fork, f) else [])}
        return {blob(since, f), *([blob(cut, f)] if cut else []), seen.get(f)}
    cand = sorted(f for f in flow_mod.test_changes(c, wt, tid, sorted(out)) | stale
                  if c.frozen_test(f) and not any(path_hits(f, g) for g in gen) and blob("HEAD", f) not in same(f))
    loose = [f for f in cand if f not in held and f not in stale]
    keep = set(adds(wt, loose, fork_of(wt, x, ib, "HEAD"), ib, "HEAD")) if ib else set(loose)
    return [f for f in cand if f not in loose or f in keep]


def in_mainline(c, st: dict, tid: str) -> bool:
    """本線に入り済みか。状態の記録にあるチケットは状態（done か）だけで決める（状態の正は仕組みの側。段を統合の枝へ入れて本線から
    戻したコミットの件名が本線の履歴に残り、merge の葉が入り済みと数えられた・2026-11-29 K-642）。件名の照合（本線の履歴に
    「<番号> 」で始まるコミット）は、状態に無いチケット（スキルを入れる前に入った物）にだけ使う"""
    import re
    if tid in (st.get("tickets") or {}):
        return st["tickets"][tid].get("stage") == "done"
    return any(re.match(rf"{re.escape(tid)}\s", line) for line in git(c.root, "log", "--format=%s", c.mainline).splitlines())


def children_of(c, tid: str, root: pathlib.Path) -> list[str]:
    """頭の欄の親（fields.parent）が tid のチケットの番号（root の作業場所のチケットの置き場から）"""
    from common import header_scalar
    key = (c.cfg["tickets"].get("fields") or {}).get("parent") or "parent"
    d = root / c.cfg["tickets"]["dir"]
    pat = c.cfg["tickets"]["file"]
    pre, suf = pat.split("{id}", 1)
    out = []
    for f in sorted(d.glob(pre + "*" + suf)):
        try:
            if header_scalar(f.read_text(encoding="utf-8"), key) == tid:
                out.append(f.name[len(pre):len(f.name) - len(suf)] if suf else f.name[len(pre):])
        except OSError:
            continue
    return out


def dep_done(c, st: dict, d: str, root: pathlib.Path, seen: frozenset = frozenset()) -> bool:
    """依存が済みか：本線に入り済み（in_mainline）・子に分かれた親で子が全部済み（親は自分のコミットを持たない）"""
    if in_mainline(c, st, d):
        return True
    if d in seen:
        return False
    kids = children_of(c, d, root)
    return bool(kids) and all(dep_done(c, st, k, root, seen | {d}) for k in kids)


class Clash(FlowError):
    """葉を段の枝に入れるときに機械で解けないぶつかり（同じ行を両方が違う形に書き換えた・合わせると変更が消える）。
    葉は作る段に戻さない：merge の段で段の「次の番」を持ったまま、段リーダーが段の側の使い捨ての作業場所で解く（stagefix）。
    files はぶつかったファイル（直している間、同じファイルを触る同じ段の葉は段の枝に入れない）"""

    def __init__(self, msg: str, files: list[str] | tuple = ()):
        super().__init__(msg)
        self.files = list(files)


class DepWait(FlowError):
    """段を本線に入れるのを待つ（ほかの段の依存先が本線にまだ無い・統合の枝の直しや読み・staging や人の確認を待つ）。止めた扱いにしない"""


def check_enter(c: Ctx, st: dict, tid: str) -> dict:
    """段の枝に入れるときの関門（stageq が使う唯一の所）：Q の関門（flow.review_open）・写したコミット・changes: の外・
    F2 試験の凍結・コミットしていない変更。依存の順も CI も見ない（段の全部の CI が見る・2026-11-24 決める人）"""
    x = st["tickets"][tid]
    wt = pathlib.Path(x["worktree"])
    t = c.ticket(tid, wt)
    why = flow_mod.review_open(x, c)
    if why:
        raise FlowError(why)
    flow_mod.check_origin(c, tid, wt, x)
    flow_mod.check_changes(c, tid, wt, t, x)
    flow_mod.check_frozen(c, tid, wt, x)
    if flow_mod.dirty(wt):
        raise FlowError("作業場所にコミットしていない変更がある")
    check_ruler(c, st, tid)
    return {"x": x, "wt": wt, "t": t}


def ci_scripts_of(c: Ctx, tid: str, x: dict) -> list[str]:
    """葉が自分のコミットで実際に変えた CI の台本（Ctx.is_ci_script）"""
    fork = git(c.root, "merge-base", c.mainline, x["branch"])
    return sorted(f for f in flow_mod.net_changed(c, c.root, flow_mod.own_changes(c.root, f"{fork}..{x['branch']}"), x["branch"], fork) if c.is_ci_script(f))


def check_ruler(c: Ctx, st: dict, tid: str) -> None:
    """測る道具を測られる段の中で直さない（design.md・2026-11-30 決める人）：CI の台本を変える葉は、それで判定されるほかの葉と同じ段に
    入れない。台本を変える葉だけの段に移し（stage-move）、統合の枝を使うならその段を stage.integration_skip に置いて先に本線へ入れる"""
    import integq  # noqa: PLC0415
    import stageq  # noqa: PLC0415
    x = st["tickets"][tid]
    mine = ci_scripts_of(c, tid, x)
    if not mine:
        return
    cut = stageq.stage_of(tid, x)
    tk = st["tickets"]
    judged = [t for t in stageq.members(c, cut) if t != tid and not (t in tk and tk[t].get("branch") and ci_scripts_of(c, t, tk[t]))]
    alone = integq.skipped(c) if integq.on(c) else {cut}
    if judged or cut not in alone:
        raise FlowError(f"{tid} は CI の台本を変える（{', '.join(mine[:6])}）のに、その台本で判定される段 {stageq.stage_name(cut)} にいる"
                        + (f"（ほかの葉 {', '.join(judged[:8])}）" if judged else "（段が統合の枝に入り、ほかの段と一緒に判定される）")
                        + "。1 回目と 2 回目で物差しが変わる。台本を変える葉だけの段に移して先に本線へ入れる："
                        f"flow.py stage-move {tid} <台本の段> --why '<訳>'"
                        + ("、その段を stage.integration_skip に足す" if integq.on(c) else ""))


RERERE = ("-c", "rerere.enabled=false")   # git rerere は使わない（塊が同じなら周りの違う別の組にも当たり壊した）。解き方は resolutions.json に組ごとに残す


def _git_in(wt: pathlib.Path):
    env = {**os.environ, "TICKET_FLOW_MERGE": "1"}
    return lambda *a: subprocess.run(["git", "-C", str(wt), *a], env=env, capture_output=True, text=True, encoding="utf-8", errors="replace")


def holdings(c: Ctx, tid: str, rev: str):
    """葉の持ち物か（決め 1・4）を返す関数。持ち物＝その葉自身のチケットの md と、changes:・tests:・carry:・作る段で足した物・
    試験の形の登録先（test_registries）に当たるファイル。チケットの md と段の設計図（cut.shared）は、自分の md と changes:・作る段で足した物に
    はっきり書いた物だけ（机の写しを元に 3 方向で、葉が直した所だけが入る）。生成物（changes_ignore）は持ち物にしない（段の枝で 1 回作る）"""
    x = (c.load().get("tickets") or {}).get(tid) or {}
    import cutcheck  # noqa: PLC0415
    import shared  # noqa: PLC0415
    md_path = c.ticket_path(tid, pathlib.Path(".")).as_posix()
    md = (shared.show(c.root, rev, md_path) or b"").decode("utf-8", "replace")
    t = parse_ticket(md, tid, c.cfg) if md else {}
    added = [f for e in x.get("changes_added") or [] for f in e.get("files") or []]
    added += list(((x.get("range_fix") or {}).get("allow")) or [])   # 範囲の回の直しで記録に書いた道（R-255）
    keep = [*(t.get("changes") or []), *(t.get("tests") or []), *cutcheck.carry_of(c, md), *added, *(c.cfg.get("test_registries") or [])]
    ign = c.cfg.get("changes_ignore") or []

    named = {*(t.get("changes") or []), *added}

    def owned(f: str) -> bool:
        if shared.is_ticket_md(c, f) or shared.is_shared(c, f):   # md と設計図ははっきり書いた物だけ（ER図の表の替えが落ちた・名前の無い写しは入れない）
            return f == md_path or any(path_hits(f, g) for g in named)
        if any(path_hits(f, g) for g in ign):
            return False
        return any(path_hits(f, g) or path_hits(g, f) for g in keep)
    return owned


def stray_files(c: Ctx, tid: str, leaf: str, onto: str, sha: str) -> list[str]:
    """段の枝に入れる木 sha が、今の先頭 onto から変えるファイルのうち、葉の持ち物（changes:・tests:・carry:・changes-add・
    range-fix --allow・自分の md）の外の物。生成物（changes_ignore）と足すだけの台帳（catch_up.union）は段で作り直すので数えない。
    入り方（squash・段の側の直し）に依らず、入る木そのものを見る（2026-12-05 PM12・範囲の回 #180 の static・spec の赤）"""
    owned = holdings(c, tid, leaf)
    skip = [*(c.cfg.get("changes_ignore") or []), *((c.cfg.get("catch_up") or {}).get("union") or [])]
    files = [f for f in git(c.root, "diff", "--name-only", "--no-renames", onto, sha).splitlines() if f.strip()]
    return sorted(f for f in files if not owned(f) and not any(path_hits(f, g) for g in skip))


def prev_held(c: Ctx, prev: str | None, entered: str | None, files) -> set[str]:
    """3 方向の元に「前に入れた版」（prev：前に入れた葉か段の先頭・entered：入れたコミット）を使うファイル（葉の入れ直しと統合の枝の段の入れ直しの
    1 つの決まり）：前の入れで実際に運んだファイル（入れたコミットの差にある）で、入れたコミットと前の版の有る無しが同じ物だけ。ほかは今の
    分かれ目を元にする。運んでいないファイルを前の版で元に置くと、段の枝がもともと持っていた版との差が「葉は変えていない」に見えて
    葉の替えが落ち（2026-12-02 K-1366 の入れ直しが空のコミット）、本線を取り込んだ葉の今の版がまるごと「葉の変更」に見えてほかの葉の替えを
    戻した（同 K-1377 の carry: が K-1372 の替えを消した）。入れたコミットで無くなった物は前の入れで落ちた物（分かれ目から入れ直す）"""
    if not prev or not entered:
        return set()
    moved = set(git(c.root, "diff", "--name-only", "--no-renames", f"{entered}^", entered, check=False).splitlines())
    has = lambda rev, f: subprocess.run(["git", "-C", str(c.root), "cat-file", "-e", f"{rev}:{f}"], capture_output=True).returncode == 0  # noqa: E731
    return {f for f in files if f in moved and has(entered, f) == has(prev, f)}


def removes_field(c) -> str:
    return (c.cfg.get("cut") or {}).get("removes_field") or "removes"


def pending_removes(c: Ctx, tid: str, leaf: str, onto: str) -> list[str]:
    """葉が消すと決めた物（チケットの頭の欄 removes:・ファイル・フォルダ・glob・changes: にも在る＝持ち物）に当たるファイルのうち、葉の木にも本線との
    分かれ目にも無く、段の枝 onto に在る物（ほかの葉が段で作った）。分かれ目 → 葉の差（net_changed）には出ないので、ここだけで拾う
    （design.md「段で作られた物を消す」）。removes: に書いていない物は、葉の木に無くても消さない（勝手に消さない）"""
    import shared  # noqa: PLC0415
    md = (shared.show(c.root, leaf, c.ticket_path(tid, pathlib.Path(".")).as_posix()) or b"").decode("utf-8", "replace")
    want = header_list(md, removes_field(c)) or []
    if not want:
        return []
    owned = holdings(c, tid, leaf)
    kept = {*tree_files(c.root, leaf, want), *tree_files(c.root, git(c.root, "merge-base", c.mainline, leaf), want)}
    return sorted(f for f in tree_files(c.root, onto, want) if owned(f) and f not in kept)


def reverted(c: Ctx, prev: str | None, entered: str | None, leaf: str, fork: str, owned, files) -> set[str]:
    """前に段の枝へ入れた（入れたコミットの差にある）持ち物のうち、今の葉で分かれ目の版に戻した物。分かれ目からの差（net_changed）には出ないので、
    ここで「入れる物」に数え、3 方向の元を前に入れた葉の版にする：段の枝でもこの葉の変えだけが分かれ目に戻り、ほかの葉の変えは残る
    （2026-12-04 v1.0.4 K-1488・K-1423 が本体への直の足しを断片に移して戻したのに、段の枝に前の行が残った）"""
    if not prev or not entered:
        return set()
    blob = lambda rev, f: git(c.root, "rev-parse", "-q", "--verify", f"{rev}:{f}", check=False)  # noqa: E731
    moved = set(git(c.root, "diff", "--name-only", "--no-renames", f"{entered}^", entered, check=False).splitlines())
    return {f for f in moved if f.strip() and f not in files and owned(f) and blob(leaf, f) == blob(fork, f) and blob(prev, f) != blob(leaf, f)}


def pending_adds(c: Ctx, tid: str, leaf: str, onto: str) -> list[str]:
    """葉の持ち物で、葉が足した（分かれ目に無い）のに段の枝 onto に無い物（前の入れで持ち物から落ちた・後から changes-add で持ち物に足した・
    2026-12-04 v1.0.4 K-1408 の [id]/page.tsx が段の枝に一度も入らず web-build が 4 回同じ赤）。あれば入れ直す（stageq.ready）"""
    fork = git(c.root, "merge-base", c.mainline, leaf)
    owned = holdings(c, tid, leaf)
    has = lambda rev, f: subprocess.run(["git", "-C", str(c.root), "cat-file", "-e", f"{rev}:{f}"], capture_output=True).returncode == 0  # noqa: E731
    mine = flow_mod.net_changed(c, c.root, flow_mod.own_changes(c.root, f"{fork}..{leaf}"), leaf, fork)
    lost = [f for f in mine if owned(f) and has(leaf, f) and not has(fork, f) and not has(onto, f)]
    if not lost:
        return []
    key = removes_field(c)   # ほかの葉が消すと決めた物は入れ直さない（消しと足しを行き来させない・フォルダ・glob も）
    gone = [g for ln in git(c.root, "grep", "-h", "-e", f"^{key}:", onto, "--", c.cfg["tickets"]["dir"], check=False).splitlines() for g in header_list(ln, key) or []]
    return sorted(f for f in lost if not any(path_hits(f, g) for g in gone))


def cut_drift(c: Ctx, tid: str, onto: str) -> tuple[str, str | dict, list[str]]:
    """段の枝に入った葉の切る段の持ち物（チケットの md と試験・flow_take.cut_held）に、切る段の精査済みの版が足す物が有るか（正本は切る段だけ・
    R-241）。1 つの規則 common.adds：元＝持ち込んだ版・相手＝段の枝・こちら＝精査済みの版。("", "", []) 足す物なし／
    ("enter", {ファイル: 合わせた版}, ファイル) 次の --queue で合わせた版で入れ直す（段の枝のほかの葉の行は残る）／
    ("stop", 訳, ファイル) ぶつかる（段の枝にだけ在る行と切る段の直しが同じ所）：先に切る段に取り込ませる"""
    st = c.load()
    x, cr = (st.get("tickets") or {}).get(tid) or {}, (st.get("cut_reviews") or {}).get(tid)
    if not (x.get("cut") and cr and cr.get("sha")):
        return "", "", []
    fixed = __import__("rangefix").accepted(x)        # 範囲の回の赤の直しの版は切る段に戻さない（R-255）
    stage = lambda f: git(c.root, "rev-parse", "-q", "--verify", f"{onto}:{f}", check=False)  # noqa: E731
    held = [f for f in flow_mod.cut_held(c, tid, cr["blobs"]) if stage(f) and stage(f) != fixed.get(f)]   # 段の枝にまだ無い物は入れる道が運ぶ
    got = adds(c.root, held, x.get("cut_blobs") or {}, onto, cr["blobs"])
    clash = sorted(f for f, (kind, _m) in got.items() if kind == "clash")
    if clash:
        text = lambda b: set(subprocess.run(["git", "-C", str(c.root), "cat-file", "-p", b], capture_output=True, text=True).stdout.splitlines()) if b else set()  # noqa: E731
        only = {f: sorted(ln for ln in text(stage(f)) - text(cr["blobs"][f]) if ln.strip()) or ["（消した・同じ行）"] for f in clash}
        return "stop", (f"{tid} の切る段の持ち物が切る段で精査し直されたが、段の枝にだけ在る行がある（切る段を正本に保つ・R-241）："
                        + " ／ ".join(f"{f}：{len(ls)} 行（{ls[0][:50]}）" for f, ls in only.items())
                        + "。先に切る段に取り込んで cut-review をやり直す"), clash
    return ("enter", {f: m for f, (_k, m) in got.items()}, sorted(got)) if got else ("", "", [])


def squash(c: Ctx, tid: str, branch: str, onto: str | None = None) -> str:
    """葉の持ち物の変更だけを 1 つにしたコミット（決め 4）。入れるのは、持ち物のうち葉の自分の線のコミットが変え（flow.own_changes・
    合わせのコミットの中の書き換えも）、分かれ目の版から実際に変えたファイルだけ（flow.net_changed）。3 方向の元は
    ファイルごとに 1 つの決まり（段の枝がもう持っている版）：前の版で自分で変えて入れた物はその版（prev_held・同じ葉の入れ直し）、
    机の写しの md・設計図は写しの版、ほかは本線と葉の分かれ目の版。葉の新しいファイル・自分の試験は段の枝にまだ無いので元に置かない
    （置くと「変わっていない」と見て入らなかった・K-571・K-1005）。葉の履歴は持ち込まない。
    段の枝 onto を渡せば、葉が消すと決めた段の枝にだけ在る物（pending_removes）は、元に onto の版を置き葉の側に無いので、消しとして入る"""
    import shared  # noqa: PLC0415
    import tempfile  # noqa: PLC0415
    leaf = git(c.root, "rev-parse", branch)
    fork = git(c.root, "merge-base", c.mainline, leaf)
    x = (c.load().get("tickets") or {}).get(tid) or {}
    sd = x.get("staged") or {}
    prev, entered = (None, None) if sd.get("redo") else (sd.get("leaf"), sd.get("sha"))
    placed = (x.get("placed") or {}).get("commits") or []
    from_desk = {f: cm for cm in reversed(placed) for f in git(c.root, "diff", "--name-only", "--no-renames", f"{cm}^", cm, check=False).splitlines() if f.strip()}
    owned = holdings(c, tid, leaf)
    md_path = c.ticket_path(tid, pathlib.Path(".")).as_posix()
    files = sorted(f for f in flow_mod.net_changed(c, c.root, flow_mod.own_changes(c.root, f"{fork}..{leaf}"), leaf, fork) if owned(f))
    gone = set(pending_removes(c, tid, leaf, onto)) if onto else set()
    back = reverted(c, prev, entered, leaf, fork, owned, files)
    kind, drift, _f = cut_drift(c, tid, onto) if onto else ("", "", [])
    drift = drift if kind == "enter" else {}         # 段に入った後に切る段で精査し直した持ち物：段の枝の版と 3 方向で合わせた版（R-241）
    put = placing(c, tid, x, leaf, fork, onto, owned) if onto else {}
    files = sorted({*files, *gone, *back, *put, *drift})

    again = prev_held(c, prev, entered, files) | back

    def base_of(f: str) -> str | None:               # その版を元に置く rev（None なら分かれ目のまま）
        if f in gone or f in drift:                   # 段の枝の版を元に：消し・合わせた版への入れ替え
            return onto
        if f in put:                                  # 切る段の版を置く（placing の元）
            return put[f]
        if f in again:
            return prev
        if f in from_desk and f != md_path and (shared.is_ticket_md(c, f) or shared.is_shared(c, f)):   # 写しは葉が始めた版
            return from_desk[f]
        return None

    def tree(pick) -> str:                            # 分かれ目の木に、持ち物だけ pick(f) の版を置いた木
        with tempfile.TemporaryDirectory() as d:
            env = {**os.environ, "GIT_INDEX_FILE": str(pathlib.Path(d) / "index")}
            run = lambda *a: subprocess.run(["git", "-C", str(c.root), *a], env=env, capture_output=True, text=True, check=True).stdout  # noqa: E731
            run("read-tree", fork)
            for f in files:
                rev = pick(f)
                if not rev:
                    continue
                ent = ["100644", "blob", rev[5:]] if rev.startswith("blob:") else run("ls-tree", rev, "--", f).split()
                run(*(["update-index", "--add", "--cacheinfo", f"{ent[0]},{ent[2]},{f}"] if ent else ["update-index", "--force-remove", "--", f]))
            return run("write-tree").strip()
    st = c.load()
    held = flow_mod.held_tests(c, pathlib.Path(x["worktree"]), tid) if x.get("worktree") else set()
    lb = lambda f: git(c.root, "rev-parse", "-q", "--verify", f"{leaf}:{f}", check=False)  # noqa: E731
    fixed = __import__("rangefix").accepted(x)
    pin = {f: x["cut"] for f in files if f in held and flow_mod.stale_held(c, st, tid, f, lb(f)) and lb(f) != fixed.get(f)}
    pin.update({f: f"blob:{m}" for f, m in drift.items()})   # 古い版のままの持ち物の試験は切る段の今の精査済みの版
    bases = {f: base_of(f) for f in files}
    base = git(c.root, "commit-tree", tree(bases.get), "-p", fork, "-m", f"{tid} squash: 元（段の枝が持つ版）") if any(bases.values()) else fork
    return git(c.root, "commit-tree", tree(lambda f: pin.get(f, leaf)), "-p", base, "-m", f"{tid} squash: 葉の持ち物（{len(files)} ファイル）")


def place_field(c: Ctx) -> str:
    return (c.cfg.get("cut") or {}).get("place_field") or "place_cut"


def place_list(c: Ctx, tid: str, leaf: str) -> list[str]:
    """葉の頭の欄 place_cut:（切る段の版を、分かれ目の版でも置くと書いた道・2026-12-05 PM11 案 B）"""
    import shared  # noqa: PLC0415
    md = (shared.show(c.root, leaf, c.ticket_path(tid, pathlib.Path(".")).as_posix()) or b"").decode("utf-8", "replace")
    return header_list(md, place_field(c)) or []


def place_problems(c: Ctx, tid: str, x: dict, leaf: str) -> list[str]:
    """place_cut: に書いた道が葉の持ち物（changes:・作る段で足した物）に無い・葉の版が切る段の今の版と違うなら赤"""
    import stageq  # noqa: PLC0415
    want = place_list(c, tid, leaf)
    if not want:
        return []
    owned = holdings(c, tid, leaf)
    cut = stageq.stage_of(tid, x)
    out = [f"{place_field(c)} の {f} が葉の持ち物（changes:）に無い" for f in want if not owned(f)]
    if not cut or not git(c.root, "rev-parse", "-q", "--verify", f"refs/heads/{cut}", check=False):
        return out + [f"{place_field(c)} を書いたのに葉の切る段の枝が無い（切る段の版を置けない）"]
    return out + [f"{place_field(c)} の {f} の葉の版が切る段 {cut} の今の版と違う（置くのは切る段の版だけ）" for f in sorted(off_cut(c, x, leaf, cut, [f for f in want if owned(f)]))]


def off_cut(c: Ctx, x: dict, leaf: str, cut: str, files) -> set[str]:
    """files のうち、葉の版が切る段の今の版と合わない物（1 つの規則を両向きに：葉が切る段の版に足した物が有る（段の枝から取り込んだ行は数えない）か、
    切る段の版が葉に足す物が有る（葉にまだ無い））"""
    import stageq  # noqa: PLC0415
    ib = git(c.root, "rev-parse", "-q", "--verify", f"refs/heads/{stageq.branch_of(cut)}", check=False)
    return {*adds(c.root, files, fork_of(c.root, x, ib or c.mainline, leaf), cut, leaf), *adds(c.root, files, git(c.root, "merge-base", cut, leaf), leaf, cut)}


def placing(c: Ctx, tid: str, x: dict, leaf: str, fork: str, onto: str, owned) -> dict[str, str | None]:
    """切る段の版を置く物（2026-12-05 PM11・K-1509）→ 3 方向の元：葉の持ち物の設計図（チケットの md・cut.shared）を葉が自分のコミットで触り、葉の版が切る段の枝の今の版と合い（off_cut）、
    段の枝にまだ入っていない物（1 つの規則 common.adds・元は分かれ目）。正本は切る段の枝だけ（R-241）なので、机の写しが同じ版でも（from_desk）
    元を写しにせず分かれ目にする：段の枝のほかの葉の行は残り、同じ所ならぶつかりとして段の側で直す。切る段の版が分かれ目の版と同じ物は
    足す物が無いので置かない（葉が分かれ目に戻しても段の枝の新しい版は戻さない・K-642・test_e57 の決め）。
    例外は葉の頭の欄 place_cut: に書いた道だけ（分かれ目の版でも置く・元は段の枝の版・PM11 案 B）"""
    import shared  # noqa: PLC0415
    import stageq  # noqa: PLC0415
    cut = stageq.stage_of(tid, x)
    if not cut or not git(c.root, "rev-parse", "-q", "--verify", f"refs/heads/{cut}", check=False):
        return {}
    blob = lambda rev, f: git(c.root, "rev-parse", "-q", "--verify", f"{rev}:{f}", check=False)  # noqa: E731
    named = set(place_list(c, tid, leaf))
    cand = [f for f in {*flow_mod.own_changes(c.root, f"{fork}..{leaf}"), *named} if owned(f)
            and (f in named or shared.is_ticket_md(c, f) or shared.is_shared(c, f))]   # 机の写しに置く物（設計図）だけ
    cand = [f for f in cand if f not in off_cut(c, x, leaf, cut, cand)]   # 葉の版が切る段の版（段の枝から取り込んだ行は残す）
    return {**{f: None for f in adds(c.root, [f for f in cand if f not in named], fork, onto, leaf)},
            **{f: onto for f in cand if f in named and blob(onto, f) != blob(leaf, f)}}


def leaf_version(c: Ctx, tid: str, branch: str, onto: str | None = None) -> str:
    """葉を段の枝に合わせる版。作った人が段の側で直した（fixed）なら直した木（親は直した時の段の先頭＝3 方向の元）：段の枝が先に進んでも
    直しを捨てず、直した後に入った所とだけ合わせる（同じ段を何人も同時に直す）。直していなければ squash"""
    fx = ((c.load().get("tickets") or {}).get(tid) or {}).get("fixing") or {}
    sha = (fx.get("done") or {}).get("sha")
    sq = squash(c, tid, branch, onto)
    th = fx.get("theirs")
    same = th and all(tree_of(c.root, f"{a}{p}") == tree_of(c.root, f"{sq}{p}") for a in [th] for p in ("", "^"))
    return sha if sha and fx.get("leaf") == git(c.root, "rev-parse", branch) and same else sq   # 直した木は、その時の持ち物（squash）が今と同じときだけ

def _merge_in(c: Ctx, tid: str, wt: pathlib.Path, onto: str) -> tuple[list[str], list[str]]:
    """段の枝（wt）に onto（本線）を合わせる（--no-commit・前に解いた形を組ごとに当てる・決め 3）。生成物は本線の版（段の枝で作り直す）・
    足すだけの台帳は両方の行・設計図は merge_path。(解けないファイル, 記録で解けたファイル)"""
    import shared  # noqa: PLC0415
    run = _git_in(wt)
    run(*RERERE, "merge", "--no-ff", "--no-commit", onto)
    base = run("merge-base", "HEAD", onto).stdout.strip()
    bad, solved = [], []
    known = choices(c)
    union = (c.cfg.get("catch_up") or {}).get("union") or []
    for f in [f for f in run("diff", "--name-only", "--diff-filter=U").stdout.splitlines() if f.strip()]:
        b, o, t = shared.show(wt, base, f), shared.show(wt, "HEAD", f), shared.show(wt, onto, f)
        key = choice_key(wt, base, onto, f)
        if key in known:                              # 段リーダーが前に解いた形（元・段の枝・相手の版がそっくり同じ組だけ）
            body = None if known[key] is None else subprocess.run(["git", "-C", str(c.root), "cat-file", "blob", known[key]], capture_output=True, check=True).stdout
            solved.append(f)
        elif any(path_hits(f, g) for g in c.cfg.get("changes_ignore") or []):
            body = t
        elif any(path_hits(f, g) for g in union) and o is not None and t is not None:
            seen = set(t.splitlines())
            body = t + (b"" if t.endswith(b"\n") or not t else b"\n") + b"".join(ln + b"\n" for ln in o.splitlines() if ln not in seen)
        elif shared.is_shared(c, f):
            body, how = shared.merge_path(c, f, b, o, t)
            if how == "clash":
                bad.append(f)
                continue
        else:
            bad.append(f)
            continue
        if body is None:
            (wt / f).unlink(missing_ok=True)
        else:
            (wt / f).write_bytes(body)
        run("add", "--", f)
    return bad, solved


def merge_leaf(c: Ctx, wt: pathlib.Path, sq: str, use_known: bool = True) -> tuple[list[str], list[str]]:
    """wt（段の枝の先頭）に葉の squash を 3 方向で合わせる。元は git の履歴の合わせ目でなく「本線と葉の分かれ目」（squash の親）：段の枝の
    履歴にこの葉の古い版があっても、ぶつかっていない持ち物が段の版に戻らない。前に直した形は、ぶつかりの組（元・段・葉の版）が
    そっくり同じときだけ当てる（.ticket-flow/resolutions.json）。git rerere は使わない：衝突の塊が同じなら周りが違う別の組にも当たり、
    前の形で記録した切れ端の直し方を当てて構文を壊した。(解けないファイル, 当てて解けたファイル)"""
    run = _git_in(wt)
    base = run("rev-parse", f"{sq}^").stdout.strip()
    r = run("read-tree", "-m", "-u", base, "HEAD", sq)
    if r.returncode != 0:
        raise Clash(f"段の枝と葉の持ち物を合わせられない：{(r.stdout + r.stderr).strip()[:300]}")
    run("hash-object", "-w", "/dev/null")             # 両方が足したファイルの空の元（無いと git-merge-one-file が合わせずに片方を置く）
    run("merge-index", "-o", "-q", "git-merge-one-file", "-a")
    solved = []
    known = choices(c) if use_known else {}            # 段の精査が差し戻した葉は、前の直し方を当てない（落とした形がまた当たる）
    for f in unmerged(wt):
        key = choice_key(wt, base, sq, f)
        if key in known:
            body = known[key]
            if body is None:
                run("rm", "-q", "-f", "--", f)
            else:
                (wt / f).parent.mkdir(parents=True, exist_ok=True)
                (wt / f).write_bytes(subprocess.run(["git", "-C", str(c.root), "cat-file", "blob", body], capture_output=True, check=True).stdout)
                run("add", "--", f)
            solved.append(f)
    return unmerged(wt), sorted(set(solved))


def unmerged(wt: pathlib.Path) -> list[str]:
    return sorted({f for f in _git_in(wt)("diff", "--name-only", "--diff-filter=U").stdout.splitlines() if f.strip()})


def choice_key(wt: pathlib.Path, base: str, sq: str, f: str) -> str:
    """ぶつかりの組の印：元・段の枝（wt の HEAD）・葉の版のそれぞれの中身の印"""
    v = lambda rev: _git_in(wt)("rev-parse", "-q", "--verify", f"{rev}:{f}").stdout.strip() or "-"  # noqa: E731
    return f"{f}|{v(base)}|{v('HEAD')}|{v(sq)}"


def choices(c: Ctx) -> dict:
    p = c.state_path.parent / "resolutions.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else {}


def remember(c: Ctx, wt: pathlib.Path, keys: dict[str, str]) -> None:
    """作った人が直した形を、ぶつかりの組の印ごとに残す（直した版の中身の印か、消したなら None）"""
    p = c.state_path.parent / "resolutions.json"
    with c.locked():
        got = choices(c)
        for f, key in keys.items():
            got[key] = git(wt, "hash-object", "-w", f) if (wt / f).is_file() else None
        p.write_text(json.dumps(got, ensure_ascii=False, indent=1), encoding="utf-8")


def enter_leaf(c: Ctx, tid: str, wt: pathlib.Path, onto: str, sq: str) -> list[str]:
    """wt（段の枝の先頭 onto）に葉の squash を合わせ、親が onto 1 つだけのコミットにする（決め 4）。解けないぶつかりは Clash"""
    redo = bool((((c.load().get("tickets") or {}).get(tid) or {}).get("staged") or {}).get("redo"))
    bad, solved = merge_leaf(c, wt, sq, use_known=not redo)
    if bad:
        raise Clash(f"段の枝 {onto[:8]} と合わせると同じ所がぶつかる：{', '.join(bad[:8])}", bad)
    _git_in(wt)("add", "-A")
    commit_one(c, wt, onto, f"{tid} merge: 葉の持ち物を段の枝に入れる")
    return solved


def commit_one(c: Ctx, wt: pathlib.Path, onto: str, msg: str) -> str:
    """wt の今の木を、親が onto 1 つだけのコミットにして wt をそこへ移す（葉の履歴を段の枝に持ち込まない）"""
    run = _git_in(wt)
    tree = run("write-tree").stdout.strip()
    sha = run("commit-tree", tree, "-p", onto, "-m", msg).stdout.strip()
    run("merge", "--quit")
    run("update-ref", "--no-deref", "HEAD", sha)
    run("read-tree", "--reset", sha)
    return sha


def catch_up(c: Ctx, tid: str, wt: pathlib.Path, onto: str | None = None, label: str | None = None) -> list[str]:
    """段の枝（wt）に onto（本線）を合わせてコミットする（段の全部の CI の木・決め 3）。解けないぶつかりは Clash
    （段リーダーが段の側で直す）。記録した解き方で解けたファイルを返す"""
    onto = onto or c.mainline
    if subprocess.run(["git", "-C", str(wt), "merge-base", "--is-ancestor", onto, "HEAD"]).returncode == 0:
        return []
    run = _git_in(wt)
    bad, solved = _merge_in(c, tid, wt, onto)
    if bad:
        run("merge", "--abort")
        raise Clash(f"{label or onto[:8]} と合わせると同じ所がぶつかる：{', '.join(bad[:8])}", bad)
    run("add", "-A")
    label = label or (c.mainline if onto == c.mainline else f"段の枝 {onto[:8]}")
    r = run("commit", "-q", "-m", f"{tid} merge: {label} を取り込む")
    if r.returncode != 0:
        run("merge", "--abort")
        raise Clash(f"取り込みのコミットができない：{r.stderr.strip()[:300]}")
    return solved


def prepare(c: Ctx, tid: str, wt: pathlib.Path, theirs: str, leaf: bool = False) -> list[str]:
    """段の側で直す作業場所 wt に theirs（葉なら squash：merge_leaf）を合わせ、解く物（ぶつかったファイル）を返す"""
    redo = bool((((c.load().get("tickets") or {}).get(tid) or {}).get("staged") or {}).get("redo"))
    return merge_leaf(c, wt, theirs, use_known=not redo)[0] if leaf else _merge_in(c, tid, wt, theirs)[0]

def run_regen(c: Ctx, wt: pathlib.Path) -> str | None:
    """生成物の作り直し（設定 catch_up.regen）を wt で流す 1 つの所（段の枝で 1 回だけ：段の全部の CI の前・決め 1）。落ちたらその訳"""
    v = (c.cfg.get("catch_up") or {}).get("regen")
    env = {**os.environ, "TICKET_FLOW_MERGE": "1", "PYTHONDONTWRITEBYTECODE": "1"}   # 作り手が __pycache__ を断片の置き場に残すと次の作り手が落ちる（K-948）
    for cmd in ([v] if isinstance(v, str) else list(v or [])):   # 命令の並び（切る段の持ち物から作る生成物も全部ここ・入れ直した後も同じ段で回る）
        r = subprocess.run(["bash", "-c", str(cmd)], cwd=wt, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if r.returncode != 0:
            return f"作り直しの命令（catch_up.regen：{cmd}）が落ちた：{(r.stdout + r.stderr).strip()[-300:]}"
    return None


def fast_forward(c: Ctx, branch_or_sha: str) -> str:
    """本線を早送りで進める（本線を進めるのはここだけ）。進めた後の先頭を返す"""
    if git(c.root, "rev-parse", "--abbrev-ref", "HEAD") != c.mainline:
        raise FlowError(f"主の作業場所が本線（{c.mainline}）にいない")
    union = (c.cfg.get("catch_up") or {}).get("union") or []
    dirty = sorted({l for l in (git(c.root, "diff", "--name-only") + "\n" + git(c.root, "diff", "--name-only", "--cached")).splitlines() if l.strip()})
    held = {}
    if dirty:
        # 足されるだけの台帳（catch_up.union・例：答えの記録）だけが変わっているなら、行を控えて本線の版に戻し、進めた後に和で戻す。
        # ほかの変更があれば止める（2026-11-23）
        if not all(any(path_hits(f, g) for g in union) for f in dirty):
            raise FlowError("主の作業場所にコミットしていない変更がある。片付けてから")
        for f in dirty:
            held[f] = (c.root / f).read_text(encoding="utf-8")
            (c.root / f).write_text(git(c.root, "show", f"HEAD:{f}") + "\n", encoding="utf-8")
        if git(c.root, "status", "--porcelain", "--untracked-files=no"):
            raise FlowError("主の作業場所にコミットしていない変更がある（足されるだけの台帳を本線の版に戻せない）。片付けてから")
    env = {**os.environ, "TICKET_FLOW_MERGE": "1"}
    r = subprocess.run(["git", "-C", str(c.root), "merge", "--ff-only", "-q", branch_or_sha], env=env, capture_output=True, text=True, encoding="utf-8", errors="replace")
    for f, text in held.items():
        now = (c.root / f).read_text(encoding="utf-8") if (c.root / f).exists() else ""
        seen = set(now.splitlines())
        extra = [l for l in text.splitlines() if l and l not in seen]
        (c.root / f).write_text(now + ("" if now.endswith("\n") or not now else "\n") + "".join(l + "\n" for l in extra), encoding="utf-8")
    if r.returncode != 0:
        raise FlowError(f"早送りできない：{r.stderr.strip()[:300]}")
    return git(c.root, "rev-parse", "HEAD")


def push_mainline(c: Ctx) -> str | None:
    """本線を GitHub に上げる：本線の上げ先（remote_mainline）と staging の元の枝（stage.staging_branch）に同じ版を 1 回で。
    上げ先と staging の元が違うプロジェクトで、本線に入れた段が staging に出なかった（2026-11-30）。上げられなければ理由を返す"""
    remote_ref = c.cfg.get("remote_mainline") or c.mainline
    sb = str((c.cfg.get("stage") or {}).get("staging_branch") or "none").strip()
    refs = list(dict.fromkeys([remote_ref] + ([sb] if sb.lower() != "none" else [])))
    p = subprocess.run(["git", "-C", str(c.root), "push", "-q", c.cfg["remote"], *(f"{c.mainline}:refs/heads/{r}" for r in refs)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    for r in sorted({t["remote"] for t in c.ci_targets} - {c.cfg["remote"]}) if p.returncode == 0 else []:
        # CI を別のリポジトリ（置き場）で流す：全部の置き場の本線も進める（workflow と範囲の元）
        subprocess.run(["git", "-C", str(c.root), "push", "-q", r, f"{c.mainline}:refs/heads/{remote_ref}"], capture_output=True)
    return None if p.returncode == 0 else p.stderr.strip()[:300]


def main() -> int:
    if sys.argv[1:2] != ["--queue"]:
        print(__doc__)
        return 2
    import mergeq  # noqa: PLC0415
    import pmcall  # noqa: PLC0415
    whole = not {"--show", "--stage"} & set(sys.argv[2:])   # PM のくり返しの印（段だけ・見るだけは数えない・R-067）
    try:
        c = Ctx(".")
        if whole:
            pmcall.beat(c, "queue")
        try:
            return mergeq.main(c, sys.argv[2:])
        finally:
            if whole:
                pmcall.beat(c, "queue", ended=True)
    except FlowError as e:
        print(f"止めた — {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
