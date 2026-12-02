// K-1400「打つ欄の待ちを 1 つの数（LIVE_QUERY_WAIT_MS＝300）にそろえ、チケットの一覧の言葉の欄を部品 useLiveQuery に寄せる」の画面の試験（実 Chrome）。
//   正の絵：/dev/mock/v104-loading/v104-list-live。口は list-mock.ts が網の手前で差し替える。行 ID は 11_tickets/K-1400.md の表と 1 対 1。
//   時計は一覧が出た後に止め、時間は runFor だけで進める。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { gate, item, items, mockList, ok, open, rowsOf, type ListMock } from "./list-mock";

const box = (page: Page) => page.getByRole("textbox", { name: "題名か番号で絞る" });
const panel = (page: Page) => page.locator(".k-list-panel");
const qOf = (m: ListMock) => m.listCalls.at(-1)?.get("q") ?? "";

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
  await expect.poll(() => m.listCalls.length, { message: "300 ミリ秒の前には呼ばない" }).toBe(before);
  await page.clock.runFor(1);
  await expect.poll(() => m.listCalls.length).toBe(before + 1);
  await expect.poll(() => qOf(m)).toBe("EG-102");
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
  await expect.poll(() => m.listCalls.length, { message: "変換中は呼ばない" }).toBe(before);
  await box(page).fill("請求");
  await box(page).evaluate((el) =>
    el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "請求" })),
  );
  await page.clock.runFor(300);
  await expect.poll(() => m.listCalls.length).toBe(before + 1);
  await expect.poll(() => qOf(m)).toBe("請求");
});

test("K1400-UI-003 言葉の欄：Enter は待ちを飛ばしてすぐ 1 回。空にしたら待たずに q なしで 1 回", async ({ page }) => {
  const m = await mockList(page, { list: (q) => ok(q.get("q") ? [item(2)] : items(3), { next_cursor: null }) });
  await start(page);
  const before = m.listCalls.length;
  await box(page).pressSequentially("請求", { delay: 0 });
  await box(page).press("Enter");
  await expect.poll(() => m.listCalls.length).toBe(before + 1);
  await expect.poll(() => qOf(m)).toBe("請求");
  await box(page).fill("");
  await expect.poll(() => m.listCalls.length).toBe(before + 2);
  await expect.poll(() => qOf(m)).toBe("");
  await expect(rowsOf(page)).toHaveCount(3);
});

test("K1400-UI-004 新しい字の答えを待つ間：前の 3 行は出したまま・一覧の箱（.k-list-panel）は aria-busy=true と data-stale で薄い。答えが来たら 1 行で印は消える", async ({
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
  await expect(panel(page)).toHaveAttribute("aria-busy", "true");
  await expect(panel(page)).toHaveAttribute("data-stale", "");
  await expect(rowsOf(page)).toHaveCount(3);
  const op = await panel(page).evaluate((el) => Number(getComputedStyle(el).opacity));
  expect(op, "待つ間は薄い").toBeLessThan(1);
  g.open();
  await expect(rowsOf(page)).toHaveCount(1);
  await expect(panel(page)).not.toHaveAttribute("aria-busy", "true");
  await expect(panel(page)).not.toHaveAttribute("data-stale", "");
});

test("K1400-UI-005 前後の空白は落として渡し、欄は 100 字まで（101 字目からは入らない）", async ({ page }) => {
  const m = await mockList(page, { list: () => ok(items(3), { next_cursor: null }) });
  await start(page);
  await box(page).fill(` 請求 `);
  await page.clock.runFor(300);
  await expect.poll(() => qOf(m)).toBe("請求");
  await box(page).fill("あ".repeat(120));
  await expect(box(page)).toHaveValue("あ".repeat(100));
});
