// K-1400「打つ欄の待ちを 1 つの数（LIVE_QUERY_WAIT_MS＝300）にそろえ、チケットの一覧の言葉の欄を部品 useLiveQuery に寄せる」の画面の試験（実 Chrome）。
//   正の絵：/dev/mock/v104-loading/v104-list-live。口は list-mock.ts が網の手前で差し替える。行 ID は 11_tickets/K-1400.md の表と 1 対 1。
//   時計は一覧が出た後に止め、時間は runFor だけで進める。「呼ばない」「1 回だけ」は、時計を止めたまま実時間で SETTLE_MS 待ってから
//   比べる（時計は止まっているので待ちの setTimeout は進まず、もう始まった描きと要求だけが届く。待つ前の poll の最初の読みで通さない）。
//   「呼ばない」は 1 回で空を見て、「1 回だけ」は送った q の並び全部を poll で見る（K-1379：記録の中身は poll で読む）。
//   「薄くしない」は opacity が子に受け継がれないので、要素だけの opacity でなく「自分と祖先のどれにも [data-stale] が無い」で見る
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { gate, item, items, mockList, ok, open, rowsOf, type ListMock } from "./list-mock";
import { mockMine } from "./f7-list-mock";

const box = (page: Page) => page.getByRole("searchbox", { name: "題名か番号で絞る" });
/** 答えの表の箱（ListTable の .k-list-scroll）。待つ間の印はここだけに付け、表の上の道具・札は薄くしない */
const scroll = (page: Page) => page.locator(".k-list-panel .k-list-scroll");
const opacity = (loc: Locator) => loc.evaluate((el) => Number(getComputedStyle(el).opacity));
/** 自分と祖先のどれにも [data-stale] が無い（親に印を付けると子も薄く見えるので、祖先まで見る） */
const notStaleUp = (loc: Locator) => loc.evaluate((el) => el.closest("[data-stale]") === null);
/** 実時間で待つ長さ（時計は止めたまま。もう始まった描き・要求が網に届くのを待つ） */
const SETTLE_MS = 300;
const settle = (page: Page) => page.waitForTimeout(SETTLE_MS);
/** 操作の前の数 b より後に送った q の並び（q なしは ""） */
const qsAfter = (m: ListMock, b: number) => m.listCalls.slice(b).map((q) => q.get("q") ?? "");

/** 待つ間：前の 3 行を出したまま、表の箱に aria-busy="true" と data-stale="" で薄い。印は表の箱だけで、祖先（.k-list-panel・.k-list-main など）には無い */
async function expectWaiting(page: Page): Promise<void> {
  await expect(scroll(page)).toHaveAttribute("aria-busy", "true");
  await expect(scroll(page)).toHaveAttribute("data-stale", "");
  await expect(rowsOf(page)).toHaveCount(3);
  expect(await opacity(scroll(page)), "待つ間は薄い").toBeLessThan(1);
  expect(
    await scroll(page).evaluate((el) => el.parentElement?.closest("[data-stale]") == null),
    "印は表の箱だけ・祖先には無い",
  ).toBe(true);
}
/** 答えが来た後：印は属性ごと消え（"false" の字でも残さない）、不透明度は 1 */
async function expectSettled(page: Page): Promise<void> {
  await expect(scroll(page)).not.toHaveAttribute("aria-busy");
  await expect(scroll(page)).not.toHaveAttribute("data-stale");
  await expect.poll(() => opacity(scroll(page))).toBe(1);
}

async function start(page: Page): Promise<void> {
  await page.clock.install();
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
}

test("K1400-UI-001 言葉の欄：299 ミリ秒では一覧の口を呼ばず、300 ミリ秒で 1 回（q＝打った字）", async ({ page }) => {
  const m = await mockList(page, { list: (q) => ok(q.get("q") ? [item(2)] : items(3), { next_cursor: null }) });
  await start(page);
  const before = m.listCalls.length;
  await box(page).pressSequentially("EG-102", { delay: 0 });
  await page.clock.runFor(299);
  await settle(page);
  expect(m.listCalls.slice(before), "300 ミリ秒の前には呼ばない").toEqual([]);
  await page.clock.runFor(1);
  await expect.poll(() => m.listCalls.length).toBeGreaterThan(before);
  await settle(page);
  await expect.poll(() => qsAfter(m, before), { message: "300 ミリ秒で 1 回だけ" }).toEqual(["EG-102"]);
  await expect(rowsOf(page)).toHaveCount(1);
});

test("K1400-UI-002 言葉の欄：日本語の変換中は呼ばない。確定してから 300 ミリ秒で 1 回", async ({ page }) => {
  const m = await mockList(page, { list: () => ok(items(3), { next_cursor: null }) });
  await start(page);
  const before = m.listCalls.length;
  await box(page).focus();
  await box(page).evaluate((el) => el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
  await box(page).pressSequentially("せいきゅう", { delay: 0 });
  await page.clock.runFor(1_000);
  await settle(page);
  expect(m.listCalls.slice(before), "変換中は呼ばない").toEqual([]);
  await box(page).fill("請求");
  await box(page).evaluate((el) =>
    el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "請求" })),
  );
  await page.clock.runFor(300);
  await expect.poll(() => m.listCalls.length).toBeGreaterThan(before);
  await settle(page);
  await expect
    .poll(() => qsAfter(m, before), { message: "確定した字で 1 回だけ（変換中の字では呼ばない）" })
    .toEqual(["請求"]);
});

test("K1400-UI-003 言葉の欄：Enter は待ちを飛ばしてすぐ 1 回。空にしたら待たずに q なしで 1 回", async ({ page }) => {
  const m = await mockList(page, { list: (q) => ok(q.get("q") ? [item(2)] : items(3), { next_cursor: null }) });
  await start(page);
  const before = m.listCalls.length;
  await box(page).pressSequentially("請求", { delay: 0 });
  await box(page).press("Enter");
  await expect.poll(() => m.listCalls.length).toBeGreaterThan(before);
  await settle(page);
  await expect.poll(() => qsAfter(m, before), { message: "Enter で時計を進めずに 1 回だけ" }).toEqual(["請求"]);
  await box(page).fill("");
  await expect.poll(() => m.listCalls.length).toBeGreaterThan(before + 1);
  await settle(page);
  await expect
    .poll(() => qsAfter(m, before), { message: "空にしたら待たずに q なしで 1 回だけ" })
    .toEqual(["請求", ""]);
  await expect(rowsOf(page)).toHaveCount(3);
});

test("K1400-UI-004 新しい字の答えを待つ間：前の 3 行は出したまま・表の箱（.k-list-scroll）は aria-busy=true と data-stale で薄い・表の上の道具は薄くしない。答えが来たら 1 行で印は属性ごと消え、不透明度は 1", async ({
  page,
}) => {
  const g = gate();
  await mockList(page, {
    list: async (q) => {
      if (q.get("q")) await g.wait;
      return ok(q.get("q") ? [item(2)] : items(3), { next_cursor: null });
    },
  });
  await start(page);
  await box(page).pressSequentially("請求", { delay: 0 });
  await page.clock.runFor(300);
  await expectWaiting(page);
  const tools = page.getByRole("group", { name: "一覧の道具", exact: true });
  expect(await opacity(tools), "表の上の道具は薄くしない").toBe(1);
  expect(await notStaleUp(tools), "表の上の道具とその祖先に印が無い").toBe(true);
  g.open();
  await expect(rowsOf(page)).toHaveCount(1);
  await expectSettled(page);
});

test("K1400-UI-005 前後の空白は落として渡し、欄は 100 字まで（101 字目からは入らない）", async ({ page }) => {
  const m = await mockList(page, { list: () => ok(items(3), { next_cursor: null }) });
  await start(page);
  await box(page).fill(` 請求 `);
  await page.clock.runFor(300);
  await expect.poll(() => m.listCalls.at(-1)?.get("q") ?? "").toBe("請求");
  await box(page).fill("あ".repeat(120));
  await expect(box(page)).toHaveValue("あ".repeat(100));
});

test("K1400-UI-006 状態の札（作業中）を押して答えを待つ間も、表の箱に同じ印（前の 3 行・aria-busy・data-stale・薄い）。札の箱は薄くしない。答えで 1 行・印は消える", async ({
  page,
}) => {
  const g = gate();
  await mockMine(page, {
    rows: async (q) => {
      if (q.get("stage_id")) await g.wait;
      return q.get("stage_id") ? [item(2)] : items(3);
    },
  });
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  const search = page.getByRole("region", { name: "検索条件", exact: true });
  await search
    .getByRole("group", { name: "状態", exact: true })
    .getByRole("button", { name: "作業中", exact: true })
    .click();
  await expectWaiting(page);
  expect(await opacity(search), "押した札の箱は薄くしない").toBe(1);
  expect(await notStaleUp(search), "検索条件の箱とその祖先に印が無い").toBe(true);
  g.open();
  await expect(rowsOf(page)).toHaveCount(1);
  await expectSettled(page);
});

test("K1400-UI-007 自分に関わるもの（view=mine）で数の札「期限切れ」を押して答えを待つ間も、表の箱に同じ印。絞りの札の箱は薄くしない。答えで 1 行・印は消える", async ({
  page,
}) => {
  const g = gate();
  await mockMine(page, {
    rows: async (q) => {
      if (q.get("overdue") === "true") await g.wait;
      return q.get("overdue") === "true" ? [item(1, { due_on: "2026-01-05", overdue: true })] : items(3);
    },
  });
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  await page
    .getByRole("group", { name: "数の札", exact: true })
    .getByRole("button", { name: /^期限切れ\s*\d*$/ })
    .click();
  await expectWaiting(page);
  const chips = page.getByRole("group", { name: "絞りの札", exact: true });
  expect(await opacity(chips), "絞りの札の箱は薄くしない").toBe(1);
  expect(await notStaleUp(chips), "絞りの札の箱とその祖先に印が無い").toBe(true);
  g.open();
  await expect(rowsOf(page)).toHaveCount(1);
  await expectSettled(page);
});
