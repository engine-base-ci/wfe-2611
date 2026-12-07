#!/usr/bin/env python3
"""K-1323 の試験：G11 が比べていなかった間（2026-11-07〜）に本線で消えた口・答えの欄 3 つを、意図した変更として
退役の台帳（08_api/retired-endpoints.json）に根拠（決定 ID）と理由（チケット）つきで書く。

  python3 scripts/ci/k1323_retired_ledger_test.py      行 ID は K1323-RET-NNN（11_tickets/K-1323.md の行の表と 1 対 1）

決まり（D-128.77）：
  ・DELETE /api/v1/members/{id}：D-154.28 で POST /api/v1/members/{id}/remove に替えた（K-800）
  ・GET /api/v1/audit_events の答えの items・GET /api/v1/guest-groups の答えの items：K-823 で、一覧の口の答えの data を並びでなく
    1 つの形（{ entries, … }・{ groups }）にした（契約の書き方を口の答えに合わせた・口のふるまいは変えていない）。根拠は D-128.77
  ・台帳の行は contract.mjs の loadRetired が使える行として読む（根拠の決定が決定ログに在る・理由が空でない）
  ・画面と Bridge のコードに、古い道（DELETE で /api/v1/members/<id>）を呼ぶファイル・記録とゲストのグループの答えを並びとして読むファイルが無い（ファイルの単位で見る）
  ・古い版 b1c4498040^・4707d9342e^ の openapi.yaml から今の版で消えた（方法・道・欄）が、台帳の 3 行でちょうど覆われる
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import json
import pathlib
import re
import subprocess
import tempfile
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


SEARCH = ["--", "apps/web/features", "apps/web/lib", "apps/web/components", "apps/bridge/src", "packages/*/src",
          ":!*.generated.*"]
WATCH = ["/api/v1/members/{id}", "/api/v1/audit_events", "/api/v1/guest-groups"]
OLD_WANT = {   # 古い版から今の版で消えた（方法・道・欄）。欄が None は口ごと
    "b1c4498040^": {("DELETE", "/api/v1/members/{id}", None), ("GET", "/api/v1/audit_events", "items")},
    "4707d9342e^": {("GET", "/api/v1/audit_events", "items"), ("GET", "/api/v1/guest-groups", "items")},
}


def node(code: str, *args: str) -> str:
    out = subprocess.run(["node", "--input-type=module", "-e", code, CONTRACT.as_uri(), *args], capture_output=True, text=True)
    if out.returncode != 0:
        raise AssertionError(out.stderr[-500:])
    return out.stdout.strip().splitlines()[-1]


def load_retired() -> dict:
    return json.loads(node("const m = await import(process.argv[1]); console.log(JSON.stringify(m.loadRetired(process.argv[2])));",
                           str(ROOT)))


def grep_files(tc: unittest.TestCase, args: list[str]) -> list[str]:
    out = subprocess.run(["git", "grep", *args, *SEARCH], capture_output=True, text=True, cwd=ROOT)
    tc.assertIn(out.returncode, (0, 1), f"git grep が落ちた（{out.returncode}）：{out.stderr[-300:]}")
    return out.stdout.splitlines()


def gone_since(tc: unittest.TestCase, rev: str) -> set:
    old = subprocess.run(["git", "show", f"{rev}:08_api/openapi.yaml"], capture_output=True, text=True, cwd=ROOT)
    tc.assertEqual(old.returncode, 0, f"古い版 {rev} の openapi.yaml が読めない（黙って飛ばさない）：{old.stderr[-300:]}")
    with tempfile.TemporaryDirectory() as d:
        f = pathlib.Path(d) / "old.yaml"
        f.write_text(old.stdout, encoding="utf-8")
        code = ("import { readFileSync } from 'node:fs'; const m = await import(process.argv[1]);"
                "const a = m.parsePaths(readFileSync(process.argv[2], 'utf8')), b = m.parsePaths(readFileSync(process.argv[3], 'utf8'));"
                "const W = JSON.parse(process.argv[4]), g = [];"
                "for (const p of W) for (const [k, d] of Object.entries(a[p] ?? {})) { const n = b[p]?.[k];"
                " if (!n) { g.push([k, p, null]); continue; } for (const x of d.responseFields) if (!n.responseFields.includes(x)) g.push([k, p, x]); }"
                "console.log(JSON.stringify(g));")
        got = json.loads(node(code, str(f), str(OPENAPI), json.dumps(WATCH)))
    return {tuple(x) for x in got}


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
        self.assertNotRegex(path_block("/api/v1/members/{id}"), r"(?m)^    delete:$")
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

    def test_K1323_RET_005_no_code_file_uses_the_old_shapes(self) -> None:
        # ファイルの単位で見る（呼ぶ行と答えを読む行・道の行と method の行が別の行でも当たる）
        calls = grep_files(self, ["-lE", "listAuditEvents|listGuestGroups"])
        self.assertGreaterEqual(len(calls), 1, "記録・ゲストのグループの口を呼ぶファイルが 1 つも無い（何も見ていない）")
        bad = [f for f in calls if re.search(r"\.items\b", (ROOT / f).read_text(encoding="utf-8"))]
        self.assertEqual(bad, [], "記録・ゲストのグループの答えを .items で読むファイルが残っている")
        lines = grep_files(self, ["-n", "/api/v1/members/"])
        members = sorted({ln.split(":", 1)[0] for ln in lines if "/api/v1/ops/members/" not in ln})
        self.assertGreaterEqual(len(members), 1, "メンバーの口の道を書くファイルが 1 つも無い（何も見ていない）")
        bad = [f for f in members if "DELETE" in (ROOT / f).read_text(encoding="utf-8")]
        self.assertEqual(bad, [], "メンバーの口を DELETE で呼ぶファイルが残っている")

    def test_K1323_RET_007_old_versions_lose_exactly_what_the_ledger_covers(self) -> None:
        rows = {(r["method"], r["path"], r["field"]) for r in load_retired()["rows"]}
        for rev, want in OLD_WANT.items():
            got = gone_since(self, rev)
            self.assertEqual(got, want, rev)
            self.assertTrue(got <= rows, (rev, got - rows))

    def test_K1323_RET_006_g65_place_holds_this_test_exactly_once(self) -> None:
        hits = [p.name for p in (ROOT / "scripts/ci/g65.d").glob("*.txt")
                if "k1323_retired_ledger_test.py" in p.read_text(encoding="utf-8")]
        self.assertEqual(hits, ["K-1323.txt"])


if __name__ == "__main__":
    unittest.main()
