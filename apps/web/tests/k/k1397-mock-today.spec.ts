// K-1397：画面の試験の作り物の期限（due_on の字の日付）が本物の日付で過去になると、詳細の期限の欄に「N 日過ぎ」が出て下絵とずれる。
// 頁の時計を止めれば、期限の欄の字は止めた日で決まり、本物の日付に依らないことを確かめる（K571-UI-026 の直しの土台）。
// 作り物は detail-body-mock（期限 2026-12-01・開始 2026-11-21）。口は page.route の作り物だけ（DB を使わない）。
import { expect, test, type Page } from "@playwright/test";
import { mockDetail, openDetail } from "./detail-body-mock";

// K-1454（v1.0.4）：本番の詳細の期限は右のパネルの項目（.k-detail-field の dt・dd）から、題名の下の属性の並びの行
//   （section.k-props .k-prop-row[data-prop="due"] の値 .k-prop-value）に移った（K-1454.md 当て所の表）。値の字と「N 日過ぎ」は値の中
const dueField = (page: Page) => page.locator('section.k-props .k-prop-row[data-prop="due"] .k-prop-value');

test("K1397-UI-001 時計を下絵の今日（2026-11-21 9:00 日本時間）に止めると、期限の欄は「12/01（火）」で「日過ぎ」が出ない（本物の今日が 12/01 より後でも）", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-11-21T09:00:00+09:00"));
  await mockDetail(page);
  await openDetail(page, 1440);
  await expect(dueField(page)).toContainText("12/01（火）");
  await expect(dueField(page)).not.toContainText("日過ぎ");
});

test("K1397-UI-002 時計を期限の次の日（2026-12-02 9:00 日本時間）に止めると、期限の欄に「1 日過ぎ」が出る（字は時計で決まる・止めないと本物の日付で替わる）", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-02T09:00:00+09:00"));
  await mockDetail(page);
  await openDetail(page, 1440);
  await expect(dueField(page)).toContainText("12/01（火）");
  await expect(dueField(page)).toContainText("1 日過ぎ");
});
