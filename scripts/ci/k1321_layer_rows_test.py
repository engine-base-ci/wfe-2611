#!/usr/bin/env python3
"""K-1321 の試験：spec-sync の P2「検査の穴」に出た 5 つのファイルに、その名前を実際に読む検査か、理由つきの「手で見る」「見ない」を結ぶ
（K-625 と同じ形）。

  python3 scripts/ci/k1321_layer_rows_test.py      行 ID は K1321-LAY-NNN（11_tickets/K-1321.md の行の表と 1 対 1）

決まり：
  ・台帳 3 つは、その名前を読む検査（api_gate.py・body_append_gate.py）を layer_checks の check に。G74 が流す物は elsewhere: G74
  ・断片の置き方の説明（05_flow/build_api.d/README.md）は manual（理由は 15 字以上で、読む作り手の名前を書く）
  ・試験の入力（apps/api/test/features/F3/credential-host-cases.json）は project_audit.ignore（理由は 15 字以上で、読む試験の名前を書く）
  ・本物の木全体で P2 が空かは K-629 の完了の条件が見る（G65 に『今の全体』を入れない・PM の決め 2026-11-21）
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import pathlib
import unittest

import yaml

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
MAP = ROOT / "spec-dependencies.yaml"
WORKFLOW = ROOT / ".github" / "workflows" / "v3-gate.yml"
README = "05_flow/build_api.d/README.md"
ACTS = "scripts/ci/api_no_endpoint_acts.json"
GRAND = ["scripts/ci/body_append_grandfather.json", "scripts/ci/body_append_grandfather_build_api.json"]
CASES = "apps/api/test/features/F3/credential-host-cases.json"
CASE_TESTS = ["apps/api/test/features/F3/credential-resolve.test.ts", "apps/bridge/test/k354-credential-bridge.test.ts"]
G74_CHECK = 'python3 scripts/ci/body_append_gate.py --base-ref "$CI_BASE"'


def cfg() -> dict:
    return yaml.safe_load(MAP.read_text(encoding="utf-8"))


def row(file: str) -> dict:
    rows = [r for r in cfg()["layer_checks"] if r.get("file") == file]
    if len(rows) != 1:
        raise AssertionError(f"layer_checks に {file} の行がちょうど 1 つでない（{len(rows)}）")
    return rows[0]


def text(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


class LayerRowsTest(unittest.TestCase):
    def test_K1321_LAY_001_every_file_has_a_row_or_a_reasoned_ignore(self) -> None:
        for f in [README, ACTS, *GRAND]:
            self.assertTrue((ROOT / f).exists(), f)
            r = row(f)
            self.assertTrue(r.get("check") or str(r.get("manual") or "").strip(), f)
        ign = [x for x in (cfg().get("project_audit") or {}).get("ignore") or [] if x.get("path") == CASES]
        self.assertEqual(len(ign), 1, "試験の入力の見ない宣言がちょうど 1 つでない")
        self.assertGreaterEqual(len(str(ign[0].get("reason") or "").strip()), 15)
        self.assertEqual([r for r in cfg()["layer_checks"] if r.get("file") == CASES], [], "見ないと決めた物に layer_checks の行を重ねない")

    def test_K1321_LAY_002_the_acts_ledger_is_checked_by_the_gate_that_reads_it(self) -> None:
        r = row(ACTS)
        self.assertIn("scripts/ci/api_gate.py", str(r.get("check")))
        self.assertIn("api_no_endpoint_acts.json", text("scripts/ci/api_gate.py"))

    def test_K1321_LAY_003_grandfather_ledgers_run_in_g74(self) -> None:
        wf = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
        runs = [str(s.get("run") or "") for j in (wf.get("jobs") or {}).values() for s in (j or {}).get("steps") or []
                if str(s.get("name", "")).startswith("G74 ")]
        self.assertTrue(runs, "workflow に G74 の段が無い")
        gate = text("scripts/ci/body_append_gate.py")
        for f in GRAND:
            r = row(f)
            self.assertEqual(str(r.get("check")), G74_CHECK, f)
            self.assertEqual(str(r.get("elsewhere")), "G74", f)
            self.assertTrue(any(G74_CHECK in run for run in runs), "G74 の段がこの命令を流していない")
            self.assertIn(pathlib.Path(f).name, gate, f)

    def test_K1321_LAY_004_the_readme_is_manual_with_the_reader_named(self) -> None:
        r = row(README)
        self.assertFalse(r.get("check"))
        reason = str(r.get("manual") or "").strip()
        self.assertGreaterEqual(len(reason), 15)
        self.assertIn("build_api.py", reason)
        self.assertIn("build_api.d", text("05_flow/build_api.py"))

    def test_K1321_LAY_005_the_test_input_names_the_tests_that_read_it(self) -> None:
        ign = [x for x in cfg()["project_audit"]["ignore"] if x.get("path") == CASES][0]
        reason = str(ign.get("reason"))
        self.assertIn("試験", reason)
        for t in CASE_TESTS:
            self.assertIn(pathlib.Path(t).name, reason, t)
            self.assertIn("credential-host-cases.json", text(t), t)

    def test_K1321_LAY_006_g65_place_holds_this_test_exactly_once(self) -> None:
        hits = [p.name for p in (ROOT / "scripts/ci/g65.d").glob("*.txt")
                if "k1321_layer_rows_test.py" in p.read_text(encoding="utf-8")]
        self.assertEqual(hits, ["K-1321.txt"])


if __name__ == "__main__":
    unittest.main()
