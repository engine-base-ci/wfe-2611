#!/usr/bin/env python3
"""K-174 の試験：ticket-flow の設定（CI の台・出す前の手元の検査）。
2026-12-04 から CI の台は GitHub の使い捨ての台（ubuntu-latest）で、ticket-flow.yaml に自分の台の設定（vm：runner の登録・像の温め）は無い。
CF-001 は、自分の台の像と定義の版を比べる所を、今の設定（ci.timeout_min）と定義（全部の組の台・時間の上限・Python と Node の版）が
1 つにそろっているかに替えた（決める人 answer=0e6a38cd9b85）。

  python3 scripts/ci/k174_flow_config_test.py

行 ID は K174-CF-NNN（11_tickets/K-174.md の表と 1 対 1）。
"""
from __future__ import annotations

import pathlib
import re
import unittest

import yaml
import sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from k640_runs_on_test import HOSTED, runner_of  # noqa: E402  組の台（K-640）
from k172_ci_shape_test import OVER_LIMIT  # noqa: E402  設定の上限を超えてよい組（spec は 45 分・本線の PR #46）

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
CFG = yaml.safe_load((ROOT / "ticket-flow.yaml").read_text(encoding="utf-8"))
WFS = {n: yaml.safe_load((ROOT / ".github" / "workflows" / n).read_text(encoding="utf-8")) for n in ("v3-gate.yml", "release-gate.yml")}


class FlowConfig(unittest.TestCase):
    def test_K174_CF_001_flow_config_matches_workflow(self):
        self.assertNotIn("vm", CFG, "自分の台の設定（vm）は無い（CI は GitHub の台だけ）")
        ci = CFG.get("ci") or {}
        self.assertEqual(ci.get("workflow"), "v3-gate.yml", "流す定義")
        limit = int(ci.get("timeout_min") or 0)
        self.assertGreater(limit, 0, "箱の時間の上限（ci.timeout_min）")
        n = 0
        for wf, doc in WFS.items():
            for job, j in doc["jobs"].items():
                self.assertEqual(runner_of(j.get("runs-on")), HOSTED, f"{wf} {job}：組の台")
                t = j.get("timeout-minutes")
                cap = OVER_LIMIT.get(job, limit) if wf == "v3-gate.yml" else limit
                self.assertTrue(isinstance(t, int) and 0 < t <= cap, f"{wf} {job}：時間の上限が設定の内（{cap} 分）{t!r}")
                n += 1
        self.assertGreater(n, 0)
        steps = [s for d in WFS.values() for j in d["jobs"].values() for s in j.get("steps", [])]
        py = {str((s.get("with") or {}).get("python-version")) for s in steps if str(s.get("uses", "")).startswith("actions/setup-python@")}
        self.assertEqual(py, {"3.14"}, "workflow の Python の版は 1 つ（手元の決まりの Python 3.14 と同じ）")
        node = {str(d.get("env", {}).get("NODE_VERSION")) for d in WFS.values()}
        self.assertEqual(node, {"22"}, "workflow の NODE_VERSION は 1 つ（手元の決まりの Node 22 と同じ）")
        setup_node = {str((s.get("with") or {}).get("node-version")) for s in steps if str(s.get("uses", "")).startswith("actions/setup-node@")}
        self.assertEqual(setup_node, node, "setup-node の版は NODE_VERSION と同じ")
        box = (CFG.get("box") or {}).get("deps") or {}
        self.assertEqual(box.get("install"), "pnpm install --frozen-lockfile", "手元の箱の部品の入れ方と CI の入れ方が同じ")
        runs = [str(s.get("run", "")) for s in steps]
        self.assertTrue(any(r.strip() == box["install"] for r in runs), "CI も同じ命令で部品を入れる")

    def test_K174_CF_002_preflight_has_fast_checks(self):
        # K-1308 から：手元で CI と同じ検査を流す設定（preflight・preflight_jobs）は無くなった（2026-11-22 決める人）。
        #   速い検査は CI の定義の static と spec の組が流す。そこに部品を入れる段と速い検査があるかを見る
        self.assertNotIn("preflight", CFG)
        self.assertNotIn("preflight_jobs", CFG)
        wf = yaml.safe_load((ROOT / ".github/workflows" / CFG["ci"]["workflow"]).read_text(encoding="utf-8"))
        runs = [str(s.get("run", "")) for j in ("static", "static-gates", "spec", "spec-2", "spec-3") for s in wf["jobs"][j]["steps"]]
        self.assertTrue(any("pnpm install" in r for r in runs), "部品を入れる")
        self.assertTrue(any(re.search(r"\bpnpm (-s )?lint\b", r) for r in runs), "整形")
        for need in ("generated_gate.py", "test_owner_gate.py", "ci_wiring_gate.py"):
            self.assertTrue(any(f"scripts/ci/{need}" in r for r in runs), f"出す前に流す：{need}")

if __name__ == "__main__":
    unittest.main(verbosity=2)
