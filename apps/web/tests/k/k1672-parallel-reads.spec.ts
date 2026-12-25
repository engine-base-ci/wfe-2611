// K-1672「前の答えを使っていないのに待っている読みを同時に出す」の画面の試験（実 Chrome・口は網の手前で差し替え・list-mock.ts を読むだけで使う）。
//   行 ID（K1672-UI-…）は 11_tickets/K-1672.md の行の表と 1 対 1。前の口（外枠・セッション）の答えを止めたまま、次の口が出たことを見る。
//   見え方（読み込み中の形・見つからない・失敗の文）は前のまま。固定の待ちは使わない。実装に合わせて期待を変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { countWrites, quietFor } from "./kit";
import { SALES, gate, head, item, items, mockList, ok, open, rowsOf, type Reply } from "./list-mock";
import { mockMilestones } from "./milestone-list-mock";
import { mockPriorities } from "./priorities-mock";

const NOT_FOUND = "見つかりませんでした";
const LOAD_FAILED = "読み込めませんでした";
const HIDDEN = "00000000-0000-4000-8000-000000000999";
const json = (r: Reply) => ({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
const UNAUTHORIZED: Reply = { status: 401, body: { error: "unauthorized", code: "UNAUTHORIZED" } };
const loading = (page: Page) => page.locator("#k-main .k-page-loading-body");

/** 外枠の口を、開けるまで止める */
async function holdShell(page: Page) {
  const g = gate();
  await page.route(/\/api\/v1\/shell$/, async (route) => {
    await g.wait;
    await route.fallback();
  });
  return g;
}
/** 概要の口：呼ばれた回数と答え */
async function mockOverview(page: Page, reply: Reply) {
  const c = { calls: 0, answered: 0 };
  await page.route(/\/api\/v1\/scopes\/[^/]+\/overview(\?|$)/, async (route) => {
    c.calls += 1;
    await route.fulfill(json(reply));
    c.answered += 1;
  });
  return c;
}
/** 道の合う口が呼ばれた回数（答えは下の差し替えに任せる） */
async function count(page: Page, path: RegExp) {
  const c = { n: 0 };
  await page.route(path, async (route) => {
    c.n += 1;
    await route.fallback();
  });
  return c;
}

test("K1672-UI-001 グループの一覧：外枠の口を止めたまま一覧の口（scope_id つき）が出る。見え方は待つ間の形のまま（見出しは棒・行 0）。外枠の答えで見出し「営業」と行が出て、一覧の口は 1 回のまま", async ({
  page,
}) => {
  const m = await mockList(page);
  const g = await holdShell(page);
  await open(page, `/tickets?scope=${SALES}`);
  await expect.poll(() => m.listCalls.length).toBe(1);
  await expect.poll(() => m.listCalls[0]!.get("scope_id")).toBe(SALES);
  await expect(head(page).locator("h1 .k-skel-bar")).toBeVisible();
  await expect(loading(page)).toHaveCount(1);
  await expect(rowsOf(page)).toHaveCount(0);
  g.open();
  await expect(head(page).locator("h1")).toHaveText("営業");
  await expect(rowsOf(page)).toHaveCount(3);
  await page.waitForLoadState("networkidle");
  await expect.poll(() => m.listCalls.length).toBe(1);
});

test("K1672-UI-002 グループの概要：外枠の口を止めたまま概要の口が出る。答えが先に来ても読み込み中のまま。外枠の答えで概要が出て、概要の口は 1 回のまま・一覧の口は 0 回", async ({
  page,
}) => {
  const m = await mockList(page);
  const ov = await mockOverview(page, ok({ by_stage: [], milestones: [], recent: [], total: 0 }));
  const g = await holdShell(page);
  await open(page, `/tickets?view=overview&scope=${SALES}`);
  await expect.poll(() => ov.answered).toBe(1);
  const feed = page.getByRole("region", { name: "最近の更新", exact: true });
  await expect(loading(page)).toHaveCount(1);
  await expect(loading(page).locator(".k-skel-box")).toHaveCount(0);
  await expect(feed).toHaveCount(0);
  g.open();
  await expect(feed).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect.poll(() => ov.calls).toBe(1);
  expect(m.listCalls).toHaveLength(0);
});

const calTools = (page: Page) => page.getByRole("group", { name: "カレンダーの道具", exact: true });
const ganttTools = (page: Page) => page.getByRole("group", { name: "ガントの道具", exact: true });
const bandOf = (page: Page) => page.getByRole("region", { name: "検索条件", exact: true });
const NOW = "2026-11-02T10:00:00+09:00";
/** カレンダー・ガントの口（一覧の口・優先度とマイルストーンのマスタ）。棒は 8/17〜翌年 1/29 の 1 本（期間の最初は 8/10）・期限なし 1 件 */
async function mockViews(page: Page) {
  const long = item(1, { start_on: "2026-08-17", due_on: "2027-01-29" });
  const m = await mockList(page, {
    list: (q) => {
      if (q.get("due") === "none") return ok([item(9, { due_on: null })], { next_cursor: null });
      if (q.get("done") === "true") return ok([], { next_cursor: null });
      return ok(q.get("due_from") ? [item(2, { due_on: "2026-11-05" })] : [long], { next_cursor: null });
    },
  });
  const priorities = await mockPriorities(page);
  const milestones = await mockMilestones(page, []);
  await page.clock.setFixedTime(new Date(NOW));
  return { m, priorities, milestones };
}
/** 待つ間の形：読み込み中の棒 1 つ・表の形の箱なし・帯も道具も出さない */
async function expectWaiting(page: Page) {
  await expect(head(page).locator("h1 .k-skel-bar")).toBeVisible();
  await expect(loading(page)).toHaveCount(1);
  await expect(loading(page).locator(".k-skel-box")).toHaveCount(0);
  await expect(bandOf(page)).toHaveCount(0);
  await expect(calTools(page)).toHaveCount(0);
  await expect(ganttTools(page)).toHaveCount(0);
}

test.describe("カレンダーとガント", () => {
  test.use({ timezoneId: "Asia/Tokyo" });

  test("K1672-UI-007 グループのカレンダー：外枠の口を止めたまま月と期限なしの口が 1 回ずつ出る（scope_id つき）。見え方は待つ間の形のまま。外枠の答えで帯と月の表が出て、月・期限なし・優先度・マイルストーンの口は 1 回ずつ・書く口は 0 回", async ({
    page,
  }) => {
    const { m, priorities, milestones } = await mockViews(page);
    const writes = countWrites(page);
    const g = await holdShell(page);
    await open(page, `/tickets?view=calendar&scope=${SALES}`);
    await expect.poll(() => m.listCalls.length).toBe(2);
    await expect.poll(() => m.listCalls.map((q) => q.get("scope_id"))).toEqual([SALES, SALES]);
    await expect.poll(() => m.listCalls.filter((q) => q.get("due") === "none").length).toBe(1);
    await expectWaiting(page);
    g.open();
    await expect(head(page).locator("h1")).toHaveText("営業");
    await expect(bandOf(page)).toBeVisible();
    await expect(page.getByRole("table", { name: "2026年 11月", exact: true })).toContainText("チケット 2");
    await page.waitForLoadState("networkidle");
    await expect.poll(() => m.listCalls.length).toBe(2);
    await expect.poll(() => priorities.count("list")).toBe(1);
    await expect.poll(() => milestones.reads).toBe(1);
    expect(writes.paths).toEqual([]);
  });

  test("K1672-UI-008 グループのガント：外枠の口を止めたまま棒（完了以外・完了）と期限なしの口が 1 回ずつ出る（scope_id つき）。見え方は待つ間の形のまま。外枠の答えで棒が出て、左の端は 10/26（今日から 7 日前＝期間の最初 8/10 から 77 日）。口は増えず、優先度・マイルストーンも 1 回ずつ・書く口は 0 回", async ({
    page,
  }) => {
    const { m, priorities, milestones } = await mockViews(page);
    const writes = countWrites(page);
    const g = await holdShell(page);
    await open(page, `/tickets?view=gantt&scope=${SALES}`);
    await expect.poll(() => m.listCalls.length).toBe(3);
    await expect.poll(() => m.listCalls.map((q) => q.get("scope_id"))).toEqual([SALES, SALES, SALES]);
    await expect.poll(() => m.listCalls.filter((q) => q.get("due") === "none").length).toBe(1);
    await expectWaiting(page);
    g.open();
    await expect(head(page).locator("h1")).toHaveText("営業");
    await expect(bandOf(page)).toBeVisible();
    await expect(page.locator(".k-f7-gantt-frame[data-placed]")).toBeAttached();
    await expect(page.locator(".wx-bar").filter({ hasText: "EG-101" })).toHaveCount(1);
    // 横に送る箱（svar の .wx-chart のうち横に溢れている物）の位置。日の目盛りの 1 日は 32
    const left = () =>
      page.evaluate(() => {
        const els = [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-body .wx-chart")];
        return els.find((e) => e.scrollWidth > e.clientWidth)?.scrollLeft ?? -1;
      });
    await expect.poll(async () => Math.abs((await left()) - 77 * 32)).toBeLessThanOrEqual(2);
    await page.waitForLoadState("networkidle");
    await expect.poll(() => m.listCalls.length).toBe(3);
    await expect.poll(() => priorities.count("list")).toBe(1);
    await expect.poll(() => milestones.reads).toBe(1);
    expect(writes.paths).toEqual([]);
  });

  test("K1672-UI-009 グループのガント・スマホの幅（375）：外枠を待つ間も答えの後も、棒と期限なしの口は 0 回。待つ間は読み込み中の形・答えの後は案内の一言", async ({
    page,
  }) => {
    const { m } = await mockViews(page);
    const g = await holdShell(page);
    await open(page, `/tickets?view=gantt&scope=${SALES}`, 375);
    await expect(loading(page)).toHaveCount(1);
    await quietFor(page, 300);
    expect(m.listCalls).toHaveLength(0);
    g.open();
    await expect(page.getByText("スマホではガントを出しません。カレンダーか一覧で見てください")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(m.listCalls).toHaveLength(0);
  });

  for (const [view, id, toolsOf] of [
    ["calendar", "014", calTools],
    ["gantt", "015", ganttTools],
  ] as const)
    test(`K1672-UI-${id} 外枠の口が 500（view=${view}）：区画の口が答えていても「読み込めませんでした」だけ（帯も道具も出さない）。「もう一度」で外枠を読み直すと見出し「営業」と区画が出る`, async ({
      page,
    }) => {
      const { m } = await mockViews(page);
      m.scopesStatus = 500;
      await open(page, `/tickets?view=${view}&scope=${SALES}`);
      await expect(page.locator("#k-main")).toContainText(LOAD_FAILED);
      await expect(bandOf(page)).toHaveCount(0);
      await expect(toolsOf(page)).toHaveCount(0);
      m.scopesStatus = 200;
      await page.locator("#k-main").getByRole("button", { name: "もう一度" }).click();
      await expect(head(page).locator("h1")).toHaveText("営業");
      await expect(bandOf(page)).toBeVisible();
      await expect(toolsOf(page).getByRole("button", { name: "今日", exact: true })).toBeEnabled();
    });
});

for (const [view, id] of [
  ["all", "003"],
  ["overview", "004"],
  ["calendar", "012"],
  ["gantt", "013"],
] as const)
  test(`K1672-UI-${id} 見えないグループ（view=${view}）：口が先に 404 を返しても、外枠の答えの前は読み込み中のまま（失敗の文を出さない）。外枠の答えで「${NOT_FOUND}」`, async ({
    page,
  }) => {
    const gone: Reply = { status: 404, body: { error: "not_found", code: "E-PAGE-001" } };
    const m = await mockList(page, { list: () => gone });
    const ov = await mockOverview(page, gone);
    // 一瞬でも失敗の文が描かれたら残す
    await page.addInitScript(
      ([a, b]) => {
        const w = window as unknown as { k1672: string[] };
        w.k1672 = [];
        new MutationObserver(() => {
          const t = document.body?.textContent ?? "";
          for (const s of [a!, b!]) if (t.includes(s) && !w.k1672.includes(s)) w.k1672.push(s);
        }).observe(document, { childList: true, subtree: true, characterData: true });
      },
      [NOT_FOUND, LOAD_FAILED],
    );
    const seen = () => page.evaluate(() => (window as unknown as { k1672: string[] }).k1672);
    const g = await holdShell(page);
    await open(page, `/tickets?view=${view}&scope=${HIDDEN}`);
    await expect.poll(() => (view === "overview" ? ov.answered : m.listCalls.length)).toBeGreaterThan(0);
    await expect(loading(page)).toHaveCount(1);
    expect(await seen()).toEqual([]);
    g.open();
    await expect(page.locator("#k-main")).toContainText(NOT_FOUND);
    await expect(loading(page)).toHaveCount(0);
    expect(await seen()).toEqual([NOT_FOUND]);
  });

test("K1672-UI-005 外枠の口が 500：一覧の口が答えていても「読み込めませんでした」（行は出さない）。「もう一度」で外枠を読み直すと見出し「営業」と行が出る", async ({
  page,
}) => {
  const m = await mockList(page, { scopesStatus: 500, list: () => ok(items(2), { next_cursor: null }) });
  await open(page, `/tickets?scope=${SALES}`);
  await expect(page.locator("#k-main")).toContainText(LOAD_FAILED);
  await expect(rowsOf(page)).toHaveCount(0);
  m.scopesStatus = 200;
  await page.locator("#k-main").getByRole("button", { name: "もう一度" }).click();
  await expect(head(page).locator("h1")).toHaveText("営業");
  await expect(rowsOf(page)).toHaveCount(2);
});

test("K1672-UI-006 はじめにやることの口（setup-tasks）：グループの一覧では 0 回・グループの外の一覧では 1 回", async ({
  page,
}) => {
  await mockList(page);
  const setup = await count(page, /\/api\/v1\/me\/setup-tasks$/);
  await open(page, `/tickets?scope=${SALES}`);
  await expect(rowsOf(page)).toHaveCount(3);
  await page.waitForLoadState("networkidle");
  expect(setup.n).toBe(0);
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect.poll(() => setup.n).toBe(1);
});

/** セッションの口を止め、本人の口（/me・進み具合）が呼ばれた回数を数える */
async function mockSelf(page: Page, session: Reply | null, self: Reply | null) {
  await mockList(page);
  await page.route(/\/api\/auth-ext\/setup-state$/, (r) => r.fulfill(json(self ?? ok({ step: 6, total: 6 }))));
  if (self) await page.route(/\/api\/(auth-ext\/me|v1\/shell)$/, (r) => r.fulfill(json(self)));
  const g = gate();
  const asked = { session: 0 };
  await page.route(/\/api\/auth\/get-session/, async (route) => {
    asked.session += 1;
    await g.wait;
    if (session) await route.fulfill(json(session));
    else await route.fallback();
  });
  const me = await count(page, /\/api\/auth-ext\/me$/);
  const step = await count(page, /\/api\/auth-ext\/setup-state$/);
  return { g, me, step, asked };
}
const SIGNED_OUT: Reply = { status: 200, body: null };

test("K1672-UI-010 /settings/credentials：セッションの口を止めたまま /me と進み具合の口が出る。答えの前も後も「見る権限がありません」を出さず、同じ道に留まる", async ({
  page,
}) => {
  const s = await mockSelf(page, null, null);
  await open(page, "/settings/credentials");
  await expect.poll(() => [s.me.n, s.step.n]).toEqual([1, 1]);
  await expect(page.getByText("見る権限がありません")).toHaveCount(0);
  s.g.open();
  await expect(loading(page)).toHaveCount(0);
  await expectArrived(page, /\/settings\/credentials$/);
  await expect(page.getByText("見る権限がありません")).toHaveCount(0);
});

test("K1672-UI-011 印の期限が切れている（セッションは無し・本人の口は 401）：/settings/credentials は /login?next=<元の道> へ、入口（/）は /login のまま（/me を呼ばない・next を付けない）", async ({
  page,
}) => {
  const s = await mockSelf(page, SIGNED_OUT, UNAUTHORIZED);
  await open(page, "/settings/credentials");
  s.g.open();
  await expectArrived(page, /\/login\?next=%2Fsettings%2Fcredentials$/);

  await page.unrouteAll({ behavior: "ignoreErrors" });
  const e = await mockSelf(page, SIGNED_OUT, UNAUTHORIZED);
  await open(page, "/");
  await expect.poll(() => e.asked.session).toBeGreaterThan(0);
  e.g.open();
  await expectArrived(page, /\/login$/);
  expect(e.me.n).toBe(0);
});
