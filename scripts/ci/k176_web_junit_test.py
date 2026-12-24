#!/usr/bin/env python3
"""K-176 の試験：web の組の実ブラウザの試験の JUnit の記録（K-172 の抜け）。

  python3 scripts/ci/k176_web_junit_test.py

行 ID は K176-CI-NNN（11_tickets/K-176.md の表と 1 対 1）。
"""
from __future__ import annotations

import json
import os
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
LOAD = "import c from './apps/web/playwright.config.ts'; console.log(JSON.stringify(c.reporter))"


def reporters(env_val: str | None) -> list:
    env = {k: v for k, v in os.environ.items() if k != "PLAYWRIGHT_JUNIT_OUTPUT_NAME"}
    if env_val is not None:
        env["PLAYWRIGHT_JUNIT_OUTPUT_NAME"] = env_val
    r = subprocess.run(["pnpm", "exec", "tsx", "-e", LOAD], cwd=ROOT, env=env, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout.strip().splitlines()[-1])


class WebJunit(unittest.TestCase):
    def test_K176_CI_001_junit_reporter_only_with_env(self):
        on = reporters("/abs/junit/web.xml")
        off = reporters(None)
        junit = [r for r in on if r[0] == "junit"]
        self.assertEqual(len(junit), 1, on)
        self.assertEqual(junit[0][1]["outputFile"], "/abs/junit/web.xml")
        self.assertFalse([r for r in off if r[0] == "junit"], "無いときは junit を出さない")
        self.assertEqual([r[0] for r in on if r[0] != "junit"], [r[0] for r in off], "ほかの reporter は同じ")


if __name__ == "__main__":
    unittest.main(verbosity=2)
