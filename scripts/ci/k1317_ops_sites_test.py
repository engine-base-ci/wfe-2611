#!/usr/bin/env python3
"""K-1317「運営の画面の本人確認の取り直しを決める所に替える」の自己試験（画面のコードと試験の作り物を字で見る・重い検査は流さない）。

行 ID（K1317-SITE-…）は 11_tickets/K-1317.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
"""
from __future__ import annotations

import pathlib
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
GATE = ROOT / "scripts" / "ci" / "step_up_shape_gate.py"
# 運営のセッションで getMySecurity を差し替えていた試験の作り物（CI が拾わなかった元・K-1317 が本物と同じ 403 に替える）
OPS_MOCKS = [
    "apps/web/tests/k/ops-team-mock.ts",
    "apps/web/tests/k/ops-bills-mock.ts",
    "apps/web/tests/k/ops-plans-mock.ts",
    "apps/web/tests/k/k972-ws-dialogs.spec.ts",
]


class OpsSitesTest(unittest.TestCase):
    def test_K1317_SITE_001_ops_screens_have_no_own_decision(self) -> None:
        """運営の画面（features/F12/ops と ops2）に、確かめ方を自分で決める字（getMySecurity・has_password・StepUp に形を渡す）が 0"""
        r = subprocess.run([sys.executable, str(GATE), "--paths", "apps/web/features/F12/ops/**",
                            "--paths", "apps/web/features/F12/ops2/**"],
                           cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_K1317_SITE_002_ops_mocks_answer_security_like_the_real_api(self) -> None:
        """運営の試験の作り物は、本物と同じく getMySecurity に 403 FORBIDDEN を返し、パスワードの有る無しの形を作らない"""
        for rel in OPS_MOCKS:
            text = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn("me/security", text, rel)
            self.assertNotIn("has_password", text, rel)
            self.assertIn('"FORBIDDEN"', text, rel)


if __name__ == "__main__":
    unittest.main()
