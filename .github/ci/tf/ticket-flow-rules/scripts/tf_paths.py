"""ticket-flow の 6 つのスキルの置き場を決める唯一の所（2026-12-13 代表「分けてそれぞれに上限」）。どの台本も最初にこれを import する。

  ticket-flow        核：切る段・束・tf-gate・版・本線（どのプロジェクトでも同じ流れ）
  ticket-flow-setup  台そろえ・置き場の守り・CI の雛形と部品
  ticket-flow-rules  決まりの台帳との照らし（プロジェクトの追加の検査は設定 ticket_checks で差し込む）
  ticket-flow-guard  PM の進め方を止めるフック・切る段を進める命令
  ticket-flow-events GitHub の出来事で次を起こす台本・承認の数の確かめ（2026-12-15 決める人「分けるかどうかはあなた次第で推奨でいいよ」）
  ticket-flow-staging staging の試験の組分け・行ごとの判定・赤の紙（2026-12-15 決める人「組み分けをする…それを機械的に必ずしないといけない」）。6 つは隣り合わせに置く（~/.claude/skills・開発の写し・CI の台の .github/ci/tf）。6 つ一緒に入れ、一緒に戻す。
"""
from __future__ import annotations

import pathlib
import sys

NAMES = ("ticket-flow", "ticket-flow-setup", "ticket-flow-rules", "ticket-flow-guard", "ticket-flow-events", "ticket-flow-staging")
BASE = pathlib.Path(__file__).resolve().parent.parent.parent
ROOTS = {n: BASE / n for n in NAMES}
CORE = ROOTS["ticket-flow"]
for _n in NAMES:
    _s = str(ROOTS[_n] / "scripts")
    if _s not in sys.path and (ROOTS[_n] / "scripts").is_dir():
        sys.path.append(_s)


def find(rel: str) -> pathlib.Path:
    """6 つのスキルのどれかにある物（scripts/<名前>・references/…・assets/…・hooks/…・templates/…）の道。無ければ核の道（読む所が無いと言わせる）"""
    return next((ROOTS[n] / rel for n in NAMES if (ROOTS[n] / rel).exists()), CORE / rel)


def owner(rel: str) -> str:
    """その物を持つスキルの名前"""
    return next((n for n in NAMES if (ROOTS[n] / rel).exists()), NAMES[0])


def scripts() -> list[pathlib.Path]:
    """6 つのスキルの台本（scripts/*.py）を全部"""
    return sorted(p for n in NAMES for p in (ROOTS[n] / "scripts").glob("*.py"))


def whole() -> list[str]:
    """入っていないスキルの名前（6 つは一緒に入れる・setup.py check が赤にする）。CI の台の写しは要る物だけなので、ここでは止めない"""
    return [n for n in NAMES if not (ROOTS[n] / "SKILL.md").is_file()]
