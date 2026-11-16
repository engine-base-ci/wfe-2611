#!/usr/bin/env python3
"""K-237 の試験：速さの台帳（scripts/ci/perf_budget.json）。行 ID は K237-LG-NNN（11_tickets/K-237.md の表と 1 対 1）。
台帳は 3 つの欄を持つ：api（口ごとの DB の文の数と begin の上限・apps/api/test/k237_perf_budget.test.ts が測る）・
screens（画面ごとの口の数と直列の段の上限と呼んでよい口・apps/web/tests/k/k237-screen-budget.spec.ts が測る）・
staging（staging のログインの要らない道の答えの頭までの時間の上限・scripts/ci/staging_perf.py が測る）。
ここは台帳の形・目標（K-233〜K-236 で下げた後の値）より緩くないこと・段 1 の画面と口を全部持つこと・CI の範囲の結びを見る。
台帳を目標より緩めるには、この試験（実装の後は変えられない）を変えるチケットが要る。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
LEDGER = ROOT / "scripts" / "ci" / "perf_budget.json"
SCOPE = ROOT / "scripts" / "ci" / "ci_scope.json"

# 目標（K-233・K-234・K-235・K-236 の後の値・切る段で本線の写しに試しの形を入れて測った）。台帳はこれより緩くできない
API_TARGETS = {  # 道 → (文, begin)
    "/api/auth-ext/me": (10, 2),
    "/api/v1/scopes": (7, 1),
    "/api/v1/ticket_kinds": (7, 1),
    "/api/v1/members?limit=200": (6, 1),
    "/api/v1/tickets?limit=50": (7, 1),
    "/api/v1/me/ticket-drafts": (6, 1),
    "/api/v1/tickets/:id": (15, 1),
    "/api/v1/tickets/:id/runs": (7, 1),
    "/api/v1/approvals/queue": (8, 1),
    "/api/v1/bridge/devices": (6, 1),
    "/api/v1/me/setup-tasks": (7, 1),
}
SCREEN_TARGETS = {  # 画面の道 → 口の数の上限（直列の段はどれも 1）
    "/tickets": 8,
    "/tickets?new=1": 9,
    "/tickets/:id": 6,
    "/approvals": 4,
}
STAGING_TARGETS = {  # (住所の名前, 方法, 道) → 答えの頭までの時間の中央値の上限（ms）
    ("STAGING_BASE_URL", "GET", "/login"): 800,
    ("STAGING_API_BASE", "GET", "/health"): 400,
    ("STAGING_API_BASE", "GET", "/api/v1/auth/terms/current"): 400,
    ("STAGING_API_BASE", "OPTIONS", "/api/v1/scopes"): 400,
}
READERS = [
    "apps/api/test/k237_perf_budget.test.ts",
    "apps/web/tests/k/k237-screen-budget.spec.ts",
    "scripts/ci/k237_perf_ledger_test.py",
    "scripts/ci/k237_staging_perf_test.py",
]


def load() -> dict:
    return json.loads(LEDGER.read_text(encoding="utf-8"))


def bare(path: str) -> str:
    return path.split("?")[0]


class PerfLedger(unittest.TestCase):
    def test_K237_LG_001_shape(self) -> None:
        """K237-LG-001 台帳の形：api は name・method（GET）・path・max_statements・max_begins（正の整数）、screens は path・marks・calls・
        max_calls・max_stages（1）、staging は name・base（STAGING_BASE_URL か STAGING_API_BASE）・method（GET か OPTIONS）・path・max_ttfb_ms。
        同じ道の項目は 2 つ持たない"""
        d = load()
        self.assertEqual(sorted(k for k in d if not k.startswith("_")), ["api", "screens", "staging"])
        for a in d["api"]:
            self.assertEqual(set(a) - {"_why"}, {"name", "method", "path", "max_statements", "max_begins"}, a)
            self.assertEqual(a["method"], "GET")
            for k in ("max_statements", "max_begins"):
                self.assertIsInstance(a[k], int)
                self.assertGreater(a[k], 0)
        for s in d["screens"]:
            self.assertEqual(set(s) - {"_why"}, {"path", "marks", "calls", "max_calls", "max_stages"}, s)
            self.assertEqual(s["max_stages"], 1)
            self.assertTrue(s["marks"] and all(m.startswith("GET /api/") for m in s["marks"]), s)
        for t in d["staging"]:
            self.assertEqual(set(t) - {"_why"}, {"name", "base", "method", "path", "max_ttfb_ms"}, t)
            self.assertIn(t["base"], ("STAGING_BASE_URL", "STAGING_API_BASE"))
            self.assertIn(t["method"], ("GET", "OPTIONS"))
        for key, rows in (("api", [a["path"] for a in d["api"]]), ("screens", [s["path"] for s in d["screens"]])):
            self.assertEqual(len(rows), len(set(rows)), f"{key} に同じ道が 2 つある")

    def test_K237_LG_002_not_looser_than_targets(self) -> None:
        """K237-LG-002 目標より緩くない：目標の口・画面・staging の道が全部台帳に在り、どの上限も目標以下"""
        d = load()
        api = {a["path"]: (a["max_statements"], a["max_begins"]) for a in d["api"]}
        for path, (st, bg) in API_TARGETS.items():
            self.assertIn(path, api, f"台帳に口が無い：{path}")
            self.assertLessEqual(api[path][0], st, path)
            self.assertLessEqual(api[path][1], bg, path)
        scr = {s["path"]: s["max_calls"] for s in d["screens"]}
        for path, n in SCREEN_TARGETS.items():
            self.assertIn(path, scr, f"台帳に画面が無い：{path}")
            self.assertLessEqual(scr[path], n, path)
        stg = {(t["base"], t["method"], t["path"]): t["max_ttfb_ms"] for t in d["staging"]}
        for key, ms in STAGING_TARGETS.items():
            self.assertIn(key, stg, f"台帳に staging の項目が無い：{key}")
            self.assertLessEqual(stg[key], ms, key)

    def test_K237_LG_003_screens_calls_covered(self) -> None:
        """K237-LG-003 被覆：画面の呼んでよい口（calls）と目印（marks）の道は、全部 api に上限がある（上限の無い口を画面が呼べない）"""
        d = load()
        api = {bare(a["path"]) for a in d["api"]}
        for s in d["screens"]:
            for c in s["calls"]:
                self.assertIn(bare(c), api, f"{s['path']} の {c} に上限が無い")
            for m in s["marks"]:
                self.assertIn(bare(m.split(" ", 1)[1]), api, f"{s['path']} の目印 {m} に上限が無い")
                self.assertIn(bare(m.split(" ", 1)[1]), [bare(c) for c in s["calls"]], f"{s['path']} の目印 {m} が calls に無い")

    def test_K237_LG_004_ci_scope_links(self) -> None:
        """K237-LG-004 CI の範囲：ci_scope.json の data_links に、台帳を変えたら 4 つの試験が流れる行と、
        staging_perf.py・staging-e2e.yml・05_flow/build_testplan.py を変えたら staging の試験が流れる行がある"""
        links = json.loads(SCOPE.read_text(encoding="utf-8"))["data_links"]

        def tests_for(path: str) -> set[str]:
            return {t for ln in links if path in ln.get("paths", []) for t in ln.get("tests", [])}

        self.assertTrue(set(READERS) <= tests_for("scripts/ci/perf_budget.json"), tests_for("scripts/ci/perf_budget.json"))
        for p in ("scripts/ci/staging_perf.py", ".github/workflows/staging-e2e.yml", "05_flow/build_testplan.py"):
            self.assertIn("scripts/ci/k237_staging_perf_test.py", tests_for(p), p)


if __name__ == "__main__":
    unittest.main()
