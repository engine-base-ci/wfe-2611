#!/usr/bin/env python3
"""K-1337「読み込み中の印を積み石の部品にする」の自己試験（画面のコードを字で読む）。

行 ID（K1337-SITE-…）は 11_tickets/K-1337.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
"""
from __future__ import annotations

import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
K = ROOT / "apps" / "web" / "components" / "k"
STATES = K / "states.tsx"
BUTTON = K / "button.tsx"
LOAD_TSX = K / "brand-loading.tsx"
LOAD_CSS = K / "brand-loading.css"
SIGNUP_CSS = ROOT / "apps" / "web" / "features" / "F1" / "sign-up" / "sign-up.css"
COLOR = re.compile(r"#[0-9A-Fa-f]{3,8}\b")


def strip_comments(s: str) -> str:
    s = re.sub(r"/\*[\s\S]*?\*/", "", s)
    return re.sub(r"^\s*//.*$", "", s, flags=re.M)


class LoadingSitesTest(unittest.TestCase):
    def test_K1337_SITE_001_loading_uses_stones_button_keeps_spinner(self) -> None:
        """積み石の読み込み BrandLoading は KanameLoading を描き k-spin を持たない（K-1401 で Loading から名を替えた）。
        共通の Loading は棒（LoadingBody）を描き KanameLoading を描かない（K-1401）。button.tsx は k-spin のまま brand-loading を読まない"""
        st = strip_comments(STATES.read_text(encoding="utf-8"))

        def body(name: str) -> str:
            parts = re.split(rf"export function {name}\s*\(", st, maxsplit=1)
            self.assertEqual(len(parts), 2, f"states.tsx に export function {name} が無い")
            return parts[1].split("\nexport ", 1)[0]

        self.assertIn("<KanameLoading", body("BrandLoading"))
        common = body("Loading")
        self.assertIn("<LoadingBody", common)
        self.assertNotIn("KanameLoading", common)
        self.assertNotIn("k-spin", st)
        btn = BUTTON.read_text(encoding="utf-8")
        self.assertIn("k-spin", btn)
        self.assertNotIn("brand-loading", btn)

    def test_K1337_SITE_002_loading_part_reads_only_react_and_shapes(self) -> None:
        """brand-loading.tsx が読むのは react・./brand-shapes.generated・./brand-loading.css だけ"""
        t = LOAD_TSX.read_text(encoding="utf-8")
        specs = set(re.findall(r"""^\s*import[^"']*["']([^"']+)["']""", t, flags=re.M))
        self.assertIn("./brand-shapes.generated", specs)
        self.assertLessEqual(specs, {"react", "./brand-shapes.generated", "./brand-loading.css"}, specs)

    def test_K1337_SITE_003_tokens_motion_and_reduced_motion(self) -> None:
        """生の色が無い・トークンで塗る・動きを減らす設定の規則・1.4s と 0.18s・0.36s の遅れ・動きの名前は k-brand-loading-lift だけ"""
        tsx = strip_comments(LOAD_TSX.read_text(encoding="utf-8"))
        css = strip_comments(LOAD_CSS.read_text(encoding="utf-8"))
        self.assertIsNone(COLOR.search(tsx))
        self.assertIsNone(COLOR.search(css))
        self.assertIn("var(--k-brand-mint)", css)
        self.assertIn("var(--k-primary)", css)
        self.assertIn("prefers-reduced-motion", css)
        self.assertRegex(css, r"\b1\.4s\b")
        self.assertRegex(css, r"(?<![\d.])0?\.18s\b")
        self.assertRegex(css, r"(?<![\d.])0?\.36s\b")
        self.assertEqual(re.findall(r"@keyframes\s+([\w-]+)", css), ["k-brand-loading-lift"])

    def test_K1337_SITE_004_auth_card_rule_moved_and_gate_points_to_part(self) -> None:
        """sign-up.css に k-spin が無く .k-brand-loading の規則が在る。design-gate.json の auth-spin は .k-brand-loading を指す"""
        css = strip_comments(SIGNUP_CSS.read_text(encoding="utf-8"))
        self.assertNotIn("k-spin", css)
        m = re.search(r'\.k-auth-card > \.k-state\[data-state="loading"\] \.k-brand-loading\s*\{([^}]*)\}', css)
        self.assertTrue(m, "入口の箱の中の .k-brand-loading の規則が無い")
        self.assertIn("var(--k-c-auth-spin-width)", m.group(1))
        self.assertIn("var(--k-c-auth-spin-height)", m.group(1))
        sel = json.loads((ROOT / "design-gate.json").read_text(encoding="utf-8"))["component_selectors"]["auth-spin"]
        sel = sel.get("selector") if isinstance(sel, dict) else sel
        self.assertIn(".k-brand-loading", sel)
        self.assertNotIn(".k-spin", sel)

    def test_K1337_SITE_006_names_do_not_collide_with_welcome(self) -> None:
        """読み込み中とようこその CSS で class と @keyframes の名前が重ならない。読み込み中の名前は k-brand-loading で始まる"""
        def names(p: pathlib.Path) -> set[str]:
            css = strip_comments(p.read_text(encoding="utf-8"))
            css = re.sub(r"\d*\.\d+", "", css)
            out = set(re.findall(r"\.([A-Za-z_][\w-]*)", css))
            return out | {"@" + k for k in re.findall(r"@keyframes\s+([\w-]+)", css)}
        load = names(LOAD_CSS)
        self.assertTrue(load)
        self.assertTrue(all(n.lstrip("@").startswith("k-brand-loading") for n in load if n.lstrip("@").startswith("k-brand")), load)
        for other in (K / "brand-welcome.css", ROOT / "apps" / "web" / "styles" / "brand-welcome.generated.css"):
            mine = {n for n in load if n.lstrip("@").startswith("k-brand")}
            self.assertEqual(mine & names(other), set(), other.name)

    def test_K1337_SITE_005_ci_wiring(self) -> None:
        """G65 の置き場に 1 行"""
        g = ROOT / "scripts" / "ci" / "g65.d" / "K-1337.txt"
        self.assertEqual(g.read_text(encoding="utf-8").strip().splitlines(), ["python3 scripts/ci/k1337_loading_sites_test.py"])


if __name__ == "__main__":
    unittest.main()
