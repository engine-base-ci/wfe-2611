"""始めるときの判定（flow.py start が使う）：変えるファイルの重なり（知らせるだけ・止めない）と、下絵を決める人が見たか（design.md「同時に作る」）"""
from __future__ import annotations

import pathlib
import sys

import re

from common import Ctx, FlowError, git, now, parse_ticket, path_hits


def _f():
    import flow  # noqa: PLC0415  （ACTIVE の正本は flow.py。循環を避けて使うときに読む）
    return flow


def machine_merged(c: Ctx) -> list[str]:
    """機械で解ける衝突の唯一の一覧：生成物（changes_ignore・作り直す）・足すだけの台帳（catch_up.union・両方の行を残す）・
    並びの行の文書（catch_up.lists・merge driver の merge_lists.py が 3 つからまとめる。setup.py install-hooks が入れる）"""
    cu = c.cfg.get("catch_up") or {}
    return [*(c.cfg.get("changes_ignore") or []), *(cu.get("union") or []), *(cu.get("lists") or [])]


def overlap_ignore(c: Ctx) -> list[str]:
    """重なっても止めない物：機械で解ける物と、別々の行を変えるだけで git が自分で合わせる文書（設定 overlap_ok）"""
    import shared  # noqa: PLC0415
    return [*machine_merged(c), *(c.cfg.get("overlap_ok") or []), *shared.globs(c)]   # 段の設計図（cut.shared）は机に全部置く物


def touch_set(c: Ctx, md: str | None, t: dict | None, added: list[str] | tuple = ()) -> list[str]:
    """チケットが変えるファイル：changes:・tests:・carry:・changes-add で足した物（フォルダの指定は中のファイル全部）。
    生成物と union の台帳に当たる物は除く"""
    import cutcheck  # noqa: PLC0415
    ign = overlap_ignore(c)
    raw = [*((t or {}).get("changes") or []), *((t or {}).get("tests") or []), *(cutcheck.carry_of(c, md) if md else []), *added]
    return sorted({f for f in raw if f and not any(path_hits(f, g) for g in ign)})


def overlapping(a: list[str], b: list[str]) -> list[str]:
    """2 つの集合で重なる物（片方が他方のフォルダ・glob の中なら重なる）。重なる側の指定を返す"""
    return sorted({x for x in a for y in b if path_hits(x, y) or path_hits(y, x)})


def active_touch(c: Ctx, tid: str, x: dict) -> list[str]:
    """いま作っているチケットが変えるファイル（作業場所のチケットから。無ければ切る段の枝から）"""
    md = t = None
    p = c.ticket_path(tid, pathlib.Path(x.get("worktree") or c.root))
    if p.is_file():
        md = p.read_text(encoding="utf-8")
        t = parse_ticket(md, tid, c.cfg)
    elif x.get("cut"):
        import cutcheck  # noqa: PLC0415
        try:
            md, t = cutcheck.ticket_at(c, tid, x["cut"])
        except FlowError:
            pass
    return touch_set(c, md, t, _f().added_changes(x))


def overlaps_now(c: Ctx, st: dict, tid: str, md: str | None, t: dict | None) -> list[str]:
    """いま作っている（write〜verify）ほかのチケットのうち、変えるファイルが重なる物（止めているチケットと段の枝に入れる段の葉は数えない）"""
    mine, hits = touch_set(c, md, t), []
    for k, x in st["tickets"].items() if mine else []:
        if k == tid or x.get("stage") not in _f().ACTIVE or x.get("stage") == "merge" or x.get("paused"):
            continue
        both = overlapping(mine, active_touch(c, k, x))
        if both:
            hits.append(f"{k}（{', '.join(both[:8])}{' …' if len(both) > 8 else ''}）")
    return hits


def warn_overlap(c: Ctx, st: dict, tid: str, md: str | None, t: dict | None) -> None:
    """start の前：重なっても止めずに知らせる（葉は同時に作り、ぶつかりは段の枝に入れるときに作る人が 1 回直す・2026-11-24 決める人）"""
    hits = overlaps_now(c, st, tid, md, t)
    if hits:
        print(f"注意 — {tid} は、いま作っているチケットと変えるファイルが重なる：{' ／ '.join(hits)}。"
              "止めない（段の枝に入れるときに作る人が直す。機械で解ける物 machine_merged は数えていない）", file=sys.stderr)


def has_screen(c: Ctx, md: str, tid: str) -> bool:
    """画面を持つチケットか。行の名前の付け方だけに頼らず、物で見る：行 ID（ci.web_rows）・画面の試験のファイル（ci.web_tests）・
    変えるファイルが画面の置き場（weight.groups.web）のどれか 1 つでも当たれば画面を持つ"""
    ci, t = c.cfg.get("ci") or {}, parse_ticket(md, tid, c.cfg)
    rx = re.compile(ci.get("web_rows") or r"-UI-")
    if any(rx.search(r) for r in t["rows"]):
        return True
    if ci.get("web_tests") and any(re.search(ci["web_tests"], f) for f in t.get("tests") or []):
        return True
    web = ((c.cfg.get("weight") or {}).get("groups") or {}).get("web") or []
    return any(path_hits(f, g) for f in t.get("changes") or [] for g in web)


def check_seen(c: Ctx, st: dict, tid: str, ref: str, md: str) -> None:
    """画面を持つチケットは、その切る段の枝の下絵と決めを決める人が見た記録が無ければ始めない
    （見せずに作り進めると、見て変わった分が作り直しになる。design.md「下絵は決める人が見てから作る」）"""
    if not has_screen(c, md, tid):
        return
    rec = (st.get("seen") or {}).get(ref)
    if rec:
        moved = [f for f, b in mock_blobs(c, ref).items() if (rec.get("blobs") or {}).get(f, b) != b] if rec.get("blobs") is not None else []
        if moved:                                     # 見せた後に下絵が変わった：撮り直して見せ直す（R-259）
            raise FlowError(f"{tid}：切る段の枝 {ref} の下絵が、決める人が見た後に変わった：{', '.join(moved[:6])}。台で撮り直して見せ、seen を記録し直す")
        return
    raise FlowError(f"{tid} は画面を持つが、切る段の枝 {ref} の下絵と決めを決める人がまだ見ていない。下絵の頁を見せて答えをもらい、"
                    f"python3 {pathlib.Path(__file__).with_name('flow.py')} seen {ref} --answer <決める人の答え> --run <下絵を撮った台の回> --page <その回の写し> で記録してから始める")


def mock_blobs(c: Ctx, ref: str) -> dict[str, str]:
    """切る段の枝の下絵の置き場（設定 mock.globs）のファイルの版"""
    return __import__("mockseen").files(c, ref)


def cmd_seen(c: Ctx, a) -> None:
    """決める人が、切る段の枝の下絵と決めを見た記録（答えの文か、答えの記録の印）。見せる頁は、下絵の置き場（本番の部品）を台で描いた
    写しだけ（手で描いた頁を正にしない・2026-12-06 代表「下絵は適当に作る物ではない・そのまま使う」・R-259）：--run の回が緑で、その回が
    描いた版の下絵が切る段の枝の今の下絵と全部同じで、--page がその回の写し（道か url に回の番号）のときだけ記録し、下絵の版を残す"""
    import decided  # noqa: PLC0415
    if not (a.answer or "").strip():
        raise FlowError("seen には --answer <決める人の答え（文か、答えの記録の印）> が要る。PM が代わりに書かない")
    rec = {"answer": a.answer.strip(), "page": a.page or "", "at": now()}
    if decided.need(c, "R-259"):
        import mockseen  # noqa: PLC0415
        bad = mockseen.problems(c, a.ref)             # ① 画面ごとに 1 つ ② 前の版の外枠と印
        if bad:
            raise FlowError(f"{a.ref} の下絵は見せられない（R-259）：\n  " + "\n  ".join(bad))
        rec.update(_shot(c, a))                       # ④ 撮った写しだけ
        rec["changes"] = mockseen.changes(c, a.ref)   # ③ 違いの一覧（決める人は足した所を見る）
        print("前の版との違い（下絵）：" + (" ／ ".join(f"{x['file']} +{x['add']} -{x['del']}" for x in rec["changes"][:20]) or "なし"))
    with c.locked() as st:
        st.setdefault("seen", {})[a.ref] = rec
    print(f"{a.ref}：決める人が下絵と決めを見た、を記録した（{a.answer.strip()[:40]}）")


def _shot(c: Ctx, a) -> dict:
    """seen の頁の出どころを照らす：撮った回（--run）が緑・その回の版の下絵＝切る段の枝の今の下絵・頁はその回の写し"""
    import json  # noqa: PLC0415
    import subprocess  # noqa: PLC0415
    run = (getattr(a, "run", "") or "").strip()
    m = re.search(r"github\.com/([^/]+/[^/]+)/actions/runs/(\d+)|/runs/(\d+)", run)
    if not m:
        raise FlowError("seen には --run <下絵を台で撮った回の url> が要る（手で描いた頁を正にしない・R-259）")
    rid = m.group(2) or m.group(3)
    if rid not in (a.page or ""):
        raise FlowError(f"--page はその回（{rid}）の写し（道か url に回の番号）にする。手で描いた頁は見せない（R-259）")
    r = subprocess.run(["gh", "api", f"repos/{m.group(1)}/actions/runs/{rid}"] if m.group(1) else ["gh", "run", "view", rid, "--json", "conclusion,headSha"],
                       cwd=c.root, capture_output=True, text=True)
    d = json.loads(r.stdout or "{}") if r.returncode == 0 else {}
    sha = d.get("head_sha") or d.get("headSha") or ""
    if d.get("conclusion") != "success":
        raise FlowError(f"撮った回 {run} が緑でない（{d.get('conclusion') or '読めない'}）")
    if not sha or not git(c.root, "rev-parse", "-q", "--verify", f"{sha}^{{commit}}", check=False):
        raise FlowError(f"撮った回の版 {sha[:10] or '（不明）'} が手元に無い（置き場から git fetch してから）")
    now_, shot = mock_blobs(c, a.ref), mock_blobs(c, sha)
    if not now_:
        raise FlowError(f"切る段の枝 {a.ref} に下絵の置き場（mock.globs）のファイルが無い")
    diff = sorted(f for f in now_ if shot.get(f) != now_[f])
    if diff:
        raise FlowError(f"撮った回の下絵が切る段の枝の今の下絵と違う：{', '.join(diff[:6])}。今の版で撮り直す（R-259）")
    return {"run": run, "sha": sha, "blobs": now_}
