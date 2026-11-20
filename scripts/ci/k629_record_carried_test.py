#!/usr/bin/env python3
"""K-629 の試験：本線の木で spec-sync の監査（A・B・C・D・F・G・H・L・P・T の 10 段）が全部緑になり、
write_record.py が書いた記録（印つき）をこの葉が運ぶ。K-621（印で古さを見る）と組で入れる。

  python3 scripts/ci/k629_record_carried_test.py      行 ID は K629-CAR-NNN（11_tickets/K-629.md の行の表と 1 対 1）

決まり：
  ・運ぶ記録は .qa/spec-sync/<日付>/result.json の並びの最後で、write_record.py が書いた物（written_by が一致）。手で書かない・印だけ押さない
  ・status は `PASS（A・B・C・D・F・G・H・L・P・T すべて緑）`、checks は 10 段が全部 pass
  ・記録の decision_log_sha256 は、今の決定ログの中身の印と同じ（check-spec-sync が 0）。決定ログが動いたら記録を作り直して運び直す
  ・記録の「前からの穴・対象外」の言い訳は無い（next・impact に『対象外』『前からの穴』を書かない）
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import glob
import json
import pathlib
import subprocess
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
TIERS = ["A", "B", "C", "D", "F", "G", "H", "L", "P", "T"]


def last_record() -> dict:
    paths = sorted(glob.glob(str(ROOT / ".qa" / "spec-sync" / "*" / "result.json")))
    return json.loads(pathlib.Path(paths[-1]).read_text(encoding="utf-8"))


class CarriedTest(unittest.TestCase):
    def test_K629_CAR_001_the_last_record_was_written_by_the_tool_and_says_pass(self) -> None:
        d = last_record()
        self.assertEqual(d.get("written_by"), "scripts/spec-sync/write_record.py")
        self.assertEqual(d["status"], "PASS（A・B・C・D・F・G・H・L・P・T すべて緑）")

    def test_K629_CAR_002_all_ten_tiers_are_in_the_record_and_green(self) -> None:
        d = last_record()
        self.assertEqual([c["tier"] for c in d["checks"]], TIERS)
        self.assertTrue(all(c["status"] == "pass" for c in d["checks"]))

    def test_K629_CAR_003_the_stamp_matches_the_decision_log_now(self) -> None:
        r = subprocess.run([sys.executable, str(ROOT / "scripts/ci/pipeline-next.py"), "check-spec-sync"], capture_output=True, text=True, cwd=ROOT)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertTrue(r.stdout.startswith("OK"), r.stdout)

    def test_K629_CAR_004_the_record_makes_no_excuse_about_out_of_scope_holes(self) -> None:
        text = json.dumps(last_record(), ensure_ascii=False)
        for bad in ("対象外", "前からの穴", "前からの"):
            self.assertNotIn(bad, text)

    def test_K629_CAR_005_the_record_is_newer_than_the_old_hand_written_ones(self) -> None:
        # 手で書いた古い記録（2026-11-07 まで）より新しい日付の名前で、並びの最後になっている
        paths = sorted(pathlib.Path(p).parent.name for p in glob.glob(str(ROOT / ".qa/spec-sync/*/result.json")))
        self.assertGreater(paths[-1], "2026-11-07-k60fix")
        self.assertGreaterEqual(sum(1 for p in paths if json.loads((ROOT / ".qa/spec-sync" / p / "result.json").read_text(encoding="utf-8")).get("written_by")), 1)

    def test_K629_CAR_006_g65_place_holds_this_test_exactly_once(self) -> None:
        hits = [p.name for p in (ROOT / "scripts/ci/g65.d").glob("*.txt") if "k629_record_carried_test.py" in p.read_text(encoding="utf-8")]
        self.assertEqual(hits, ["K-629.txt"])


if __name__ == "__main__":
    unittest.main()
