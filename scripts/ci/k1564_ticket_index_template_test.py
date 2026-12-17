#!/usr/bin/env python3
"""K-1564 の試験：チケットの形の検査 K3・K5（scripts/tickets/build_index.py）が、チケットの型（R-336・ticket-flow の ticket-template.md）の
チケットを通す。型は頭の欄 stage を持たず、試験の節は「## テスト仕様」。前からのチケットは stage と「## テスト仕様と確認の結果」を持つ。

  python3 scripts/ci/k1564_ticket_index_template_test.py      全部の行（行 ID は K1564-IDX-NNN。チケット 11_tickets/K-1564.md の行と 1 対 1）

  決まり（PM の決め・K-1564-red.md の F2）：
    ・K3：子の無いチケットは「テスト仕様と確認の結果」か「テスト仕様」のどちらかが空でなければ通す。どちらも空なら赤
    ・K5：頭の欄 stage の無いチケットは見ない。在れば今までどおり決まった値だけ（空の字も赤）
    ・stage の無いチケットで一覧（README.md の木）に「None」を書かない。前からのチケットの行の字は替えない
  build_index.parse() に使い捨ての md を読ませた dict と、parse() と同じ形の作りものの dict を check()・tree() に渡す。
"""
from __future__ import annotations

import pathlib
import sys
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "tickets"))
import build_index  # noqa: E402

OLD_SECTIONS = {"目的": "試し", "完了の条件": "試し", "実施事項": "試し", "テスト仕様と確認の結果": "試し"}
NEW_SECTIONS = {"目的": "試し", "完了の条件": "試し", "実施事項": "試し", "テスト仕様": "試し"}

TEMPLATE_MD = """---
id: K-9001
title: 型のチケット
parent:
milestone: v9
assignee: 実装
depends_on: []
decisions: []
tests: []
affects: []
---

## 目的

試し

## 完了の条件

- [ ] 試し

## 実施事項

| 何を | どこ |
|---|---|
| 試し | 試し |

## テスト仕様

### 行の表

| 行 | 観点 | 分岐 | 期待結果 | 試験 |
|---|---|---|---|---|
| K9001-API-001 | 入力 | 試し | 201 | 試し |
"""


def old(tid: str, **kw) -> dict:
    base = {"id": tid, "title": "試し", "kind": "タスク", "stage": "未着手", "parent": "", "assignee": "作る", "decisions": [],
            "depends_on": [], "split": "", "affects": [], "sections": dict(OLD_SECTIONS), "file": f"11_tickets/{tid}.md"}
    return {**base, **kw}


def new(tid: str, **kw) -> dict:
    base = {"id": tid, "title": "試し", "parent": "", "assignee": "実装", "decisions": [], "depends_on": [],
            "affects": [], "sections": dict(NEW_SECTIONS), "file": f"11_tickets/{tid}.md"}
    return {**base, **kw}


def red(ts: list[dict], code: str) -> list[str]:
    return [m for m in build_index.check(ts) if m.startswith(f"[{code}]")]


class TemplateTicketTest(unittest.TestCase):
    def test_K1564_IDX_001_template_ticket_from_file_passes_k3_k5(self) -> None:
        with tempfile.TemporaryDirectory() as d:
            p = pathlib.Path(d) / "K-9001.md"
            p.write_text(TEMPLATE_MD, encoding="utf-8")
            t = build_index.parse(str(p))
        self.assertNotIn("stage", t)   # 型は stage を持たない
        self.assertTrue(t["sections"].get("テスト仕様"))
        self.assertEqual(red([t], "K3"), [])
        self.assertEqual(red([t], "K5"), [])

    def test_K1564_IDX_002_both_test_sections_empty_is_k3_red(self) -> None:
        for secs in ({"目的": "試し", "完了の条件": "試し", "実施事項": "試し"},
                     {**NEW_SECTIONS, "テスト仕様": ""},
                     {**OLD_SECTIONS, "テスト仕様と確認の結果": "", "テスト仕様": ""}):
            with self.subTest(secs=secs):
                got = red([new("K-9002", sections=secs)], "K3")
                self.assertEqual(len(got), 1, got)
                self.assertIn("K-9002", got[0])
                self.assertIn("テスト仕様", got[0])

    def test_K1564_IDX_003_either_test_section_is_enough(self) -> None:
        self.assertEqual(red([new("K-9003")], "K3"), [])                  # 「テスト仕様」だけ
        self.assertEqual(red([old("K-9004")], "K3"), [])                  # 「テスト仕様と確認の結果」だけ
        self.assertEqual(red([new("K-9005", sections={**NEW_SECTIONS, "テスト仕様と確認の結果": ""})], "K3"), [])

    def test_K1564_IDX_004_other_k3_sections_still_red(self) -> None:
        got = red([new("K-9006", sections={**NEW_SECTIONS, "実施事項": ""})], "K3")
        self.assertEqual(len(got), 1, got)
        self.assertIn("実施事項", got[0])

    def test_K1564_IDX_005_stage_not_allowed_value_is_k5_red(self) -> None:
        for v in ("やりかけ", "", "None"):
            with self.subTest(stage=v):
                got = red([new("K-9007", stage=v)], "K5")
                self.assertEqual(len(got), 1, got)
                self.assertIn("K-9007", got[0])
        for v in build_index.STAGES:
            with self.subTest(stage=v):
                self.assertEqual(red([new("K-9008", stage=v)], "K5"), [])

    def test_K1564_IDX_006_no_stage_is_not_seen_by_k5(self) -> None:
        self.assertEqual(red([new("K-9009")], "K5"), [])

    def test_K1564_IDX_007_tree_writes_no_none_and_keeps_old_lines(self) -> None:
        ts = [old("K-9010", title="親", split="これから"), old("K-9011", title="前から", parent="K-9010"),
              new("K-9012", title="型", parent="K-9010"), new("K-9013", title="型の親"), new("K-9014", title="型の子", parent="K-9013")]
        lines = build_index.tree(ts).split("\n")
        self.assertEqual(lines[0], "- … [K-9010](K-9010.md) 親（未着手・子 2・まだ切っていない）")
        self.assertEqual(lines[1], "  - ・ [K-9011](K-9011.md) 前から（未着手）")
        self.assertEqual(lines[2], "  - ・ [K-9012](K-9012.md) 型")
        self.assertEqual(lines[3], "- ・ [K-9013](K-9013.md) 型の親（子 1）")
        self.assertNotIn("None", "\n".join(lines))


if __name__ == "__main__":
    unittest.main(verbosity=2)
