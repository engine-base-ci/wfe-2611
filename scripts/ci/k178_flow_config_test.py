"""K-178：ticket-flow.yaml が、CI の定義の組をそのまま手元で流し、重すぎるチケットを止める設定になっている"""
from __future__ import annotations

import json
import pathlib
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[2]
CFG = yaml.safe_load((ROOT / "ticket-flow.yaml").read_text(encoding="utf-8"))
WF = yaml.safe_load((ROOT / ".github/workflows" / CFG["ci"]["workflow"]).read_text(encoding="utf-8"))


class FlowConfigTest(unittest.TestCase):
    def test_K178_CF_001_preflight_runs_workflow_jobs_not_a_hand_list(self) -> None:
        # K-1308 から：手元で CI と同じ検査を流す設定は無くなった（2026-11-22 決める人・ticket-flow の setup.py check が赤にする）。
        #   検査は CI の定義の static と spec（spec・spec-2・spec-3・K-323）の組だけが流す
        for gone in ("preflight", "preflight_jobs", "preflight_skip", "recheck_jobs"):
            self.assertNotIn(gone, CFG, f"無くなった設定 {gone} が残っている")
        runs = "\n".join(str(s.get("run", "")) for j in ("static", "static-gates", "spec", "spec-2", "spec-3") for s in WF["jobs"][j]["steps"])
        for cmd in ("pnpm lint", "scripts/ci/generated_gate.py", "scripts/ci/test_owner_gate.py",
                    "scripts/ci/ci_wiring_gate.py", "scripts/ci/ci_scope.py"):
            self.assertIn(cmd, runs, f"前の手の一覧にあった {cmd} が static・spec の組から外れている")

    def test_K178_CF_002_weight_stops_web_and_db_in_one_ticket(self) -> None:
        # 止める動きそのものはスキルの試験（ticket-flow tests/test_e2e.py test_27）が持つ。ここは設定がその形か
        w = CFG.get("weight") or {}
        self.assertIs(type(w.get("max")), int)
        self.assertEqual(w["max"], 1)
        self.assertEqual(w.get("groups"), {"web": ["apps/web/**"], "db": ["packages/db/**"]})

    def test_K178_CF_003_changes_ignore_is_exactly_generated_and_records(self) -> None:
        gen = json.loads((ROOT / "scripts/ci/generated.json").read_text(encoding="utf-8"))
        outs = {o for g in gen["generators"] for o in g.get("outputs", [])}
        ign = CFG.get("changes_ignore") or []
        self.assertTrue(ign, "changes_ignore が空")
        self.assertEqual(set(ign), outs | {"01_hearing/decider-answers.jsonl"})


if __name__ == "__main__":
    unittest.main()
