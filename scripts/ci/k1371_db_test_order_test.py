#!/usr/bin/env python3
"""K-1371 の試験：DB の試験が、並び順を決めずに一覧の 1 行目を見ない（同じ DB に別の試験の行があっても揺れない）。

  python3 scripts/ci/k1371_db_test_order_test.py      行 ID は K1371-ORD-NNN（11_tickets/K-1371.md の行の表と 1 対 1）

見る形：試験の木（git ls-files -z の :(glob)packages/*/test/**/*.ts・:(glob)apps/*/test/**/*.ts・src の中の *.test.ts）で、
  repository の list の答えを、orderBy を list の括弧の中で渡さず、`expect(<名>).toHaveLength(1)` で 1 行に決めもせずに
  1 行目（[0]・.at(0)・分けて受ける const [x] =・受けずにその場で (await …)[0]）で読む所を赤にする。呼びが行をまたぐ形と、
  list を包む関数（const f = (…) => ….list(…)）の答えを同じ形で読む所も当てる
  （repository の list は既定で主キー（uuid）の順に並べるので、同じ絞りに種や別の試験の行が入ると 1 行目が替わる）。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import pathlib
import re
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
# glob の印（:(glob)）を付けて ** が 0 段にも当たるようにする（test/ の直下と src の中の試験も読む）
GLOBS = [
    ":(glob)packages/*/test/**/*.ts",
    ":(glob)apps/*/test/**/*.ts",
    ":(glob)packages/*/src/**/*.test.ts",
    ":(glob)apps/*/src/**/*.test.ts",
]
MIN_FILES = 900
MIN_LISTS = 15
FIRST = r"(?:\[0\]|\.at\(0\))"
AHEAD = 600


def _close(src: str, open_at: int) -> int:
    """open_at の「(」に対応する「)」の位置（字の中の括弧は数えない）"""
    depth, i, quote = 0, open_at, ""
    while i < len(src):
        c = src[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == quote:
                quote = ""
        elif c in "\"'`":
            quote = c
        elif c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
            if depth == 0:
                return i
        i += 1
    return len(src) - 1


def _line(src: str, pos: int) -> int:
    return src.count("\n", 0, pos) + 1


def _var_first(src: str, name: str, frm: int) -> int | None:
    """frm の後で、1 行に決める（toHaveLength(1)）前に <名>[0]・<名>.at(0) を読む位置"""
    tail = src[frm : frm + AHEAD]
    first = re.search(rf"\b{re.escape(name)}{FIRST}", tail)
    pinned = re.search(rf"expect\(\s*{re.escape(name)}\s*\)\.toHaveLength\(1\)", tail)
    if first and not (pinned and pinned.start() < first.start()):
        return frm + first.start()
    return None


def _check_use(src: str, head: str, close: int) -> int | None:
    """1 つの呼び（並びを決めない list か、それを包む関数）の答えを 1 行目で読む位置"""
    after = src[close + 1 : close + 40]
    inline = re.match(rf"\s*\)?\s*{FIRST}", after)
    if inline:
        return close + 1 + inline.start()
    if re.search(r"\b(?:const|let|var)\s+\[[^\]=]*\]\s*=\s*await\b[^;]*$", head):
        return close
    m = re.search(r"\b(?:const|let|var)\s+(\w+)\s*=\s*await\b[^;]*$", head)
    return _var_first(src, m.group(1), close) if m else None


def find_unordered_first(files: list[pathlib.Path]) -> tuple[int, list[str]]:
    """読んだ list の呼びの数と、並び順を決めずに 1 行目を見る所（<道>:<行>）を返す。
    当てる形：const/let/var で受けて [0]・.at(0) で読む・分けて受ける const [x] =・受けずにその場で (await …list(…))[0]・
    呼びが行をまたぐ形・list を包む関数（const f = (…) => ….list(…)）の答えを同じ形で読む。orderBy は list の括弧の中だけを見る"""
    seen, bad = 0, []
    for f in files:
        src = f.read_text(encoding="utf8")
        wrappers: list[str] = []
        for m in re.finditer(r"\.list\(", src):
            seen += 1
            open_at = m.end() - 1
            close = _close(src, open_at)
            if "orderBy" in src[open_at:close]:
                continue
            start = max(src.rfind(";", 0, m.start()), src.rfind("\n\n", 0, m.start()), -1) + 1
            head = src[start : m.start()]
            w = re.search(r"\b(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\([^)]*\)\s*(?::[^=]*)?=>[^;]*$", head)
            if w:
                wrappers.append(w.group(1))
                continue
            at = _check_use(src, head, close)
            if at is not None:
                bad.append(f"{f}:{_line(src, at)}")
        for name in wrappers:
            for c in re.finditer(rf"\b{re.escape(name)}\(", src):
                if re.search(rf"\b(?:const|let|var)\s+{re.escape(name)}\s*=\s*$", src[max(0, c.start() - 40) : c.start()]):
                    continue
                close = _close(src, c.end() - 1)
                start = max(src.rfind(";", 0, c.start()), src.rfind("\n\n", 0, c.start()), -1) + 1
                at = _check_use(src, src[start : c.start()], close)
                if at is not None:
                    bad.append(f"{f}:{_line(src, at)}")
    return seen, sorted(set(bad))


def repo_files() -> list[pathlib.Path]:
    # -z で読み \0 で分ける（日本語の名前を引用符で化けさせない）
    out = subprocess.run(["git", "ls-files", "-z", "--", *GLOBS], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    return [ROOT / p for p in out.split("\0") if p]


class DbTestOrderTest(unittest.TestCase):
    def test_K1371_ORD_001_no_unordered_first_row_in_db_tests(self) -> None:
        """K1371-ORD-001 本物の木：並び順を決めずに list の 1 行目を見る所が 0。読んだファイルが 900・list の呼びが 15 より少なければ赤（何も読まずに緑にしない）"""
        files = repo_files()
        self.assertGreaterEqual(len(files), MIN_FILES, f"読んだファイルが {len(files)} 本しかない")
        seen, bad = find_unordered_first(files)
        self.assertGreaterEqual(seen, MIN_LISTS, f"読んだ list が {seen} 件しかない")
        self.assertEqual(bad, [], "並び順を決めずに 1 行目を見ている：自分の作った行を id で取るか orderBy を渡す")

    def test_K1371_ORD_002_errors_test_takes_own_row_by_id(self) -> None:
        """K1371-ORD-002 packages/errors/test/errors.test.ts の「出た記録は本人が書け」は自分の作った行を id で取り、rows[0] を見ない"""
        src = (ROOT / "packages/errors/test/errors.test.ts").read_text(encoding="utf8")
        block = src[src.index("出た記録は本人が書け") :]
        block = block[: block.index('E-NOPE-999", null')]
        self.assertIn('rows.find((r) => r["id"] === id)', block)
        self.assertNotIn("rows[0]", block)

    def test_K1371_ORD_003_detects_shapes_and_allows_pinned(self) -> None:
        """K1371-ORD-003 作りもの：当てる 7 つの形はどれも 1 件ずつ赤・orderBy つき・toHaveLength(1) の後・長さだけを見る形は 0 件"""
        bad_src = {
            "index.test.ts": 'const rows = await repo.table("x").list(ctx, { where: { code: "A" } });\nexpect(rows[0]!["v"]).toBe(1);\n',
            "at.test.ts": 'let rows = await repo.table("x").list(ctx, { where: { code: "A" } });\nexpect(rows.at(0)).toBeTruthy();\n',
            "destructure.test.ts": 'const [first] = await repo.table("x").list(ctx, { where: { code: "A" } });\nexpect(first).toBeTruthy();\n',
            "inline.test.ts": 'expect((await repo.table("x").list(ctx, { where: { code: "A" } }))[0]).toBeTruthy();\n',
            "multiline.test.ts": 'const rows = await repo\n  .table("x")\n  .list(ctx, {\n    where: { code: "A" },\n  });\nexpect(rows[0]).toBeTruthy();\n',
            "wrapper.test.ts": 'const audits = (action: string) => repo.table("x").list(ctx, { where: { action } });\n\nit("a", async () => {\n  expect((await audits("a"))[0]).toBeTruthy();\n});\n',
            "next-order.test.ts": 'const rows = await repo.table("x").list(ctx, { where: { code: "A" } });\nconst o = { orderBy: "id" };\nexpect(rows[0]).toBeTruthy();\n',
        }
        ok_src = (
            'const a = await repo.table("x").list(ctx, { where: { code: "A" }, orderBy: "created_at" });\n'
            "expect(a[0]).toBeTruthy();\n"
            'const b = await repo.table("x").list(ctx, { where: { key: "k" } });\n'
            "expect(b).toHaveLength(1);\n"
            "expect(b[0]).toBeTruthy();\n"
            'expect((await repo.table("x").list(ctx)).length).toBe(1);\n'
            'const audits = (action: string) => repo.table("x").list(ctx, { where: { action } });\n\n'
            'expect((await audits("a")).length).toBeGreaterThanOrEqual(1);\n'
        )
        with tempfile.TemporaryDirectory() as d:
            paths = []
            for name, body in bad_src.items():
                pth = pathlib.Path(d) / name
                pth.write_text(body, encoding="utf8")
                paths.append(pth)
            ok = pathlib.Path(d) / "ok.test.ts"
            ok.write_text(ok_src, encoding="utf8")
            seen, found = find_unordered_first([*paths, ok])
        self.assertEqual(seen, len(bad_src) + 4)
        self.assertEqual(sorted(pathlib.Path(x.rsplit(":", 1)[0]).name for x in found), sorted(bad_src))


if __name__ == "__main__":
    unittest.main()
