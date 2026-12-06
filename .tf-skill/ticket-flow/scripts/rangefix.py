"""範囲の回の赤の直し（2026-12-05 代表 answer=7b7fb89404c2・R-255）：元ごとに直す → 範囲の回を回し直す、だけ。
切る段への戻し・精査・記録・持ち込み・葉のレビューのやり直しは通さない。直しでは実装・試験・下絵のどれを直してもよい
（「試験は実装中は変えない」の、範囲の回の直しだけの例外）。

  記録   flow.py range-fix <ID> --note '<何をなぜ・1 行>' [--by <名前>]：範囲の回で赤になった葉（状態 ci_red）で、赤の後に葉の枝で変えた
         ファイルの今の版を「直しの版」として残す。直しの版は、試験の凍結・切る段の持ち物の止め・段の枝と切る段の差（cut_drift）・
         squash の切る段の版への固定のどれにも当てない。記録した先頭ならレビューをやり直さない
  赤     試験・下絵（切る段の持ち物）を変えたのに直しの記録が無い（記録の後に変えた）なら、今まで通り凍結・持ち物の止めが赤にする（④）
  無理やり緑の止め（記録しない・代表の漏れ止め）：言語ごとの表 assets/test_guard/<名前>.yaml（設定 local_heavy_presets で選んだ名前）で
         ① 試験・期待の数が減った ② 飛ばす・絞る・時間切れの延ばしを足した ③ 赤の回のログの本番が出した値（Received）を期待に写した
         （下絵を変えていない）⑤ 同じ値に下絵も変えたのに、記録に理由の印（決め・チケットの行：設定 cut.ref_rx）が無い
         ⑥ 期待を緩める書き換え・許しの幅を広げたのに理由の印が無い。下絵の道は設定 mock.globs（R-259 と同じ）
"""
from __future__ import annotations

import pathlib
import re
import subprocess

from common import Ctx, FlowError, git, now, path_hits

REF = r"(D-\d+(?:\.\d+)*|answer=[0-9a-f]{12}|\b[A-Z]+\d+-[A-Z]+-\d+\b)"   # 理由の印の既定：決めの番号・決める人の答え・チケットの行


def tables(c: Ctx) -> list[dict]:
    import yaml  # noqa: PLC0415
    import project_rules  # noqa: PLC0415
    d = project_rules.SKILL / "assets" / "test_guard"
    out = []
    for n in c.cfg.get("local_heavy_presets") or []:
        f = d / f"{n}.yaml"
        if f.is_file():
            out.append(yaml.safe_load(f.read_text(encoding="utf-8")) or {})
    return out


def _show(c: Ctx, rev: str, f: str) -> str:
    r = subprocess.run(["git", "-C", str(c.root), "show", f"{rev}:{f}"], capture_output=True, text=True, errors="replace")
    return r.stdout if r.returncode == 0 else ""


def _n(rx: str, text: str) -> int:
    return len(re.findall(rx, text, re.M)) if rx else 0


def received(c: Ctx, url: str, tabs: list[dict]) -> list[str]:
    """赤の回のログ（直しの割り当ての隣・無ければ gh で取る）から、本番が出した値"""
    m = re.search(r"github\.com/([^/]+/[^/]+)/actions/runs/(\d+)|/runs/(\d+)", url or "")
    if not m:
        return []
    rid = m.group(2) or m.group(3)
    texts = [p.read_text(encoding="utf-8", errors="replace") for p in (c.root / ".ticket-flow" / "ci-fix").glob(f"*-{rid}/*.log")]
    if not texts:
        r = subprocess.run(["gh", "run", "view", rid, "--log-failed", *(["-R", m.group(1)] if m.group(1) else [])], cwd=c.root,
                           capture_output=True, text=True, errors="replace")
        texts = [r.stdout] if r.returncode == 0 else []
    vals = []
    for t in tabs:
        for text in texts:
            for ln in text.splitlines():
                ln = re.sub(r"^\S+\t\S+\t\S+\s", "", ln)   # gh のログの頭（組・段・時刻）を外す
                mm = re.search(t.get("received") or "$^", ln)
                if mm and mm.group(1).strip().strip("'\"`"):
                    vals.append(mm.group(1).strip().strip("'\"`"))
    return sorted(set(vals))


def _own(c: Ctx, base: str, head: str, f: str) -> list[str]:
    """この葉の自分のコミット（first-parent・合わせのコミットは除く）で f を変えた物（古い順）"""
    return git(c.root, "rev-list", "--reverse", "--first-parent", "--no-merges", f"{base}..{head}", "--", f).split()


def _own_delta(c: Ctx, cms: list[str], f: str, rx: str) -> int:
    """自分のコミットだけの数の増減（段の枝を合わせて入ったほかの葉の替えは数えない・2026-12-05 PM12 K-1455）"""
    return sum(_n(rx, _show(c, cm, f)) - _n(rx, _show(c, f"{cm}^", f)) for cm in cms) if rx else 0


def _own_lines(c: Ctx, cms: list[str], f: str) -> tuple[list[str], list[str]]:
    """自分のコミットだけで足した行・消した行"""
    add, rem = [], []
    for cm in cms:
        for ln in git(c.root, "show", "--format=", "-U0", cm, "--", f).splitlines():
            if ln.startswith("+") and not ln.startswith("+++"):
                add.append(ln[1:])
            elif ln.startswith("-") and not ln.startswith("---"):
                rem.append(ln[1:])
    return add, rem


def guard(c: Ctx, x: dict, base: str, head: str, files: list[str], note: str) -> list[str]:
    """無理やり緑の止め（①②③⑤⑥）。赤の文の並び"""
    tabs = tables(c)
    cc = c.cfg.get("cut") or {}
    has_ref = bool(re.search(str(cc.get("ref_rx") or REF), note))
    mocks = [str(g) for g in (c.cfg.get("mock") or {}).get("globs") or []]   # 下絵の置き場（R-259 と同じ設定）
    mock_changed = [f for f in files if any(path_hits(f, g) for g in mocks)]
    vals = received(c, ((x.get("ci_red") or {}).get("url") or ""), tabs)
    import flow_checks as flow_mod  # noqa: PLC0415  段の枝を合わせて入ったほかの葉の版のまま（この葉の直しでない）は数えない（R 類）
    theirs = flow_mod.merged_in(c, pathlib.Path(x["worktree"]), x, files) if x.get("worktree") and pathlib.Path(x["worktree"]).is_dir() else set()
    out = []
    for f in files:
        if f in theirs:
            continue
        t = next((t for t in tabs if any(path_hits(pathlib.PurePosixPath(f).name, g) for g in t.get("files") or [])), None)
        if not t:
            continue
        cms = _own(c, base, head, f)                  # 数えるのは自分のコミットの替えだけ（段の枝の合わせで入った替えは数えない）
        dt, da = _own_delta(c, cms, f, t.get("test_def")), _own_delta(c, cms, f, t.get("assert"))
        if dt < 0 or da < 0:
            out.append(f"① {f}：自分のコミットで試験か期待の数が減った（試験 {dt:+d}・期待 {da:+d}）")
        if _own_delta(c, cms, f, t.get("skip")) > 0:
            out.append(f"② {f}：飛ばす・絞る・時間切れの延ばしを足した")
        added, removed = _own_lines(c, cms, f)
        if not has_ref:
            for pair in t.get("loosen") or []:
                if any(re.search(pair["from"], ln) for ln in removed) and any(re.search(pair["to"], ln) for ln in added) \
                        and _own_delta(c, cms, f, pair["from"]) < 0:
                    out.append(f"⑥ {f}：期待を緩める書き換え（{pair['from']} → {pair['to']}）に理由の印（決め・チケットの行）が無い")
            w = t.get("widen")
            if w:
                mx = lambda lines: max([float(m.group(2)) for ln in lines for m in re.finditer(w, ln) if re.fullmatch(r"[0-9.]+", m.group(2))] or [0.0])  # noqa: E731
                if mx(added) > mx(removed):
                    out.append(f"⑥ {f}：許しの幅を広げた（{mx(removed)} → {mx(added)}）のに理由の印（決め・チケットの行）が無い")
        hit = [v for v in vals if any(re.search(rf"(?<![\w.]){re.escape(v)}(?![\w.])", ln) for ln in added)]
        if hit and not mock_changed:
            out.append(f"③ {f}：赤の回で本番が出した値（{', '.join(hit[:4])}）を期待に写しただけ（下絵は変えていない・本番の誤りを正解にしない）")
        elif hit and not has_ref:
            out.append(f"⑤ {f}：本番が出した値（{', '.join(hit[:4])}）に期待と下絵（{', '.join(mock_changed[:3])}）を合わせたのに、"
                       "記録に理由の印（どの決め・どのチケットの行に合わせたか）が無い")
    return out


def accepted(x: dict) -> dict[str, str]:
    """直しの版 {ファイル: 版}（記録が無ければ空）"""
    return dict(((x or {}).get("range_fix") or {}).get("blobs") or {})


def recorded_at_tip(c: Ctx, x: dict) -> bool:
    """今の先頭で直しを記録した（レビューをやり直さない）"""
    rf = (x or {}).get("range_fix") or {}
    return bool(rf.get("head")) and rf["head"] == git(c.root, "rev-parse", x["branch"], check=False)


def entered_before(c: Ctx, head: str, f: str, blob: str) -> bool:
    """版 blob の f が、head の歴史のどこかに一度入っていた（後の葉が同じファイルを段の枝で直して今は違う・H 類）"""
    if not blob:
        return False
    for sha in git(c.root, "rev-list", "--max-count=400", head, "--", f).split():
        if git(c.root, "rev-parse", "-q", "--verify", f"{sha}:{f}", check=False) == blob:
            return True
    return False


def _behind(c: Ctx, head: str, tip: str, files: list[str]) -> tuple[list[str], list[str]]:
    """(違う物, そのうち段の枝の歴史に一度入っていた＝葉の版が古いだけの物)"""
    b = lambda rev, f: git(c.root, "rev-parse", "-q", "--verify", f"{rev}:{f}", check=False)  # noqa: E731
    diff = [f for f in files if b(tip, f) != b(head, f)]
    return diff, [f for f in diff if entered_before(c, head, f, b(tip, f))]


def _load(p: pathlib.Path) -> dict | None:
    import json  # noqa: PLC0415
    try:
        r = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return r if isinstance(r, dict) else None


def hint(x: dict, tid: str) -> str:
    if (x or {}).get("range_fix"):
        return f"。範囲の回の赤の直しを記録した後に版が変わった：今の先頭で記録し直す：flow.py range-fix {tid} --note '<何をなぜ>'（--run <回の url>）（R-255）"
    return (f"。範囲の回の赤の直しなら、何をなぜ直したかを 1 行で記録する：flow.py range-fix {tid} --note '<何をなぜ>'（R-255）"
            if (x or {}).get("ci_red") or (x or {}).get("ci_red_run") else "")


def cmd_range_fix(c: Ctx, a) -> None:
    import flow_checks as flow_mod  # noqa: PLC0415
    note = (a.note or "").strip()
    if not note:
        raise FlowError("--note に何をなぜ直したかを 1 行で書く（R-255）")
    with c.locked() as st:
        x = (st.get("tickets") or {}).get(a.id)
        if not x:
            raise FlowError(f"{a.id} は状態に無い")
        red = x.get("ci_red") or {}
        run = (getattr(a, "run", "") or "").strip()
        if not red and run:                           # 赤の印が入れ直しで消えた・手で入れた葉：回の url を渡せば記録できる（2026-12-05 PM12 stclose）
            if not re.search(r"/runs/\d+", run):
                raise FlowError(f"--run は範囲の回の url（…/actions/runs/<番号>）：{run}")
            red = {"url": run, "leaf": ((x.get("Q") or {}).get("reviewed")) or x.get("tests_sha") or ""}
            x["ci_red_run"] = red
        if not red:
            raise FlowError(f"{a.id} は範囲の回の赤を持たない（ci_red が無い）。直しの記録は範囲の回の赤の直しだけ（ほかは試験を変えない・切る段で直す）。"
                            "赤の印が消えた葉なら --run <範囲の回の url> を渡す")
        x = {**x, "ci_red": red}                      # 止めの判定（guard の Received）は渡した回で
        base = red.get("leaf") or x.get("tests_sha") or git(c.root, "merge-base", c.mainline, x["branch"])
        head = git(c.root, "rev-parse", x["branch"])
        files = sorted(flow_mod.own_changes(c.root, f"{base}..{head}"))
        bad = guard(c, x, base, head, files, note)
        if bad:                                       # 記録しない（試験の凍結・持ち物の止めが赤のまま）
            raise FlowError(f"{a.id} の直しは記録しない（無理やり緑の止め・R-255）：" + " ／ ".join(bad[:10]))
        fork = git(c.root, "merge-base", c.mainline, head)
        mine = sorted({*files, *flow_mod.own_changes(c.root, f"{fork}..{head}")})   # 直しの前に変えた自分の持ち物（md など）も今の版で記録（F 類の輪）
        blobs = {f: git(c.root, "rev-parse", "-q", "--verify", f"{head}:{f}", check=False) for f in mine}
        rf = st["tickets"][a.id].setdefault("range_fix", {"notes": []})
        rf["notes"].append({"at": now(), "by": a.by, "note": note[:300], "files": files, "head": head})
        rf.update(head=head, blobs={**rf.get("blobs", {}), **blobs},
                  allow=sorted({*rf.get("allow", []), *(getattr(a, "allow", None) or [])}))   # 持ち物の外で直した道（段の枝の入口が通す・R-256）
    print(f"{a.id}：範囲の回の赤の直しを記録した（{len(files)} ファイル・{note[:80]}）。レビューはやり直さない。次の merge.py --queue で段の枝に入れ直し、範囲の回を回し直す")
