"""始められるのに誰も動いていない仕事を数える（2026-12-05 代表「担当に余りがあり動かしていない物があれば動かすように機械で」・R-242）。
PM が手を止める（Stop）ときに hooks/pm_guard.py が呼び、1 つでもあって同時の担当の上限（R-194）に空きがあれば止まらせずに一覧を出す。
担当が起きたことは flow.py の記録で数える（start --by の making・レビューの review_by・止めた葉 paused は数えない）。"""
from __future__ import annotations

from common import Ctx


def startable(c: Ctx) -> list[str]:
    st = c.load()
    tk = st.get("tickets") or {}
    out = []
    make = sorted(t for t, x in tk.items() if x.get("stage") in ("write", "review", "build") and not x.get("making")
                  and not x.get("paused") and not x.get("starting"))
    if make:
        out.append(f"作る人がいない葉 {len(make)} 本（start <ID> --by <名前>）：{', '.join(make[:12])}")
    rev = sorted(t for t, x in tk.items() if x.get("stage") == "verify" and not x.get("review_by") and not x.get("paused"))
    if rev:
        out.append(f"レビューの人がいない実装済みの葉 {len(rev)} 本（flow.py next --review）：{', '.join(rev[:12])}")
    import lane  # noqa: PLC0415
    roots = lane.roots(c)
    go = [r["id"] for r in roots if r["why"].startswith("始められる")]
    if go:
        out.append(f"列にあって始められる葉 {len(go)} 本：{', '.join(go[:12])}")
    rec = [r["id"] for r in roots if "精査の記録が無い" in r["why"]]
    if rec:
        out.append(f"切る段の記録待ちの葉 {len(rec)} 本（書き手・精査の担当・cut-review）：{', '.join(rec[:12])}")
    return out
