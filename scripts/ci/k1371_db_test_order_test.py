#!/usr/bin/env python3
"""K-1371 の試験：DB の試験が、並び順を決めずに一覧の 1 行目を見ない（同じ DB に別の試験の行があっても揺れない）。

  python3 scripts/ci/k1371_db_test_order_test.py      行 ID は K1371-ORD-NNN（11_tickets/K-1371.md の行の表と 1 対 1）

見る形：試験の木（packages/*/test・apps/*/test）で `const <名> = await <…>.list(` の答えを、
  orderBy を渡さず、`expect(<名>).toHaveLength(1)` で 1 行に決めもせずに `<名>[0]` で読む所を赤にする
  （repository の list は既定で主キーの順に並べるので、同じ絞りに別の試験の行が入ると 1 行目が替わる）。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import pathlib
import re
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
GLOBS = ["packages/*/test/*.ts", "apps/*/test/**/*.ts"]
LIST_RE = re.compile(r"const (\w+) = await [^;]*\.list\(")
LOOK_AHEAD = 8


def find_unordered_first(files: list[pathlib.Path]) -> tuple[int, list[str]]:
    """読んだ list の数と、並び順を決めずに 1 行目を見る所（<道>:<行>）を返す"""
    seen, bad = 0, []
    for f in files:
        lines = f.read_text(encoding="utf8").split("\n")
        for i, line in enumerate(lines):
            m = LIST_RE.search(line)
            if not m:
                continue
            seen += 1
            name = m.group(1)
            if "orderBy" in " ".join(lines[i : i + 3]):
                continue
            for j in range(i + 1, min(i + LOOK_AHEAD, len(lines))):
                if re.search(rf"expect\({name}\)\.toHaveLength\(1\)", lines[j]):
                    break
                if re.search(rf"\b{name}\[0\]", lines[j]):
                    bad.append(f"{f}:{j + 1}")
                    break
    return seen, bad


def repo_files() -> list[pathlib.Path]:
    out = subprocess.run(["git", "ls-files", "--", *GLOBS], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    return [ROOT / p for p in out.split()]


class DbTestOrderTest(unittest.TestCase):
    def test_K1371_ORD_001_no_unordered_first_row_in_db_tests(self) -> None:
        """K1371-ORD-001 本物の木：並び順を決めずに list の 1 行目を見る所が 0。読んだ list が 7 より少なければ赤（何も読まずに緑にしない）"""
        seen, bad = find_unordered_first(repo_files())
        self.assertGreaterEqual(seen, 7, f"読んだ list が {seen} 件しかない")
        self.assertEqual(bad, [], "並び順を決めずに 1 行目を見ている：自分の作った行を id で取るか orderBy を渡す")

    def test_K1371_ORD_002_errors_test_takes_own_row_by_id(self) -> None:
        """K1371-ORD-002 packages/errors/test/errors.test.ts の「出た記録は本人が書け」は自分の作った行を id で取り、rows[0] を見ない"""
        src = (ROOT / "packages/errors/test/errors.test.ts").read_text(encoding="utf8")
        block = src[src.index("出た記録は本人が書け") :]
        block = block[: block.index("E-NOPE-999\", null")]
        self.assertIn('rows.find((r) => r["id"] === id)', block)
        self.assertNotIn("rows[0]", block)

    def test_K1371_ORD_003_detects_shape_and_allows_pinned(self) -> None:
        """K1371-ORD-003 作りもの：orderBy も 1 行の決めも無い [0] は 1 件・orderBy つきと toHaveLength(1) の後の [0] は 0 件"""
        with tempfile.TemporaryDirectory() as d:
            bad = pathlib.Path(d) / "bad.test.ts"
            bad.write_text(
                'const rows = await repo.table("x").list(ctx, { where: { code: "A" } });\n'
                'expect(rows[0]!["v"]).toBe(1);\n',
                encoding="utf8",
            )
            ok = pathlib.Path(d) / "ok.test.ts"
            ok.write_text(
                'const a = await repo.table("x").list(ctx, { where: { code: "A" }, orderBy: "created_at" });\n'
                "expect(a[0]).toBeTruthy();\n"
                'const b = await repo.table("x").list(ctx, { where: { key: "k" } });\n'
                "expect(b).toHaveLength(1);\n"
                "expect(b[0]).toBeTruthy();\n",
                encoding="utf8",
            )
            seen, found = find_unordered_first([bad, ok])
        self.assertEqual(seen, 3)
        self.assertEqual(found, [f"{bad}:2"])


if __name__ == "__main__":
    unittest.main()
