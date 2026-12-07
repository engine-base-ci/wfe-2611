#!/usr/bin/env python3
"""K-1318「メンバー・招待・自分の設定・ワークスペースの設定（F10） の本人確認の取り直しを決める所（StepUp）に替える」の自己試験（画面のコードを字で見る・重い検査は流さない）。

行 ID（K1318-SITE-…）は 11_tickets/K-1318.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
"""
from __future__ import annotations

import pathlib
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
GATE = ROOT / "scripts" / "ci" / "step_up_shape_gate.py"
PATHS = ["apps/web/features/F10/**"]


class CustomerSitesTest(unittest.TestCase):
    def test_K1318_SITE_001_screens_have_no_own_decision(self) -> None:
        """メンバー・招待・自分の設定・ワークスペースの設定（F10）の画面に、確かめ方を自分で決める字（getMySecurity・has_password・StepUp に形を渡す）が 0"""
        args = [a for p in PATHS for a in ("--paths", p)]
        r = subprocess.run([sys.executable, str(GATE), *args], cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


if __name__ == "__main__":
    unittest.main()
