#!/usr/bin/env python3
"""K-1323 の試験：G11 が比べていなかった間（2026-11-07〜）に本線で消えた口・答えの欄 3 つを、意図した変更として
退役の台帳（08_api/retired-endpoints.json）に根拠（決定 ID）と理由（チケット）つきで書く。

  python3 scripts/ci/k1323_retired_ledger_test.py      行 ID は K1323-RET-NNN（11_tickets/K-1323.md の行の表と 1 対 1）

決まり（D-128.77）：
  ・DELETE /api/v1/members/{id}：D-154.28 で POST /api/v1/members/{id}/remove に替えた（K-800）
  ・GET /api/v1/audit_events の答えの items・GET /api/v1/guest-groups の答えの items：K-823 で、一覧の口の答えの data を並びでなく
    1 つの形（{ entries, … }・{ groups }）にした（契約の書き方を口の答えに合わせた・口のふるまいは変えていない）。根拠は D-128.77
  ・台帳の行は contract.mjs の loadRetired が使える行として読む（根拠の決定が決定ログに在る・理由が空でない）
  ・画面と Bridge のコードに、古い道（DELETE で /api/v1/members/<id>）を呼ぶ所・記録とゲストのグループの答えを並びとして読む所が無い
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import json
import pathlib
import re
import subprocess
import unittest

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
LEDGER = ROOT / "08_api" / "retired-endpoints.json"
OPENAPI = ROOT / "08_api" / "openapi.yaml"
CONTRACT = ROOT / "scripts" / "ci" / "contract.mjs"
WANT = [
    ("DELETE", "/api/v1/members/{id}", None, "D-154.28", "K-800"),
    ("GET", "/api/v1/audit_events", "items", "D-128.77", "K-823"),
    ("GET", "/api/v1/guest-groups", "items", "D-128.77", "K-823"),
]


def rows() -> list[dict]:
    return json.loads(LEDGER.read_text(encoding="utf-8"))["retired"]


def row(method: str, path: str, field: str | None) -> list[dict]:
    return [r for r in rows() if r.get("method") == method and r.get("path") == path and r.get("field") == field]


def path_block(path: str) -> str:
    text = OPENAPI.read_text(encoding="utf-8")
    m = re.search(rf"\n  {re.escape(path)}:\n(.*?)(?=\n  /|\ncomponents:|\Z)", text, re.S)
    if not m:
        raise AssertionError(f"openapi.yaml に {path} が無い")
    return m.group(1)


class RetiredLedgerTest(unittest.TestCase):
    def test_K1323_RET_001_delete_member_is_retired_for_the_new_remove_path(self) -> None:
        got = row("DELETE", "/api/v1/members/{id}", None)
        self.assertEqual(len(got), 1)
        self.assertEqual(got[0]["decision"], "D-154.28")
        self.assertIn("/api/v1/members/{id}/remove", got[0]["reason"])
        self.assertIn("K-800", got[0]["reason"])
        self.assertNotIn("\n    delete:", path_block("/api/v1/members/{id}"))
        self.assertIn("operationId: removeMember", path_block("/api/v1/members/{id}/remove"))

    def test_K1323_RET_002_audit_events_items_is_retired_and_data_is_one_shape(self) -> None:
        got = row("GET", "/api/v1/audit_events", "items")
        self.assertEqual(len(got), 1)
        self.assertEqual(got[0]["decision"], "D-128.77")
        self.assertIn("K-823", got[0]["reason"])
        blk = path_block("/api/v1/audit_events")
        self.assertRegex(blk, r"data:\n\s+\$ref: '#/components/schemas/AuditEvents'")

    def test_K1323_RET_003_guest_groups_items_is_retired_and_data_is_one_shape(self) -> None:
        got = row("GET", "/api/v1/guest-groups", "items")
        self.assertEqual(len(got), 1)
        self.assertEqual(got[0]["decision"], "D-128.77")
        self.assertIn("K-823", got[0]["reason"])
        blk = path_block("/api/v1/guest-groups")
        self.assertRegex(blk, r"data:\n\s+\$ref: '#/components/schemas/GuestGroups'")

    def test_K1323_RET_004_contract_reads_every_new_row_as_usable(self) -> None:
        code = ("const m = await import(process.argv[1]); const r = m.loadRetired(process.argv[2]);"
                "console.log(JSON.stringify(r));")
        out = subprocess.run(["node", "--input-type=module", "-e", code, CONTRACT.as_uri(), str(ROOT)],
                             capture_output=True, text=True)
        self.assertEqual(out.returncode, 0, out.stderr[-500:])
        r = json.loads(out.stdout.strip().splitlines()[-1])
        self.assertEqual(r["invalid"], [], "根拠の決定が決定ログに無い・理由が空の行がある")
        for method, path, field, _, _ in WANT:
            self.assertIn({"path": path, "method": method, "field": field}, r["rows"], (method, path, field))

    def test_K1323_RET_005_no_code_calls_the_old_shapes(self) -> None:
        out = subprocess.run(
            ["git", "grep", "-nE",
             r"DELETE[^\n]{0,40}/api/v1/members/|/api/v1/members/[^\n]{0,60}DELETE|"
             r"(listAuditEvents|listGuestGroups)[^\n]{0,120}\.items\b",
             "--", "apps/web/features", "apps/web/lib", "apps/web/components", "apps/bridge/src", "packages/*/src",
             ":!*.generated.*"],
            capture_output=True, text=True, cwd=ROOT)
        hits = [ln for ln in out.stdout.splitlines() if "/api/v1/ops/members/" not in ln]
        self.assertEqual(hits, [], "古い道・古い答えの形を読むコードが残っている")

    def test_K1323_RET_006_g65_place_holds_this_test_exactly_once(self) -> None:
        hits = [p.name for p in (ROOT / "scripts/ci/g65.d").glob("*.txt")
                if "k1323_retired_ledger_test.py" in p.read_text(encoding="utf-8")]
        self.assertEqual(hits, ["K-1323.txt"])


if __name__ == "__main__":
    unittest.main()
