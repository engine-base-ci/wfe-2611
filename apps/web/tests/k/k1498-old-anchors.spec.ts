// K-1498「前からの試験の替え（期限の入口）」の形の試験（MK-001 はブラウザを使わずファイルを読んで数える・UI-001 は実 Chrome で新しい入口の横溢れを数で測る）。
//   K-1455（v1.0.4・D-128.206）で、期限の入口は ▾ と値のボタン（button「期限を変える」）から、属性の「期限」の行の日付の欄（DateField）に替わった。
//   この葉が替えた試験と道具に、前の入口を押す・前の入口に焦点を置く行が残っていれば K-1455 の後に赤になるので、替えた時点で 0 件を確かめる。
//   前の入口が「無い」ことを見る行（toHaveCount(0)）と注の行は数えない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { NOW, dueBtn, dueCal, mockDue, openDetail, popup } from "./due-mock";

const TESTS = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILES = ["k/due-mock.ts", "k/k484-due-change.spec.ts", "skeleton/k594-overdue-change-due.spec.ts"];
/** 前の入口：button「期限を変える」を引く行（小窓 dialog「期限を変える」は前のまま在るので数えない） */
const OLD = /getByRole\("button", \{ name: "期限を変える"/;

test("K1498-MK-001 替えた試験と道具（due-mock・k484・skeleton/k594）に前の期限の入口（button「期限を変える」）を引く行が 0 件（無いことを見る行と注は数えない）", () => {
  const hits: string[] = [];
  for (const f of FILES) {
    const lines = readFileSync(join(TESTS, f), "utf8").split("\n");
    lines.forEach((line, i) => {
      const t = line.trim();
      if (t.startsWith("//") || t.startsWith("*")) return;
      if (OLD.test(line) && !/toHaveCount\(0\)/.test(line)) hits.push(`${f}:${i + 1} ${t}`);
    });
  }
  expect(FILES.length, "読んだファイルの数").toBe(3);
  expect(hits, hits.join("\n")).toEqual([]);
});

/** 頁の横溢れ（px）：document.documentElement.scrollWidth - clientWidth */
const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const w of [375, 768, 1440]) {
  test(`K1498-UI-001 幅 ${w}：期限の日付の欄で暦を開いたときと、今日を選んで小窓「期限を変える」が開いたときの、どちらも頁の横溢れ（scrollWidth - clientWidth）が 0`, async ({
    page,
  }) => {
    await page.clock.setFixedTime(NOW);
    await mockDue(page);
    await openDetail(page, w);
    await dueBtn(page).click();
    await expect(dueCal(page)).toBeVisible();
    expect(await overflowX(page)).toBe(0);
    await dueCal(page).getByRole("group", { name: "すぐ決める" }).getByRole("button", { name: /^今日/ }).click();
    await expect(dueCal(page)).toHaveCount(0);
    await expect(popup(page)).toBeVisible();
    expect(await overflowX(page)).toBe(0);
  });
}
