#!/usr/bin/env python3
"""K-1397：画面の試験の作り物の期限（due_on の字の日付）が、時計を止めない頁でまだ来ていない日になっていないかの字の検査
（scripts/ci/due_clock.py）の試験。本物の木（apps/web/tests）と、作った小さな木を読む。DB も部品も使わない。
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import contextlib
import io
import pathlib
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
import due_clock as dc  # noqa: E402

MOCK = '''export const answer = () => ({
  ticket: { id: "t", due_on: "2026-12-01", start_on: "2026-11-21" },
});
'''
SPEC_NO_CLOCK = '''import { test } from "@playwright/test";
import { answer } from "./x-mock";

test("x", async ({ page }) => {
  await page.goto("/tickets/t");
});
'''
SPEC_CLOCK = '''import { test } from "@playwright/test";
import { answer } from "./x-mock";

test("x", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-21T09:00:00+09:00"));
  await page.goto("/tickets/t");
});
'''


def tree(files: dict[str, str]) -> pathlib.Path:
    d = pathlib.Path(tempfile.mkdtemp())
    for rel, text in files.items():
        p = d / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    return d


def run(*args: str) -> tuple[int, str]:
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        rc = dc.main(list(args))
    return rc, buf.getvalue()


class DueClockTest(unittest.TestCase):
    def test_K1397_DC_001_repo_tree_is_green(self) -> None:
        """K1397-DC-001 本物の apps/web/tests（100 本以上）を日本時間の今日で読み、赤 0 で読んだファイルの数を出す"""
        rc, out = run()
        self.assertEqual(rc, 0, out)
        self.assertRegex(out, r"読んだファイル \d{3}")

    def test_K1397_DC_002_future_due_without_clock_is_red(self) -> None:
        """K1397-DC-002 作り物の期限 2026-12-01 を、時計を止めない試験だけが取り込む。今日 2026-11-25 なら DC1 で 1（行の番号つき）。今日 2026-12-02（過ぎた日）なら 0"""
        d = tree({"apps/web/tests/k/x-mock.ts": MOCK, "apps/web/tests/k/x.spec.ts": SPEC_NO_CLOCK})
        rc, out = run("--root", str(d), "--min-files", "1", "--today", "2026-11-25")
        self.assertEqual(rc, 1, out)
        self.assertIn("apps/web/tests/k/x-mock.ts:2: DC1 期限 2026-12-01", out)
        self.assertEqual(out.count("DC1"), 1, "start_on は見ない")
        rc2, out2 = run("--root", str(d), "--min-files", "1", "--today", "2026-12-02")
        self.assertEqual(rc2, 0, out2)

    def test_K1397_DC_003_clock_in_importer_or_file_is_green(self) -> None:
        """K1397-DC-003 取り込む試験の全部が時計を止める（setFixedTime）なら 0。1 つでも止めない試験が取り込めば DC1。ファイルの中で install({ time }) で止めても 0"""
        d = tree({"apps/web/tests/k/x-mock.ts": MOCK, "apps/web/tests/k/x.spec.ts": SPEC_CLOCK})
        rc, out = run("--root", str(d), "--min-files", "1", "--today", "2026-11-25")
        self.assertEqual(rc, 0, out)
        d2 = tree({"apps/web/tests/k/x-mock.ts": MOCK, "apps/web/tests/k/x.spec.ts": SPEC_CLOCK, "apps/web/tests/k/y.spec.ts": SPEC_NO_CLOCK})
        rc2, out2 = run("--root", str(d2), "--min-files", "1", "--today", "2026-11-25")
        self.assertEqual(rc2, 1, out2)
        inline = MOCK + 'export const go = (page) => page.clock.install({ time: new Date("2026-11-21") });\n'
        d3 = tree({"apps/web/tests/k/x-mock.ts": inline, "apps/web/tests/k/y.spec.ts": SPEC_NO_CLOCK})
        rc3, out3 = run("--root", str(d3), "--min-files", "1", "--today", "2026-11-25")
        self.assertEqual(rc3, 0, out3)

    def test_K1397_DC_004_comment_far_future_and_bare_install_forms(self) -> None:
        """K1397-DC-004 注釈の行の期限は数えない・決して来ない日（2099-12-01）は 0・時刻を渡さない install() は止めたと数えない（DC1）"""
        far = 'export const a = { due_on: "2099-12-01" };\n// export const b = { due_on: "2026-12-01" };\n'
        d = tree({"apps/web/tests/k/far.ts": far})
        rc, out = run("--root", str(d), "--min-files", "1", "--today", "2026-11-25")
        self.assertEqual(rc, 0, out)
        bare = MOCK + "export const go = (page) => page.clock.install();\n"
        d2 = tree({"apps/web/tests/k/x-mock.ts": bare})
        rc2, out2 = run("--root", str(d2), "--min-files", "1", "--today", "2026-11-25")
        self.assertEqual(rc2, 1, out2)
        self.assertIn("DC1", out2)

    def test_K1397_DC_005_too_few_files_is_red(self) -> None:
        """K1397-DC-005 読んだファイルが下限より少なければ DC3 で 1（何も見ずに緑にしない）"""
        d = tree({"apps/web/tests/k/far.ts": "export const a = 1;\n"})
        rc, out = run("--root", str(d))
        self.assertEqual(rc, 1)
        self.assertIn("DC3", out)

    def test_K1397_DC_006_allow_ledger_has_reasons(self) -> None:
        """K1397-DC-006 台帳 ALLOW の訳は全部空でない（訳の無い通し道を作らない）。台帳のファイルは本物の木に在る"""
        for rel, reason in dc.ALLOW.items():
            self.assertTrue(reason.strip(), rel)
            self.assertTrue((ROOT / rel).is_file(), rel)


if __name__ == "__main__":
    unittest.main()
