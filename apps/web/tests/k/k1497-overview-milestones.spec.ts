// v1.0.4 K-1497（D-151.21・answer=64c4dc682019）「概要の節目の進み」の画面の試験（実 Chrome・実装より先に積む）。
//   口 getScopeOverview（K-477）の milestones は { milestone: { id, name, due_on }, total, done } の並び（K-1497 の口の行）。
//   画面は前からの部品 MilestoneList（features/F7/overview/panels.tsx・キャンバス Overview）に、名前・「N% 完了」（切り捨て）・
//   「MM/DD まで ・ 残り N 件」（全部完了なら「MM/DD 終了」と完了の色）・つなぎ先（一覧をその節目で絞った道）を渡す。
//   外枠と一覧の口は f7-list-mock.ts の mockMine。概要の口は網の手前で差し替える。時計は 2026-11-02 10:00 日本時間に止める。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Route } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { SALES, mockMine } from "./f7-list-mock";
import { open } from "./list-mock";
import { MS_DEC, MS_JAN, mockMilestones } from "./milestone-list-mock";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const PATH = `/tickets?view=overview&scope=${SALES}`;
const box = (p: Page) => p.getByRole("region", { name: "マイルストーン", exact: true });
const entry = (p: Page, name: string) => box(p).locator("li").filter({ hasText: name });

const ms = (id: string, name: string, due_on: string, total: number, done: number, color_key?: string) => ({
  milestone: { id, name, due_on, ...(color_key ? { color_key } : {}) },
  total,
  done,
});

async function setup(page: Page, milestones: unknown[], width = 1440) {
  const m = await mockMine(page);
  await page.route(/\/api\/v1\/scopes\/[^/]+\/overview(\?|$)/, async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { by_stage: [], milestones, recent: [], total: 0 } }),
    });
  });
  await page.clock.setFixedTime(new Date(NOW));
  await open(page, PATH, width);
  await expect(box(page)).toBeVisible();
  return m;
}

test("K1497-UI-001 節目ごとに 名前・「N% 完了」・「MM/DD まで ・ 残り N 件」を口の並びのまま出す（12 月の締め 3 件中 1 件完了＝33%・残り 2 件）", async ({
  page,
}) => {
  await setup(page, [ms(MS_DEC, "12 月の締め", "2026-12-25", 3, 1), ms(MS_JAN, "保守契約の更新", "2027-01-15", 4, 0)]);
  await expect(box(page).locator("li")).toHaveCount(2);
  await expect(box(page).locator("li").first()).toContainText("12 月の締め");
  await expect(entry(page, "12 月の締め")).toContainText("33% 完了");
  await expect(entry(page, "12 月の締め")).toContainText("12/25 まで ・ 残り 2 件");
  await expect(entry(page, "保守契約の更新")).toContainText("0% 完了");
  await expect(entry(page, "保守契約の更新")).toContainText("01/15 まで ・ 残り 4 件");
  await expect(box(page).getByText("マイルストーンはまだありません")).toHaveCount(0);
});

test("K1497-UI-002 全部完了した節目：「100% 完了」「MM/DD 終了」。メーターは終わっても途中でも、そのマイルストーンに選んだ色（口の color_key・K-1624）", async ({
  page,
}) => {
  await setup(page, [
    ms(MS_DEC, "12 月の締め", "2026-12-25", 2, 2, "violet"),
    ms(MS_JAN, "保守契約の更新", "2027-01-15", 4, 1, "sage"),
  ]);
  await expect(entry(page, "12 月の締め")).toContainText("100% 完了");
  await expect(entry(page, "12 月の締め")).toContainText("12/25 終了");
  await expect(entry(page, "12 月の締め").locator(".k-f7-overview-meter rect")).toHaveAttribute("data-color", "violet");
  await expect(entry(page, "保守契約の更新").locator(".k-f7-overview-meter rect")).toHaveAttribute(
    "data-color",
    "sage",
  );
});

test("K1497-UI-003 名前のつなぎ先は一覧をその節目で絞った道（view=all・scope・milestone_id）。押すと一覧に移り、URL に milestone_id", async ({
  page,
}) => {
  await setup(page, [ms(MS_DEC, "12 月の締め", "2026-12-25", 3, 1)]);
  // 移った先の一覧の帯は節目のマスタを読み、マスタに無い id を外す（K-1495）。在る節目として残ることを見るため、マスタの答えを置く
  const k = await mockMilestones(page);
  const link = box(page).getByRole("link", { name: "12 月の締め" });
  const u = new URL((await link.getAttribute("href")) ?? "", "http://x");
  expect(u.pathname).toBe("/tickets");
  expect(Object.fromEntries(u.searchParams.entries())).toEqual({ view: "all", scope: SALES, milestone_id: MS_DEC });
  await link.click();
  await expectArrived(
    page,
    (v) => v.searchParams.get("view") === "all" && v.searchParams.get("milestone_id") === MS_DEC,
  );
  await expect.poll(() => k.reads).toBeGreaterThan(0);
  await expectArrived(page, (v) => v.searchParams.get("milestone_id") === MS_DEC);
});

test("K1497-UI-004 節目が 0 件（milestones が空）：前のとおり「節目はまだありません」", async ({ page }) => {
  await setup(page, []);
  await expect(box(page)).toContainText("マイルストーンはまだありません");
  await expect(box(page).locator("li")).toHaveCount(0);
});

test("K1497-UI-005 形の外の答え（milestone が無い・total が 0・数でない・done が total を超える／負／小数・due_on が無い・id が字でない）：その 1 件は出さず、ほかの節目は出す。画面は落ちない", async ({
  page,
}) => {
  await setup(page, [
    { total: 1, done: 0 },
    ms(MS_JAN, "総数 0", "2027-01-15", 0, 0),
    { milestone: { id: MS_DEC, name: "12 月の締め", due_on: "2026-12-25" }, total: "3", done: 1 },
    ms(MS_DEC, "完了が多い", "2026-12-25", 2, 3),
    ms(MS_DEC, "完了が負", "2026-12-25", 2, -1),
    ms(MS_DEC, "完了が小数", "2026-12-25", 2, 1.5),
    { milestone: { id: MS_JAN, name: "期日なし" }, total: 1, done: 0 },
    { milestone: { id: 5, name: "id が数", due_on: "2026-12-25" }, total: 1, done: 0 },
    ms(MS_DEC, "正しいマイルストーン", "2026-12-25", 1, 0),
  ]);
  await expect(box(page).locator("li")).toHaveCount(1);
  await expect(entry(page, "正しいマイルストーン")).toContainText("0% 完了");
});

const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
for (const w of [320, 375, 768, 1440]) {
  test(`K1497-UI-006 幅 ${w}：長い節目の名前（40 字）でも横溢れ 0（scrollWidth − clientWidth が 0）`, async ({
    page,
  }) => {
    await setup(page, [ms(MS_DEC, "あ".repeat(40), "2026-12-25", 3, 1)], w);
    await expect(box(page).locator("li")).toHaveCount(1);
    expect(await overflowX(page)).toBe(0);
  });
}

const OV_PAIRS = [
  {
    name: "ms-name",
    role: "ms-name",
    canvas: "#k-f7-overview-milestones .k-f7-overview-milestone-head a",
    app: "#k-f7-overview-milestones .k-f7-overview-milestone-head a",
    props: ["font-size", "color", "texts"],
  },
  {
    name: "ms-percent",
    role: "ms-percent",
    canvas: "#k-f7-overview-milestones .k-f7-overview-milestone-head .k-list-dim",
    app: "#k-f7-overview-milestones .k-f7-overview-milestone-head .k-list-dim",
    props: ["font-size", "color", "texts"],
  },
  {
    name: "ms-meter",
    role: "ms-meter",
    canvas: "#k-f7-overview-milestones .k-f7-overview-meter",
    app: "#k-f7-overview-milestones .k-f7-overview-meter",
    props: ["height", "background-color"],
  },
  {
    name: "ms-end",
    role: "ms-end",
    canvas: "#k-f7-overview-milestones li > .k-list-dim",
    app: "#k-f7-overview-milestones li > .k-list-dim",
    props: ["font-size", "color", "texts"],
  },
];
for (const w of MATCH_WIDTHS) {
  test(`K1497-UI-007 overview-milestones 幅 ${w}：節目の枠（名前・N% 完了・メーター・期日と残り・終了）が下絵と同じ（matchMock の bad が 0）`, async ({
    browser,
  }) => {
    const { bad } = await matchMock(
      browser,
      "overview-milestones",
      w,
      async (page) => {
        await setup(
          page,
          [
            ms(MS_DEC, "11 月の締め", "2026-11-30", 8, 8),
            ms(MS_JAN, "12 月の締め", "2026-12-25", 35, 22),
            ms("0193c5a0-0000-7000-8000-00000000e004", "保守契約の更新", "2027-01-15", 15, 6),
            ms("0193c5a0-0000-7000-8000-00000000e005", "新年度の準備", "2027-03-31", 4, 0),
          ],
          w,
        );
        await expect(box(page).locator("li")).toHaveCount(4);
      },
      { pairs: OV_PAIRS, base: "/dev/mock/v104-controls", blur: true },
    );
    expect(bad, bad.join("\n")).toEqual([]);
  });
}
