#!/usr/bin/env python3
"""K-1544：別のタブで開く押し（⌘／Ctrl＋クリック・中ボタン・Shift＋クリック）の画面の試験が、本物の別のタブを待たないことを字で見る。
PM の決め P64（案 A）：本物の新しいタブを開かせず、押しを止めずにブラウザの既定の動きに任せているか（defaultPrevented が false・a の href の道・
今の頁の URL が変わらない・窓や別のタブが開かない）を頁の中で見る。製品の動きは替えない。確かめ方は道具 apps/web/tests/_lib/open-elsewhere.ts。
  CI-001 直した 3 か所（K1471-UI-016・K1412-UI-003・K1411-UI-025）は holdOpenElsewhere(page) を押す前に呼び、expectLeftToBrowser に決まった道を渡す。
         本物の別のタブを待つ字（waitForEvent・context.route・guardContext）が 0
  CI-002 apps/web/tests の *.spec.ts の全部で、別のタブで開く押しを持つ試験は holdOpenElsewhere を押す前に呼び、page・popup の知らせを待たない
  CI-003 見分け：前の形（本物の別のタブを待つ・道具を呼ばない・押した後に道具を付ける）を使い捨ての置き場に書くと CI-002 の見方が赤にする。直した形は 0
  CI-004 道具の形：窓（window）の泡立ちに click と auxclick の聞き手を置き（capture でない）、defaultPrevented を記録してから preventDefault する
  CI-005 行の期待の文：K-1471・K-1412・K-1411 の md の 3 行は「既定の動きに任せる」と「本物のタブを開かせない」を持ち、前の「新しいタブは開く」の字を持たない
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import pathlib
import re
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
TESTS = "apps/web/tests"
HELPER = "apps/web/tests/_lib/open-elsewhere.ts"
TEST_HEAD = re.compile(r"^\s*test(?:\.\w+)?\(", re.M)
# 別のタブで開く押し：修飾キー（Alt だけは数えない）か中ボタンつきの click
MODS = re.compile(r"\.click\(\s*\{[^}]*modifiers:\s*\[([^\]]*)\]", re.S)
MIDDLE = re.compile(r"\.click\(\s*\{[^}]*button:\s*\"middle\"", re.S)
REAL_TAB = re.compile(r"waitForEvent\(\s*[\"'](?:page|popup)[\"']|\.on\(\s*[\"'](?:page|popup)[\"']")
HOLD = "holdOpenElsewhere(page)"

FIXED = {
    "apps/web/tests/k/k1471-leave-confirm.spec.ts": ("K1471-UI-016", ['expectLeftToBrowser("/approvals")']),
    "apps/web/tests/k/k1412-peek-views.spec.ts": ("K1412-UI-003", ["expectLeftToBrowser(`/tickets/${idOf(5)}`"]),
    "apps/web/tests/k/k1411-peek-list.spec.ts": ("K1411-UI-025", ["expectLeftToBrowser(`/tickets/${idOf(1)}`"]),
}
ROWS = {"11_tickets/K-1471.md": "K1471-UI-016", "11_tickets/K-1412.md": "K1412-UI-003", "11_tickets/K-1411.md": "K1411-UI-025"}


def blocks(text: str) -> list[str]:
    """ファイルを試験ごとの塊に分ける（test( の頭から次の test( の頭の前まで）"""
    heads = [m.start() for m in TEST_HEAD.finditer(text)]
    return [text[a:b] for a, b in zip(heads, [*heads[1:], len(text)])]


def title_of(block: str) -> str:
    """試験の頭（題名の字。整形で test( の次の行に回っても読む・async の前まで）"""
    return block.split("async", 1)[0]


def block_of(text: str, row: str) -> str:
    hit = [b for b in blocks(text) if row in title_of(b)]
    if len(hit) != 1:
        raise LookupError(f"{row} の試験の塊が {len(hit)} 個（1 個のはず）")
    return hit[0]


def first_press(block: str) -> int | None:
    """別のタブで開く押しの最初の位置（無ければ None）"""
    at = [m.start() for m in MODS.finditer(block) if re.sub(r"[\s\"',]|Alt", "", m.group(1))]
    at += [m.start() for m in MIDDLE.finditer(block)]
    return min(at) if at else None


def offenses(root: pathlib.Path) -> list[str]:
    """別のタブで開く押しを持つ試験のうち、道具を押す前に呼ばない・page／popup の知らせを待つ物（ファイル: 試験の頭）"""
    out: list[str] = []
    for f in sorted((root / TESTS).rglob("*.spec.ts")):
        for b in blocks(f.read_text(encoding="utf-8")):
            press = first_press(b)
            if press is None:
                continue
            head = " ".join(title_of(b).split())[:60]
            rel = f.relative_to(root).as_posix()
            hold = b.find(HOLD)
            if hold < 0 or hold > press:
                out.append(f"{rel}: 押す前に {HOLD} が無い: {head}")
            if REAL_TAB.search(b):
                out.append(f"{rel}: 本物の別のタブの知らせを待つ: {head}")
    return out


class K1544Sweep(unittest.TestCase):
    def test_K1544_CI_001_fixed_three(self) -> None:
        for path, (row, calls) in FIXED.items():
            b = block_of((ROOT / path).read_text(encoding="utf-8"), row)
            with self.subTest(row=row):
                self.assertIn(HOLD, b)
                for c in calls:
                    self.assertIn(c, b)
                self.assertLess(b.index(HOLD), first_press(b) if first_press(b) is not None else -1)
                for bad in ("waitForEvent(", "context.route(", "guardContext(", "other.close()", "tab.close()"):
                    self.assertNotIn(bad, b)

    def test_K1544_CI_002_sweep(self) -> None:
        self.assertEqual(offenses(ROOT), [])

    def test_K1544_CI_003_detects_old_forms(self) -> None:
        old = """test("K9-UI-001 古い形", async ({ page, context }) => {
  const popup = context.waitForEvent("page");
  await a(page).click({ modifiers: ["ControlOrMeta"] });
  await (await popup).close();
});
test("K9-UI-002 道具が無い", async ({ page }) => {
  await a(page).click({ button: "middle" });
});
test("K9-UI-003 押した後に道具", async ({ page }) => {
  await a(page).click({ modifiers: ["Shift"] });
  const press = await holdOpenElsewhere(page);
});
test("K9-UI-004 Alt だけは数えない", async ({ page }) => {
  await a(page).click({ modifiers: ["Alt"] });
});
"""
        new = """for (const how of ["ControlOrMeta", "middle", "Shift"] as const)
  test(`K9-UI-005 直した形（${how}）`, async ({ page }) => {
    const press = await holdOpenElsewhere(page);
    if (how === "middle") await a(page).click({ button: "middle" });
    else await a(page).click({ modifiers: [how] });
    await press.expectLeftToBrowser("/x");
  });
"""
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d)
            (root / TESTS / "k").mkdir(parents=True)
            (root / TESTS / "k" / "old.spec.ts").write_text(old, encoding="utf-8")
            got = offenses(root)
            self.assertEqual(len(got), 4, got)
            self.assertTrue(any("本物の別のタブ" in g and "K9-UI-001" in g for g in got), got)
            self.assertTrue(any("K9-UI-002" in g for g in got), got)
            self.assertTrue(any("K9-UI-003" in g for g in got), got)
            self.assertFalse(any("K9-UI-004" in g for g in got), got)
            (root / TESTS / "k" / "old.spec.ts").write_text(new, encoding="utf-8")
            self.assertEqual(offenses(root), [])

    def test_K1544_CI_004_helper_shape(self) -> None:
        src = (ROOT / HELPER).read_text(encoding="utf-8")
        self.assertIn("export async function holdOpenElsewhere(page: Page): Promise<OpenElsewhere>", src)
        self.assertIn('window.addEventListener("click", onPress);', src)
        self.assertIn('window.addEventListener("auxclick", onPress);', src)
        self.assertNotIn("document.addEventListener", src)
        self.assertNotRegex(src, r"addEventListener\([^)]*,\s*(true|\{\s*capture)")
        self.assertLess(src.index("defaultPrevented: e.defaultPrevented"), src.index("e.preventDefault();"))
        self.assertIn("window.open = ", src)

    def test_K1544_CI_005_rows(self) -> None:
        for path, row in ROWS.items():
            line = [ln for ln in (ROOT / path).read_text(encoding="utf-8").splitlines() if ln.startswith(f"| {row} |")]
            with self.subTest(row=row):
                self.assertEqual(len(line), 1)
                self.assertIn("既定の動きに任せる", line[0])
                self.assertIn("本物のタブを開かせない", line[0])
                for old in ("新しいタブは開く", "別のページが /tickets/<id> を開く", "別のタブが /tickets/<id> を開く"):
                    self.assertNotIn(old, line[0])


if __name__ == "__main__":
    unittest.main()
