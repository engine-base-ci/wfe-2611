// v1.0.4 K-1447（R8・D-128.195）「カレンダーの上に、一覧と同じ検索条件の帯（FilterBand）を置く。頭の担当者の選びを外し、並べる日付を共通の選ぶ欄にする。
//   帯の条件を月の読みと期限が決まっていないものの読みの両方に付ける」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/v104-controls/calendar-filter（写し .ticket-flow/out/v1.0.4/controls/shots/calendar-filter*）。
//   口は一覧の listTickets だけ（月：due_from・due_to・sort=due_on・days_from〈K-1679〉／期限なし：due=none・done=false・limit=50）。帯の欄は K-1446 の URL の欄（stage_id・done・kind_ids・
//   assignee_ids・priority・delegated）と言葉（q）。網の手前で差し替える（f7-list-mock.ts の mockMine・priorities-mock.ts）。時計は 2026-11-02 月曜 10:00 日本時間に止める。
//   固定の待ちは使わない。テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { kList, kOptions, kPickMany } from "../_lib/kselect";
import { BAND_PAIRS, band, field, mineBtn, stageChip, wordBox } from "./band-kit";
import { KIND_QA, ME, SALES, STAGE_DOING, SUZUKI, TASK, item, mockMine, ok, queryOf } from "./f7-list-mock";
import { WIDTHS, open } from "./list-mock";
import { mockPriorities } from "./priorities-mock";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const PATH = `/tickets?view=calendar&scope=${SALES}`;
const listOf = (v: string | undefined) => new Set((v ?? "").split(",").filter(Boolean));
const grid = (p: Page) => p.getByRole("table", { name: /^\d{4}年 \d{1,2}月$/ });
const tools = (p: Page) => p.getByRole("group", { name: "カレンダーの道具", exact: true });
const tray = (p: Page) => p.getByRole("complementary", { name: "期限が決まっていないもの", exact: true });

interface Cal {
  month: URLSearchParams[];
  none: URLSearchParams[];
  monthRows: (q: URLSearchParams) => Record<string, unknown>[];
  noneRows: (q: URLSearchParams) => Record<string, unknown>[];
  monthFail: number | null;
}
const t = (i: number, due: string | null) => item(i, { number: `EG-${i}`, title: `チケット ${i}`, due_on: due });

async function setup(page: Page, o: Partial<Pick<Cal, "monthRows" | "noneRows">> = {}) {
  const c: Cal = {
    month: [],
    none: [],
    monthRows: o.monthRows ?? (() => [t(101, "2026-11-02"), t(105, "2026-11-05")]),
    noneRows: o.noneRows ?? (() => [t(131, null)]),
    monthFail: null,
  };
  const m = await mockMine(page, {
    reply: (q) => {
      if (q.get("due") === "none") {
        c.none.push(q);
        return ok(c.noneRows(q), { next_cursor: null });
      }
      c.month.push(q);
      if (c.monthFail !== null) return { status: c.monthFail, body: { error: "error", code: "INTERNAL" } };
      return ok(c.monthRows(q), { next_cursor: null });
    },
  });
  const p = await mockPriorities(page);
  await page.clock.setFixedTime(new Date(NOW));
  return { c, m, p };
}
const lastOf = (xs: URLSearchParams[]) => queryOf(xs[xs.length - 1] ?? new URLSearchParams());
async function openCal(page: Page, path = PATH, width = 1440) {
  await open(page, path, width);
  await expect(grid(page)).toBeVisible();
}

for (const w of MATCH_WIDTHS) {
  test(`K1447-UI-001 calendar-filter 幅 ${w}：カレンダーの上の帯（状態の札・項目名・選ぶ欄・自分だけ・言葉の欄）がモックと同じ（matchMock の bad が 0）`, async ({
    browser,
  }) => {
    const { bad } = await matchMock(
      browser,
      "calendar-filter",
      w,
      async (page) => {
        await setup(page);
        await openCal(page, PATH, w);
        await stageChip(page, "完了以外").click();
        await mineBtn(page).click();
        await expect(mineBtn(page)).toHaveAttribute("aria-pressed", "true");
      },
      { pairs: BAND_PAIRS, base: "/dev/mock/v104-controls", blur: true },
    );
    expect(bad, bad.join("\n")).toEqual([]);
  });
}

test("K1447-UI-002 頭の道具：担当者の選びは無い（担当者は帯で選ぶ）。並べる日付は共通の選ぶ欄で、期限（選んだ形）と 開始日〜期限（押せない項目）", async ({
  page,
}) => {
  await setup(page);
  await openCal(page);
  await expect(band(page)).toBeVisible();
  await expect(tools(page).getByRole("combobox", { name: "担当者" })).toHaveCount(0);
  await expect(tools(page).locator("select")).toHaveCount(0);
  const basis = tools(page).getByRole("combobox", { name: "並べる日付", exact: true });
  await expect(basis).toContainText("期限");
  expect(await kOptions(page, basis)).toEqual(["期限", "開始日〜期限"]);
  await basis.click();
  await expect(kList(page).getByRole("option", { name: "開始日〜期限" })).toHaveAttribute("aria-disabled", "true");
  await expect(kList(page).getByRole("option", { name: "期限", exact: true })).toHaveAttribute("aria-selected", "true");
});

test("K1447-UI-003 帯で絞ると、月の読みと期限が決まっていないものの読みの両方に同じ欄が付く：作業中 → 両方に stage_id（期限なしは due=none・done=false も）。完了以外・種別 2 つ・担当者 鈴木・優先度 高・任せている → done=false・kind_ids・assignee_ids・priority・delegated（期限なしは due=none・done=false のまま）", async ({
  page,
}) => {
  const { c } = await setup(page);
  await openCal(page);
  // 状態の札［作業中］：月と期限なしの両方に stage_id（期限なしは due=none・done=false も付く）
  await stageChip(page, "作業中").click();
  await expect.poll(() => lastOf(c.month)["stage_id"]).toBe(STAGE_DOING);
  await expect.poll(() => lastOf(c.none)).toMatchObject({ stage_id: STAGE_DOING, due: "none", done: "false" });
  await stageChip(page, "完了以外").click();
  await kPickMany(page, field(page, "種別"), ["タスク", "QA"]);
  await kPickMany(page, field(page, "担当者"), [/鈴木/]);
  await kPickMany(page, field(page, "優先度"), ["高"]);
  await kPickMany(page, field(page, "AI に任せている"), ["任せている"]);
  const want = { done: "false", assignee_ids: SUZUKI, priority: "high", delegated: "true" };
  await expect.poll(() => lastOf(c.month)).toMatchObject({ ...want, scope_id: SALES, sort: "due_on" });
  await expect.poll(() => listOf(lastOf(c.month)["kind_ids"])).toEqual(new Set([TASK, KIND_QA]));
  await expect.poll(() => lastOf(c.none)).toMatchObject({ ...want, scope_id: SALES, due: "none" });
  await expect.poll(() => listOf(lastOf(c.none)["kind_ids"])).toEqual(new Set([TASK, KIND_QA]));
  await expect.poll(() => lastOf(c.month)["assignee_id"]).toBeUndefined();
});

test("K1447-UI-004 読み直す範囲：帯を替えると月と期限なしの両方を 1 回ずつ読み直す。次の月へ移ると月だけ読み直し、期限なしは読まない", async ({
  page,
}) => {
  const { c } = await setup(page);
  await openCal(page);
  await expect.poll(() => c.month.length).toBe(1);
  await expect.poll(() => c.none.length).toBe(1);
  await mineBtn(page).click();
  await expect.poll(() => lastOf(c.month)["assignee_ids"]).toBe(ME);
  await expect.poll(() => c.month.length).toBe(2);
  await expect.poll(() => c.none.length).toBe(2);
  await expect.poll(() => lastOf(c.none)["assignee_ids"]).toBe(ME);
  await page.getByRole("button", { name: "次の月", exact: true }).click();
  await expect(page.getByRole("table", { name: "2026年 12月", exact: true })).toBeVisible();
  await expect.poll(() => c.month.length).toBe(3);
  await expect.poll(() => lastOf(c.month)["assignee_ids"]).toBe(ME);
  await expect.poll(() => c.none.length).toBe(2);
});

test("K1447-UI-005 言葉の欄：「請求」と打つと、打つのをやめてから月と期限なしの読みに q＝請求（URL には載せない）", async ({
  page,
}) => {
  const { c } = await setup(page);
  await openCal(page);
  await wordBox(page).fill("請求");
  await expect.poll(() => lastOf(c.month)["q"]).toBe("請求");
  await expect.poll(() => lastOf(c.none)["q"]).toBe("請求");
  await expectArrived(page, (u) => !u.searchParams.has("q") && u.searchParams.get("view") === "calendar");
});

test("K1447-UI-006 帯の欄つきの URL を直に開く：最初の月の読みと期限なしの読みから欄が付き（絞りなしを先に読まない）、帯が同じ値を指す", async ({
  page,
}) => {
  const { c } = await setup(page);
  await openCal(page, `${PATH}&done=false&assignee_ids=${SUZUKI}&priority=low`);
  await expect.poll(() => c.month.length).toBeGreaterThanOrEqual(1);
  await expect
    .poll(() => queryOf(c.month[0] ?? new URLSearchParams()))
    .toMatchObject({ done: "false", assignee_ids: SUZUKI, priority: "low" });
  await expect
    .poll(() => queryOf(c.none[0] ?? new URLSearchParams()))
    .toMatchObject({ done: "false", assignee_ids: SUZUKI, priority: "low", due: "none" });
  await expect(stageChip(page, "完了以外")).toHaveAttribute("aria-pressed", "true");
  await expect(field(page, "担当者")).toContainText("鈴木");
  await expect(field(page, "優先度")).toContainText("低");
});

test("K1447-UI-010 一覧で帯を絞ってタブ「カレンダー」を押すと、カレンダーの帯が同じ値を指す（完了以外の押した形・種別 QA・自分だけ）。タブの道と開いた URL は K1446-UI-022", async ({
  page,
}) => {
  await setup(page);
  await open(page, `/tickets?view=all&scope=${SALES}&parent=none`);
  await stageChip(page, "完了以外").click();
  await kPickMany(page, field(page, "種別"), ["QA"]);
  await mineBtn(page).click();
  await expectArrived(page, (u) => u.searchParams.get("assignee_ids") === ME && u.searchParams.has("kind_ids"));
  await page
    .getByRole("navigation", { name: "チケットの見え方" })
    .getByRole("link", { name: "カレンダー", exact: true })
    .click();
  await expectArrived(page, (u) => u.searchParams.get("view") === "calendar");
  await expect(grid(page)).toBeVisible();
  await expect(stageChip(page, "完了以外")).toHaveAttribute("aria-pressed", "true");
  await expect(field(page, "種別")).toContainText("QA");
  await expect(mineBtn(page)).toHaveAttribute("aria-pressed", "true");
});

test("K1447-UI-007 帯で絞って 0 件：空の画面にせず、帯と月の格子と右の列（0 件）を出したまま。絞りなしで 0 件なら空の画面「カレンダーに出すチケットがありません」で、その上に帯を出す", async ({
  page,
}) => {
  await setup(page, { monthRows: () => [], noneRows: () => [] });
  await open(page, `${PATH}&assignee_ids=${SUZUKI}`);
  await expect(grid(page)).toBeVisible();
  await expect(band(page)).toBeVisible();
  await expect(page.getByText("カレンダーに出すチケットがありません", { exact: true })).toHaveCount(0);
  const p2 = await page.context().newPage();
  await setup(p2, { monthRows: () => [], noneRows: () => [] });
  await open(p2, PATH);
  await expect(p2.getByText("カレンダーに出すチケットがありません", { exact: true })).toBeVisible();
  await expect(band(p2)).toBeVisible();
  await expect(grid(p2)).toHaveCount(0);
});

test("K1447-UI-008 月の読みが 500：正本の「読み込めませんでした。」と「もう一度」の上に帯を出したまま。帯を替えると読み直し、答えが来れば格子が出る", async ({
  page,
}) => {
  const { c } = await setup(page);
  c.monthFail = 500;
  await open(page, PATH);
  await expect(page.getByText("読み込めませんでした。")).toBeVisible();
  await expect(band(page)).toBeVisible();
  c.monthFail = null;
  await mineBtn(page).click();
  await expect(grid(page)).toBeVisible();
  await expect.poll(() => lastOf(c.month)["assignee_ids"]).toBe(ME);
});

test("K1447-UI-009 幅 320・375・768・1024・1440：帯を出したカレンダーで横溢れ 0。帯は月の格子より上", async ({
  page,
}) => {
  await setup(page);
  for (const w of WIDTHS) {
    await openCal(page, PATH, w);
    // 横の溢れを数で測る（document の scrollWidth − clientWidth）
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `幅 ${w}`).toBe(0);
    const b = await band(page).boundingBox();
    const g = await grid(page).boundingBox();
    expect(b && g && b.y + b.height <= g.y, `幅 ${w} 帯が格子より上`).toBe(true);
  }
  await expect(tray(page)).toBeVisible();
});
