#!/usr/bin/env python3
"""K-639 の契約の試験：記憶・引き取り・チケットを作るの契約（08_api/openapi.yaml・元は 05_flow/screen_api.py と screen_api.d/K-639.py）が口の振る舞いと同じ形か。
行 ID は K639-SHAPE-NNN（11_tickets/K-639.md の表と 1 対 1）。作り手を回した後の契約を読む。口そのものの答えは apps/api/test/features/contract/k639-pm-fuzz.test.ts。
"""
from __future__ import annotations

import sys
import unittest

sys.path.insert(0, __import__("pathlib").Path(__file__).resolve().parent.as_posix())
from pm_fuzz_contract import fits, response  # noqa: E402

U = "3fa85f64-5717-4562-b3fc-2c963f66afa6"


def ticket(**extra: object) -> dict:
    return {"scope_id": U, "kind_id": U, "title": "題", "assignee_member_id": U, "due_on": "2099-12-31", **extra}


def unexpressible(op: str) -> list[str]:
    return response(op, "422").get("x-unexpressible-422", [])


class K639ContractTest(unittest.TestCase):
    def test_K639_SHAPE_001_memory_body_is_text(self) -> None:
        self.assertTrue(fits("updateMemory", {"body": "覚える"}))
        self.assertTrue(fits("updateMemory", {"title": None, "body": "覚える"}))
        for b in [{"body": None}, {}, {"body": ""}, {"body": "  "}, {"body": 1}]:
            self.assertFalse(fits("updateMemory", b), b)
        # 記憶を作る口も、覚えること null は契約に合わない（無いのは合う・実物の失敗は両方の口の body が null）
        self.assertTrue(fits("createMemory", {}))
        self.assertTrue(fits("createMemory", {"body": "覚える", "kind_id": None, "approved_by": "3fa85f64-5717-4562-b3fc-2c963f66afa6"}))
        for b in [{"body": None}, {"title": "題", "body": None}, {"body": 1}]:
            self.assertFalse(fits("createMemory", b), b)

    def test_K639_SHAPE_002_create_memory_kind_and_confidence_match_the_database(self) -> None:
        for kind in ["rule", "preference", "example", None]:
            self.assertTrue(fits("createMemory", {"kind_id": kind}), kind)
        self.assertFalse(fits("createMemory", {"kind_id": "k639-無い種類"}))
        for c in ["0", "9", "9.9", "9.99", "9.994", "-9.99", "8.999999"]:
            self.assertTrue(fits("createMemory", {"confidence": c}), c)
        for c in ["9.995", "-9.995", "9.9951", "10", "99", "abc", ""]:
            self.assertFalse(fits("createMemory", {"confidence": c}), repr(c))

    def test_K639_SHAPE_003_claim_declares_404_for_an_unusable_code(self) -> None:
        r404 = response("claimPairingCode", "404")
        self.assertTrue(r404, "404 が契約に無い")
        self.assertIn("E-CONN-013", r404.get("description", ""))
        self.assertNotIn("E-CONN-013", response("claimPairingCode", "422").get("description", ""))
        self.assertEqual([x for x in unexpressible("claimPairingCode") if "E-CONN-013" in x], [])

    def test_K639_SHAPE_004_ticket_dates_are_calendar_dates(self) -> None:
        for d in ["2026-02-28", "2028-02-29", "2099-12-31"]:
            self.assertTrue(fits("createTicket", ticket(due_on=d)), d)
        for d in ["0000-00-00", "2026-02-30", "2026-13-01", "2026/02/28", "", "2026-2-1"]:
            self.assertFalse(fits("createTicket", ticket(due_on=d)), repr(d))
        for s in ["", "2026-02-28", "2020-02-29"]:
            self.assertTrue(fits("createTicket", ticket(start_on=s)), repr(s))
        for s in ["0000-00-00", "2026-02-30", "2026/02/28", "x"]:
            self.assertFalse(fits("createTicket", ticket(start_on=s)), repr(s))

    def test_K639_SHAPE_005_ticket_high_priority_needs_a_reason(self) -> None:
        for extra in [{}, {"priority": ""}, {"priority": "mid"}, {"priority": "mid", "priority_reason": ""},
                      {"priority": "high", "priority_reason": "取引先が待っている"}]:
            self.assertTrue(fits("createTicket", ticket(**extra)), extra)
        for extra in [{"priority": "high"}, {"priority": "high", "priority_reason": ""},
                      {"priority": "high", "priority_reason": "   "}, {"priority": "low"}]:
            self.assertFalse(fits("createTicket", ticket(**extra)), extra)

    def test_K639_SHAPE_006_create_ticket_declares_409_for_a_past_due_date_and_start_after_due(self) -> None:
        r409 = response("createTicket", "409")
        self.assertIn("E-VAL-012", r409.get("description", ""))
        self.assertIn("E-DUE-004", r409.get("description", ""))
        left = " ".join(unexpressible("createTicket"))
        for gone in ("期限が今日より前", "暦に無い日付", "優先度が高で理由が空", "開始が期限より後"):
            self.assertNotIn(gone, left)

    def test_K639_SHAPE_007_no_unexpressible_422_is_left_for_what_the_contract_now_writes(self) -> None:
        for op in ("updateMemory", "createMemory", "signInWithPassword", "verifySignInCode"):
            r = response(op, "422")
            self.assertNotIn("x-unexpressible-422", r, op)
            self.assertNotIn("契約に書けない", r.get("description", ""), op)


if __name__ == "__main__":
    unittest.main(verbosity=2)
