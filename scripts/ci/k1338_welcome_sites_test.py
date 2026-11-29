#!/usr/bin/env python3
"""K-1338「ようこその部品を作り、ブラウザで新しく開いたときと、はじめの設定の最初の画面に出す」の自己試験（画面のコードと試験の設定を字で読む）。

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
GEN_CSS = WEB / "styles" / "brand-welcome.generated.css"
PROVIDERS = WEB / "components" / "providers.tsx"
SEEN = WEB / "tests" / "_lib" / "welcome-seen.ts"
CONFIGS = [WEB / "playwright.config.ts", ROOT / "apps" / "e2e" / "playwright.config.ts", ROOT / "apps" / "e2e" / "playwright.staging.config.ts"]
COLOR = re.compile(r"#[0-9A-Fa-f]{3,8}\b")
ALLOWED = {
    "react", "next/navigation", "@tanstack/react-query", "./brand-shapes.generated", "./brand-welcome.css",
    "@/styles/brand-welcome.generated.css", "@/lib/auth/session", "@/lib/auth/role", "@/lib/onboarding", "./button",
    "@/features/F4/create-ticket/shell-frames", "@/features/F4/create-ticket/ticket-shell",
}
GEN_NAMES = ["k-brand-welcome-roll", "k-brand-welcome-drop-mid", "k-brand-welcome-drop-top", "k-brand-welcome-word"]


def strip_comments(s: str) -> str:
    s = re.sub(r"/\*[\s\S]*?\*/", "", s)
    s = re.sub(r"\{/\*[\s\S]*?\*/\}", "", s)
    return re.sub(r"^\s*//.*$", "", s, flags=re.M)


class WelcomeSitesTest(unittest.TestCase):
    def test_K1338_SITE_001_tokens_loop_generated_names_only(self) -> None:
        """生の色が無い・トークンで塗る・動きを減らす設定・infinite・作り手の 4 つの名前を使い、自分の @keyframes を持たない"""
        tsx = strip_comments(TSX.read_text(encoding="utf-8"))
        css = strip_comments(CSS.read_text(encoding="utf-8"))
        self.assertIsNone(COLOR.search(tsx))
        self.assertIsNone(COLOR.search(css))
        self.assertIn("var(--k-brand-mint)", css)
        self.assertIn("var(--k-primary)", css)
        self.assertIn("prefers-reduced-motion", css)
        self.assertIn("infinite", css)
        for n in GEN_NAMES:
            self.assertIn(n, css, n)
        self.assertNotRegex(css, r"@keyframes\b")
        gen = GEN_CSS.read_text(encoding="utf-8")
        self.assertEqual(sorted(re.findall(r"@keyframes\s+([\w-]+)", gen)), sorted(GEN_NAMES))

    def test_K1338_SITE_002_reads_only_allowed_no_test_branch(self) -> None:
        """読む物は決めた物だけ・口を直に呼ばない・2 つの記録（k-welcome と k-welcome-setup）を document.cookie で書いて読み（cookieStore を使わない）、frameOf と SHELL_KEY と巡の切れ目を使い、試験用の分かれ道が無い"""
        raw = TSX.read_text(encoding="utf-8")
        t = strip_comments(raw)
        specs = set(re.findall(r"""^\s*import[^"']*["']([^"']+)["']""", raw, flags=re.M))
        self.assertTrue(specs)
        self.assertLessEqual(specs, ALLOWED, specs - ALLOWED)
        self.assertNotRegex(t, r"\bcall\(|\bfetch\(")
        for w in ("k-welcome", "k-welcome-setup", "frameOf", "SHELL_KEY", "/mfa-setup"):
            self.assertIn(w, t, w)
        self.assertRegex(t, r"animationiteration|onAnimationIteration")
        self.assertIn("document.cookie", t)   # 記録は document.cookie で書いて読む（UI-014・UI-018 はここを止めて失敗を作る）
        self.assertNotIn("cookieStore", t)
        for bad in ("localStorage", "sessionStorage", "devClient", "KANAME_DEV_PAGES"):
            self.assertNotIn(bad, t, bad)

    def test_K1338_SITE_003_mounted_once_in_providers(self) -> None:
        """根の Providers が WelcomeGate を描き、頁は描かない"""
        self.assertRegex(strip_comments(PROVIDERS.read_text(encoding="utf-8")), r"<WelcomeGate\b")
        hits = [p.relative_to(WEB).as_posix() for p in (WEB / "app").rglob("*.tsx")
                if re.search(r"<WelcomeGate\b", p.read_text(encoding="utf-8"))]
        self.assertEqual(hits, [])

    def test_K1338_SITE_004_test_mark_matches_product_record_and_ci_wiring(self) -> None:
        """設定 3 つが welcome-seen を storageState に渡す。印の cookie 2 つの名前と値は製品と同じ。G65 の置き場に 1 行"""
        for c in CONFIGS:
            s = c.read_text(encoding="utf-8")
            self.assertRegex(s, r"""from\s+["'][./\w-]*welcome-seen["']""", c.name)
            self.assertRegex(s, r"storageState:\s*welcomeSeenState\(", c.name)
        seen = SEEN.read_text(encoding="utf-8")
        name = re.search(r'WELCOME_COOKIE\s*=\s*"([^"]+)"', seen).group(1)
        value = re.search(r'WELCOME_SEEN\s*=\s*"([^"]+)"', seen).group(1)
        tsx = TSX.read_text(encoding="utf-8")
        self.assertEqual((name, value), ("k-welcome", "shown"))
        self.assertIn(f"{name}=", tsx)
        self.assertIn(value, tsx)
        sname = re.search(r'WELCOME_SETUP_COOKIE\s*=\s*"([^"]+)"', seen).group(1)
        svalue = re.search(r'WELCOME_SETUP_DONE\s*=\s*"([^"]+)"', seen).group(1)
        self.assertEqual((sname, svalue), ("k-welcome-setup", "done"))
        self.assertIn(f"{sname}=", tsx)
        self.assertIn(svalue, tsx)
        g = ROOT / "scripts" / "ci" / "g65.d" / "K-1338.txt"
        self.assertEqual(g.read_text(encoding="utf-8").strip().splitlines(), ["python3 scripts/ci/k1338_welcome_sites_test.py"])

    def test_K1338_SITE_005_prior_tests_keep_the_mark_after_clearing_cookies(self) -> None:
        """試験の中で cookie を全部消す所は、消した後に印を置き直す道具（clearCookiesKeepWelcome）だけを使う（素の clearCookies() が 0）"""
        hits, kept = [], 0
        for base in (WEB / "tests", ROOT / "apps" / "e2e"):
            for p in [*base.rglob("*.ts")]:
                if "node_modules" in p.parts or p == SEEN:
                    continue
                t = strip_comments(p.read_text(encoding="utf-8"))
                if re.search(r"\.clearCookies\(", t):
                    hits.append(p.relative_to(ROOT).as_posix())
                kept += len(re.findall(r"\bclearCookiesKeepWelcome\(context", t))
        self.assertEqual(hits, [])
        self.assertGreaterEqual(kept, 19)   # 切る段で替えた apps/web/tests/skeleton の 19 本（何も読まずに緑にしない）
        seen = SEEN.read_text(encoding="utf-8")
        self.assertRegex(seen, r"clearCookies\(\)[\s\S]*addCookies\(welcomeSeenState\(")


if __name__ == "__main__":
    unittest.main()
