#!/usr/bin/env python3
"""K-1525：画面の試験（apps/web/tests）が時間で待つ形を字で止める検査（scripts/ci/time_wait.py）と台帳（scripts/ci/time_wait_ledger.json）の試験。
本物の木と、作った小さな木を読む。DB もブラウザも使わない。
行 ID（K1525-CI-…）は 11_tickets/K-1525.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）"""
from __future__ import annotations

import contextlib
import io
import json
import pathlib
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
import time_wait as tw  # noqa: E402

LEDGER = ROOT / "scripts" / "ci" / "time_wait_ledger.json"

# 切る段（c/v1.0.5 b0e20dce7c）の木で数えた、前からの時間の待ちの数（ファイルごと）と、K-1525 が足す道具 quietFor の 1。
# 台帳はこれより増やせない（ファイルを足さない・数を上げない）。直した葉は台帳の数を下げる（下げないと TW5 で赤）
SNAPSHOT: dict[str, int] = {
    "apps/web/tests/_lib/api.ts": 1,
    "apps/web/tests/_lib/fake-bridge.ts": 1,
    "apps/web/tests/_lib/mailbox.ts": 1,
    "apps/web/tests/features/F3/connect-pc.spec.ts": 1,
    "apps/web/tests/features/F5/delegate.spec.ts": 1,
    "apps/web/tests/k/k1356-hydration-gate.spec.ts": 1,
    "apps/web/tests/k/k1385-arrive.spec.ts": 1,
    "apps/web/tests/k/k1398-ops-live-search.spec.ts": 1,
    "apps/web/tests/k/k1399-audit-live-search.spec.ts": 1,
    "apps/web/tests/k/k1400-list-live-query.spec.ts": 1,
    "apps/web/tests/k/k221-login-frame.spec.ts": 1,
    "apps/web/tests/k/k260-create-settle.spec.ts": 1,
    "apps/web/tests/k/k317-login-passkey.spec.ts": 1,
    "apps/web/tests/k/k320-password-reset.spec.ts": 1,
    "apps/web/tests/k/k471-search-panel.spec.ts": 3,
    "apps/web/tests/k/kit.ts": 1,
    "apps/web/tests/k/stage2-match.ts": 1,
    "apps/web/tests/screens/bridge-loop.spec.ts": 1,
    "apps/web/tests/screens/chat-frame.spec.ts": 5,
    "apps/web/tests/screens/clone-chat.spec.ts": 8,
    "apps/web/tests/screens/clone-progress.spec.ts": 1,
    "apps/web/tests/screens/clone-push.spec.ts": 5,
    "apps/web/tests/screens/onboard-tools.spec.ts": 1,
    "apps/web/tests/screens/qa-a1-chat.spec.ts": 2,
    "apps/web/tests/screens/qa-a2-chat-errors.spec.ts": 3,
    "apps/web/tests/screens/qa-c-onboard.spec.ts": 4,
    "apps/web/tests/screens/wizard-next.spec.ts": 1,
}
KINDS = {"待ち", "作り物の遅れ", "道具"}

BAD = '''import { expect, test } from "@playwright/test";

test("x", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/a");
  await page.waitForTimeout(300);
  await new Promise((r) => setTimeout(r, 200));
  await page.evaluate(() => new Promise((r) => window.setTimeout(r, 50)));
  const t = setInterval(() => undefined, 10);
  // await page.waitForTimeout(500);
  /* setTimeout(r, 1) */
  const s = "waitForTimeout(";
  const re = /setTimeout\\(/;
  await expect(page.locator("#a")).toBeVisible();
});
'''

GOOD = '''import { expect, test } from "@playwright/test";
import { quietFor, settledOn } from "./kit";

test("y", async ({ page }) => {
  test.setTimeout(60_000);
  test.slow();
  await page.goto("/a");
  await settledOn(page.locator("#list"));
  await page.clock.runFor(300);
  await quietFor(page, 300);
  expect(calls, "呼ばない").toEqual([]);
  await quietFor(page, 300);
  await expect.poll(() => calls.length).toBe(1);
  await quietFor(page, 300);
  await expect(page.locator("#b")).toHaveCount(0);
  expect(await failure(quietFor(page, 0))).not.toBeNull();
});
'''

QUIET_THEN_ACT = '''import { expect, test } from "@playwright/test";
import { quietFor } from "./kit";

test("z", async ({ page }) => {
  await page.goto("/a");
  await quietFor(page, 300);
  await page.getByRole("button", { name: "送る" }).click();
  await quietFor(page, 100);

  // 待った後に確かめる
  await page.locator("#c").fill("x");
  await expect(page.locator("#c")).toHaveValue("x");
});
'''


def tree(files: dict[str, str], ledger: dict | None = None) -> pathlib.Path:
    d = pathlib.Path(tempfile.mkdtemp())
    for rel, text in files.items():
        p = d / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    if ledger is not None:
        p = d / "scripts" / "ci" / "time_wait_ledger.json"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(ledger, ensure_ascii=False), encoding="utf-8")
    return d


def run(*argv: str) -> tuple[int, str]:
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        rc = tw.main(list(argv))
    return rc, out.getvalue()


def entry(count: int, kind: str = "待ち", why: str = "前からの時間の待ち。直す葉で 0 にする") -> dict:
    return {"count": count, "kind": kind, "why": why}


class TimeWaitTest(unittest.TestCase):
    def test_K1525_CI_001_repo_has_no_new_time_waits(self) -> None:
        """K1525-CI-001 本物の apps/web/tests（100 本以上）：台帳の外に時間の待ちが 0・台帳の数と木の数が同じ・quietFor の次の文が expect。0 で終わり、読んだファイルの数（3 桁）を出す"""
        rc, out = run("--root", str(ROOT))
        self.assertEqual(rc, 0, out)
        self.assertRegex(out, r"time_wait: OK（読んだファイル \d{3,}）")

    def test_K1525_CI_002_finds_each_form(self) -> None:
        """K1525-CI-002 waitForTimeout を TW1 で 1 つ、setTimeout（素の・window. の）と setInterval を TW2 で 3 つ（行の番号つき）。test.setTimeout・注釈・字・正規表現の字の中は数えない"""
        d = tree({"apps/web/tests/k/x.spec.ts": BAD})
        rc, out = run("--root", str(d), "--min-files", "1")
        self.assertEqual(rc, 1, out)
        self.assertEqual(out.count(": TW1 "), 1, out)
        self.assertEqual(out.count(": TW2 "), 3, out)
        self.assertIn("apps/web/tests/k/x.spec.ts:6: TW1 ", out)
        self.assertIn("apps/web/tests/k/x.spec.ts:7: TW2 ", out)
        self.assertIn("apps/web/tests/k/x.spec.ts:8: TW2 ", out)
        self.assertIn("apps/web/tests/k/x.spec.ts:9: TW2 ", out)
        self.assertNotIn("x.spec.ts:4:", out)
        self.assertNotIn("x.spec.ts:10:", out)
        self.assertNotIn("x.spec.ts:11:", out)
        self.assertNotIn("x.spec.ts:12:", out)
        self.assertNotIn("x.spec.ts:13:", out)
        self.assertRegex(out, r"time_wait: 赤 4 件（読んだファイル 1）")

    def test_K1525_CI_003_good_forms_are_green(self) -> None:
        """K1525-CI-003 settledOn・時計の runFor・test.setTimeout・test.slow と、次の文が expect（expect(…)・await expect(…)・await expect.poll(…)）の quietFor と、文の頭でない quietFor（expect の中で誤りを見る形）は 0"""
        d = tree({"apps/web/tests/k/y.spec.ts": GOOD})
        rc, out = run("--root", str(d), "--min-files", "1")
        self.assertEqual(rc, 0, out)
        self.assertIn("time_wait: OK（読んだファイル 1）", out)

    def test_K1525_CI_004_quiet_must_be_followed_by_expect(self) -> None:
        """K1525-CI-004 文の頭の await quietFor( の次の文（空き行と注釈を越えて）が expect でない（押す・打つ）なら TW3 で行の番号つき。quietFor の定義（function quietFor）は数えない"""
        d = tree({"apps/web/tests/k/z.spec.ts": QUIET_THEN_ACT})
        rc, out = run("--root", str(d), "--min-files", "1")
        self.assertEqual(rc, 1, out)
        self.assertEqual(out.count(": TW3 "), 2, out)
        self.assertIn("apps/web/tests/k/z.spec.ts:6: TW3 ", out)
        self.assertIn("apps/web/tests/k/z.spec.ts:8: TW3 ", out)
        kit = "export async function quietFor(page: Page, ms: number): Promise<void> {\n  await page.waitForTimeout(ms);\n}\n"
        d2 = tree({"apps/web/tests/k/kit.ts": kit}, {"files": {"apps/web/tests/k/kit.ts": entry(1, "道具", "来ないことを見る時だけの実時間の待ち（quietFor）")}})
        rc2, out2 = run("--root", str(d2), "--min-files", "1")
        self.assertEqual(rc2, 0, out2)

    def test_K1525_CI_005_ledger_counts_must_match(self) -> None:
        """K1525-CI-005 台帳：数が木と同じなら 0。木の数が台帳より少ない（直したのに台帳を下げない）・多い（足した）・台帳のファイルが無い・訳が 10 字より短い・種類が 3 つの外は TW5 で赤（多い時は TW1・TW2 の行も出す）"""
        files = {"apps/web/tests/k/x.spec.ts": BAD}
        rc, out = run("--root", str(tree(files, {"files": {"apps/web/tests/k/x.spec.ts": entry(4)}})), "--min-files", "1")
        self.assertEqual(rc, 0, out)
        rc, out = run("--root", str(tree(files, {"files": {"apps/web/tests/k/x.spec.ts": entry(5)}})), "--min-files", "1")
        self.assertEqual(rc, 1, out)
        self.assertIn("apps/web/tests/k/x.spec.ts:0: TW5 ", out)
        self.assertIn("台帳 5", out)
        self.assertIn("木 4", out)
        rc, out = run("--root", str(tree(files, {"files": {"apps/web/tests/k/x.spec.ts": entry(3)}})), "--min-files", "1")
        self.assertEqual(rc, 1, out)
        self.assertEqual(out.count(": TW1 ") + out.count(": TW2 "), 4, out)
        self.assertIn("apps/web/tests/k/x.spec.ts:0: TW5 ", out)
        ledger = {"files": {"apps/web/tests/k/gone.spec.ts": entry(1)}}
        rc, out = run("--root", str(tree({"apps/web/tests/k/y.spec.ts": GOOD}, ledger)), "--min-files", "1")
        self.assertEqual(rc, 1, out)
        self.assertIn("apps/web/tests/k/gone.spec.ts:0: TW5 ", out)
        for bad in (entry(4, why="短い"), entry(4, kind="そのほか")):
            rc, out = run("--root", str(tree(files, {"files": {"apps/web/tests/k/x.spec.ts": bad}})), "--min-files", "1")
            self.assertEqual(rc, 1, out)
            self.assertIn("apps/web/tests/k/x.spec.ts:0: TW5 ", out)

    def test_K1525_CI_006_too_few_files_is_red(self) -> None:
        """K1525-CI-006 読んだファイルが下限（既定 100）より少なければ TW4 で 1（何も見ずに緑にしない）"""
        rc, out = run("--root", str(tree({"apps/web/tests/k/y.spec.ts": GOOD})))
        self.assertEqual(rc, 1, out)
        self.assertIn(": TW4 ", out)

    def test_K1525_CI_007_ledger_only_shrinks(self) -> None:
        """K1525-CI-007 本物の台帳：切る段の数（SNAPSHOT）の外のファイルが無く、どの数も切る段の数以下で 1 以上・種類は 待ち／作り物の遅れ／道具・訳は 10 字以上。道具 quietFor の kit.ts は 1 で種類は道具"""
        data = json.loads(LEDGER.read_text(encoding="utf-8"))
        files = data["files"]
        self.assertTrue(files, "台帳が空（前からの待ちを 0 にした後は SNAPSHOT を下げる葉で台帳ごと見直す）")
        for rel, e in files.items():
            self.assertIn(rel, SNAPSHOT, f"{rel} は切る段の木に無かった時間の待ち（台帳に足さない・画面の状態の印で待つ）")
            self.assertIsInstance(e["count"], int, rel)
            self.assertGreaterEqual(e["count"], 1, rel)
            self.assertLessEqual(e["count"], SNAPSHOT[rel], f"{rel} の数を切る段の {SNAPSHOT[rel]} より上げた")
            self.assertIn(e["kind"], KINDS, rel)
            self.assertGreaterEqual(len(e["why"].strip()), 10, rel)
        kit = files.get("apps/web/tests/k/kit.ts")
        self.assertIsNotNone(kit, "道具 quietFor の 1 つが台帳に無い")
        self.assertEqual((kit["count"], kit["kind"]), (1, "道具"))


if __name__ == "__main__":
    unittest.main()
