#!/usr/bin/env python3
"""K-1365：11_tickets の「分類:」の行が、テストの型のナレッジの知っている分類だけを使う（pattern_gate の P1「知らない分類」を 0 に）。
分類の正は test-verification のスキルの patterns.json（CI の台には無いので、下の SKILL_CATEGORIES に写す）と、
Kaname の足し分 07_qa/test-patterns.local.json の categories。読み方は pattern_gate.py の check と同じ（最初の「分類:」の行・区切りは空白・,・、・・）。
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
LOCAL = ROOT / "07_qa" / "test-patterns.local.json"
# test-verification のスキルの references/test-patterns/patterns.json の categories（2026-11-29 の版）
SKILL_CATEGORIES = {"REG", "AUTH", "RESET", "INV", "PERM", "CRUD", "LIST", "FILE", "MAIL", "PAY", "EXT", "JOB", "AI", "TOOL"}
LINE = re.compile(r"^[\s|*-]*分類[\s*|]*[:：|]\s*([A-Z0-9_ ,、・]+)", re.M)
MIN_TICKETS = 800


def cats_of(text: str) -> list[str] | None:
    m = LINE.search(text)
    return None if not m else [c for c in re.split(r"[ ,、・]+", m.group(1).strip()) if c]


def local() -> dict:
    return json.loads(LOCAL.read_text(encoding="utf-8"))


class CategoriesTest(unittest.TestCase):
    def test_K1365_CAT_001_tickets_use_known_categories(self) -> None:
        """K1365-CAT-001 11_tickets/K-*.md（800 枚以上）の分類の行に、スキルの分類と Kaname の足し分のどちらにも無い分類が 0"""
        known = SKILL_CATEGORIES | set(local()["categories"])
        files = sorted((ROOT / "11_tickets").glob("K-*.md"))
        self.assertGreaterEqual(len(files), MIN_TICKETS, "何も読まずに緑にしない")
        bad = [f"{p.name}: {c}" for p in files for c in (cats_of(p.read_text(encoding="utf-8")) or []) if c not in known]
        self.assertEqual(bad, [])

    def test_K1365_CAT_002_ui_and_ci_are_defined(self) -> None:
        """K1365-CAT-002 足し分に UI（画面の見た目・並び・外枠）が 15 字以上の説明つきで在り、CI は無い（スキルの TOOL と同じ物）。source に決定の番号がある"""
        d = local()
        self.assertIn("UI", d["categories"])
        self.assertGreaterEqual(len(d["categories"]["UI"]), 15)
        self.assertNotIn("CI", d["categories"], "CI は TOOL と同じ物（チケットの字を TOOL にする）")
        self.assertTrue(any(s.startswith("D-") for s in d.get("source", [])))
        self.assertFalse(SKILL_CATEGORIES & set(d["categories"]), "スキルの分類を足し分で上書きしない")

    def test_K1365_CAT_003_reader_matches_pattern_gate(self) -> None:
        """K1365-CAT-003 読み方：・ と ,・、 で分け、最初の分類の行だけを読む。分類の行が無いチケットは None（P1 の別の赤で、この試験の数えの外）"""
        self.assertEqual(cats_of("分類: REG・MAIL・UI\n"), ["REG", "MAIL", "UI"])
        self.assertEqual(cats_of("x\n分類: UI, TOOL\n分類: ZZ\n"), ["UI", "TOOL"])
        self.assertEqual(cats_of("| 分類 | CRUD、LIST |\n"), ["CRUD", "LIST"])
        self.assertIsNone(cats_of("分類なし\n"))


if __name__ == "__main__":
    unittest.main()
