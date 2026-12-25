#!/usr/bin/env python3
"""K-186：CI の画面の試験で、画面の写真と報告を残さない・上げない（決める人 2026-11-13・answer=f0a119a288f6）"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]


class WebArtifact(unittest.TestCase):
    def test_K186_CI_002_row_test_takes_no_screenshot(self) -> None:
        src = (ROOT / "apps/web/tests/_lib/row.ts").read_text(encoding="utf-8")
        body = re.search(r"export function row\(.*?\n\}\n", src, re.S)
        self.assertIsNotNone(body, "row の定義を読めない")
        self.assertNotIn("screenshot", body.group(0))   # type: ignore[union-attr]
        self.assertIsNone(re.search(r"\.attach\(", body.group(0)), "行の試験が何かを報告に添えている")  # type: ignore[union-attr]


if __name__ == "__main__":
    unittest.main(verbosity=2)
