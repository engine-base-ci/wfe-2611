#!/usr/bin/env python3
"""K-1363：押せないことの確かめを、手当て（hydration）が付いてから読む形に保つ字の検査（scripts/ci/disabled_wait.py）の試験。
本物の木（apps/web/tests）と、作った小さな木を読む。DB も部品も使わない。
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import io
import contextlib
import pathlib
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
import disabled_wait as dw  # noqa: E402

BAD = '''import { expect, test } from "@playwright/test";

test("x", async ({ page }) => {
  await page.goto("/a");
  await expect(page.getByRole("button", { name: "送る" })).toBeDisabled();
  await expect(
    page.getByRole("option", { name: "分類" }),
  ).toBeDisabled();
  await expect(page.locator("#b"), "押せない").toBeDisabled({ timeout: 3_000 });
  // await expect(page.locator("#c")).toBeDisabled();
  const item = page.getByRole("link", { name: /ナレッジ/, disabled: true });
  await expect(page.locator("#d")).not.toBeEnabled();
  const folded = page.getByRole("button", {
    name: "送る",
    disabled: true,
  });
  expect(await page.locator("#e").isDisabled()).toBe(true);
});
'''

GOOD = '''import { expect, test } from "@playwright/test";
import { expectDisabled, hydrated } from "../_lib/hydrated";

test("x", async ({ page }) => {
  await page.goto("/a");
  await expectDisabled(page.getByRole("button", { name: "送る" }));
  await expect(page.getByRole("button", { name: "送る" })).toBeEnabled();
  await hydrated(page);
  expect(await page.locator("#e").isDisabled()).toBe(true);
  const item = page.getByRole("link", { name: /ナレッジ/, disabled: true });
});
'''


def tree(files: dict[str, str]) -> pathlib.Path:
    d = pathlib.Path(tempfile.mkdtemp())
    for rel, text in files.items():
        p = d / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    return d


def run(*argv: str) -> tuple[int, str]:
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        rc = dw.main(list(argv))
    return rc, out.getvalue()


class DisabledWaitTest(unittest.TestCase):
    def test_K1363_DW_001_repo_has_no_raw_disabled_reads(self) -> None:
        """K1363-DW-001 本物の apps/web/tests（台帳の 3 ファイルを除く・100 本以上）に、直の toBeDisabled と、手当てを待たない getByRole の disabled が 0"""
        rc, out = run("--root", str(ROOT))
        self.assertEqual(rc, 0, out)
        self.assertRegex(out, r"読んだファイル \d{3,}")

    def test_K1363_DW_002_finds_each_form(self) -> None:
        """K1363-DW-002 1 行・折った行・字の説明と上限つきの toBeDisabled と .not.toBeEnabled を DW1 で 4 つ、待たない getByRole の disabled（1 行・引数を折った形）と isDisabled を DW2 で 3 つ。注釈の行は数えない"""
        d = tree({"apps/web/tests/k/x.spec.ts": BAD})
        rc, out = run("--root", str(d), "--min-files", "1")
        self.assertEqual(rc, 1)
        self.assertEqual(out.count("DW1"), 4, out)
        self.assertEqual(out.count("DW2"), 3, out)
        self.assertIn("apps/web/tests/k/x.spec.ts:5: DW1", out)
        self.assertIn("apps/web/tests/k/x.spec.ts:11: DW2", out)
        self.assertIn("apps/web/tests/k/x.spec.ts:12: DW1", out)
        self.assertIn("apps/web/tests/k/x.spec.ts:13: DW2", out)
        self.assertIn("apps/web/tests/k/x.spec.ts:17: DW2", out)

    def test_K1363_DW_003_good_forms_and_allow(self) -> None:
        """K1363-DW-003 expectDisabled・押せるのを待つ toBeEnabled・hydrated を待った後の getByRole の disabled と isDisabled は 0。台帳の道（道具・K-1356 の門の試験）は直の toBeDisabled でも見ない"""
        d = tree({"apps/web/tests/k/y.spec.ts": GOOD, "apps/web/tests/k/k1356-hydration-gate.spec.ts": BAD, dw.HELPER: BAD})
        rc, out = run("--root", str(d), "--min-files", "1")
        self.assertEqual(rc, 0, out)
        self.assertIn("読んだファイル 1", out)

    def test_K1363_DW_004_fix_rewrites_and_imports_once(self) -> None:
        """K1363-DW-004 --fix：3 つの形を expectDisabled(<的>[, <説明>][, <上限>]) に書き替え、道具の取り込みを相対の道で 1 行だけ足す。2 回目は何も変えない（DW2 は手で直すので残る）"""
        d = tree({"apps/web/tests/k/x.spec.ts": BAD})
        rc, out = run("--root", str(d), "--min-files", "1", "--fix")
        self.assertIn("3 か所を expectDisabled に直した", out)
        text = (d / "apps/web/tests/k/x.spec.ts").read_text(encoding="utf-8")
        self.assertIn('import { expectDisabled } from "../_lib/hydrated";', text)
        self.assertEqual(text.count("import { expectDisabled }"), 1)
        self.assertIn('await expectDisabled(page.getByRole("button", { name: "送る" }));', text)
        self.assertIn('await expectDisabled(page.locator("#b"), "押せない", { timeout: 3_000 });', text)
        self.assertNotIn(").toBeDisabled", text.replace('// await expect(page.locator("#c")).toBeDisabled();', ""))
        self.assertEqual(rc, 1, "DW2 と .not.toBeEnabled の DW1 は手で直す")
        self.assertEqual(out.count("DW2"), 3)
        self.assertEqual(out.count("DW1"), 1)
        _, out2 = run("--root", str(d), "--min-files", "1", "--fix")
        self.assertIn("0 か所を expectDisabled に直した", out2)
        self.assertEqual((d / "apps/web/tests/k/x.spec.ts").read_text(encoding="utf-8"), text)

    def test_K1363_DW_006_fix_aliases_when_other_expect_disabled_is_imported(self) -> None:
        """K1363-DW-006 --fix：./list-mock の 3 引数の expectDisabled を同じ名前で取り込んでいるファイルは、道具の物を別名 expectHydratedDisabled で 1 行だけ取り込んで呼び、list-mock の取り込みと 3 引数の呼びは変えない（CI 46792201842 の unit-5 K1393-TY-001 TS2554 の元）"""
        src = (
            'import { expect, test } from "@playwright/test";\n'
            'import {\n  expectDisabled,\n  views,\n} from "./list-mock";\n\n'
            'test("x", async ({ page }) => {\n'
            '  await expectDisabled(page, page.locator("#a"), "a");\n'
            '  await expect(page.locator("#b"), "b").toBeDisabled();\n'
            '});\n'
        )
        d = tree({"apps/web/tests/k/z.spec.ts": src})
        rc, out = run("--root", str(d), "--min-files", "1", "--fix")
        self.assertIn("1 か所を expectDisabled に直した", out)
        text = (d / "apps/web/tests/k/z.spec.ts").read_text(encoding="utf-8")
        self.assertEqual(text.count('import { expectDisabled as expectHydratedDisabled } from "../_lib/hydrated";'), 1)
        self.assertIn('await expectHydratedDisabled(page.locator("#b"), "b");', text)
        self.assertIn('await expectDisabled(page, page.locator("#a"), "a");', text)
        self.assertIn('} from "./list-mock";', text)
        self.assertNotIn('import { expectDisabled } from "../_lib/hydrated";', text)
        self.assertEqual(rc, 0, out)
        _, out2 = run("--root", str(d), "--min-files", "1", "--fix")
        self.assertIn("0 か所を expectDisabled に直した", out2)
        self.assertEqual((d / "apps/web/tests/k/z.spec.ts").read_text(encoding="utf-8"), text)

    def test_K1363_DW_005_too_few_files_is_red(self) -> None:
        """K1363-DW-005 読んだファイルが下限より少なければ DW3 で 1（何も見ずに緑にしない）"""
        d = tree({"apps/web/tests/k/y.spec.ts": GOOD})
        rc, out = run("--root", str(d))
        self.assertEqual(rc, 1)
        self.assertIn("DW3", out)


if __name__ == "__main__":
    unittest.main()
