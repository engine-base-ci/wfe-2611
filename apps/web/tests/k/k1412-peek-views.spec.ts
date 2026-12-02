// K-1412「カレンダー・ガントでチケットを押しても、一覧と同じ ① 右の窓 → ② 中央の窓 → ③ 詳細の頁（R6・R11）」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/v104-detail の v104-peek-calendar・v104-peek-gantt（部品は K-1410・窓の置き場と URL の決めは K-1411 の peek-host・peek-url）。
//   カレンダー：月の格子の項目・日の小窓の項目は /tickets/<id> へのリンクのまま（修飾キーつき・中ボタンは別のタブで開く）、ふつうに押すと移らずに ① を開く。
//   ガント：棒・左の表の行を押す（svar の select-task）と ① を開く。棒をつかんで動かす（drag）では開かない。
//   月・目盛り・担当者の絞りは窓を開いて閉じてもそのまま。口は網の手前で差し替える（tests/k/f7-list-mock.ts の mockMine）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { idOf, item, mockMine, ok, SALES, type ListMock } from "./f7-list-mock";
import { open } from "./list-mock";
import { closeBtn, expandBtn, expectClosed, expectPeek, moveLink, overflowX, peek, queryOf, rectOf } from "./peek-kit";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import { expectArrived } from "../_lib/arrive";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const CAL = `/tickets?view=calendar&scope=${SALES}`;
const GANTT = `/tickets?view=gantt&scope=${SALES}`;
/** 番号は詳細の口の答え（list-mock：id の末尾 n → EG-(100+n)・題名「チケット n」）と同じにそろえる */
const t = (i: number, due: string | null, start: string | null = null) =>
  item(i, { number: `EG-${100 + i}`, title: `チケット ${i}`, due_on: due, start_on: start });
const ROWS = [
  t(5, "2026-11-05", "2026-11-03"),
  t(6, "2026-11-05", "2026-11-04"),
  t(7, "2026-11-05", "2026-11-02"),
  t(9, "2026-11-20", "2026-11-16"),
  t(10, "2026-12-03", "2026-12-01"),
];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const title = (page: Page) => peek(page).getByRole("heading", { level: 2 });
const detailCalls = (m: ListMock, i: number) =>
  m.otherCalls.filter((c) => c === `GET /api/v1/tickets/${idOf(i)}`).length;

async function setup(page: Page): Promise<ListMock> {
  const m = await mockMine(page, {
    reply: (q) => {
      if (q.get("due") === "none") return ok([], { next_cursor: null });
      if (q.get("q") === "EG-105") return ok([ROWS[0]!], { next_cursor: null });
      return ok(ROWS, { next_cursor: null });
    },
  });
  await page.clock.setFixedTime(new Date(NOW));
  return m;
}
const cellItem = (p: Page, n: number): Locator =>
  p.getByRole("table", { name: "2026年 11月", exact: true }).getByRole("link", { name: new RegExp(`EG-${100 + n}`) });
const bar = (p: Page, n: number): Locator => p.locator(".wx-bar").filter({ hasText: `EG-${100 + n}` });

async function openCal(page: Page, width = 1440) {
  await open(page, CAL, width);
  await expect(page.getByRole("table", { name: "2026年 11月", exact: true })).toBeVisible();
}
async function openGantt(page: Page, width = 1440) {
  await open(page, GANTT, width);
  await expect(bar(page, 5)).toBeVisible();
}

// ---- カレンダー ----

test("K1412-UI-001 カレンダーの月の格子の項目（EG-105）を押す：移らずに ① 右の窓（題名 チケット 5）・URL は元の問い合わせに open=EG-105・月の格子は 11 月のまま。項目の href は /tickets/<id> のまま", async ({
  page,
}) => {
  const m = await setup(page);
  await openCal(page);
  await expect(cellItem(page, 5)).toHaveAttribute("href", `/tickets/${idOf(5)}`);
  await cellItem(page, 5).click();
  await expectArrived(page, new RegExp(`${esc(CAL)}&open=EG-105$`));
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 5");
  await expect(page.getByRole("table", { name: "2026年 11月", exact: true, includeHidden: true })).toHaveCount(1);
  expect(detailCalls(m, 5)).toBe(1);
});

test("K1412-UI-002 日の小窓（11月5日・3 件）の項目 EG-107 を押す：日の小窓は閉じ、① 右の窓が開く（小窓が 2 つ重ならない）", async ({
  page,
}) => {
  await setup(page);
  await openCal(page);
  await page.getByRole("button", { name: "11月5日（木）を開く", exact: true }).click();
  const day = page.getByRole("dialog").filter({ hasText: "EG-107" });
  await expect(day).toBeVisible();
  await day.getByRole("link", { name: /EG-107/ }).click();
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 7");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  expect(queryOf(page).get("open")).toBe("EG-107");
});

test("K1412-UI-003 修飾キー（Control・Meta）つきで項目を押す：窓は開かず、ブラウザが別のタブで /tickets/<id> を開く（今の頁の URL は変わらない）", async ({
  page,
  context,
}) => {
  await setup(page);
  await openCal(page);
  const before = page.url();
  for (const mod of ["Control", "Meta"] as const) {
    const opened = context.waitForEvent("page");
    await cellItem(page, 5).click({ modifiers: [mod] });
    const tab = await opened;
    await expect.poll(() => tab.url()).toContain(`/tickets/${idOf(5)}`);
    await tab.close();
    await expectClosed(page);
    expect(page.url()).toBe(before);
  }
});

test("K1412-UI-004 カレンダーで ① → ② → ③：「中央で開く」で peek=center、「このチケットに移動する」で /tickets/<id> へ", async ({
  page,
}) => {
  await setup(page);
  await openCal(page);
  await cellItem(page, 5).click();
  await expandBtn(page).click();
  await expectPeek(page, "center");
  await expectArrived(page, new RegExp(`${esc(CAL)}&open=EG-105&peek=center$`));
  await moveLink(page).click();
  await expectArrived(page, new RegExp(`/tickets/${idOf(5)}$`));
  await expect(page.getByRole("heading", { level: 1, name: "チケット 5" })).toBeVisible();
});

test("K1412-UI-005 カレンダーで閉じる：次の月（12 月）へ移って EG-110 を押し × で閉じると、URL は open が外れ、月は 12 月のまま（読み直して 11 月に戻らない）", async ({
  page,
}) => {
  await setup(page);
  await openCal(page);
  await page.getByRole("button", { name: "次の月", exact: true }).click();
  const dec = page.getByRole("table", { name: "2026年 12月", exact: true });
  await expect(dec).toBeVisible();
  await dec.getByRole("link", { name: /EG-110/ }).click();
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 10");
  await closeBtn(page).click();
  await expectClosed(page);
  expect(queryOf(page).get("open")).toBeNull();
  await expect(dec).toBeVisible();
});

// ---- ガント ----

test("K1412-UI-006 ガントの棒（EG-105）を押す：① 右の窓（チケット 5）・URL に open=EG-105・目盛りと見える範囲はそのまま", async ({
  page,
}) => {
  const m = await setup(page);
  await openGantt(page);
  const x0 = (await rectOf(bar(page, 5))).x;
  await bar(page, 5).click();
  await expectArrived(page, new RegExp(`${esc(GANTT)}&open=EG-105$`));
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 5");
  expect(detailCalls(m, 5)).toBe(1);
  await page.keyboard.press("Escape");
  await expectClosed(page);
  expect(Math.round((await rectOf(bar(page, 5))).x)).toBe(Math.round(x0));
});

test("K1412-UI-007 ガントの左の表の件名の行（EG-106）を押す：① 右の窓（チケット 6）", async ({ page }) => {
  await setup(page);
  await openGantt(page);
  await page.locator(".wx-grid .wx-row").filter({ hasText: "EG-106" }).first().click();
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 6");
  expect(queryOf(page).get("open")).toBe("EG-106");
});

test("K1412-UI-008 ガントの棒をつかんで動かす：窓は開かず、前からの「期限を動かしますか」の小窓が開く（動かすと押すを取り違えない）", async ({
  page,
}) => {
  await setup(page);
  await openGantt(page);
  const b = (await rectOf(bar(page, 5)))!;
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.w / 2 + 32, b.y + b.h / 2, { steps: 5 });
  await page.mouse.move(b.x + b.w / 2 + 64, b.y + b.h / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole("dialog", { name: "期限を動かしますか", exact: true })).toBeVisible();
  await expect(peek(page)).toHaveCount(0);
  expect(queryOf(page).get("open")).toBeNull();
});

// ---- 幅・見た目 ----

test("K1412-UI-009 幅 375・768・1440 でカレンダーとガントに ?open=EG-105 を直に開く：① が出て横溢れ 0（ガントは 375 では案内だけで、窓は開く）", async ({
  page,
}) => {
  await setup(page);
  const bad: string[] = [];
  for (const w of [375, 768, 1440] as const)
    for (const path of [`${CAL}&open=EG-105`, `${GANTT}&open=EG-105`]) {
      await open(page, path, w);
      await expectPeek(page, "side");
      await expect(title(page)).toHaveText("チケット 5");
      const o = await overflowX(page);
      if (o > 0) bad.push(`${path} 幅 ${w}：${o}px`);
    }
  expect(bad, bad.join("\n")).toEqual([]);
});

const PAIRS: FidelityPair[] = [
  ["peek", ".k-peek", ["width", "height", "x", "y", "background-color"]],
  ["backdrop", ".k-peek-backdrop", ["width", "height", "background-color"]],
  ["head", ".k-peek-head", ["width", "height", "x", "y"]],
  ["act", ".k-peek-head .k-peek-act", ["x", "y", "font-size", "color", "texts"]],
  ["close", '.k-peek-head .k-peek-icon[aria-label="閉じる"]', ["x", "y", "width", "height"]],
].map(([role, sel, props]) => ({
  name: String(role),
  role: String(role),
  canvas: String(sel),
  app: String(sel),
  props: props as string[],
}));

for (const [row, id, path] of [
  ["K1412-UI-010", "v104-peek-calendar", `${CAL}&open=EG-105`],
  ["K1412-UI-011", "v104-peek-gantt", `${GANTT}&open=EG-105`],
] as const)
  for (const w of MATCH_WIDTHS)
    test(`${row} ${id} とモックが同じ（窓・被せ・頭・幅 ${w}）`, async ({ browser }) => {
      const { bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await setup(page);
          await open(page, path, w);
          await expect(title(page)).toHaveText("チケット 5");
        },
        { base: "/dev/mock/v104-detail", pairs: PAIRS },
      );
      expect(bad, bad.join("\n")).toEqual([]);
    });
