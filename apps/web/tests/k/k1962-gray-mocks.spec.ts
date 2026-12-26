// グレー表示の直しの下絵の置き場 /dev/mock/v107-gray の画面の試験（実 Chrome）。
//   K-1960・K-1961 の正の下絵（K1960-MK-001・K1961-MK-001）と、作る前に見てもらう案（K1962-MK-001・002・K1963-MK-001）。
//   下絵は本番の部品に見本の値を渡すだけ（口は呼ばない）。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";

test.use({ timezoneId: "Asia/Tokyo" });

const BASE = "/dev/mock/v107-gray";
const IDS = [
  "v107-gray-usage",
  "v107-gray-usage-over",
  "v107-gray-day-create",
  "v107-gray-calendar-week",
  "v107-gray-member-usage",
] as const;
const state = async (page: Page, id: (typeof IDS)[number]) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto(`${BASE}/${id}`);
  await expect(page.locator(`[data-mock="${id}"]`)).toBeVisible();
  return calls;
};

test("K1960-MK-001 下絵 v107-gray-usage・-over：5 時間の枠に「いま 32% ・ 14:10 にまた満ちる」と value 32 の帯・今月は空。超えた回は 120% の字と value 100 の帯。口は呼ばない", async ({
  page,
}) => {
  const calls = await state(page, "v107-gray-usage");
  const box = page.getByRole("region", { name: "使った量", exact: true });
  await expect(box.getByText("いま 32% ・ 14:10 にまた満ちる", { exact: true })).toBeVisible();
  await expect(box.getByRole("progressbar", { name: "5 時間の枠 32%", exact: true })).toHaveAttribute("value", "32");
  await expect(box.getByRole("progressbar")).toHaveCount(1);
  await state(page, "v107-gray-usage-over");
  const over = page.getByRole("region", { name: "使った量", exact: true });
  await expect(over.getByText(/^いま 120%/)).toBeVisible();
  await expect(over.getByRole("progressbar", { name: "5 時間の枠 120%", exact: true })).toHaveAttribute("value", "100");
  expect(calls).toEqual([]);
});

test("K1961-MK-001 下絵 v107-gray-day-create：日の小窓の下の欄は打てて「作る」は押せる形（aria-disabled でない）。口は呼ばない", async ({
  page,
}) => {
  const calls = await state(page, "v107-gray-day-create");
  const d = page.getByRole("dialog", { name: "11/5（木）", exact: true });
  const box = d.getByRole("textbox", { name: "この日が期限のチケットを作る", exact: true });
  await box.fill("見積を送る");
  await expect(box).toHaveValue("見積を送る");
  await expect(d.getByRole("button", { name: "作る", exact: true })).not.toHaveAttribute("aria-disabled", "true");
  expect(calls).toEqual([]);
});

test("K1962-MK-001 案の下絵 v107-gray-calendar-week：格子は 1 行 7 日・「週」が押された形（aria-pressed・aria-disabled でない）・11/2 の 4 件が全部出て「ほか N 件」は出ない・前後のボタンの名前は「前の週」「次の週」", async ({
  page,
}) => {
  await state(page, "v107-gray-calendar-week");
  const table = page.getByRole("table", { name: "2026年 11/1 〜 11/7", exact: true });
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(table.locator("tbody td")).toHaveCount(7);
  const week = page
    .getByRole("group", { name: "月か週か", exact: true })
    .getByRole("button", { name: "週", exact: true });
  await expect(week).toHaveAttribute("aria-pressed", "true");
  await expect(week).not.toHaveAttribute("aria-disabled", "true");
  const day2 = table.locator("tbody td").nth(1);
  await expect(day2.getByRole("link")).toHaveCount(4);
  await expect(table.getByText(/ほか \d+ 件/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "前の週", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "次の週", exact: true })).toBeVisible();
});

test("K1962-MK-002 案の下絵 v107-gray-calendar-week 幅 375・1440：頁が横にはみ出さない", async ({ page }) => {
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await state(page, "v107-gray-calendar-week");
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `幅 ${width}`).toBeLessThanOrEqual(0);
  }
});

test("K1963-MK-001 案の下絵 v107-gray-member-usage：小窓「鈴木さんの使った量」に、自分の設定と同じ箱（5 時間の枠 64% の字と帯）と「閉じる」。口は呼ばない", async ({
  page,
}) => {
  const calls = await state(page, "v107-gray-member-usage");
  const d = page.getByRole("dialog", { name: "鈴木さんの使った量", exact: true });
  await expect(d.getByText("いま 64% ・ 14:10 にまた満ちる", { exact: true })).toBeVisible();
  await expect(d.getByRole("progressbar", { name: "5 時間の枠 64%", exact: true })).toHaveAttribute("value", "64");
  // 閉じる手段は頭の ×（名前「閉じる」）だけ。足に同じ名前のボタンを重ねない（components/k/dialog.tsx の決まり）
  await expect(d.getByRole("button", { name: "閉じる", exact: true })).toHaveCount(1);
  expect(calls).toEqual([]);
});
