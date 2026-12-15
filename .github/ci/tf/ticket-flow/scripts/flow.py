#!/usr/bin/env python3
"""ticket-flow の切る段の命令（references/design.md）。作る段から本線までは bundle.py だけ。

  flow.py cut-review <ID>... --cut <枝> --report <精査の報告>...   切る段の検査を流し、緑で報告の形も合う物を記録する（cutstage.py）
  flow.py cut-review <ID>... --cut <枝> --check [--wait]   記録せずに同じ検査だけ：検査の PR（cutcheck/<x> → c/<版>）に上げ、台がその回で流す（--wait で OK／RED を待つ）
  flow.py cut-review --check --pr                 台の中（切る段の PR の回・.github/ci/tf の写し）：PR で変えたチケットを組に分ける（GITHUB_OUTPUT の groups）
  flow.py cut-review <ID>... --check --pr --out <置き場>   台の中：1 組を流し、1 本ずつの結果を artifact に出す（assets/cutcheck.example.yml）
  flow.py freeze <版> [--why <訳>]     版の範囲を固める（固めた後に足したチケットは次の版へ）
  flow.py blueprint <設計図.yaml>      切る段の設計図の形・依存の輪・重なり・書き手の受け持ちを書く前に出す
  flow.py seen <枝> --answer <番号> --run <回> --page <写し>   決める人が下絵を見た記録（starting.py）
  flow.py asked <版> --answer <番号…>   版の問いを切る前に出し切った記録（bundle.py plan が見る）
  flow.py cut-lanes                    係の枝（c/<版>-<名前>）を来た順に c/<版> へ入れる（cutlane.py・設定 cut.lanes）
  flow.py cut-run <版> [--out <置き場>] [--once]   切る段を葉ごとに合図で進める（cutrun.py・後ろで回す）
  flow.py human <大分類> [--init [--ref <枝>]|--export]   人が通す確認の表（human.py）
  flow.py human --cross <名前> <大分類>...   段をまたぐ通しの表
  flow.py wait                         呼ばれるまで待つ（pmcall.py）
"""
from __future__ import annotations

import argparse
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import tf_paths  # noqa: E402,F401  5 つのスキルの台本を道に足す（scripts/tf_paths.py）
from common import Ctx, FlowError, now  # noqa: E402


def cmd_asked(c: Ctx, a) -> None:
    """版の問いを切る前に出し切った記録（決める人の答えの番号・bundle.py plan が見る・R-248）"""
    if not (a.answer or "").strip():
        raise FlowError("asked には --answer <決める人の答えの番号…（無ければ「無し」と、そう決めた答えの番号）> が要る")
    with c.locked() as st:
        st.setdefault("asked", {})[a.version] = {"answer": a.answer.strip(), "at": now()}
    print(f"版 {a.version}：切る前の問いを出し切った、を記録した")


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    cr = sub.add_parser("cut-review"); cr.add_argument("ids", nargs="*"); cr.add_argument("--cut"); cr.add_argument("--check", action="store_true")
    cr.add_argument("--wait", action="store_true", help="--check を台に出した後、結果を待って OK／RED を出す")
    cr.add_argument("--out", help="--check を流す台（GITHUB_ACTIONS）で、1 本ずつの結果のファイル（cutcheck-<ID>.txt）を書く置き場")
    cr.add_argument("--pr", action="store_true", help="台の中の切る段の PR の回（GITHUB_EVENT_PATH）：枝と組は PR から")
    cr.add_argument("--report", nargs="+")
    fz = sub.add_parser("freeze"); fz.add_argument("version"); fz.add_argument("--why")
    bp = sub.add_parser("blueprint"); bp.add_argument("file")
    se = sub.add_parser("seen"); se.add_argument("ref"); se.add_argument("--answer"); se.add_argument("--page"); se.add_argument("--run", default="")
    ak = sub.add_parser("asked"); ak.add_argument("version"); ak.add_argument("--answer")
    sub.add_parser("cut-lanes")
    cu = sub.add_parser("cut-run"); cu.add_argument("version"); cu.add_argument("--out"); cu.add_argument("--once", action="store_true")
    hu = sub.add_parser("human"); hu.add_argument("args", nargs="*"); hu.add_argument("--init", action="store_true")
    hu.add_argument("--export", action="store_true"); hu.add_argument("--cross"); hu.add_argument("--ref")
    wt_ = sub.add_parser("wait")
    wt_.add_argument("--timeout", type=float, help="試験のため：この秒数で呼ばれなければ 2 で終わる")
    a = ap.parse_args()
    try:
        c = Ctx(".")
        run = {"cut-review": lambda: __import__("cutstage").cmd_cut_review(c, a), "freeze": lambda: __import__("cutstage").cmd_freeze(c, a),
               "blueprint": lambda: __import__("cutstage").cmd_blueprint(c, a), "seen": lambda: __import__("starting").cmd_seen(c, a),
               "asked": lambda: cmd_asked(c, a), "cut-lanes": lambda: __import__("cutlane").cmd_cut_lanes(c, a),
               "cut-run": lambda: __import__("cutrun").cmd_cut_run(c, a),
               "human": lambda: __import__("human").cmd_human(c, a),
               "wait": lambda: __import__("pmcall").wait(c, a.timeout)}[a.cmd]
        return int(run() or 0)
    except FlowError as e:
        print(f"止めた — {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
