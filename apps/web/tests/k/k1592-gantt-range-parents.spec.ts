// v1.0.7 K-1592「ガントを絞り込みの全件・開始から期限までの期間で出し、外れた親を薄く残す」の画面の試験（実 Chrome・実装より先に積む）。
//   下絵：.ticket-flow の外の下絵 gantt-range-parents（案 A：字を薄く＋点線の帯）。正のモック：/dev/mock/f7/f7-gantt-ctx（絞り込みの外の親）。
//   口は一覧の listTickets だけ：棒は view=all・帯の欄・fields=start_on・sort=due_on・limit=100（due_from は付けない）を next_cursor が無くなるまで・2,000 件で止める。
//   絞り込みの外の親は ids（uuid をコンマで）・fields=start_on で読む（帯の欄・言葉・scope_id は付けない）。期限なしは due=none（K-1582 のまま）。
//   網の手前で差し替える（f7-list-mock.ts の mockMine・k1582-gantt-nodate-btn.spec.ts と同じ形）。時計は 2026-11-02 月曜 10:00 日本時間に止める。固定の待ちは使わない。
//   日の目盛りの 1 日は 32、週の 1 週は 72（正本の gantt-cell-day・gantt-cell-week）。
//   テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { kPickMany } from "../_lib/kselect";
import { field, stageChip } from "./band-kit";
import { ME, SALES, STAGE_DONE, SUZUKI, idOf, item, mockMine, ok, queryOf } from "./f7-list-mock";
import { countWrites } from "./kit";
import { open } from "./list-mock";
import { expectPeek, peek } from "./peek-kit";
import { mockPriorities } from "./priorities-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const PATH = `/tickets?view=gantt&scope=${SALES}`;
const DAY = 32;
const WEEK = 72;
const CAP_NOTE = "多いため最初の 2,000 件だけ出しています。帯で絞ってください";
const TAKAMOTO = { id: ME, display_name: "高本" };
const SUZUKI_P = { id: SUZUKI, display_name: "鈴木" };

type Row = ReturnType<typeof item>;
const g = (
  i: number,
  title: string,
  start: string | null,
  due: string | null,
  o: { parent?: number; who?: typeof TAKAMOTO; done?: boolean } = {},
): Row =>
  item(i, {
    number: `EG-${i}`,
    title,
    start_on: start,
    due_on: due,
    parent_ticket_id: o.parent ? idOf(o.parent) : null,
    depth: o.parent ? 2 : 1,
    assignee: o.who ?? TAKAMOTO,
    ...(o.done ? { stage: { id: STAGE_DONE, name: "完了", key: "done" } } : {}),
  });
// 新料金プランの公開（高本）→ 請求書の様式（高本）→ 請求書の項目を決める（鈴木）。料金表の文言（鈴木）は新料金プランの直の子
const ALL: Row[] = [
  g(206, "旧料金の締め", "2026-08-17", "2026-08-20", { done: true }),
  g(203, "請求書の項目を決める", "2026-11-05", "2026-11-12", { parent: 202, who: SUZUKI_P }),
  g(205, "問い合わせ窓口の案内", "2026-11-04", "2026-11-10"),
  g(204, "料金表の文言", "2026-11-09", "2026-11-20", { parent: 201, who: SUZUKI_P }),
  g(202, "請求書の様式", "2026-11-02", "2026-12-18", { parent: 201 }),
  g(201, "新料金プランの公開", "2026-10-19", "2027-01-29"),
];

interface G {
  bars: URLSearchParams[];
  ids: URLSearchParams[];
  none: URLSearchParams[];
  /** 棒の口の答え（問い合わせから） */
  rows: (q: URLSearchParams) => Row[];
  /** 何回目でも next_cursor を返す（上限を見る） */
  endless: boolean;
}
async function setup(page: Page, o: Partial<Pick<G, "rows" | "endless">> = {}) {
  const g0: G = {
    bars: [],
    ids: [],
    none: [],
    rows:
      o.rows ??
      ((q) => {
        let out = ALL;
        if (q.get("assignee_ids") === SUZUKI) out = out.filter((r) => r.assignee.id === SUZUKI);
        if (q.get("done") === "false") out = out.filter((r) => r.stage.key !== "done");
        return out;
      }),
    endless: o.endless ?? false,
  };
  await mockMine(page, {
    reply: (q) => {
      if (q.get("due") === "none") {
        g0.none.push(q);
        return ok([], { next_cursor: null });
      }
      if (q.get("ids") !== null) {
        g0.ids.push(q);
        const want = new Set((q.get("ids") ?? "").split(","));
        return ok(
          ALL.filter((r) => want.has(r.id)),
          { next_cursor: null },
        );
      }
      g0.bars.push(q);
      if (g0.endless) {
        const n = g0.bars.length;
        const page100 = Array.from({ length: 100 }, (_, k) =>
          g(3000 + n * 100 + k, `たくさん ${n}-${k}`, "2026-11-03", "2026-11-06"),
        );
        return ok(page100, { next_cursor: `c-${n}` });
      }
      return ok(g0.rows(q), { next_cursor: null });
    },
  });
  await mockPriorities(page);
  await page.clock.setFixedTime(new Date(NOW));
  return g0;
}

const tools = (p: Page) => p.getByRole("group", { name: "ガントの道具", exact: true });
const bar = (p: Page, number: string): Locator => p.locator(".wx-bar").filter({ hasText: number });
const ctxBar = (p: Page, number: string): Locator =>
  p.locator(".wx-bar").filter({ has: p.locator(`.k-f7-gantt-bar[data-ctx][title*="${number}"]`) });
const gridRow = (p: Page, text: string): Locator => p.locator(".wx-grid .wx-row").filter({ hasText: text }).first();
const chips = (p: Page) => p.locator(".wx-grid").getByText("絞り込みの外", { exact: true });
const legend = (p: Page) => p.getByRole("list", { name: "状態の色", exact: true });
const lastOf = (xs: URLSearchParams[]) => queryOf(xs[xs.length - 1] ?? new URLSearchParams());

/** 本体の横に送る箱（svar の .wx-chart のうち横に溢れている物）の位置と幅 */
const chartScroll = (p: Page) =>
  p.evaluate(() => {
    const els = [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-body .wx-chart")];
    const el = els.find((e) => e.scrollWidth > e.clientWidth) ?? els[els.length - 1];
    return el ? { left: el.scrollLeft, width: el.scrollWidth, client: el.clientWidth } : null;
  });
/** 本体を横に送る（-1 は右の端まで） */
const scrollChart = (p: Page, left: number) =>
  p.evaluate((x) => {
    const els = [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-body .wx-chart")];
    const el = els.find((e) => e.scrollWidth > e.clientWidth) ?? els[els.length - 1];
    if (el) el.scrollLeft = x < 0 ? el.scrollWidth : x;
  }, left);

async function openGantt(page: Page, g0: G, path = PATH) {
  await open(page, path, 1440);
  await expect.poll(() => g0.bars.length).toBeGreaterThan(0);
  await expect(tools(page).getByRole("button", { name: "今日", exact: true })).toBeEnabled();
}

test("K1592-UI-001 帯で絞っていない：棒の口は view=all・due_from なし・担当者の欄なし（fields=start_on・sort=due_on・limit=100）。全員分の棒（高本の EG-205・鈴木の EG-203）が出る。親は答えに在るので ids の口は 0 回・「絞り込みの外」の札も上限の一言も無い", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  await expect(bar(page, "EG-205")).toBeVisible();
  await expect(bar(page, "EG-203")).toBeVisible();
  const q = queryOf(g0.bars[0]!);
  expect(q).toMatchObject({ view: "all", scope_id: SALES, fields: "start_on", sort: "due_on", limit: "100" });
  for (const k of ["due_from", "due_to", "assignee_id", "assignee_ids", "ids"]) expect(q[k], k).toBeUndefined();
  expect(g0.ids).toHaveLength(0);
  await expect(chips(page)).toHaveCount(0);
  await expect(page.locator(".k-f7-gantt-bar[data-ctx]")).toHaveCount(0);
  await expect(page.getByText(CAP_NOTE)).toHaveCount(0);
});

test("K1592-UI-002 帯で担当者［鈴木］を選ぶ：棒の口に assignee_ids＝鈴木（due_from なし）が付いて読み直し、答えの EG-203・EG-204 だけが棒（高本の EG-205 は出ない）。外れた親は ids の口 1 回（EG-202・EG-201・帯の欄なし）で読む", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  await expect(bar(page, "EG-205")).toBeVisible();
  await kPickMany(page, field(page, "担当者"), [/鈴木/]);
  await expect.poll(() => lastOf(g0.bars)["assignee_ids"]).toBe(SUZUKI);
  expect(lastOf(g0.bars)["due_from"]).toBeUndefined();
  await expect(bar(page, "EG-203")).toBeVisible();
  await expect(bar(page, "EG-204")).toBeVisible();
  await expect(bar(page, "EG-205")).toHaveCount(0);
  await expect.poll(() => g0.ids.length).toBe(1);
  const iq = queryOf(g0.ids[0]!);
  expect(new Set(iq["ids"]!.split(","))).toEqual(new Set([idOf(202), idOf(201)]));
  expect(iq).toMatchObject({ view: "all", fields: "start_on" });
  for (const k of ["assignee_ids", "scope_id", "q", "done", "sort"]) expect(iq[k], k).toBeUndefined();
});

test("K1592-UI-003 絞り込みの外の親：鈴木の答えが EG-203 だけなら、ids の口を 2 回（EG-202 → その親 EG-201）読み、子の上に 新料金プランの公開 → 請求書の様式 → EG-203 の段で出す（字下げも 1 段ずつ深い）。2 つの親は「絞り込みの外」の札・点線の棒（data-ctx）・指を置くと「絞り込みの外の親：EG-201 新料金プランの公開」と動かせない旨。凡例に「絞り込みの外の親」と「1 件（ほかに絞り込みの外の親 2 件）・2026/11/5〜2026/11/12」。薄い親は期間を広げない（はみ出た側を切る）", async ({
  page,
}) => {
  const g0 = await setup(page, {
    rows: (q) => (q.get("assignee_ids") === SUZUKI ? ALL.filter((r) => r.number === "EG-203") : ALL),
  });
  await openGantt(page, g0, `${PATH}&assignee_ids=${SUZUKI}`);
  await expect(bar(page, "EG-203")).toBeVisible();
  await expect.poll(() => g0.ids.length).toBe(2);
  expect(queryOf(g0.ids[0]!)["ids"]).toBe(idOf(202));
  expect(queryOf(g0.ids[1]!)["ids"]).toBe(idOf(201));
  const top = gridRow(page, "新料金プランの公開");
  const mid = gridRow(page, "請求書の様式");
  const leaf = gridRow(page, "EG-203");
  const [a, b, c] = [await top.boundingBox(), await mid.boundingBox(), await leaf.boundingBox()];
  expect(a!.y).toBeLessThan(b!.y);
  expect(b!.y).toBeLessThan(c!.y);
  const textX = async (l: Locator) => (await l.locator(".wx-text").first().boundingBox())!.x;
  expect(await textX(top)).toBeLessThan(await textX(mid));
  expect(await textX(mid)).toBeLessThan(await textX(leaf));
  await expect(chips(page)).toHaveCount(2);
  await expect(top).toContainText("絞り込みの外");
  await expect(leaf).not.toContainText("絞り込みの外");
  await expect(page.locator(".k-f7-gantt-bar[data-ctx]")).toHaveCount(2);
  const tip = await page.locator('.k-f7-gantt-bar[data-ctx][title*="EG-201"]').getAttribute("title");
  expect(tip).toContain("絞り込みの外の親：EG-201 新料金プランの公開");
  expect(tip).toContain("押すと開きます。ここでは期間を動かせません");
  await expect(legend(page)).toContainText("絞り込みの外の親");
  await expect(legend(page)).toContainText("1 件（ほかに絞り込みの外の親 2 件）・2026/11/5〜2026/11/12");
  // 期間は EG-203 と今日から（10/26〜11/22）。新料金プラン（10/19〜1/29）は両端、請求書の様式（11/2〜12/18）は右の端で切る
  await expect(page.locator('.k-f7-gantt-bar[data-ctx][title*="EG-201"]')).toHaveAttribute("data-clip", "both");
  await expect(page.locator('.k-f7-gantt-bar[data-ctx][title*="EG-202"]')).toHaveAttribute("data-clip", "end");
  await expect(page.locator(".k-f7-gantt-body").getByText("2026年12月")).toHaveCount(0);
});

test("K1592-UI-004 絞り込みの外の親の棒は動かせない：つかんで 64 動かして離しても「期限を動かしますか」は出ず、棒の位置も同じ・書く口は 0 回。押すと ① 右の窓で開く（URL に open=EG-202）", async ({
  page,
}) => {
  const g0 = await setup(page, {
    rows: (q) => (q.get("assignee_ids") === SUZUKI ? ALL.filter((r) => r.number === "EG-203") : ALL),
  });
  const writes = countWrites(page);
  await openGantt(page, g0, `${PATH}&assignee_ids=${SUZUKI}`);
  const b = ctxBar(page, "EG-202");
  await expect(b).toBeVisible();
  const box = (await b.boundingBox())!;
  const [x, y] = [box.x + Math.min(box.width / 2, 120), box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 2 * DAY, y, { steps: 5 });
  await page.mouse.move(x + 4 * DAY, y, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole("dialog", { name: "期限を動かしますか", exact: true })).toHaveCount(0);
  expect(Math.round((await b.boundingBox())!.x)).toBe(Math.round(box.x));
  await expect(peek(page)).toHaveCount(0);
  expect(
    await page.locator('.k-f7-gantt-bar[data-ctx][title*="EG-202"]').evaluate((el) => getComputedStyle(el).cursor),
  ).toBe("pointer");
  await b.click({ position: { x: Math.min(box.width / 2, 120), y: box.height / 2 } });
  await expectPeek(page, "side");
  await expect.poll(() => new URL(page.url()).searchParams.get("open")).toBe("EG-202");
  expect(writes.n).toBe(0);
});

test("K1592-UI-005 完了も出す：完了の EG-206（8/17〜8/20）は薄い棒（data-done）で、期間に入る（左の端まで送ると 2026年8月）。帯の［完了以外］で done=false を付けて読み直すと EG-206 は消え、期間も 8 月を含まない", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  await scrollChart(page, 0);
  await expect(page.locator(".k-f7-gantt-body").getByText("2026年8月").first()).toBeVisible();
  await expect(bar(page, "EG-206").locator(".k-f7-gantt-bar")).toHaveAttribute("data-done", "true");
  await stageChip(page, "完了以外").click();
  await expect.poll(() => lastOf(g0.bars)["done"]).toBe("false");
  await expect(bar(page, "EG-206")).toHaveCount(0);
  await scrollChart(page, 0);
  await expect(page.locator(".k-f7-gantt-body").getByText("2026年8月")).toHaveCount(0);
});

test("K1592-UI-006 期間は一番早い開始（8/17）〜一番遅い期限（1/29）に余白：本体は横に送れ（中の幅が見える幅より広い）、開いたときは今日を左から 7 日の所（左の端 10/26＝期間の最初 8/10 から 77 日）。右の端まで送ると 2027年2月。「今日」で最初の位置に戻り、目盛りを替えても「今日」でも口は読み直さない", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  await expect(bar(page, "EG-205")).toBeVisible();
  const s0 = (await chartScroll(page))!;
  expect(s0.width).toBeGreaterThan(s0.client);
  expect(Math.abs(s0.left - 77 * DAY)).toBeLessThanOrEqual(2);
  const chart = (await page.locator(".k-f7-gantt-body .wx-chart").last().boundingBox())!;
  const today = (await page.locator(".k-f7-gantt-today").first().boundingBox())!;
  expect(Math.abs(today.x - chart.x - 7 * DAY)).toBeLessThanOrEqual(4);
  await scrollChart(page, -1);
  await expect(page.locator(".k-f7-gantt-body").getByText("2027年2月").first()).toBeVisible();
  const reads = g0.bars.length;
  const none = g0.none.length;
  await tools(page).getByRole("button", { name: "今日", exact: true }).click();
  await expect.poll(async () => Math.abs((await chartScroll(page))!.left - 77 * DAY)).toBeLessThanOrEqual(2);
  const seg = tools(page).getByRole("group", { name: "目盛り", exact: true });
  await seg.getByRole("button", { name: "月", exact: true }).click();
  await expect(seg.getByRole("button", { name: "月", exact: true })).toHaveAttribute("aria-pressed", "true");
  await seg.getByRole("button", { name: "日", exact: true }).click();
  await tools(page).getByRole("button", { name: "今日", exact: true }).click();
  expect(g0.bars.length).toBe(reads);
  expect(g0.none.length).toBe(none);
});

test("K1592-UI-007 道具に「前へ」「次へ」は無い（‹ › の字のボタンも無い）。今日・日週月・まとめ方は在る", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  for (const name of ["前へ", "次へ", "‹", "›"])
    await expect(tools(page).getByRole("button", { name }), name).toHaveCount(0);
  await expect(tools(page).getByRole("button", { name: "今日", exact: true })).toBeVisible();
  await expect(tools(page).getByRole("group", { name: "目盛り", exact: true }).getByRole("button")).toHaveCount(3);
  await expect(tools(page).getByRole("combobox", { name: "まとめ方", exact: true })).toBeVisible();
});

test("K1592-UI-008 読む上限：棒の口が何回でも next_cursor を返すとき、20 回（2,000 件）で止め、凡例の上に「多いため最初の 2,000 件だけ出しています。帯で絞ってください」（role=status）", async ({
  page,
}) => {
  const g0 = await setup(page, { endless: true });
  await open(page, PATH, 1440);
  await expect(page.getByRole("status").filter({ hasText: CAP_NOTE })).toBeVisible();
  expect(g0.bars.length).toBe(20);
  expect(queryOf(g0.bars[19]!)["cursor"]).toBe("c-19");
  await expect(legend(page)).toContainText("2000 件");
  expect(g0.bars.length).toBe(20);
});

test("K1592-UI-009 目盛りを替えたら、左の端に見えていた日を保つ：日の目盛りで左の端を 12/7（期間の最初 8/10 から 119 日）にして［週］を押すと、週の目盛りでも左の端は 12/7 の週（17 週 × 72）", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  await expect(bar(page, "EG-205")).toBeVisible();
  await scrollChart(page, 119 * DAY);
  await expect.poll(async () => (await chartScroll(page))!.left).toBe(119 * DAY);
  await tools(page)
    .getByRole("group", { name: "目盛り", exact: true })
    .getByRole("button", { name: "週", exact: true })
    .click();
  await expect.poll(async () => Math.abs((await chartScroll(page))!.left - 17 * WEEK)).toBeLessThanOrEqual(WEEK / 2);
});

test("K1592-MK-001 モック /dev/mock/f7/f7-gantt-ctx：絞り込みの外の親の行に「絞り込みの外」の札・点線の棒（data-ctx）・凡例に「絞り込みの外の親」と件数の字・道具に「前へ」「次へ」は無い", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dev/mock/f7/f7-gantt-ctx");
  await expect(chips(page).first()).toBeVisible();
  await expect(page.locator(".k-f7-gantt-bar[data-ctx]").first()).toBeAttached();
  await expect(legend(page)).toContainText("絞り込みの外の親");
  await expect(legend(page)).toContainText("ほかに絞り込みの外の親");
  for (const name of ["前へ", "次へ"]) await expect(tools(page).getByRole("button", { name }), name).toHaveCount(0);
});
