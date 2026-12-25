// v1.0.4 K-1495（D-128.212・answer=64c4dc682019）「検索条件の帯の節目を押せる形にする（一覧・カレンダー・ガント）」の画面の試験（実 Chrome・実装より先に積む）。
//   帯（K-1446 の FilterBar・FilterBand）の節目は 1 つを選ぶ。選ぶ物は節目のマスタの読む口 listTicketMilestones（K-1490・milestone-list-mock.ts）。
//   選んだ id は頁の URL の milestone_id に置き、口 listTickets（K-1494）にそのまま送る。マスタに無い id は読んだ後に外す。
//   口は網の手前で差し替える（f7-list-mock.ts の mockMine・priorities-mock.ts・milestone-list-mock.ts・保存の口 saved_views はこの中の mockSaveView）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Route } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { kList, kPick } from "../_lib/kselect";
import { BAND_PAIRS, band, field } from "./band-kit";
import { ME, SALES, idOf, item, mockMine, ok, queryOf, type MineMock } from "./f7-list-mock";
import { open, overflowX, rowsOf } from "./list-mock";
import {
  MS_DEC,
  MS_GONE,
  MS_JAN,
  mockMilestones,
  type MilestoneA,
  type MilestoneListMock,
} from "./milestone-list-mock";
import { mockPriorities } from "./priorities-mock";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

test.use({ timezoneId: "Asia/Tokyo" });

const ALL = "/tickets?view=all";
const NOW = "2026-11-02T10:00:00+09:00";
const lastOf = (xs: readonly URLSearchParams[]) => queryOf(xs[xs.length - 1] ?? new URLSearchParams());
const ms = (p: Page) => field(p, "マイルストーン");

/** マスタの答えが届き（route.fulfill の後）、その答えを受けた描画を 2 コマ待つ（読む前と同じ形の確かめを、答えの後に見るため） */
async function afterAnswer(page: Page, k: MilestoneListMock) {
  await expect.poll(() => k.answered).toBeGreaterThan(0);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

async function setup(
  page: Page,
  path = ALL,
  o: { rows?: MilestoneA[]; width?: number; fail?: number; held?: boolean } = {},
) {
  const m = await mockMine(page);
  await mockPriorities(page);
  const k = await mockMilestones(page, o.rows);
  if (o.fail !== undefined) k.fail = o.fail;
  const release = o.held ? k.hold() : () => undefined;
  await open(page, path, o.width ?? 1440);
  await expect(rowsOf(page)).toHaveCount(3);
  return { m, k, release };
}

/** 月（カレンダー）か棒（ガント）の読みと、期限なしの読みを分けて覚える */
async function setupView(page: Page, view: "calendar" | "gantt") {
  const seen = { main: [] as URLSearchParams[], none: [] as URLSearchParams[] };
  const m: MineMock = await mockMine(page, {
    reply: (q) => {
      (q.get("due") === "none" ? seen.none : seen.main).push(q);
      return ok(q.get("due") === "none" ? [] : [item(1, { number: "EG-1", due_on: "2026-11-05" })], {
        next_cursor: null,
      });
    },
  });
  await mockPriorities(page);
  const k = await mockMilestones(page);
  await page.clock.setFixedTime(new Date(NOW));
  await open(page, `/tickets?view=${view}&scope=${SALES}`);
  await expect(band(page)).toBeVisible();
  return { m, k, seen };
}

test("K1495-UI-001 一覧の帯の節目は押せる形で、開くと「すべて」とマスタの節目が並びの順（旗と期日の顔）。マスタの口は 1 回", async ({
  page,
}) => {
  const { k } = await setup(page);
  await expect(ms(page)).toBeEnabled();
  await expect(ms(page)).toContainText("すべて");
  await ms(page).click();
  const opts = kList(page).getByRole("option");
  await expect(opts).toHaveCount(4);
  const names = ["すべて", "12 月の締め", "保守契約の更新", "新年度の準備"];
  for (const [i, name] of names.entries()) await expect(opts.nth(i), name).toContainText(name);
  await expect(opts.nth(1).locator("svg.k-color-tag-icon")).toBeVisible();
  await expect(opts.nth(1)).toContainText("12/25");
  await expect(opts.nth(2)).toContainText("01/15");
  await page.keyboard.press("Escape");
  await expect(kList(page)).toBeHidden();
  await expect.poll(() => k.reads).toBe(1);
});

test("K1495-UI-002 節目を選ぶ：口と URL に milestone_id（1 つ）。別の節目に替えると替わり、「すべて」を選ぶと欄ごと外れる", async ({
  page,
}) => {
  const { m } = await setup(page);
  await kPick(page, ms(page), "保守契約の更新");
  await expect.poll(() => lastOf(m.listCalls)["milestone_id"]).toBe(MS_JAN);
  await expectArrived(page, (u) => u.searchParams.get("milestone_id") === MS_JAN);
  await expect(ms(page)).toContainText("保守契約の更新");
  await kPick(page, ms(page), "12 月の締め");
  await expect.poll(() => lastOf(m.listCalls)["milestone_id"]).toBe(MS_DEC);
  await kPick(page, ms(page), "すべて");
  await expect.poll(() => lastOf(m.listCalls)["milestone_id"]).toBeUndefined();
  await expectArrived(page, (u) => !u.searchParams.has("milestone_id"));
  await expect(ms(page)).toContainText("すべて");
});

test("K1495-UI-003 URL に milestone_id を付けて直に開く：最初の一覧の口から付き（絞りなしを先に読まない）、マスタの答えを待つ間は欄が押せない形で「指定あり」、答えが来るとその節目の名前", async ({
  page,
}) => {
  const { m, k, release } = await setup(page, `${ALL}&milestone_id=${MS_DEC}`, { held: true });
  await expect.poll(() => m.listCalls.length).toBeGreaterThan(0);
  await expect.poll(() => queryOf(m.listCalls[0]!)["milestone_id"]).toBe(MS_DEC);
  await expect.poll(() => k.reads).toBe(1);
  await expectDisabled(ms(page));
  await expect(ms(page)).toContainText("指定あり");
  release();
  await expect(ms(page)).toBeEnabled();
  await expect(ms(page)).toContainText("12 月の締め");
});

test("K1495-UI-004 マスタに無い節目の id（消した・別の会社）：マスタを読んだ後に URL と口から外す・欄は「すべて」", async ({
  page,
}) => {
  const { m } = await setup(page, `${ALL}&milestone_id=${MS_GONE}`);
  await expect.poll(() => lastOf(m.listCalls)["milestone_id"]).toBeUndefined();
  await expectArrived(page, (u) => !u.searchParams.has("milestone_id"));
  await expect(ms(page)).toContainText("すべて");
});

test("K1495-UI-005 マスタの口が 503：答えが届いた後も、節目の欄は押せない形（disabled）で「指定あり」・URL の milestone_id は消さず、一覧の口の全部の呼びに付く（外した 2 回目が無い）", async ({
  page,
}) => {
  const { m, k } = await setup(page, `${ALL}&milestone_id=${MS_JAN}`, { fail: 503 });
  await afterAnswer(page, k);
  await expectArrived(page, (u) => u.searchParams.get("milestone_id") === MS_JAN);
  await expectDisabled(ms(page));
  await expect(ms(page)).toContainText("指定あり");
  await expect.poll(() => m.listCalls.length).toBeGreaterThan(0);
  await expect.poll(() => m.listCalls.every((q) => q.get("milestone_id") === MS_JAN)).toBe(true);
});

test("K1495-UI-006 節目が 0 件の会社：答え（0 件）が届いた後も、節目の欄は押せない形で「すべて」・押しても一覧が開かない", async ({
  page,
}) => {
  const { k } = await setup(page, ALL, { rows: [] });
  await afterAnswer(page, k);
  await expectDisabled(ms(page));
  await expect(ms(page)).toContainText("すべて");
  await ms(page).click({ force: true });
  await expect(kList(page)).toBeHidden();
});

test("K1495-UI-007 カレンダー：帯で節目を選ぶと、月の読みと「期限が決まっていない」の読みの両方に milestone_id が付く", async ({
  page,
}) => {
  const { seen } = await setupView(page, "calendar");
  await kPick(page, ms(page), "12 月の締め");
  await expect.poll(() => lastOf(seen.main)["milestone_id"]).toBe(MS_DEC);
  await expect.poll(() => lastOf(seen.none)["milestone_id"]).toBe(MS_DEC);
  await expectArrived(page, (u) => u.searchParams.get("milestone_id") === MS_DEC);
});

test("K1495-UI-008 ガント：帯で節目を選ぶと、棒の読みと「開始・期限が無い」の読みの両方に milestone_id が付く", async ({
  page,
}) => {
  const { seen } = await setupView(page, "gantt");
  await kPick(page, ms(page), "保守契約の更新");
  await expect.poll(() => lastOf(seen.main)["milestone_id"]).toBe(MS_JAN);
  await expect.poll(() => lastOf(seen.none)["milestone_id"]).toBe(MS_JAN);
});

test("K1495-UI-009 見え方を切り替える：カレンダー・ガント・一覧のタブの道に milestone_id が付き、カレンダーを押すと同じ節目の欄で開く", async ({
  page,
}) => {
  await setup(page, `${ALL}&scope=${SALES}&milestone_id=${MS_JAN}`);
  const tabs = page.getByRole("navigation", { name: "チケットの見え方" });
  for (const name of ["カレンダー", "ガント"]) {
    const href = await tabs.getByRole("link", { name, exact: true }).getAttribute("href");
    expect(new URL(href ?? "", "http://x").searchParams.get("milestone_id"), name).toBe(MS_JAN);
  }
  await tabs.getByRole("link", { name: "カレンダー", exact: true }).click();
  await expectArrived(
    page,
    (u) => u.searchParams.get("view") === "calendar" && u.searchParams.get("milestone_id") === MS_JAN,
  );
  await expect(ms(page)).toContainText("保守契約の更新");
});

test("K1495-UI-010 形の外の milestone_id（uuid でない・2 つ）：最初の口から送らず、URL からも落とす・「読み込めませんでした。」は出ない", async ({
  page,
}) => {
  const { m } = await setup(page, `${ALL}&milestone_id=ms-1,${MS_DEC}`);
  await expect.poll(() => m.listCalls.length).toBeGreaterThan(0);
  await expect.poll(() => queryOf(m.listCalls[0]!)["milestone_id"]).toBeUndefined();
  await expectArrived(page, (u) => !u.searchParams.has("milestone_id"));
  await expect(page.getByText("読み込めませんでした。")).toHaveCount(0);
});

/** 保存の口（POST /api/v1/saved_views）を差し替え、届いた体を覚える（K-479 の k479-save-view.spec.ts の mockSaved と同じ答えの形） */
async function mockSaveView(page: Page) {
  const bodies: Record<string, unknown>[] = [];
  await page.route(/\/api\/v1\/saved_views(\?|$)/, async (route: Route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.fallback();
    const body = (req.postDataJSON() as Record<string, unknown> | null) ?? {};
    bodies.push(body);
    const at = "2026-11-20T00:00:00Z";
    const data = {
      id: idOf(901),
      ...body,
      member_id: ME,
      member_name: "高本",
      mine: true,
      can_edit: true,
      created_at: at,
      updated_at: at,
    };
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ data }) });
  });
  return bodies;
}
const saveBtn = (p: Page) => band(p).getByRole("button", { name: "検索条件を保存", exact: true });
const dlg = (p: Page) => p.getByRole("dialog", { name: "検索条件を保存", exact: true });

test("K1495-UI-013 保存した見方：グループの一覧で節目を絞って「検索条件を保存」→ 小窓の要約に「節目：12 月の締め」・保存の体の filters.params.milestone_id が その id", async ({
  page,
}) => {
  await setup(page, `${ALL}&scope=${SALES}&milestone_id=${MS_DEC}`);
  const bodies = await mockSaveView(page);
  await expect(ms(page)).toContainText("12 月の締め");
  await saveBtn(page).click();
  await expect(dlg(page).getByRole("list", { name: "条件", exact: true })).toContainText("マイルストーン：12 月の締め");
  await dlg(page).getByRole("textbox", { name: "名前", exact: true }).fill("12 月の締めの分");
  await dlg(page).getByRole("button", { name: "保存する", exact: true }).click();
  await expect(dlg(page)).toHaveCount(0);
  await expect.poll(() => bodies.length).toBe(1);
  await expect
    .poll(() => bodies[0])
    .toMatchObject({
      name: "12 月の締めの分",
      scope_id: SALES,
      filters: { v: 1, view: "all", params: { milestone_id: MS_DEC } },
    });
});

/** 頁の横の溢れ（document の scrollWidth − clientWidth）を数で測る */
const docOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const w of [320, 375, 768, 1440]) {
  test(`K1495-UI-011 幅 ${w}：節目の欄を開いても横溢れ 0（scrollWidth − clientWidth が 0）`, async ({ page }) => {
    await setup(page, ALL, { width: w });
    expect(await docOverflow(page)).toBe(0);
    await ms(page).click();
    await expect(kList(page)).toBeVisible();
    expect(await overflowX(page)).toBe(0);
    expect(await docOverflow(page)).toBe(0);
  });
}

/** 開いた一覧の行（顔の字・高さ）を帯の組に足す */
const OPEN_PAIRS = [
  ...BAND_PAIRS,
  {
    name: "ms-item",
    role: "ms-item",
    canvas: ".k-kselect-popup .k-kselect-item",
    app: ".k-kselect-popup .k-kselect-item",
    props: ["height", "font-size", "color", "texts"],
  },
];
for (const w of MATCH_WIDTHS) {
  test(`K1495-UI-012 list-filter-milestone-open 幅 ${w}：節目を開いた形（先頭の「すべて」・旗と期日の顔・選んだ 12 月の締め）が下絵と同じ（matchMock の bad が 0）`, async ({
    browser,
  }) => {
    const { bad } = await matchMock(
      browser,
      "list-filter-milestone-open",
      w,
      async (page) => {
        await setup(page, `${ALL}&milestone_id=${MS_DEC}`, { width: w });
        await expect(ms(page)).toContainText("12 月の締め");
        await ms(page).click();
        await expect(kList(page)).toBeVisible();
      },
      { pairs: OPEN_PAIRS, base: "/dev/mock/v104-controls", blur: false },
    );
    expect(bad, bad.join("\n")).toEqual([]);
  });
}
