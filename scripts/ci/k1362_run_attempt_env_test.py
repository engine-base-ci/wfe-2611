#!/usr/bin/env python3
"""K-1362：試験が CI の回の番号（GITHUB_RUN_ID）を固めるときは、流し直しの番号（GITHUB_RUN_ATTEMPT）も一緒に固める。
CI の回をもう一度流すと GITHUB_RUN_ATTEMPT が 2 になり、一部だけ固めた試験（K1304-CI-004）は取り台の印が 9-2- になって必ず落ちた。
  CI-001 本物の木の試験（scripts の下の *_test.py）で、GITHUB_RUN_ID を固める行は同じ行で GITHUB_RUN_ATTEMPT も固める
  CI-002 その字の検査が、片方だけの形を拾い、両方の形・読むだけの形は拾わない
  CI-003 K1304-CI-004 を、親の環境が流し直しの回（GITHUB_RUN_ATTEMPT=2・別の GITHUB_RUN_ID）でも流して緑
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import os
import pathlib
import re
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
SELF = pathlib.Path(__file__).resolve().relative_to(ROOT).as_posix()
SETS_ID = re.compile(r"""["']GITHUB_RUN_ID["']\s*:""")   # 辞書で値を入れる形（env={…}・patch.dict の {…}）
HAS_ATTEMPT = re.compile(r"""["']GITHUB_RUN_ATTEMPT["']\s*:""")
MIN_FILES = 100


def one_sided(text: str) -> list[int]:
    """GITHUB_RUN_ID を辞書で入れるのに、同じ行で GITHUB_RUN_ATTEMPT を入れていない行の番号"""
    return [no for no, line in enumerate(text.splitlines(), 1)
            if not line.lstrip().startswith("#") and SETS_ID.search(line) and not HAS_ATTEMPT.search(line)]


def test_files() -> list[str]:
    out = subprocess.run(["git", "ls-files", "-z", "scripts/*_test.py", "scripts/**/*_test.py"], cwd=ROOT, capture_output=True, text=True, check=True)
    return sorted({f for f in out.stdout.split("\0") if f and f != SELF})


class RunAttemptEnvTest(unittest.TestCase):
    def test_K1362_CI_001_repo_tests_fix_both_numbers(self) -> None:
        """K1362-CI-001 本物の木（scripts の *_test.py・100 本以上）で、GITHUB_RUN_ID を辞書で入れる行は全部 GITHUB_RUN_ATTEMPT も入れる（赤 0）"""
        files = test_files()
        self.assertGreaterEqual(len(files), MIN_FILES, "何も読まずに緑にしない")
        bad = [f"{f}:{no}" for f in files for no in one_sided((ROOT / f).read_text(encoding="utf-8"))]
        self.assertEqual(bad, [], "GITHUB_RUN_ID だけを固めると、流し直しの回（GITHUB_RUN_ATTEMPT=2）で親の値が漏れる")

    def test_K1362_CI_002_check_finds_one_sided(self) -> None:
        """K1362-CI-002 片方だけ（env={**env, "GITHUB_RUN_ID": "9"}）は拾い、両方・読むだけ（os.environ.get）・注釈は拾わない"""
        text = "\n".join([
            'p = Popen(cmd, env={**env, "GITHUB_RUN_ID": "9"})',
            'with mock.patch.dict(os.environ, {"GITHUB_RUN_ID": "9", "GITHUB_RUN_ATTEMPT": "1"}):',
            "n = os.environ.get('GITHUB_RUN_ID', 'local')",
            '# env={"GITHUB_RUN_ID": "9"} は使わない',
            "e = {'GITHUB_RUN_ID': '3'}",
        ])
        self.assertEqual(one_sided(text), [1, 5])

    def test_K1362_CI_003_k1304_ci_004_green_on_rerun_attempt(self) -> None:
        """K1362-CI-003 親の環境が流し直しの回（GITHUB_RUN_ID=4242・GITHUB_RUN_ATTEMPT=2）でも K1304-CI-004 が緑（取り台の印は試験が固めた 9-1-）"""
        pw = pathlib.Path(os.environ.get("K1304_PW") or ROOT / "apps/web/node_modules/.bin/playwright")   # k1304 の PW と同じ置き場
        self.assertTrue(pw.exists(), f"Playwright が入っていない（{pw}。CI の組は pnpm install で入る）")
        env = {**os.environ, "GITHUB_RUN_ID": "4242", "GITHUB_RUN_ATTEMPT": "2"}
        r = subprocess.run([sys.executable, "-m", "unittest", "-q",
                            "k1304_web_shards_test.Pull.test_K1304_CI_004_pull_parts_take_files_one_by_one"],
                           cwd=ROOT / "scripts" / "ci", env=env, capture_output=True, text=True, timeout=900)
        self.assertEqual(r.returncode, 0, (r.stdout + r.stderr)[-3000:])
        self.assertIn("OK", r.stderr)


if __name__ == "__main__":
    unittest.main()
