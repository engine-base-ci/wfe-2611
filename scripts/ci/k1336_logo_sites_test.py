#!/usr/bin/env python3
"""K-1336「ロゴの部品を作り、仮のロゴを置き換える」の自己試験（画面のコードを字で読み、design_gate を子プロセスで流す）。

行 ID（K1336-SITE-…）は 11_tickets/K-1336.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
"""
from __future__ import annotations

import pathlib
import re
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
WEB = ROOT / "apps" / "web"
BRAND_TSX = WEB / "components" / "k" / "brand.tsx"
BRAND_CSS = WEB / "components" / "k" / "brand.css"
MARK = WEB / "components" / "brand" / "kaname-mark.tsx"
SITES = [
    "features/F1/sign-up/frame.tsx",
    "features/F12/ops/ops-setup.tsx",
    "features/F12/ops/views-team.tsx",
    "components/k/ops-shell.tsx",
]
COLOR = re.compile(r"#[0-9A-Fa-f]{3,8}\b")


def code_files() -> list[pathlib.Path]:
    out = []
    for p in WEB.rglob("*"):
        rel = p.relative_to(WEB).as_posix()
        if not p.is_file() or p.suffix not in {".ts", ".tsx", ".css"}:
            continue
        if rel.startswith(("node_modules/", ".next", "tests/", "test/", "app/(dev)/")):
            continue
        out.append(p)
    return out


def strip_comments(s: str) -> str:
    s = re.sub(r"/\*[\s\S]*?\*/", "", s)
    return re.sub(r"^\s*//.*$", "", s, flags=re.M)


class LogoSitesTest(unittest.TestCase):
    def test_K1336_SITE_001_no_placeholder_k_squares(self) -> None:
        """k-op-mark が 0。k-auth-mark は招待の画面の会社の頭文字と sign-up.css の定義だけ。4 か所に字の「K」だけの印が 0"""
        op, auth = [], []
        for p in code_files():
            t = p.read_text(encoding="utf-8")
            rel = p.relative_to(WEB).as_posix()
            if "k-op-mark" in t:
                op.append(rel)
            if "k-auth-mark" in t:
                auth.append(rel)
        self.assertEqual(op, [])
        self.assertEqual(sorted(auth), ["features/F1/sign-up/sign-up.css", "features/F2/invite/views.tsx"])
        for rel in SITES:
            t = (WEB / rel).read_text(encoding="utf-8")
            self.assertIsNone(re.search(r"(?m)^ *K *$|>K<", t), rel)

    def test_K1336_SITE_002_brand_reads_only_react_and_shapes(self) -> None:
        """brand.tsx が読むのは react と ./brand-shapes.generated だけ（口・束・states に届かない）"""
        t = BRAND_TSX.read_text(encoding="utf-8")
        specs = set(re.findall(r"""^\s*import[^"']*["']([^"']+)["']""", t, flags=re.M))
        self.assertTrue(specs, "import が読めない")
        self.assertLessEqual(specs, {"react", "./brand-shapes.generated", "./brand.css"}, specs)
        self.assertIn("./brand-shapes.generated", specs)

    def test_K1336_SITE_003_colors_come_from_tokens(self) -> None:
        """brand.tsx・brand.css に生の色が無い。CSS は --k-brand-mint と --k-primary で塗る。部品は読み上げの Kaname を持つ"""
        tsx = strip_comments(BRAND_TSX.read_text(encoding="utf-8"))
        css = strip_comments(BRAND_CSS.read_text(encoding="utf-8"))
        self.assertIsNone(COLOR.search(tsx), "brand.tsx に生の色")
        self.assertIsNone(COLOR.search(css), "brand.css に生の色")
        self.assertIn("var(--k-brand-mint)", css)
        self.assertIn("var(--k-primary)", css)
        self.assertIn("sr-only", tsx)
        self.assertIn("Kaname", tsx)

    def test_K1336_SITE_004_old_mark_draws_new_symbol(self) -> None:
        """前の印 KanameMark は KanameSymbol を描く。前の放射の線は無い"""
        t = MARK.read_text(encoding="utf-8")
        self.assertRegex(t, r"KanameSymbol")
        self.assertRegex(t, r"""from\s+["']@/components/k/brand["']""")
        self.assertNotIn("M12 12 3 5", t)
        self.assertRegex(t, r"export function KanameMark\b")

    def test_K1336_SITE_005_ops_entry_logos_use_part_with_tag(self) -> None:
        """運営のログインと運営のはじめの設定は KanameLogo に tag="運営" を渡す。ops-setup.tsx に関数 Logo が無い"""
        for rel in ("features/F12/ops/ops-setup.tsx", "features/F12/ops/views-team.tsx"):
            t = (WEB / rel).read_text(encoding="utf-8")
            self.assertRegex(t, r'<KanameLogo[^>]*tag="運営"', rel)
        self.assertNotRegex((WEB / "features/F12/ops/ops-setup.tsx").read_text(encoding="utf-8"), r"function Logo\b")

    def test_K1336_SITE_006_design_gate_brand_logo_and_ci_wiring(self) -> None:
        """design_gate（--json）で brand-logo が比べた部品（d5_by_part）に在り、D5_部品 の一覧に D5 brand-logo の行が 0。G65 の置き場に 1 行"""
        import json
        r = subprocess.run([sys.executable, "scripts/ci/design_gate.py", "--design", "04_design/DESIGN-kaname.md",
                            "--mocks", "apps/web/components/k", "apps/web/features",
                            "--css", "apps/web/styles/k-tokens.css", "--part", "--json"],
                           cwd=ROOT, capture_output=True, text=True, timeout=300)
        out = json.loads(r.stdout[r.stdout.index("{"):])
        self.assertIn("brand-logo", out.get("d5_by_part", {}), "brand-logo を比べていない")
        self.assertGreater(out["d5_by_part"]["brand-logo"], 0)
        d5 = [str(x) for x in out.get("D5_部品", [])]
        self.assertEqual([x for x in d5 if x.startswith("D5 brand-logo")], [])
        g65 = ROOT / "scripts" / "ci" / "g65.d" / "K-1336.txt"
        self.assertEqual(g65.read_text(encoding="utf-8").strip().splitlines(), ["python3 scripts/ci/k1336_logo_sites_test.py"])


if __name__ == "__main__":
    unittest.main()
