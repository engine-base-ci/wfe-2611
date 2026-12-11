#!/usr/bin/env python3
"""K-175 の試験：CI の台に実ブラウザ・出す前の検査に CI の範囲の台本。
2026-12-04 から台は GitHub の使い捨ての台で、元の像（vm.warm）は無い。CF-001 は web の組が Chromium を入れる段を見る（決める人 12-10）。

  python3 scripts/ci/k175_flow_config_test.py

行 ID は K175-CF-NNN（11_tickets/K-175.md の表と 1 対 1）。
"""
from __future__ import annotations

import pathlib
import re
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
CFG = yaml.safe_load((ROOT / "ticket-flow.yaml").read_text(encoding="utf-8"))
WF = yaml.safe_load((ROOT / ".github" / "workflows" / "v3-gate.yml").read_text(encoding="utf-8"))


class FlowConfig2(unittest.TestCase):
    def test_K175_CF_001_browser_in_image(self):
        # 2026-12-04 から台は GitHub の使い捨ての台で、元の像（vm.warm）は無い（決める人 12-10：CI の形の試験は今の台に合わせる）。
        #   今は web の組が、部品を入れた後に Chromium を依存の部品ごと入れる
        self.assertNotIn("vm", CFG, "自分の台の像の設定（vm）は無い")
        web = [str(st.get("run", "")).strip() for st in WF["jobs"]["web"].get("steps", [])]
        pw = [i for i, w in enumerate(web) if re.search(r"playwright install --with-deps chromium\b", w)]
        inst = [i for i, w in enumerate(web) if w.startswith("pnpm install")]
        self.assertEqual(len(pw), 1, "web の組で Chromium を依存の部品ごと入れる段がちょうど 1 つ")
        self.assertTrue(inst and inst[0] < pw[0], "部品を入れた後（playwright は部品の中にある）")
        # ブラウザを使う組（どちらも元の像の Chromium で足りる）。staging を指す e2e の組は K-204 で別の定義（staging-e2e.yml）に移った
        stg = yaml.safe_load((ROOT / ".github" / "workflows" / "staging-e2e.yml").read_text(encoding="utf-8"))
        for job, steps in (("web", WF["jobs"]["web"].get("steps", [])), ("e2e", stg["jobs"]["e2e"].get("steps", []))):
            run = "\n".join(str(st.get("run", "")) for st in steps)
            self.assertRegex(run, r"playwright install( --with-deps)? chromium\b", f"{job} の組が使うブラウザも chromium")

    def test_K175_CF_002_scope_script_in_preflight(self):
        # K-1308 から：手元の検査の設定（preflight・preflight_jobs）は無い。CI の範囲の台本は CI の定義の static の組で 1 回流れる
        self.assertNotIn("preflight_jobs", CFG)
        wf = yaml.safe_load((ROOT / ".github/workflows" / CFG["ci"]["workflow"]).read_text(encoding="utf-8"))
        runs = [str(s.get("run", "")) for s in wf["jobs"]["static"]["steps"]]
        hit = [r for r in runs if "python3 scripts/ci/ci_scope.py " in r]
        self.assertEqual(len(hit), 1, "CI の範囲の台本を出す前に 1 回")
        for need in ("--base", "--scope", "--ticket"):
            self.assertIn(need, hit[0])
        self.assertTrue((ROOT / "scripts/ci/ci_scope.py").is_file())

if __name__ == "__main__":
    unittest.main(verbosity=2)
