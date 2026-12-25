// v1.0.4 K-1496（D-128.212・D-125.169・answer=64c4dc682019）「ガントの節目の旗：会社の生きた節目を期日の日に旗で出す」の画面の試験（実 Chrome・実装より先に積む）。
//   旗は節目のマスタの読む口 listTicketMilestones（K-1490・milestone-list-mock.ts）から、ガントの期間（K-1592：出す棒の一番早い開始〈今日も含む〉の週の 1 週前の月曜から、一番遅い期限の 1 週後の日曜まで）の中の物だけ。
//   旗の形は前からの MilestoneFlag（features/F7/gantt/milestone-flag.tsx・キャンバス Gantt）。帯（K-1448）の絞りでは消さない。
//   棒の口は一覧の listTickets（f7-list-mock.ts の mockMine の reply）。時計は 2026-11-02 月曜 10:00 日本時間に止める（既定の棒 EG-126〈11/05〉・EG-131〈11/30〉で期間 2026-10-26〜2026-12-13）。
//   固定の待ちは使わない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { kPick } from "../_lib/kselect";
import { field, stageChip } from "./band-kit";
import { SALES, item, mockMine, ok } from "./f7-list-mock";
import { open } from "./list-mock";
import { MS_DEC, MS_JAN, mockMilestones, type MilestoneA } from "./milestone-list-mock";
import { mockPriorities } from "./priorities-mock";
import { matchMock } from "./stage2-match";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const PATH = `/tickets?view=gantt&scope=${SALES}`;
const MS_NOV = "0193c5a0-0000-7000-8000-00000000e011";
const MS_OCT = "0193c5a0-0000-7000-8000-00000000e012";
const flags = (p: Page) => p.locator(".k-f7-gantt-flag");
const flag = (p: Page, name: string) => flags(p).filter({ hasText: name });
const bar = (p: Page, number: string) => p.locator(".wx-bar").filter({ hasText: number });
const tools = (p: Page) => p.getByRole("group", { name: "ガントの道具", exact: true });

/** 期間の中（11/20・11/02）・期間の後（12/25・01/15）・期間の前（10/20） */
const rows = (): MilestoneA[] => [
  { id: MS_NOV, name: "11 月の締め", due_on: "2026-11-20", description: null, position: 10, ticket_count: null },
  { id: MS_DEC, name: "12 月の締め", due_on: "2026-12-25", description: null, position: 20, ticket_count: null },
  { id: MS_JAN, name: "保守契約の更新", due_on: "2027-01-15", description: null, position: 30, ticket_count: null },
  { id: MS_OCT, name: "10 月の点検", due_on: "2026-10-20", description: null, position: 40, ticket_count: null },
  {
    id: "0193c5a0-0000-7000-8000-00000000e013",
    name: "今日の打合せ",
    due_on: "2026-11-02",
    description: null,
    position: 50,
    ticket_count: null,
  },
];

/** 既定の棒：期限 11/30 の棒で期間を 12/13 まで延ばす（11/20 の旗が期間の中・12/25 は外） */
const BARS = [
  item(126, { number: "EG-126", title: "見積", due_on: "2026-11-05" }),
  item(131, { number: "EG-131", title: "月末の締め", due_on: "2026-11-30" }),
];

async function setup(
  page: Page,
  o: { fail?: number; width?: number; ms?: MilestoneA[]; bars?: Record<string, unknown>[] } = {},
) {
  const m = await mockMine(page, {
    reply: (q) => ok(q.get("due") === "none" ? [] : (o.bars ?? BARS), { next_cursor: null }),
  });
  await mockPriorities(page);
  const k = await mockMilestones(page, o.ms ?? rows());
  if (o.fail !== undefined) k.fail = o.fail;
  await page.clock.setFixedTime(new Date(NOW));
  // 節目の口の答えが届いたこと（棒の口と並んで読むので、棒が見えた時点ではまだのことがある）
  const settled = page.waitForResponse(/\/api\/v1\/ticket_milestones(\?|$)/);
  await open(page, PATH, o.width ?? 1440);
  return { k, m, settled };
}

test("K1496-UI-001 見えている期間の中の節目だけ旗が立つ：11 月の締め（11/20）と今日の打合せ（11/02）の 2 つ・旗は ⚑ と名前・期間の外（10/20・12/25・01/15）は出ない。マスタの口は 1 回", async ({
  page,
}) => {
  const { k } = await setup(page);
  await expect(bar(page, "EG-126")).toBeVisible();
  await expect(flags(page)).toHaveCount(2);
  await expect(flag(page, "11 月の締め")).toContainText("⚑");
  await expect(flag(page, "今日の打合せ")).toBeVisible();
  await expect(flag(page, "12 月の締め")).toHaveCount(0);
  await expect(flag(page, "10 月の点検")).toHaveCount(0);
  await expect.poll(() => k.reads).toBe(1);
});

test("K1496-UI-002 旗は期日の日の列に立つ：11/20 の旗の左の端は 11/02 の旗の左の端より右（日の目盛り・1 日の幅 × 18 の差）", async ({
  page,
}) => {
  await setup(page);
  await expect(flags(page)).toHaveCount(2);
  const x = async (name: string) =>
    (await page.locator(".wx-bar.wx-milestone").filter({ hasText: name }).boundingBox())?.x ?? 0;
  const left = await x("今日の打合せ");
  const right = await x("11 月の締め");
  const day = (right - left) / 18;
  expect(right).toBeGreaterThan(left);
  expect(day).toBeGreaterThan(4);
});

test("K1496-UI-003 期間は出す棒の開始から期限まで（K-1592・前へ／次へは無い）：期限 2027-01-20 の棒があると期間がそこまで延び、12 月の締め・保守契約の更新の旗も立つ（今日の打合せと 11 月の締めは残り、期間の前の 10 月の点検は出ない）。マスタの口は 1 回", async ({
  page,
}) => {
  const { k } = await setup(page, {
    bars: [...BARS, item(132, { number: "EG-132", title: "年明けの更新", due_on: "2027-01-20" })],
  });
  await expect(bar(page, "EG-126")).toBeVisible();
  // 旗はちょうど 4 つ（期日の順）。1 つずつ横に送って、見えることを確かめる（在るだけでなく・K-1592 のレビューの直し）
  await expect(flags(page)).toHaveCount(4);
  await expect(flags(page)).toHaveText([/今日の打合せ/, /11 月の締め/, /12 月の締め/, /保守契約の更新/]);
  for (const name of ["今日の打合せ", "11 月の締め", "12 月の締め", "保守契約の更新"]) {
    await expect(flag(page, name), name).toHaveCount(1);
    await flag(page, name).scrollIntoViewIfNeeded();
    await expect(flag(page, name), name).toBeVisible();
    await expect(flag(page, name), name).toBeInViewport();
  }
  await expect(flag(page, "10 月の点検")).toHaveCount(0);
  for (const name of ["前へ", "次へ"])
    await expect(tools(page).getByRole("button", { name, exact: true })).toHaveCount(0);
  await expect.poll(() => k.reads).toBe(1);
});

test("K1496-UI-004 帯で絞っても旗は消えない：状態「完了以外」と節目「12 月の締め」を選んでも、期間の中の 2 つの旗は立ったまま", async ({
  page,
}) => {
  const { m } = await setup(page);
  await expect(flags(page)).toHaveCount(2);
  await stageChip(page, "完了以外").click();
  await kPick(page, field(page, "マイルストーン"), "12 月の締め");
  // 棒の口が節目つきで読み直された（帯の絞りが効いた）後で確かめる
  await expect
    .poll(() => m.listCalls.some((q) => q.get("due") !== "none" && q.get("milestone_id") === MS_DEC))
    .toBe(true);
  await expect(bar(page, "EG-126")).toBeVisible();
  await expect(flags(page)).toHaveCount(2);
});

test("K1496-UI-005 マスタの口が 503：棒は出て旗は 0・ガントの画面に失敗の字（E-PAGE-…・読み込めませんでした）を出さない", async ({
  page,
}) => {
  const { settled } = await setup(page, { fail: 503 });
  await settled;
  await expect(bar(page, "EG-126")).toBeVisible();
  await expect(flags(page)).toHaveCount(0);
  await expect(page.getByText("読み込めませんでした")).toHaveCount(0);
});

test("K1496-UI-006 節目が 0 件の会社：旗は 0・棒はそのまま", async ({ page }) => {
  await setup(page, { ms: [] });
  await expect(bar(page, "EG-126")).toBeVisible();
  await expect(flags(page)).toHaveCount(0);
});

test("K1496-UI-007 スマホの幅（375）：ガントを出さず案内だけ・旗は 0・棒と期限なしの口は呼ばない", async ({ page }) => {
  const { m } = await setup(page, { width: 375 });
  await expect(page.getByText("スマホではガントを出しません。カレンダーか一覧で見てください")).toBeVisible();
  await expectArrived(page, (u) => u.searchParams.get("view") === "gantt");
  await expect(flags(page)).toHaveCount(0);
  await expect.poll(() => m.listCalls.length).toBe(0);
});

test("K1496-UI-008 旗の行は棒の前（上）に期日の順（今日の打合せ → 11 月の締め）で並ぶ", async ({ page }) => {
  await setup(page);
  await expect(flags(page)).toHaveCount(2);
  await expect(flags(page)).toHaveText([/今日の打合せ/, /11 月の締め/]);
  const barY = (await bar(page, "EG-126").boundingBox())?.y ?? 0;
  const flagY = (await flags(page).first().boundingBox())?.y ?? 0;
  expect(flagY).toBeLessThan(barY);
});

test("K1496-UI-009 棒も期限なしも 0 件の最初の画面：節目が期間の中に 2 つあっても、前のとおり空の案内（「ガントに出すチケットがありません」）で旗は 0", async ({
  page,
}) => {
  const { settled } = await setup(page, { bars: [] });
  await settled;
  await expect(page.getByText("ガントに出すチケットがありません")).toBeVisible();
  await expect(flags(page)).toHaveCount(0);
});

const FLAG_PAIRS = [
  {
    name: "flag",
    role: "flag",
    canvas: ".k-f7-gantt-flag",
    app: ".k-f7-gantt-flag",
    props: ["font-size", "color", "texts"],
  },
];
for (const w of [768, 1440] as const) {
  test(`K1496-UI-010 gantt-milestones 幅 ${w}：週の目盛り・帯で「作業中」に絞っても旗が残る形（旗の字・色・名前）が下絵と同じ（matchMock の bad が 0）`, async ({
    browser,
  }) => {
    const { bad } = await matchMock(
      browser,
      "gantt-milestones",
      w,
      async (page) => {
        await setup(page, {
          width: w,
          ms: [
            { id: MS_NOV, name: "保守更新", due_on: "2026-11-15", description: null, position: 10, ticket_count: null },
            {
              id: MS_OCT,
              name: "11月 締め",
              due_on: "2026-11-30",
              description: null,
              position: 20,
              ticket_count: null,
            },
          ],
        });
        await expect(bar(page, "EG-126")).toBeVisible();
        await tools(page).getByRole("group", { name: "目盛り" }).getByRole("button", { name: "週" }).click();
        await stageChip(page, "作業中").click();
        await expect(flags(page)).toHaveCount(2);
      },
      { pairs: FLAG_PAIRS, base: "/dev/mock/v104-controls", blur: true },
    );
    expect(bad, bad.join("\n")).toEqual([]);
  });
}

const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
for (const w of [375, 768, 1440] as const) {
  test(`K1496-UI-011 幅 ${w}：旗（長い名前 40 字）を出しても頁の横溢れ 0（scrollWidth − clientWidth が 0。375 はガントの案内だけ）`, async ({
    page,
  }) => {
    await setup(page, {
      width: w,
      ms: [
        {
          id: MS_NOV,
          name: "あ".repeat(40),
          due_on: "2026-11-20",
          description: null,
          position: 10,
          ticket_count: null,
        },
      ],
    });
    if (w === 375) {
      await expect(page.getByText("スマホではガントを出しません。カレンダーか一覧で見てください")).toBeVisible();
    } else {
      await expect(flags(page)).toHaveCount(1);
    }
    expect(await overflowX(page)).toBe(0);
  });
}
