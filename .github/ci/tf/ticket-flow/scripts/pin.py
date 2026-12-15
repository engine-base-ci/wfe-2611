"""版の始めの印（R-300：版の途中でスキル本体を入れ替えない・R-315：持ち主が承認した直しだけ印を改める）。bundle.py が使う"""
from __future__ import annotations
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）

import json
import pathlib
from typing import Callable

from common import Ctx, FlowError, now


def path(c: Ctx, v: str) -> pathlib.Path:
    """版ごとの始めの印の置き場（状態と同じ所・版に入れない）"""
    return c.root / pathlib.Path(c.cfg.get("state") or ".ticket-flow/state.json").parent / "pin" / f"{v}.json"


def read(p: pathlib.Path) -> dict:
    try:
        return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else {}
    except ValueError as e:
        raise FlowError(f"版の始めの印 {p} が読めない（{e}）。直すか消してから流し直す（消すと今の印を始めの印として残す）") from e


def check(c: Ctx, v: str, still_open: Callable[[], bool]) -> None:
    """印の無い版は今の印を残して進む。印が今と違い、版がまだ本線に入っていなければ止める"""
    import project_rules  # noqa: PLC0415
    mark, p = project_rules.skill_hash(), path(c, v)
    rec = read(p)
    if not rec.get("mark"):
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps({"version": v, "mark": mark, "at": now()}, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"版 {v}：始めの印が無いので、今のスキル本体の印 {mark[:12]} を版の始めの印として残した（{p}）", flush=True)
    elif rec["mark"] != mark and still_open():
        raise FlowError(f"版 {v} の途中で本体のスキルを入れ替えない（始め {rec['mark'][:12]}・今 {mark[:12]}）。入れるのは版と版の間（R-300）。" f"持ち主が承認した直しなら bundle.py pin {v} --answer <答えの番号>")


def cmd(c: Ctx, a) -> None:
    """持ち主が承認した直しを入れた時、始めの印を今の印に改める。答えの番号が答えの記録に在ること・前の印は prev_marks に"""
    import fixflow  # noqa: PLC0415
    import project_rules  # noqa: PLC0415
    if a.answer not in fixflow.answer_ids(c, f"r/{a.version}"):
        raise FlowError(f"答えの番号 {a.answer} が答えの記録に無い（持ち主の承認を記録してから）")
    p, mark = path(c, a.version), project_rules.skill_hash()
    rec = read(p)
    prev = rec.get("prev_marks", []) + ([rec["mark"]] if rec.get("mark") and rec["mark"] != mark else [])
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps({**rec, "version": a.version, "mark": mark, "at": now(), "prev_marks": prev,
                             "answers": rec.get("answers", []) + [a.answer]}, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"版 {a.version} の始めの印を {mark[:12]} に改めた（answer={a.answer}）")
