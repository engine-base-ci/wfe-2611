"""本線に入り済みの段を締める（2026-12-06 PM13：v1.0.4 は段の全部の回が緑で本線に入ったのに、葉ごとの止めで残りがそろわず、
stage.hold を外すと全部の回を出し直す形になった）。列（stageq.run）の頭で 1 回見る。

  段の枝 i/<版> が本線の歴史に入っていて（merge-base --is-ancestor）、段の枝に入った葉が 1 本以上ある段は、締める：
  段の葉（済んでいない物）のうち、今の版のまま段の枝に入りその入れたコミットが本線に在る葉と、葉が自分で変えた持ち物の今の版が
  全部本線に在るか本線の歴史に一度入っていた葉を done にし、
  締めた記録（closed・via: landed）を書き、段の枝と done の葉の作業場所を消す。回は出さない（hold を外しても）。
  持ち物が本線に無い葉は done にせず、訳を出して PM を呼ぶ（その葉の仕事は本線に入っていない）
"""
from __future__ import annotations

from common import Ctx, git, now, record, remove_worktree


def _anc(c: Ctx, a: str, b: str) -> bool:
    import subprocess  # noqa: PLC0415
    return subprocess.run(["git", "-C", str(c.root), "merge-base", "--is-ancestor", a, b], capture_output=True).returncode == 0


def close(c: Ctx, cut: str) -> bool:
    """締めたら True（列はこの段で回を出さない）"""
    import flow_checks as flow_mod  # noqa: PLC0415
    import merge as merge_mod  # noqa: PLC0415
    import pmcall  # noqa: PLC0415
    import rangefix  # noqa: PLC0415
    import stageq  # noqa: PLC0415
    ib = stageq.branch_of(cut)
    head = git(c.root, "rev-parse", "-q", "--verify", f"refs/heads/{ib}", check=False)
    main = git(c.root, "rev-parse", c.mainline)
    st = c.load()
    mine = {t: y for t, y in st["tickets"].items() if stageq.stage_of(t, y) == cut and y.get("stage") != "done"}
    staged = [y["staged"]["sha"] for y in mine.values() if (y.get("staged") or {}).get("sha")]
    if not head or not staged or not _anc(c, head, main) or not all(_anc(c, s, main) for s in staged):
        return False
    done, left = [], {}
    for tid, y in sorted(mine.items()):
        tip = git(c.root, "rev-parse", y["branch"])
        st_ = y.get("staged") or {}
        if st_.get("leaf") == tip and _anc(c, st_["sha"], main):   # 今の版のまま段の枝に入り、その入れたコミットが本線に在る＝仕事は全部本線に在る
            done.append(tid)                                        # （同じファイルをほかの葉も変えると、本線の版は葉の版と一致しない）
            continue
        fork = git(c.root, "merge-base", c.mainline, tip)
        owned = merge_mod.holdings(c, tid, tip)
        files = [f for f in flow_mod.net_changed(c, c.root, flow_mod.own_changes(c.root, f"{fork}..{tip}"), tip, fork) if owned(f)]
        diff, old = rangefix._behind(c, main, tip, files)   # noqa: SLF001  本線の版か、本線の歴史に一度入った版なら入った扱い
        miss = [f for f in diff if f not in old]
        if miss:
            left[tid] = miss
        else:
            done.append(tid)
    with c.locked() as s2:
        for tid in done:
            y = s2["tickets"][tid]
            y.pop("staged", None)
            record(y, y.get("stage") or "merge", "done", "PM", f"段 {stageq.stage_name(cut)} の枝が本線 {main[:8]} に入り済み（回は出さない）")
            y["merged_sha"] = main
        if not left:
            s2.setdefault("closed", {})[stageq.stage_name(cut)] = {"at": now(), "mainline": main, "via": "landed", "stage_tip": head}
            (s2.get("stage_wait") or {}).pop(cut, None)
    for tid in done:
        why = remove_worktree(c.root, st["tickets"][tid].get("worktree") or "")
        if why:
            pmcall.raise_call(c, "worktree", tid, f"{tid} は done だが作業場所を消せなかった（{why}）。中身を見て片付ける")
    if left:
        say = (f"段 {stageq.stage_name(cut)} の枝は本線に入り済みだが、持ち物が本線に無い葉がある（done にしない）："
               + " ／ ".join(f"{t}（{', '.join(fs[:4])}）" for t, fs in left.items()) + "。その葉の仕事を次の段で入れるか、要らなければ drop する")
        pmcall.raise_call(c, "stage", cut, say)
        print(say, flush=True)
        return bool(done)
    import subprocess  # noqa: PLC0415
    subprocess.run(["git", "-C", str(c.root), "branch", "-D", ib], capture_output=True)
    print(f"段 {stageq.stage_name(cut)} は本線 {main[:8]} に入り済み：締めた（葉 {len(done)} 本を done・回は出さない）", flush=True)
    return True
