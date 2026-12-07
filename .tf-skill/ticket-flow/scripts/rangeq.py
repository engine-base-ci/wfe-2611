"""範囲の回は段の葉がそろうのを待たない（2026-12-04 代表・R-234）。

段の枝に新しく入った葉があれば、残りの葉（直し中・ぶつかり中）を待たずに、今の段の枝で範囲の回を出す（範囲は入った葉の分）。
緑の葉はその版（段の枝に入れた葉の版）で確定にし、後から入った葉・入れ直した葉の分だけを次の範囲の回で流す。赤はその場で
段の CI の赤と同じ道（赤の行の葉を戻し、落ちた組ごとの直しの割り当て・stageq.settle）。全部の回は、段の葉が全部そろい、全部の葉の範囲が
今の版で緑のときだけ 1 回（stageq.settle）。CI の台の空きは ci_slots（ci.dispatch_and_wait）が見る。PM の待ちの判断に頼らず merge.py --queue が出す。
"""
from __future__ import annotations

import os
import time

import ci as ci_mod
from common import Ctx, FlowError, git, now


def proven(c: Ctx, key: str, st: dict | None = None) -> dict:
    """範囲の回で緑を確かめた葉：{葉: その時の葉の版}"""
    return ((st or c.load()).get("range_proven") or {}).get(key) or {}


def todo(c: Ctx, key: str, st: dict, leaves: list[str]) -> list[str]:
    """まだ今の版で範囲の回を通っていない葉"""
    pv = proven(c, key, st)
    return [t for t in leaves if pv.get(t) != ((st["tickets"][t].get("staged") or {}).get("leaf"))]


def mark(c: Ctx, key: str, leaves: list[str]) -> None:
    with c.locked() as st:
        pv = st.setdefault("range_proven", {}).setdefault(key, {})
        for t in leaves:
            pv[t] = (st["tickets"][t].get("staged") or {}).get("leaf")


def early(c: Ctx, cut: str, back: dict) -> bool:
    """段の葉がそろう前の範囲の回（入った葉のうち、まだ今の版で通っていない葉があれば）。出したら True"""
    import decided  # noqa: PLC0415
    import stageq  # noqa: PLC0415
    rng = str((c.cfg.get("ci") or {}).get("stage_range_scope") or "") if decided.need(c, "R-004") else ""
    if not rng or rng == "full":
        return False
    if decided.need(c, "R-254"):                     # 葉ごとの CI が葉を確かめる：範囲の回は葉が全部そろってから 1 回（2026-12-05 代表「次から変えろ」）
        return False
    st = c.load()
    if any(y.get("ci_red") and stageq.stage_of(t, y) == cut for t, y in st["tickets"].items()):
        return False                                 # 前の回の赤を持つ葉の直しがまだ段の枝に入っていない：同じ赤をもう一度出さない（R-238）
    import stagefix  # noqa: PLC0415
    if stagefix.read_wait(c, cut, st):
        return False                                 # 段の側で解いた直しを読む前は範囲の回も出さない（全部の回と同じ・R-249）
    import merge as merge_mod  # noqa: PLC0415
    tip = git(c.root, "rev-parse", "-q", "--verify", f"refs/heads/{stageq.branch_of(cut)}", check=False)
    if tip and any(merge_mod.cut_drift(c, t, tip)[0] for t in stageq.staged_leaves(st, cut)):
        return False                                 # 段の枝と切る段の持ち物に差がある：入れ直すまで回を出さない（R-241）
    ready = [t for t in stageq.staged_leaves(st, cut) if stageq.ready(c, t, st["tickets"][t], cut)]
    if not todo(c, cut, st, ready):
        return False
    ib = stageq.branch_of(cut)
    tip = git(c.root, "rev-parse", ib)
    cand = stageq.desk(c, [cut], tip, ready)          # 生成物は段の枝で 1 回だけ作る（全部の回の前と同じ）
    if cand != tip:
        stageq.set_ref(c, ib, cand)
    print(f"段 {cut}：葉がそろう前の範囲の回（入った葉 {len(ready)} 本のうち、まだ通っていない分）", flush=True)
    stageq.settle(c, cut, ib, cand, ready, back, early=True)
    return True



def reentry_red(c: Ctx, cut: str, tid: str, sha: str) -> str | None:
    """段の CI の赤で作る段に戻して直した葉は、段の枝に入れる前に、その葉の赤だった行だけを CI で流す（入れた後の木 sha・その葉の範囲）。
    緑なら印を消して None（段の枝に入れる）、赤なら訳（作る段に戻す）。初めて作る葉は流さない（葉ごとの CI は無し・2026-12-04 代表
    answer=6cf15873c20b・R-238）"""
    import stageq  # noqa: PLC0415
    red = ((c.load().get("tickets") or {}).get(tid) or {}).get("ci_red")
    if not red:
        return None
    rng = str((c.cfg.get("ci") or {}).get("stage_range_scope") or "")
    if not rng or rng == "full":                     # 範囲の回を持たない（答えの番号つきで外した）台：その葉の範囲で流せないので次の全部の回が見る
        with c.locked() as st:
            st["tickets"][tid].pop("ci_red", None)
        return None
    scope = rng
    import ci as ci_mod  # noqa: PLC0415  前の範囲の回で赤だった組だけを流し直す（workflow が入力 groups を受けるとき・R-255）
    only = (c.load().get("range_red") or {}).get(cut) if ci_mod.takes(c, sha, "groups") else None
    rec = stageq.full_ci(c, cut, stageq.branch_of(cut), sha, {tid: red["rows"]}, {tid}, scope, groups=only or None)
    if rec["ok"]:
        with c.locked() as st:
            y = st["tickets"][tid]
            y.pop("ci_red", None)
            (st.get("range_red") or {}).pop(cut, None)
            if scope != "full":                      # この葉の範囲は今の版で通った（入れた後の範囲の回で流し直さない）
                st.setdefault("range_proven", {}).setdefault(cut, {})[tid] = git(c.root, "rev-parse", y["branch"])
        print(f"{tid}：前の回の赤（{', '.join(red['rows'][:6])}）が CI で緑。段の枝に入れる", flush=True)
        return None
    return (f"直した後も前の回の赤が CI で赤（{scope}・{rec.get('url', '')}）："
            + " ／ ".join(b for bad in (rec.get("red_by") or {}).values() for b in bad[:10]) + "（段の枝に入れずに作る段に戻した・R-238）")


def leaf_on(c: Ctx, x: dict) -> bool:
    """この葉に葉の CI を当てるか：一本の枝の葉は必ず（R-249）。ほかの葉も設定 ci.leaf_ci: ci で全部（R-254・答えの番号つきの外しの外）"""
    import decided  # noqa: PLC0415
    return bool(x.get("one")) or decided.need(c, "R-254")


def _leaf_due(c: Ctx, tid: str, y: dict, cut: str) -> bool:
    import stageq  # noqa: PLC0415
    if stageq.stage_of(tid, y) != cut or not leaf_on(c, y) or y.get("paused"):   # 止めた葉（flow.py pause）は出さない（PM14 の 15）
        return False
    if not ((y.get("stage") == "verify" and y.get("self")) or (y.get("stage") == "merge" and not y.get("staged"))):
        return False
    lc = y.get("leaf_ci") or {}
    if lc.get("leaf") != git(c.root, "rev-parse", y["branch"]):
        return True
    return not lc.get("ok") and (lc.get("skill") != skill_mark() or lc.get("onto") != onto_of(c, cut))   # 赤は、スキルか比べる元が変わったら同じ先頭でも出し直す（PM14 の 16）


def skill_mark() -> str:
    """今のスキルの版（.tested.json の中身の印）。葉の CI の記録に持たせる（前のスキルの赤を今の赤にしない・R-265）"""
    p = __import__("pathlib").Path(__file__).resolve().parent.parent / ".tested.json"
    return __import__("json").loads(p.read_text(encoding="utf-8")).get("hash", "") if p.is_file() else ""


def onto_of(c: Ctx, cut: str) -> str:
    """葉の CI の比べる元：段の枝の先頭（無ければ本線）"""
    import stageq  # noqa: PLC0415
    return git(c.root, "rev-parse", "-q", "--verify", f"refs/heads/{stageq.branch_of(cut)}", check=False) or git(c.root, "rev-parse", c.mainline)


def _leaf_one(c: Ctx, cut: str, tid: str, y: dict) -> dict:
    """1 本の葉の CI：段の先頭＋葉の差の木を、葉ごとの枝 l/<ID>（concurrency の席が葉ごと）で出して待つ"""
    import merge as merge_mod  # noqa: PLC0415
    import mergeq  # noqa: PLC0415
    import stageq  # noqa: PLC0415
    ib = stageq.branch_of(cut)
    onto = git(c.root, "rev-parse", "-q", "--verify", f"refs/heads/{ib}", check=False) or git(c.root, "rev-parse", c.mainline)
    rows = c.ticket(tid, __import__("pathlib").Path(y["worktree"]))["rows"]
    t0 = t1 = time.time()
    key, memo = "+".join([git(c.root, "rev-parse", y["branch"]), onto, git(c.root, "rev-parse", "-q", "--verify", cut, check=False), skill_mark()]), y.get("leaf_tree") or {}
    pin = os.environ.get("TF_LEAF_SHA") if os.environ.get("TF_LEAF") == tid else ""   # CI の終わりの回：終わった CI の版（同じ木で結果を取る）
    if pin and git(c.root, "rev-parse", "-q", "--verify", f"{pin}^{{commit}}", check=False):
        sha = pin
    elif memo.get("key") == key and git(c.root, "rev-parse", "-q", "--verify", f"{memo['sha']}^{{commit}}", check=False):
        sha = memo["sha"]                             # 同じ葉・同じ先頭の木は作り直さない（版が変わると出した回が見つからない・作り直しは重い・R-264）
    else:
        try:
            sha = mergeq.build_tree(c, tid, y["branch"], onto, tag="v")
        except merge_mod.Clash as e:
            return {"ok": False, "url": "", "red_by": {tid: [f"段の先頭と合わせるとぶつかる：{e}"]}, "outside": [], "failed_steps": []}
        t1 = time.time()
        sha = stageq.desk(c, [cut], sha, [tid], leaf=True)   # 生成物は段の CI と同じ道で作り直してから出す（落ちたら葉の赤にせず止める）
        with c.locked() as s2:
            s2["tickets"][tid]["leaf_tree"] = {"key": key, "sha": sha}
    t2 = time.time()
    print(f"{tid}：秒の内訳 木 {round(t1 - t0)}・作り直し {round(t2 - t1)}（CI を出す・待つのは続き）", flush=True)   # PM14 の 14
    rng = str((c.cfg.get("ci") or {}).get("stage_range_scope") or "")
    import cutstage  # noqa: PLC0415  置き場は容量の一番大きい物・比べる元は段の枝の先頭（2026-12-05 代表・PM12）
    run = lambda again: stageq.full_ci(c, cut, f"l/{tid}", sha, {tid: rows}, {tid}, rng if rng and rng != "full" else "full",   # noqa: E731
                                       base=onto, prefer=cutstage.ci_place(c)["name"], target=f"lb/{tid}",
                                       nowait=bool(os.environ.get("GITHUB_ACTIONS")), again=again)   # 台は待たない（R-264）
    retry = y.get("leaf_retry") or {}
    again = retry.get("sha") == sha
    rec = run(again)
    res = untouched(c, cut, tid, y, rec, retry.get("outside") if again else None)
    if res.pop("rest") and not again:                 # 葉が触っていない試験の赤で、元の記録でも説明がつかない：同じ木で新しい回を 1 回（R-267）
        with c.locked() as s2:
            s2["tickets"][tid]["leaf_retry"] = {"sha": sha, "outside": rec.get("outside") or []}
        print(f"{tid}：葉が触っていない試験の赤を同じ木で 1 回流し直す（{rec.get('url', '')}）", flush=True)
        first = rec.get("outside") or []
        rec = run(True)
        res = untouched(c, cut, tid, y, rec, first)
        res.pop("rest")
    rec = {**rec, **res}
    print(f"{tid}：秒の内訳 CI の枠を待つ・出す・終わるまで {round(time.time() - t2)}（うち CI {rec.get('run_seconds')}）", flush=True)
    return rec   # 比べる元（段の枝の先頭）を葉ごとの枝に置き、それを取り込む先にする（比べる元が取り込む先の先祖・G61）


def _own_files(c: Ctx, y: dict) -> list[str] | None:
    """葉が自分で変えたファイル（本線との分かれ目から葉の先頭まで）。枝が無ければ None（触ったかどうか分からない）"""
    b = y.get("branch") or ""
    if not b or not git(c.root, "rev-parse", "-q", "--verify", b, check=False):
        return None
    return git(c.root, "diff", "--name-only", git(c.root, "merge-base", c.mainline, b), b).split()


def _in_case(case: str, files: list[str]) -> bool:
    """試験（JUnit の「classname name」）が、ファイルのどれかのものか：ファイルの名前（長い物は拡張子を除いた名前）が試験の字に出る"""
    import pathlib  # noqa: PLC0415
    return any(pathlib.PurePath(f).name in case or (len(pathlib.PurePath(f).stem) >= 8 and pathlib.PurePath(f).stem in case) for f in files)


def _seen_red(c: Ctx, cut: str, tid: str, key: str) -> str:
    """同じ段のほかの回の記録で、その試験が赤だった回の URL。その回の葉がどれもその試験のファイルに触っていない回だけ数える
    （ほかの葉が自分の変更で壊した赤を揺れにしない・PM14 の 18）"""
    st = c.load()
    d = c.root / ".ticket-flow" / "ci"
    for p in sorted(d.glob("*.json")) if d.is_dir() else []:
        try:
            r = __import__("json").loads(p.read_text(encoding="utf-8"))
        except ValueError:
            continue
        if not isinstance(r, dict) or r.get("stage") != cut or tid in (r.get("leaves") or []) or \
                not any(o.rsplit("：", 1)[0] == key for o in r.get("outside") or []):
            continue
        files = [_own_files(c, (st["tickets"].get(t) or {})) for t in r.get("leaves") or []]
        if files and all(f is not None and not _in_case(key, f) for f in files):
            return r.get("url") or p.name
    return ""


def untouched(c: Ctx, cut: str, tid: str, y: dict, rec: dict, first: list[str] | None) -> dict:
    """葉の CI の赤のうち、葉が触っていない試験（行の外・葉が変えたファイルのものでない）を照らす（R-267）。外すのは
    同じ木のもう 1 回で緑だった物（揺れ）と、同じ段の触っていないほかの回でも赤だった物（元の揺れ・元の赤）だけ。外した試験の赤だけが
    落とした段（設定 ci.case_steps）は数えない。自分の行の赤・触った試験の赤・ほかの段の赤があれば外さない。段の全部の CI は
    これを使わない（揺れを本線へ素通りさせない）。返す rest：説明のつかない触っていない赤（同じ木で 1 回流し直す）"""
    keys = {o.rsplit("：", 1)[0] for o in first or []}
    excused = [{"case": o, "why": "同じ木のもう 1 回は緑（揺れ）"} for o in first or []
               if o.rsplit("：", 1)[0] not in {x.rsplit("：", 1)[0] for x in rec.get("outside") or []}]
    files = _own_files(c, y)
    if rec.get("ok") or (rec.get("red_by") or {}).get(tid) or rec.get("conclusion") != "failure" or files is None:
        return {"rest": [], **({"excused": excused} if excused else {})}
    mine, rest = [], []
    for o in rec.get("outside") or []:
        key = o.rsplit("：", 1)[0]
        if _in_case(key, files):
            mine.append(o)
        elif first is not None and key not in keys:
            excused.append({"case": o, "why": "同じ木のもう 1 回は緑（揺れ）"})
        elif (url := _seen_red(c, cut, tid, key)):
            excused.append({"case": o, "why": f"元の揺れ・元の赤（触っていない回 {url} でも赤）"})
        else:
            rest.append(o)
    rx = str((c.cfg.get("ci") or {}).get("case_steps") or "")
    steps = rec.get("failed_steps") or []
    other = [s for s in steps if not rx or not __import__("re").search(rx, s)]
    left = mine + rest
    return {"rest": rest if not mine and not other else [], "excused": excused, "outside": left,
            "failed_steps": steps if left else other, "ok": not left and not other}


def leaf_rounds(c: Ctx, cut: str) -> bool:
    """実装済みの葉（verify）と、まだ段の枝に入っていない merge の段の葉で、今の先頭で葉の CI が無い物に、段の先頭＋葉の差の木で
    その葉の範囲の CI を台で出して記録する（葉ごとに別の枝・同時に出してまとめて待つ・2026-12-05 代表 answer=d0ce74deb8ad・R-254）。
    レビュー・merge・段の枝の入口は、今の先頭で緑の葉だけを通す。赤は行を全部記録し、同じ作る人（taken_by）に返す
    （verify の葉はレビューが赤を全部指摘に書いて差し戻す・merge の段の葉は作る段に戻す・R-249）。出したら True"""
    import concurrent.futures as cf  # noqa: PLC0415
    st = c.load()
    due = [(tid, y) for tid, y in sorted(st["tickets"].items()) if _leaf_due(c, tid, y, cut) and os.environ.get("TF_LEAF", tid) == tid]   # 葉だけの回はその葉だけ
    onto = onto_of(c, cut)
    no = (st.get("ci_blocked") or {}).get(cut) or {}
    if due and no.get("onto") == onto:                # 比べる元の workflow が入力を受けない（422）と分かった段：比べる元が動くまで木も作らない（PM14 の 15）
        print(f"段 {cut} の葉の CI は出さない（{len(due)} 本・比べる元 {onto[:8]} の workflow が受けない：{no.get('why', '')[:200]}）。比べる元が動いたら出す", flush=True)
        return False
    if not due:
        return False
    tips = {tid: git(c.root, "rev-parse", y["branch"]) for tid, y in due}
    with cf.ThreadPoolExecutor(max_workers=len(due)) as ex:
        futs = {tid: ex.submit(_leaf_one, c, cut, tid, y) for tid, y in due}
    moved = False
    for tid, y in due:
        try:
            rec = futs[tid].result()
        except ci_mod.Running as e:                    # 出した・流れている：CI の終わりの知らせ（workflow_run）の葉の回で取る
            with c.locked() as s2:
                s2["tickets"][tid]["leaf_sent"] = tips[tid]
            print(f"{tid}：{e}", flush=True)
            continue
        except FlowError as e:                        # 記録が取れない回（台の不具合）は葉の赤にしない：次の回で出し直す
            print(f"{tid}：葉の CI の記録が取れない（葉は戻さない・次の回で出し直す）：{e}", flush=True)
            if "not in the list of allowed values" in str(e):   # workflow の入力が比べる元に無い：段のどの葉も同じ（覚えて次から木を作らない）
                with c.locked() as s2:
                    s2.setdefault("ci_blocked", {})[cut] = {"onto": onto, "why": str(e)[-300:], "at": now()}
            continue
        bad = [*(rec.get("red_by") or {}).get(tid, []), *(rec.get("outside") or []), *(rec.get("failed_steps") or [])]
        ok = bool(rec.get("ok"))
        with c.locked() as s2:
            x = s2["tickets"][tid]
            x.pop("leaf_retry", None)
            x["leaf_ci"] = {"leaf": tips[tid], "ok": ok, "skill": skill_mark(), "onto": onto, "url": rec.get("url", ""), "reds": bad[:40], "maker": x.get("taken_by") or "",
                            "excused": rec.get("excused") or [],
                            "target": rec.get("target") or "",
                            "rows": sorted({b.split("：", 1)[0] for b in (rec.get("red_by") or {}).get(tid, [])}), "at": now()}
            if not ok and x.get("stage") == "merge" and not x.get("staged"):   # レビューを通った後の赤：同じ作る人に作る段で返す
                from common import record  # noqa: PLC0415
                record(x, "merge", "build", "PM", f"葉の CI が赤（{rec.get('url', '')}）：" + " ／ ".join(bad[:20]))
                x["making"] = x.get("taken_by") or x.get("making")
        import pmcall  # noqa: PLC0415
        for e in rec.get("excused") or []:            # 黙って緑にしない：外した試験を PM に出す（揺れ直しのチケットを切る・R-267）
            pmcall.raise_call(c, "stage", cut, f"元の揺れ：{e['case'][:200]}（{e['why']}・葉 {tid} の回 {rec.get('url', '')}）。葉の赤にしない。"
                                               "段の全部の CI では今までどおり流し、赤なら段の赤。揺れ直しのチケットを切る")
        print(f"{tid}：葉の CI {'緑' if ok else '赤'}（{rec.get('url', '')}）" + ("" if ok else f"。赤 {len(bad)} 件を作る人 {y.get('taken_by') or '—'} に返す")
              + (f"。触っていない試験の赤 {len(rec['excused'])} 件は元の揺れとして外し PM に出した" if rec.get("excused") else ""),
              flush=True)
        moved = True
    return moved
