// K-916「決定の『取引先のこれから』を外す」の画面の試験（実 Chrome・開発用の置き場 /dev/mock/f6）。
//   的：決定を足す小窓（dec-add・K-397 の状態）と書き込みから決定にする小窓（dec-from-message・K-398 の状態）。
//   見ること：「どこまで効かせる」の欄と取引先のラジオが無い・小窓の欄は決めた人・ひとこと・理由（と AI の案）だけ・幅 375 でも横にはみ出さない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";

const open = async (page: Page, id: string, w = 1440) => {
  await page.setViewportSize({ width: w, height: 900 });
  const res = await page.goto(`/dev/mock/f6/${id}`);
  expect(res?.status(), id).toBeLessThan(400);
  return page.getByRole("dialog", { name: /決定/ });
};

for (const [row, id] of [
  ["K916-UI-001", "dec-add"],
  ["K916-UI-002", "dec-from-message"],
] as const) {
  test(`${row} ${id}：小窓に「どこまで効かせる」の欄も取引先のラジオも無く、決めた人・ひとこと・理由の欄は残る`, async ({ page }) => {
    const dlg = await open(page, id);
    await expect(dlg).toBeVisible();
    await expect(dlg.getByRole("group", { name: "どこまで効かせる", exact: true })).toHaveCount(0);
    await expect(dlg.getByRole("radio")).toHaveCount(0);
    await expect(dlg.getByText("取引先")).toHaveCount(0);
    await expect(dlg.getByLabel("決めた人", { exact: true })).toBeVisible();
    await expect(dlg.getByLabel("ひとこと", { exact: true })).toBeVisible();
    await expect(dlg.getByLabel("理由", { exact: true })).toBeVisible();
  });
}

test("K916-UI-003 幅 375：決定を足す小窓は横にはみ出さず、頭と足のボタンが画面の中に在る", async ({ page }) => {
  const dlg = await open(page, "dec-add", 375);
  await expect(dlg).toBeVisible();
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
  const box = await dlg.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(900);
});

test("K916-UI-004 画面全体の字：決定の 2 つの状態の本文に「取引先」「のこれから」が出ない", async ({ page }) => {
  for (const id of ["dec-add", "dec-from-message", "dec-log"]) {
    await open(page, id);
    const text = await page.locator("body").innerText();
    expect(text, id).not.toContain("取引先のこれから");
    expect(text, id).not.toContain("取引先のルール");
  }
});
