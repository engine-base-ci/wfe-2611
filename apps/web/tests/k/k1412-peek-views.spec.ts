// K-1412「カレンダー・ガントでチケットを押しても、一覧と同じ ① 右の窓 → ② 中央の窓 → ③ 詳細の頁（R6・R11）」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/v104-detail の v104-peek-calendar・v104-peek-gantt（部品は K-1410・窓の置き場と URL の決めは K-1411 の peek-host・peek-url）。
//   カレンダー：月の格子の項目・日の小窓の項目は /tickets/<id> へのリンクのまま（修飾キーつき・中ボタンは別のタブで開く）、ふつうに押す・Enter で移らずに ① を開く。
//   ガント：棒・左の表の行を押す（外側の箱の click・4px より動いた押しは捨てる）・棒に焦点を置いて Enter で ① を開く。svar の select-task は使わない。
//   月・目盛り・担当者の絞りは窓を開いて閉じてもそのまま。一覧の口は読み直さない。口は網の手前で差し替える（tests/k/f7-list-mock.ts の mockMine）。
//   ② は modal なので開いている間の背は aria-hidden（① は付かない）。背を数えるときはどちらでも通る includeHidden か CSS の的。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { idOf, item, mockMine, ok, SALES, SUZUKI, type ListMock } from "./f7-list-mock";
import { closeBtn, expandBtn, expectClosed, expectPeek, moveLink, peek, queryOf, rectOf } from "./peek-kit";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import { expectArrived } from "../_lib/arrive";
import { kPickMany } from "../_lib/kselect";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const CAL = `/tickets?view=calendar&scope=${SALES}`;
const GANTT = `/tickets?view=gantt&scope=${SALES}`;
/** 番号は詳細の口の答え（list-mock：id の末尾 n → EG-(100+n)・題名「チケット n」）と同じにそろえる */
const t = (i: number, due: string | null, start: string | null = null, o: Record<string, unknown> = {}) =>
  item(i, {
    number: `EG-${100 + i}`,
    title: `チケット ${i}`,
    due_on: due,
    start_on: start,
    ...o,
  });
const ROWS = [
  t(5, "2026-11-05", "2026-11-03"),
  t(6, "2026-11-05", "2026-11-04"),
  t(7, "2026-11-05", "2026-11-02"),
  t(9, "2026-11-20", "2026-11-16"),
  t(10, "2026-12-03", "2026-12-01"),
  // 親 EG-112（子 EG-113 を持つ・ガントでは細い帯）
  t(12, "2026-11-13", "2026-11-09"),
  t(13, "2026-11-12", "2026-11-10", { parent_ticket_id: idOf(12) }),
  // 左の列（月・火）の項目：① の窓（幅 1440 で左端 768）に隠れない所で、開いたまま押す（UI-015）
  t(14, "2026-11-02", "2026-11-01"),
  t(15, "2026-11-03", "2026-11-02"),
];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// K-1454（v1.0.4）：窓の中に題名の h2 のほか本文の区画・確認項目・やり取りの h2 が入った。題名は h2#ticket-side-title.k-ntitle（K-1454.md 当て所の表）
const title = (page: Page) => peek(page).locator("h2#ticket-side-title");
const detailCalls = (m: ListMock, i: number) =>
  m.otherCalls.filter((c) => c === `GET /api/v1/tickets/${idOf(i)}`).length;

async function setup(page: Page): Promise<ListMock> {
  const m = await mockMine(page, {
    reply: (q) => {
      if (q.get("due") === "none") return ok([], { next_cursor: null });
      const hit = ROWS.find((r) => r.number === q.get("q"));
      if (hit) return ok([hit], { next_cursor: null });
      return ok(ROWS, { next_cursor: null });
    },
  });
  await page.clock.setFixedTime(new Date(NOW));
  return m;
}
/** 別のタブ（修飾キー・中ボタン）は page.route の外なので、本人の Bridge と別のタブの文書を context で差し替える。
 *  見るのは「ブラウザが別のページで /tickets/<id> を開く」ことだけで、別のタブの中身（詳細の頁）は見ない。
 *  別のタブで本物の詳細の頁を立ち上げると、口を止める（599）なら /login?next=… へ移り（範囲の回 #180・#182）、
 *  口を差し替えても 2 つ目の別のタブが文書 200 の後に CSS・JS を 1 本も取らず load が来ない（範囲の回 5 回目の葉の CI 47498332242 の trace）。
 *  別のタブの文書（/tickets/<id> の頁の移り）だけを小さな HTML で答え、ほかの要求（今の頁の先読み等）は差し替えずに通す */
async function guardContext(context: BrowserContext): Promise<void> {
  await context.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await context.route(
    (u) => u.pathname === `/tickets/${idOf(5)}`,
    (route, req) =>
      req.isNavigationRequest() && req.resourceType() === "document"
        ? route.fulfill({
            status: 200,
            contentType: "text/html; charset=utf-8",
            body: "<!doctype html><title>別のタブ</title>",
          })
        : route.fallback(),
  );
}
const month = (p: Page, label: string) => p.getByRole("table", { name: label, exact: true, includeHidden: true });
const cellItem = (p: Page, n: number): Locator =>
  month(p, "2026年 11月").getByRole("link", {
    name: new RegExp(`EG-${100 + n}`),
    includeHidden: true,
  });
const bar = (p: Page, n: number): Locator => p.locator(".wx-bar").filter({ hasText: `EG-${100 + n}` });

/** 幅を替えて開く（高さ 900）。matchMock の中では高さを替えない goTo を使う */
async function open(page: Page, path: string, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await goTo(page, path);
}
async function goTo(page: Page, path: string): Promise<void> {
  const res = await page.goto(path);
  expect(res?.status()).toBe(200);
}
async function openCal(page: Page, width = 1440) {
  await open(page, CAL, width);
  await expect(month(page, "2026年 11月")).toBeVisible();
}
async function openGantt(page: Page, width = 1440) {
  await open(page, GANTT, width);
  await expect(bar(page, 5)).toBeVisible();
}

// ---- カレンダー ----

test("K1412-UI-001 カレンダーの月の格子の項目（EG-105）を押す：移らずに ① 右の窓（題名 チケット 5）・URL は元の問い合わせに open=EG-105・月の格子は 11 月のまま・詳細の口 1 回・一覧の口は増えない。項目の href は /tickets/<id> のまま", async ({
  page,
}) => {
  const m = await setup(page);
  await openCal(page);
  await expect(cellItem(page, 5)).toHaveAttribute("href", `/tickets/${idOf(5)}`);
  const lists = m.listCalls.length;
  await cellItem(page, 5).click();
  await expectArrived(page, new RegExp(`${esc(CAL)}&open=EG-105$`));
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 5");
  await expect(month(page, "2026年 11月")).toHaveCount(1);
  await expect.poll(() => detailCalls(m, 5)).toBe(1);
  await expect.poll(() => m.listCalls.length).toBe(lists);
});

test("K1412-UI-002 日の小窓（11/5（木）・3 件）の項目 EG-107 を押す：日の小窓は閉じ（隠れても残らない）、① 右の窓だけが開く", async ({
  page,
}) => {
  await setup(page);
  await openCal(page);
  await page.getByRole("button", { name: "11月5日（木）を開く", exact: true }).click();
  const day = page.getByRole("dialog", { name: "11/5（木）" });
  await expect(day).toBeVisible();
  await day.getByRole("link", { name: /EG-107/ }).click();
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 7");
  await expect(page.getByRole("dialog", { name: "11/5（木）", includeHidden: true })).toHaveCount(0);
  await expect(page.locator('[role="dialog"]')).toHaveCount(1);
  expect(queryOf(page).get("open")).toBe("EG-107");
});

// 押しごとに試験を分け、どの押しも頁で初めての別のタブにする。1 つの頁から別のタブを続けて開くと、2 つ目・3 つ目の
//   別のタブが /tickets/<id> への移りを終えない（範囲の回 #180：2 つ目の page の知らせが来ない／5 回目 47498332242：2 つ目の
//   文書 200 の後に load が来ない／#202 47513077677：3 つ目（Shift）の文書は 200 で答えたのに URL が about:blank のまま 15 秒）。
//   1 つ目の別のタブ（と別のタブが 1 つだけの K1411-UI-025）は一度も止まっていない
for (const how of ["ControlOrMeta", "middle", "Shift"] as const)
  test(`K1412-UI-003 別のタブで開く押し（${how}）：窓は開かず、ブラウザが別のページで /tickets/<id> を開く（今の頁の URL は変わらない）`, async ({
    page,
    context,
  }) => {
    await guardContext(context);
    await setup(page);
    await openCal(page);
    const before = page.url();
    const opened = context.waitForEvent("page");
    if (how === "middle") await cellItem(page, 5).click({ button: "middle" });
    else await cellItem(page, 5).click({ modifiers: [how] });
    const tab = await opened;
    await expect.poll(() => tab.url(), how).toContain(`/tickets/${idOf(5)}`);
    // 読み込みの途中で閉じない。文書は小さな HTML なのですぐ load になる
    await tab.waitForLoadState();
    await tab.close();
    await expectClosed(page);
    expect(page.url(), how).toBe(before);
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

test("K1412-UI-005 カレンダーで閉じる：帯の担当者を鈴木にして次の月（12 月）へ移り EG-110 を押し × で閉じる。落ち着いた URL は open が無く、月は 12 月・担当者は鈴木のまま・一覧の口は増えない", async ({
  page,
}) => {
  const m = await setup(page);
  await openCal(page);
  // 担当者は上の検索条件の帯の選ぶ欄（v1.0.4 K-1447・KSelect）。口の欄は assignee_ids
  const who = page
    .getByRole("region", { name: "検索条件", exact: true })
    .getByRole("combobox", { name: "担当者", exact: true });
  await kPickMany(page, who, [/鈴木/]);
  await expect.poll(() => m.listCalls.some((q) => q.get("assignee_ids") === SUZUKI)).toBe(true);
  // 担当者を替えると月の問い合わせは読み込み中に戻り、読み終わるまで道具は押せない（K-1406・answer=d467f54b07d4）。項目が出てから押す
  await expect(cellItem(page, 5)).toBeVisible();
  await page.getByRole("button", { name: "次の月", exact: true }).click();
  await expect(month(page, "2026年 12月")).toBeVisible();
  const dec = month(page, "2026年 12月");
  await expect(dec.getByRole("link", { name: /EG-110/ })).toBeVisible();
  const lists = m.listCalls.length;
  await dec.getByRole("link", { name: /EG-110/ }).click();
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 10");
  await closeBtn(page).click();
  await expectClosed(page);
  await expectArrived(page, (u) => u.pathname === "/tickets" && !u.searchParams.has("open"));
  await expect(month(page, "2026年 12月")).toBeVisible();
  await expect(who).toContainText("鈴木");
  await expect.poll(() => m.listCalls.length).toBe(lists);
});

test("K1412-UI-006 カレンダーの項目に焦点を置いて Enter：① 右の窓（チケット 5）", async ({ page }) => {
  await setup(page);
  await openCal(page);
  await cellItem(page, 5).focus();
  await page.keyboard.press("Enter");
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 5");
  expect(queryOf(page).get("open")).toBe("EG-105");
});

test("K1412-UI-007 幅 375 のカレンダー：日の小窓（11/5）の EG-106 を押すと移らずに ① 右の窓（全幅）", async ({
  page,
}) => {
  await setup(page);
  await openCal(page, 375);
  await page.getByRole("button", { name: "11月5日（木）を開く", exact: true }).click();
  await page
    .getByRole("dialog", { name: "11/5（木）" })
    .getByRole("link", { name: /EG-106/ })
    .click();
  await expectArrived(page, (u) => u.pathname === "/tickets" && u.searchParams.get("open") === "EG-106");
  await expectPeek(page, "side");
  expect(Math.round((await rectOf(peek(page))).w)).toBe(375);
});

// ---- ガント ----

test("K1412-UI-008 ガントの目盛りを「週」にして棒（EG-105）を押す：① 右の窓（チケット 5）・URL に open=EG-105。Esc で閉じて落ち着いた後も「週」のまま・棒の位置は同じ・一覧の口は増えない", async ({
  page,
}) => {
  const m = await setup(page);
  await openGantt(page);
  const seg = page.getByRole("group", { name: "目盛り", includeHidden: true });
  await seg.getByRole("button", { name: "週", includeHidden: true }).click();
  await expect(seg.getByRole("button", { name: "週", includeHidden: true })).toHaveAttribute("aria-pressed", "true");
  const x0 = (await rectOf(bar(page, 5))).x;
  const lists = m.listCalls.length;
  await bar(page, 5).click();
  await expectArrived(page, new RegExp(`${esc(GANTT)}&open=EG-105$`));
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 5");
  await expect.poll(() => detailCalls(m, 5)).toBe(1);
  await page.keyboard.press("Escape");
  await expectClosed(page);
  await expectArrived(page, new RegExp(`${esc(GANTT)}$`));
  await expect(seg.getByRole("button", { name: "週" })).toHaveAttribute("aria-pressed", "true");
  expect(Math.round((await rectOf(bar(page, 5))).x)).toBe(Math.round(x0));
  await expect.poll(() => m.listCalls.length).toBe(lists);
});

test("K1412-UI-009 ガントの左の表の件名の行（EG-106）を押す・親の細い帯（EG-112）を押す：どちらも ① 右の窓（チケット 6・チケット 12）", async ({
  page,
}) => {
  await setup(page);
  await openGantt(page);
  await page.locator(".wx-grid .wx-row").filter({ hasText: "EG-106" }).first().click();
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 6");
  expect(queryOf(page).get("open")).toBe("EG-106");
  await page.keyboard.press("Escape");
  await expectClosed(page);
  await page.locator('.k-f7-gantt-bar[data-kind="parent"]').first().click();
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 12");
  expect(queryOf(page).get("open")).toBe("EG-112");
});

test("K1412-UI-010 ガントの棒をつかんで 64px 動かして離す：窓は開かず、前からの「期限を動かしますか」の小窓が開く（動かすと押すを取り違えない）", async ({
  page,
}) => {
  await setup(page);
  await openGantt(page);
  const b = await rectOf(bar(page, 5));
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.w / 2 + 32, b.y + b.h / 2, { steps: 5 });
  await page.mouse.move(b.x + b.w / 2 + 64, b.y + b.h / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole("dialog", { name: "期限を動かしますか", exact: true })).toBeVisible();
  await expect(peek(page)).toHaveCount(0);
  expect(queryOf(page).get("open")).toBeNull();
});

test("K1412-UI-011 ガントの棒に焦点を置いて Enter：① 右の窓（チケット 5）", async ({ page }) => {
  await setup(page);
  await openGantt(page);
  await bar(page, 5).focus();
  await page.keyboard.press("Enter");
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 5");
});

// ---- 幅・見た目 ----

test("K1412-UI-012 幅 375・768・1440 でカレンダーとガントに ?open=EG-105 を直に開く：① が出て横溢れ 0（ガントは 375 では案内だけで、窓は開く）", async ({
  page,
}) => {
  await setup(page);
  const bad: string[] = [];
  for (const w of [375, 768, 1440] as const)
    for (const path of [`${CAL}&open=EG-105`, `${GANTT}&open=EG-105`]) {
      await open(page, path, w);
      await expectPeek(page, "side");
      await expect(title(page)).toHaveText("チケット 5");
      const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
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
  ["more", '.k-peek-head [aria-label="ほかの操作"]', ["x", "y", "width", "height"]],
].map(([role, sel, props]) => ({
  name: String(role),
  role: String(role),
  canvas: String(sel),
  app: String(sel),
  props: props as string[],
}));

for (const [row, id, path] of [
  ["K1412-UI-013", "v104-peek-calendar", `${CAL}&open=EG-105`],
  ["K1412-UI-014", "v104-peek-gantt", `${GANTT}&open=EG-105`],
] as const)
  for (const w of MATCH_WIDTHS)
    test(`${row} ${id} とモックが同じ（窓・被せ・頭・幅 ${w}）`, async ({ browser }) => {
      const { bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await setup(page);
          await goTo(page, path);
          await expect(title(page)).toHaveText("チケット 5");
        },
        { base: "/dev/mock/v104-detail", pairs: PAIRS },
      );
      expect(bad, bad.join("\n")).toEqual([]);
    });

test("K1412-UI-015 ① を開いたまま背のカレンダーの別の項目（窓に隠れない左の列の EG-115）を押す：移らずに ① の中身がチケット 15 に替わる（URL は open=EG-115・積まない：戻る 1 回でカレンダー）", async ({
  page,
}) => {
  await setup(page);
  await openCal(page);
  await cellItem(page, 14).click();
  await expectPeek(page, "side");
  await expect(title(page)).toHaveText("チケット 14");
  // 前提：押す項目は窓の左にある（窓の下に隠れていない）
  expect((await rectOf(cellItem(page, 15))).right).toBeLessThan((await rectOf(peek(page))).x);
  await cellItem(page, 15).click();
  await expectArrived(page, new RegExp(`${esc(CAL)}&open=EG-115$`));
  await expect(title(page)).toHaveText("チケット 15");
  await expect(peek(page)).toHaveCount(1);
  await page.goBack();
  await expectArrived(page, new RegExp(`${esc(CAL)}$`));
  await expectClosed(page);
});
