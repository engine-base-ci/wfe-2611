// K-1409「運営の外枠をすぐ出す（答えを一度も持っていないときはメニューの項目の所に棒・一度読んだら運営の印をこの PC に残し、開き直しでもすぐメニューを出す）」の画面の試験（実 Chrome）。
//   正の絵：/dev/mock/v104-pages の v104-pages-ops-first・v104-pages-ops-kept（置き場ごとこの葉が運ぶ）。
//   口は ops-mock.ts の作り物（外枠の口・一覧・セッション）。外枠の口はここで止める。印（kaname.token）と残した値（kaname.shell-view-ops）は
//   開く前に 1 回だけ置き場に置く（読み直しで置き直さない＝消えたことを見られる）。パスキーのログインは通さない（K-946 の試験が持つ）。
//   行 ID は 11_tickets/K-1409.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
//   v1.0.6.1（K-1563・D-192.1・D-192.3）：左のメニューはできることに無い項目を出さず、残した印に前回のできること（caps）も置く。
//   この試験の行が見たいのは「6 つの項目」なので、外枠の答えと残した値をできることの全部（ALL）の人にした（期待は替えない）。
//   UI-002・006・012 の置き場の期待は { v: 1, member_id, caps } に替えた（11_tickets/K-1563.md「前からの試験を替えた所」）
import { expect, test, type Page } from "@playwright/test";
import { MENU, mockOps, shellOf, uid, type OpsMock } from "./ops-mock";

const KEY = "kaname.shell-view-ops";
const TOKEN = "tok-k965";
const MEMBER = uid(0x9a1);
const NAV = ["ワークスペース", "問い合わせ", "お知らせ", "請求", "配るもの", "運営の人"] as const;
/** できることの全部（ops-team-mock.ts の CAPS と同じ 9 つ・D-192.1 で 6 つ全部が出る人） */
const ALL = ["inquiry", "peek", "money", "stop", "notice", "distribute", "plan_propose", "plan_decide", "ops_people"];
/** 残した運営の印（K-1563 の後の形：前回のできることも持つ） */
const KEPT = { v: 1, member_id: MEMBER, caps: ALL };
const DRAWER = 'nav[aria-label="運営のメニュー（引き出し）"]';
const CRUMBS = 'nav[aria-label="いまの場所"]';
const items = (page: Page, nav = MENU) => page.locator(`${nav} .k-nav-item`);
const skels = (page: Page, nav = MENU) => page.locator(`${nav} .k-nav-skel`);
const badges = (page: Page) => page.locator(`${MENU} .k-nav-badge`);
const mainBody = (page: Page) => page.locator('#k-main .k-page-loading-body[aria-busy="true"]');
const listCalls = (m: OpsMock) => m.calls.filter((c) => c.includes("/api/v1/ops/workspaces")).length;
const stored = (page: Page) => page.evaluate((k) => window.localStorage.getItem(k), KEY);
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const MOCK = (id: string) => `/dev/mock/v104-pages/${id}`;
/** 下絵の置き場の全部の状態（mocks.tsx の MOCKS の id と同じ並び） */
const STATES = [
  "v104-pages-audit",
  "v104-pages-audit-first",
  "v104-pages-settings",
  "v104-pages-member",
  "v104-pages-notify",
  "v104-pages-profile",
  "v104-pages-billing",
  "v104-pages-plan",
  "v104-pages-credentials",
  "v104-pages-ai-done",
  "v104-pages-calendar",
  "v104-pages-gantt",
  "v104-pages-approvals",
  "v104-pages-ops-first",
  "v104-pages-ops-kept",
] as const;

/** 開く前に 1 回だけ印と残した値を置く（同じタブの読み直し・移った先では置き直さない）。token=false は印を置かない（残した値だけ） */
async function seed(page: Page, kept: boolean, token = true): Promise<void> {
  await page.addInitScript(
    ({ token, key, value }) => {
      if (window.sessionStorage.getItem("k1409-seeded")) return;
      window.sessionStorage.setItem("k1409-seeded", "1");
      if (token) window.localStorage.setItem("kaname.token", token);
      if (value) window.localStorage.setItem(key, value);
    },
    { token: token ? TOKEN : "", key: KEY, value: kept ? JSON.stringify(KEPT) : "" },
  );
}
/** 外枠の口の作り物を、できることの全部を持つ人の答えにする（K-1563 の後も 6 つの項目を見るため） */
async function mockOpsAll(page: Page): Promise<OpsMock> {
  const m = await mockOps(page);
  m.on.shell = () => ({ status: 200, body: { data: shellOf({ operator: { member_id: MEMBER, caps: ALL } }) } });
  return m;
}
/** 外枠の口を止める（放すと ops-mock の答え） */
async function holdShell(page: Page): Promise<() => void> {
  let go!: () => void;
  const held = new Promise<void>((r) => (go = r));
  await page.route(/\/api\/v1\/ops\/shell$/, async (route) => {
    await held;
    await route.fallback();
  });
  return () => go();
}
async function openOps(page: Page, path = "/ops", width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
  expect((await page.goto(path))?.status()).toBe(200);
}
/** 読み込み中の運営の外枠の形（絵と本番で比べる物） */
const opsShape = async (page: Page) => ({
  skels: await skels(page).count(),
  items: await items(page).locator(".k-nav-label").allInnerTexts(),
  current: await page.locator(`${MENU} .k-nav-item[aria-current="page"] .k-nav-label`).allInnerTexts(),
  crumbs: await page.locator(`${CRUMBS} li`).allInnerTexts(),
  badges: await badges(page).count(),
  boxes: await page.locator(".k-page-loading-body .k-skel-box").count(),
});

test.describe("K-1409 運営の外枠の読み中", () => {
  test("K1409-UI-001 残した値が無く外枠の口を待つ間：メニューに棒 6・項目のリンク 0・数の印 0・本文に棒の箱 1・一覧の口 0 回。答えで項目 6・棒 0・一覧の口 1 回", async ({
    page,
  }) => {
    const m = await mockOpsAll(page);
    await seed(page, false);
    const release = await holdShell(page);
    await openOps(page);
    await expect(skels(page)).toHaveCount(6);
    await expect(items(page)).toHaveCount(0);
    await expect(badges(page)).toHaveCount(0);
    await expect(page.locator("#k-main .k-skel-box")).toHaveCount(1);
    expect(listCalls(m)).toBe(0);
    release();
    await expect(items(page).locator(".k-nav-label")).toHaveText([...NAV]);
    await expect(skels(page)).toHaveCount(0);
    await expect.poll(() => listCalls(m)).toBe(1);
  });

  test("K1409-UI-002 答えの後の置き場：kaname.shell-view-ops の値は { v: 1, member_id, caps } だけ（数は無い・caps は答えのできること・K-1563 D-192.3）", async ({
    page,
  }) => {
    await mockOpsAll(page);
    await seed(page, false);
    await openOps(page);
    await expect(items(page)).toHaveCount(6);
    await expect.poll(async () => JSON.parse((await stored(page)) ?? "null")).toEqual(KEPT);
  });

  test("K1409-UI-003 残した値があり外枠の口を待つ間：項目 6 が答えの前に出る・「ワークスペース」が今・数の印 0・メニューの棒 0・本文に棒の箱 1・一覧の口 0 回。答えで数の印（問い合わせ 3・請求 2）・一覧の口 1 回", async ({
    page,
  }) => {
    const m = await mockOpsAll(page);
    await seed(page, true);
    const release = await holdShell(page);
    await openOps(page);
    await expect(items(page).locator(".k-nav-label")).toHaveText([...NAV]);
    await expect(page.locator(`${MENU} .k-nav-item[aria-current="page"]`)).toHaveText(/ワークスペース/);
    await expect(badges(page)).toHaveCount(0);
    await expect(skels(page)).toHaveCount(0);
    await expect(page.locator("#k-main .k-skel-box")).toHaveCount(1);
    expect(listCalls(m)).toBe(0);
    release();
    await expect(items(page).filter({ hasText: "問い合わせ" }).locator(".k-nav-badge")).toHaveText("3");
    await expect(items(page).filter({ hasText: "請求" }).locator(".k-nav-badge")).toHaveText("2");
    await expect.poll(() => listCalls(m)).toBe(1);
  });

  test("K1409-UI-004 残した値があり外枠の口が 401：運営のログインへ移り、運営の鍵は消える", async ({ page }) => {
    const m = await mockOpsAll(page);
    m.on.shell = () => ({ status: 401, body: { code: "UNAUTHENTICATED" } });
    await seed(page, true);
    await openOps(page);
    await page.waitForURL(/\/ops\/login/);
    await expect.poll(() => stored(page)).toBeNull();
  });

  test("K1409-UI-005 残した値があり外枠の口が 403 FORBIDDEN（運営の役が外れた）：運営のログインへ移り、運営の鍵は消える", async ({
    page,
  }) => {
    const m = await mockOpsAll(page);
    m.on.shell = () => ({ status: 403, body: { code: "FORBIDDEN" } });
    await seed(page, true);
    await openOps(page);
    await page.waitForURL(/\/ops\/login/);
    await expect.poll(() => stored(page)).toBeNull();
  });

  test("K1409-UI-006 残した値があり外枠の口が 503：項目 6 は出たまま・数の印 0・運営の鍵は残る・頁が出る", async ({
    page,
  }) => {
    const m = await mockOpsAll(page);
    m.on.shell = () => ({ status: 503, body: { code: "E-PAGE-003" } });
    await seed(page, true);
    await openOps(page);
    await expect.poll(() => listCalls(m)).toBeGreaterThan(0);
    await expect(items(page)).toHaveCount(6);
    await expect(badges(page)).toHaveCount(0);
    await expect(page.locator("#k-main h1").first()).toBeVisible();
    expect(JSON.parse((await stored(page)) ?? "null")).toEqual(KEPT);
  });

  test("K1409-UI-012 残した値があり外枠の口が網で切れる（abort）：項目 6 は出たまま・数の印 0・運営の鍵は残る・頁が出る", async ({
    page,
  }) => {
    const m = await mockOpsAll(page);
    m.on.shell = () => "abort";
    await seed(page, true);
    await openOps(page);
    await expect(page.locator("#k-main h1").first()).toBeVisible();
    await expect(items(page)).toHaveCount(6);
    await expect(badges(page)).toHaveCount(0);
    expect(JSON.parse((await stored(page)) ?? "null")).toEqual(KEPT);
  });

  test("K1409-UI-013 印（kaname.token）が無く残した値だけあるとき：残した値を使わず、メニューに棒 6・項目のリンク 0。外枠の口の 401 で運営のログインへ移り、運営の鍵は消える", async ({
    page,
  }) => {
    const m = await mockOpsAll(page);
    m.on.shell = () => ({ status: 401, body: { code: "UNAUTHENTICATED" } });
    await seed(page, true, false);
    const release = await holdShell(page);
    await openOps(page);
    await expect(skels(page)).toHaveCount(6);
    await expect(items(page)).toHaveCount(0);
    release();
    await page.waitForURL(/\/ops\/login/);
    await expect.poll(() => stored(page)).toBeNull();
  });

  test("K1409-UI-007 幅 375 で残した値が無く外枠の口を待つ：横溢れ 0。引き出しを開くと中に棒・リンク 0", async ({
    page,
  }) => {
    await mockOpsAll(page);
    await seed(page, false);
    await holdShell(page);
    await openOps(page, "/ops", 375);
    await expect(page.locator("#k-main .k-page-loading-body")).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "メニューを開く", exact: true }).click();
    await expect(skels(page, DRAWER).first()).toBeVisible();
    await expect(items(page, DRAWER)).toHaveCount(0);
  });

  test("K1409-UI-008 残した値があり /ops/team を開いて外枠の口を待つ：「運営の人」が今・いまの場所は「運営の人」", async ({
    page,
  }) => {
    await mockOpsAll(page);
    await seed(page, true);
    await holdShell(page);
    await openOps(page, "/ops/team");
    await expect(page.locator(`${MENU} .k-nav-item[aria-current="page"]`)).toHaveText(/運営の人/);
    await expect(page.locator(`${CRUMBS} li`)).toHaveText(["運営の人"]);
    await expect(page.locator("#k-main .k-page-loading-body")).toBeVisible();
  });

  test("K1409-UI-009 残した値があり外枠の口が遅れて 200：本文の棒の箱が消え、頁の見出しが出る", async ({ page }) => {
    await mockOpsAll(page);
    await seed(page, true);
    const release = await holdShell(page);
    await openOps(page);
    await expect(mainBody(page)).toBeVisible();
    release();
    await expect(page.locator("#k-main h1").first()).toBeVisible();
    await expect(mainBody(page)).toHaveCount(0);
  });
});

test.describe("K-1409 下絵の置き場", () => {
  test("K1409-UI-010 下絵の置き場 /dev/mock/v104-pages の 15 の状態が幅 1440 と 375 で開け、「この状態はまだありません」が出ず、横溢れ 0。索引に 15 の状態への行", async ({
    page,
  }) => {
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 900 });
      for (const id of STATES) {
        expect((await page.goto(MOCK(id)))?.status(), id).toBe(200);
        await expect(page.locator(`[data-mock="${id}"]`), id).toBeVisible();
        await expect(page.getByText("この状態はまだありません", { exact: false }), id).toHaveCount(0);
        expect(await overflow(page), `${id} 幅 ${width}`).toBeLessThanOrEqual(0);
      }
    }
    await page.goto("/dev/mock/v104-pages");
    for (const id of STATES) await expect(page.locator(`main li a[href="${MOCK(id)}"]`), id).toHaveCount(1);
  });

  test("K1409-UI-011 下絵 v104-pages-ops-first・v104-pages-ops-kept と本番（残した値が無い・ある、で外枠の口を待つ間）：メニューの棒の数・リンクの字・今の項目・いまの場所・数の印・本文の棒の箱の数が同じ", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const drawn: Record<string, Awaited<ReturnType<typeof opsShape>>> = {};
    for (const id of ["v104-pages-ops-first", "v104-pages-ops-kept"]) {
      await page.goto(MOCK(id));
      await expect(page.locator(".k-page-loading-body").first(), id).toBeVisible();
      drawn[id] = await opsShape(page);
    }
    await mockOpsAll(page);
    await holdShell(page);
    await seed(page, false);
    await openOps(page);
    await expect(skels(page).first()).toBeVisible();
    expect(await opsShape(page), "残した値が無い").toEqual(drawn["v104-pages-ops-first"]);
    await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), {
      key: KEY,
      value: JSON.stringify(KEPT),
    });
    await page.reload();
    await expect(items(page).first()).toBeVisible();
    expect(await opsShape(page), "残した値がある").toEqual(drawn["v104-pages-ops-kept"]);
  });
});
