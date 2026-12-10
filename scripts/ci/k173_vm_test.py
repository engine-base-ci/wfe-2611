#!/usr/bin/env python3
"""K-173 の試験：CI の組を、組ごとに使い捨ての Linux の台で流す（runs-on と Python の用意）。
2026-12-04 から台は GitHub の使い捨ての台（ubuntu-latest）。自分の Mac の VM（self-hosted・linux-vm）を確かめる所は今の台に替えた
（決める人 answer=0e6a38cd9b85）。守る形は同じ：全部の組が使い捨ての Linux の台・Mac の台の印を残さない・Python は版を固めて用意する。

  python3 scripts/ci/k173_vm_test.py

行 ID は K173-CI-NNN（11_tickets/K-173.md の表と 1 対 1）。
"""
from __future__ import annotations

import pathlib
import unittest

import yaml
import sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from k640_runs_on_test import HOSTED, runner_of  # noqa: E402  組の台（K-640）

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
WFS = {n: yaml.safe_load((ROOT / ".github" / "workflows" / n).read_text(encoding="utf-8")) for n in ("v3-gate.yml", "release-gate.yml")}
TEXT = "".join((ROOT / ".github" / "workflows" / n).read_text(encoding="utf-8") for n in WFS)


class VmRunner(unittest.TestCase):
    def test_K173_CI_001_all_jobs_on_linux_vm(self):
        n = 0
        for wf, doc in WFS.items():
            for job, j in doc["jobs"].items():
                n += 1
                self.assertEqual(runner_of(j.get("runs-on")), HOSTED, f"{wf} {job}：組ごとに使い捨ての Linux の台（GitHub の台）")
        self.assertGreater(n, 0)
        self.assertNotIn("macOS", TEXT.replace("macOS の", ""), "Mac の runner の印を残さない")
        self.assertNotIn("self-hosted", TEXT, "自分の台の印を残さない")

    def test_K173_CI_002_setup_python_before_venv(self):
        seen = 0
        for wf, doc in WFS.items():
            for job, j in doc["jobs"].items():
                steps = j.get("steps", [])
                runs = [str(s.get("run", "")) for s in steps]
                for i, r in enumerate(runs):
                    if "ci_venv.sh" in r:
                        seen += 1
                        before = [s for s in steps[:i] if str(s.get("uses", "")).startswith("actions/setup-python@")]
                        self.assertTrue(before, f"{wf} {job}：ci_venv.sh の前に setup-python")
                        self.assertEqual(str((before[-1].get("with") or {}).get("python-version")), "3.14", f"{wf} {job}")
        self.assertGreater(seen, 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
