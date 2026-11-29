#!/usr/bin/env python3
"""K-1338「ようこその部品を作り、はじめの設定の最初の画面で 1 回だけ出す」の自己試験（画面のコードを字で読む）。

行 ID（K1338-SITE-…）は 11_tickets/K-1338.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
WEB = ROOT / "apps" / "web"
TSX = WEB / "components" / "k" / "brand-welcome.tsx"
CSS = WEB / "components" / "k" / "brand-welcome.css"
PAGE = WEB / "app" / "(wizard)" / "setup" / "bridge" / "page.tsx"
COLOR = re.compile(r"#[0-9A-Fa-f]{3,8}\b")
ALLOWED = {
    "react", "./brand-shapes.generated", "./brand-welcome.css", "@/styles/brand-welcome.generated.css",
    "@/lib/onboarding", "@/lib/auth/session", "./button",
}


def strip_comments(s: str) -> str:
    s = re.sub(r"/\*[\s\S]*?\*/", "", s)
    return re.sub(r"^\s*//.*$", "", s, flags=re.M)


class WelcomeSitesTest(unittest.TestCase):
    def test_K1338_SITE_001_tokens_motion_reduced(self) -> None:
        """生の色が無い・トークンで塗る・動きを減らす設定の規則・作り手の転がり k-brand-roll を使う"""
        tsx = strip_comments(TSX.read_text(encoding="utf-8"))
        css = strip_comments(CSS.read_text(encoding="utf-8"))
        self.assertIsNone(COLOR.search(tsx))
        self.assertIsNone(COLOR.search(css))
        self.assertIn("var(--k-brand-mint)", css)
        self.assertIn("var(--k-primary)", css)
        self.assertIn("prefers-reduced-motion", css)
        self.assertIn("k-brand-roll", css)

    def test_K1338_SITE_002_reads_only_allowed_and_calls_no_api(self) -> None:
        """brand-welcome.tsx が読むのは決めた物だけで、口を直に呼ばない"""
        t = TSX.read_text(encoding="utf-8")
        specs = set(re.findall(r"""^\s*import[^"']*["']([^"']+)["']""", t, flags=re.M))
        self.assertTrue(specs)
        self.assertLessEqual(specs, ALLOWED, specs - ALLOWED)
        self.assertNotRegex(strip_comments(t), r"\bcall\(|\bfetch\(")
        self.assertIn("kaname.welcome.seen", t)
        self.assertRegex(t, r"export function WelcomeOnce\b")

    def test_K1338_SITE_003_only_setup_bridge_page_shows_it(self) -> None:
        """WelcomeOnce を描く頁は /setup/bridge の 1 つだけ"""
        self.assertIn("WelcomeOnce", PAGE.read_text(encoding="utf-8"))
        hits = sorted(p.relative_to(WEB).as_posix() for p in (WEB / "app").rglob("*.tsx")
                      if "WelcomeOnce" in p.read_text(encoding="utf-8"))
        self.assertEqual(hits, ["app/(wizard)/setup/bridge/page.tsx"])

    def test_K1338_SITE_004_ci_wiring(self) -> None:
        """G65 の置き場に 1 行"""
        g = ROOT / "scripts" / "ci" / "g65.d" / "K-1338.txt"
        self.assertEqual(g.read_text(encoding="utf-8").strip().splitlines(), ["python3 scripts/ci/k1338_welcome_sites_test.py"])


if __name__ == "__main__":
    unittest.main()
