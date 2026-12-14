// K-1405「ワークスペースの管理（記録・設定・メンバーの 1 人）と自分の設定（お知らせ・プロフィール・入っている端末）の読み込み中も、
//   会社の帯・第 2 ナビ・見出し・区画の頭を出したまま、データの所だけ棒」の画面の試験（実 Chrome）。
//   正の絵：/dev/mock/v104-pages の v104-pages-audit・audit-first・settings・member・notify・profile（置き場は K-1409 が運ぶ）。
//   ログイン・外枠は本物（signupViaApi）。役の元の口（/api/auth-ext/me）はここで止めて役を差し替える。各頁の口は f10-ops-kit・f10-kit の差し替えの上に
//   ここで止める道を足す（放すと前の差し替えに渡す）。時計は止めない（答えの描きは expect の待ちで見る）。
//   行 ID は 11_tickets/K-1405.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
//   K-1562：持ち主（会社とログイン）は試験ごとに作る（1 つの試験の中でログインが閉じても次の試験をログインの頁へ送らない）。
//   口を止めたまま頁を替えない（次の頁へ移る前に放して、棒が消えるのを待つ）。下絵と本番を比べる試験は、外枠の口の答え（200）を待ってから見る
import { expect, test, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { ID, WS_NAME, mockApi, openAt, overflowX } from "./f10-kit";
import { MORE, mockOps } from "./f10-ops-kit";

const loadingBody = (page: Page) => page.locator('.k-page-loading-body[aria-busy="true"]');
const boxes = (page: Page) => loadingBody(page).locator(".k-skel-box");
const sub = (page: Page) => page.getByRole("complementary", { name: "ワークスペースの管理の中", exact: true });
const wsName = (page: Page) => page.locator(".k-inv-ws-name");
const wsNote = (page: Page) => page.locator(".k-inv-ws .k-inv-sub");
const denied = (page: Page) => page.locator('[data-state="error"]');
const LOG = 'section[aria-labelledby="log-title"]';
const SET = 'section[aria-labelledby="wset-title"]';
const MEMBER = 'section[aria-labelledby="member-title"]';
const NOTIFY = 'section[aria-labelledby="notify-title"]';
const PROFILE = 'section[aria-labelledby="profile-title"]';
const logSearch = (page: Page) => page.getByLabel("記録をことばで探す", { exact: true });
const chips = (page: Page) => page.getByRole("group", { name: "札で絞る", exact: true });
const card = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const ME_RE = /\/api\/auth-ext\/me$/;
const MEMBER_PATH = `/members/${ID.suzuki}`;
const MOCK = (id: string) => `/dev/mock/v104-pages/${id}`;
/** 下絵の置き場のこの葉の状態（mocks.tsx の MOCKS の id） */
const STATES = [
  "v104-pages-audit",
  "v104-pages-audit-first",
  "v104-pages-settings",
  "v104-pages-member",
  "v104-pages-notify",
  "v104-pages-profile",
] as const;

/** 役の元の口（/api/auth-ext/me）を止める。放すと本物の答え（role を渡せば role_id だけ差し替えた答え） */
async function holdMe(page: Page): Promise<(role?: string) => void> {
  let go!: (role?: string) => void;
  const held = new Promise<string | undefined>((r) => (go = r));
  await page.route(ME_RE, async (route) => {
    const role = await held;
    const response = await route.fetch();
    if (role === undefined) return route.fulfill({ response });
    const json = (await response.json()) as { data: Record<string, unknown> };
    return route.fulfill({ response, json: { ...json, data: { ...json.data, role_id: role } } });
  });
  return (role) => go(role);
}

/** 口を止める（放すと前の差し替えか本物に渡す。status を渡せばその誤りで答える・403 は FORBIDDEN）。止めた数を数える */
async function holdApi(page: Page, rx: RegExp): Promise<{ release: (status?: number) => void; count: () => number }> {
  let go!: (status?: number) => void;
  const held = new Promise<number | undefined>((r) => (go = r));
  let n = 0;
  await page.route(rx, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    n += 1;
    const status = await held;
    if (status === undefined) return route.fallback();
    return route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(
        status === 403
          ? { code: "FORBIDDEN", message: "権限がありません" }
          : { code: "E-PAGE-003", message: "調子が悪い" },
      ),
    });
  });
  return { release: (status) => go(status), count: () => n };
}

/** 読み込み中の記録の頁の形（絵と本番で比べる物） */
const auditShape = async (page: Page) => ({
  current: await sub(page).locator('a[aria-current="page"]').allInnerTexts(),
  h1: await page.locator(`${LOG} h1`).innerText(),
  note: await page.locator(`${LOG} .k-page-sub`).innerText(),
  search: await logSearch(page).count(),
  chips: await chips(page).getByRole("button").allInnerTexts(),
  boxes: await boxes(page).count(),
  rows: await boxes(page).locator(".k-skel-row").count(),
});
/** 読み込み中のメンバーの 1 人の形 */
const memberShape = async (page: Page) => ({
  current: await sub(page).locator('a[aria-current="page"]').allInnerTexts(),
  h1Bars: await page.locator(`${MEMBER} h1 .k-skel-bar`).count(),
  acts: await page.locator(`${MEMBER} header .k-page-acts button`).allInnerTexts(),
  disabled: await page
    .locator(`${MEMBER} header .k-page-acts button`)
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-disabled"))),
  boxes: await boxes(page).count(),
});

const SHELL_RE = /\/api\/v1\/shell(\?|$)/;

let owner: Awaited<ReturnType<typeof signupViaApi>>;
// 試験ごとに会社とログインを作る（K-1562）。1 本の印を全部の試験で使い回すと、ある試験の中でセッションが閉じた
//   （見張り app.session_check の「端末が変わった」）とき、後の試験が全部ログインの頁へ移されて、見ている物と関係なく赤になる
test.beforeEach(async () => {
  owner = await signupViaApi(WS_NAME);
});

/** 開いて、外枠の口（/api/v1/shell）の答えを待つ。200 でなければ（ログインが閉じている）見る物を探さずにその場で赤（K-1562） */
async function openLive(page: Page, path: string, width = 1440): Promise<void> {
  const shell = page.waitForResponse(SHELL_RE, { timeout: 15_000 });
  await openAt(page, owner.token, path, width);
  expect((await shell).status(), `${path}：ログインが生きている（/api/v1/shell が 200）`).toBe(200);
}

test.describe("K-1405 記録", () => {
  test("K1405-UI-001 /audit で役の元の口を待つ間：見出し「記録」・補足の所に棒・言葉の欄と札と会社の帯と第 2 ナビは無く、棒の箱 1。記録の口は呼ばない。放すと管理者の形と行・棒 0", async ({
    page,
  }) => {
    const mk = await mockOps(page);
    const release = await holdMe(page);
    await openAt(page, owner.token, "/audit");
    await expect(page.locator(`${LOG} h1`)).toHaveText("記録");
    await expect(page.locator(`${LOG} .k-page-sub .k-skel-bar`)).toBeVisible();
    await expect(logSearch(page)).toHaveCount(0);
    await expect(chips(page)).toHaveCount(0);
    await expect(page.locator(".k-inv-ws")).toHaveCount(0);
    await expect(sub(page)).toHaveCount(0);
    await expect(boxes(page)).toHaveCount(1);
    await expect(page.locator(".k-brand-loading")).toHaveCount(0);
    expect(mk.count("audit")).toBe(0);
    release();
    await expect(page.locator(`${LOG} .k-f10w-entry`)).toHaveCount(MORE.length);
    await expect(wsName(page)).toHaveText(WS_NAME);
    await expect(sub(page)).toBeVisible();
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1405-UI-002 管理者で記録の口を待つ間：会社名・第 2 ナビの今は「記録」・見出しと補足・言葉の欄・札 6 は出たまま、並びの所だけ棒の箱 1。答えで 4 行・棒 0", async ({
    page,
  }) => {
    const mk = await mockOps(page);
    const release = mk.hold("audit");
    await openAt(page, owner.token, "/audit");
    await expect(wsName(page)).toHaveText(WS_NAME);
    await expect(sub(page).locator('a[aria-current="page"]')).toHaveText("記録");
    await expect(page.locator(`${LOG} h1`)).toHaveText("記録");
    await expect(page.locator(`${LOG} .k-page-sub`)).toContainText("ワークスペースで起きた大事なこと");
    await expect(logSearch(page)).toBeVisible();
    await expect(chips(page).getByRole("button")).toHaveCount(6);
    await expect(boxes(page)).toHaveCount(1);
    await expect.poll(() => mk.count("audit")).toBe(1);
    release();
    await expect(page.locator(`${LOG} .k-f10w-entry`)).toHaveCount(MORE.length);
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1405-UI-003 マネージャー（staff）で記録の口を待つ間：見出し・マネージャーの補足・言葉の欄は出たまま、札・会社の帯・第 2 ナビは無く、棒の箱 1。答え（groups）で行・棒 0", async ({
    page,
  }) => {
    const mk = await mockOps(page, { scope: "groups" });
    const releaseAudit = mk.hold("audit");
    const releaseMe = await holdMe(page);
    await openAt(page, owner.token, "/audit");
    releaseMe("staff");
    await expect.poll(() => mk.count("audit")).toBe(1);
    await expect(page.locator(`${LOG} h1`)).toHaveText("記録");
    await expect(page.locator(`${LOG} .k-page-sub`)).toContainText("自分のグループのチケットと");
    await expect(logSearch(page)).toBeVisible();
    await expect(chips(page)).toHaveCount(0);
    await expect(page.locator(".k-inv-ws")).toHaveCount(0);
    await expect(sub(page)).toHaveCount(0);
    await expect(boxes(page)).toHaveCount(1);
    releaseAudit();
    await expect(page.locator(`${LOG} .k-f10w-entry`).first()).toBeVisible();
    await expect(loadingBody(page)).toHaveCount(0);
  });

  // 閲覧のみ（R4）も記録の口を 1 回呼び、答えの scope self で本文だけの形（K-1524・D-191.12。前の「口 0 回で権限なし」から替わった）
  test("K1405-UI-004 役が分かったら閲覧（viewer）：記録の口 1 回・答え（scope self）で本文だけ（札 0・会社の帯 0・第 2 ナビ 0）・棒 0・権限なしの箱 0", async ({
    page,
  }) => {
    const mk = await mockOps(page, { scope: "self" });
    const release = await holdMe(page);
    await openAt(page, owner.token, "/audit");
    await expect(loadingBody(page)).toBeVisible();
    expect(mk.count("audit")).toBe(0);
    release("viewer");
    await expect(page.locator(`${LOG} .k-page-sub`)).toHaveText("自分の操作と、見られるチケットの記録");
    await expect(page.locator(`${LOG} .k-f10w-entry`)).toHaveCount(MORE.length);
    await expect.poll(() => mk.count("audit")).toBe(1);
    await expect(chips(page)).toHaveCount(0);
    await expect(page.locator(".k-inv-ws")).toHaveCount(0);
    await expect(sub(page)).toHaveCount(0);
    await expect(loadingBody(page)).toHaveCount(0);
    await expect(denied(page)).toHaveCount(0);
  });
});

test.describe("K-1405 設定", () => {
  test("K1405-UI-005 /settings/company で役の元の口を待つ間：会社名の所に棒・補足は「ワークスペースの管理」だけ・第 2 ナビ 0・見出し「設定」と補足・棒の箱 3。設定の口は呼ばない。放すと区画・棒 0", async ({
    page,
  }) => {
    const mk = await mockOps(page);
    const release = await holdMe(page);
    await openAt(page, owner.token, "/settings/company");
    await expect(wsName(page).locator(".k-skel-bar")).toBeVisible();
    await expect(wsNote(page)).toHaveText("ワークスペースの管理");
    await expect(sub(page)).toHaveCount(0);
    await expect(page.locator(`${SET} h1`)).toHaveText("設定");
    await expect(page.locator(`${SET} .k-page-sub`)).toHaveText("変えることがあるものだけ");
    await expect(boxes(page)).toHaveCount(3);
    expect(mk.count("settings")).toBe(0);
    release();
    await expect(card(page, "このワークスペース")).toBeVisible();
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1405-UI-006 設定の口を待つ間：会社名・第 2 ナビの今は「設定」・見出し・棒の箱 3・区画は無い。答えで「このワークスペース」の区画・棒 0", async ({
    page,
  }) => {
    const mk = await mockOps(page);
    const release = mk.hold("settings");
    await openAt(page, owner.token, "/settings/company");
    await expect(wsName(page)).toHaveText(WS_NAME);
    await expect(sub(page).locator('a[aria-current="page"]')).toHaveText("設定");
    await expect(page.locator(`${SET} h1`)).toHaveText("設定");
    await expect(boxes(page)).toHaveCount(3);
    await expect(card(page, "このワークスペース")).toHaveCount(0);
    await expect.poll(() => mk.count("settings")).toBe(1);
    release();
    await expect(card(page, "このワークスペース")).toBeVisible();
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1405-UI-007 役が分かったら閲覧（viewer）：権限なしの箱・棒 0・設定の口 0 回", async ({ page }) => {
    const mk = await mockOps(page);
    const release = await holdMe(page);
    await openAt(page, owner.token, "/settings/company");
    await expect(loadingBody(page)).toBeVisible();
    release("viewer");
    await expect(denied(page)).toBeVisible();
    await expect(loadingBody(page)).toHaveCount(0);
    expect(mk.count("settings")).toBe(0);
  });

  test("K1405-UI-019 役 staff（管理者でない）で設定の口を待つ間：会社名・補足は「ワークスペースの管理」だけ・第 2 ナビ 0・見出し「設定」・棒の箱 3・設定の口 1 回。403 で権限なしの箱・棒 0", async ({
    page,
  }) => {
    await mockOps(page);
    const releaseMe = await holdMe(page);
    const st = await holdApi(page, /\/api\/v1\/workspace$/);
    await openAt(page, owner.token, "/settings/company");
    releaseMe("staff");
    await expect.poll(() => st.count()).toBe(1);
    await expect(wsName(page)).toHaveText(WS_NAME);
    await expect(wsNote(page)).toHaveText("ワークスペースの管理");
    await expect(sub(page)).toHaveCount(0);
    await expect(page.locator(`${SET} h1`)).toHaveText("設定");
    await expect(boxes(page)).toHaveCount(3);
    st.release(403);
    await expect(denied(page)).toBeVisible();
    await expect(loadingBody(page)).toHaveCount(0);
    expect(st.count()).toBe(1);
  });
});

test.describe("K-1405 メンバーの 1 人", () => {
  test("K1405-UI-008 /members/<id> で役の元の口を待つ間：会社名の所に棒・第 2 ナビ 0・見出しの中に棒・2 つのボタンは押せない形・棒の箱 3。人の口は呼ばない。放すと見出し「鈴木 一郎」・棒 0", async ({
    page,
  }) => {
    const mk = await mockApi(page);
    const release = await holdMe(page);
    await openAt(page, owner.token, MEMBER_PATH);
    await expect(wsName(page).locator(".k-skel-bar")).toBeVisible();
    await expect(sub(page)).toHaveCount(0);
    await expect(page.locator(`${MEMBER} h1 .k-skel-bar`)).toBeVisible();
    await expect(page.locator(`${MEMBER} header .k-page-acts button`)).toHaveText([
      "一時的に止める",
      "ワークスペースから外す",
    ]);
    for (const b of await page.locator(`${MEMBER} header .k-page-acts button`).all())
      await expect(b).toHaveAttribute("aria-disabled", "true");
    await expect(boxes(page)).toHaveCount(3);
    expect(mk.count("getMember")).toBe(0);
    release();
    await expect(page.locator(`${MEMBER} h1`)).toHaveText("鈴木 一郎");
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1405-UI-009 人の口を待つ間：会社名・第 2 ナビの今は「メンバー」・見出しの中に棒・2 つのボタンは押せない形・棒の箱 3。答えで見出し「鈴木 一郎」・ボタンは押せる・棒 0", async ({
    page,
  }) => {
    const mk = await mockApi(page);
    const release = mk.hold("getMember");
    await openAt(page, owner.token, MEMBER_PATH);
    await expect(wsName(page)).toHaveText(WS_NAME);
    await expect(sub(page).locator('a[aria-current="page"]')).toHaveText("メンバー");
    await expect(page.locator(`${MEMBER} h1 .k-skel-bar`)).toBeVisible();
    await expect(page.locator(`${MEMBER} header .k-page-acts button[aria-disabled="true"]`)).toHaveCount(2);
    await expect(boxes(page)).toHaveCount(3);
    release();
    await expect(page.locator(`${MEMBER} h1`)).toHaveText("鈴木 一郎");
    await expect(
      page.locator(`${MEMBER} header .k-page-acts`).getByRole("button", { name: "一時的に止める", exact: true }),
    ).not.toHaveAttribute("aria-disabled", "true");
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1405-UI-010 役が分かったら閲覧（viewer）：権限なしの箱・棒 0・人の口 0 回", async ({ page }) => {
    const mk = await mockApi(page);
    const release = await holdMe(page);
    await openAt(page, owner.token, MEMBER_PATH);
    await expect(loadingBody(page)).toBeVisible();
    release("viewer");
    await expect(denied(page)).toBeVisible();
    await expect(loadingBody(page)).toHaveCount(0);
    expect(mk.count("getMember")).toBe(0);
  });
});

test.describe("K-1405 自分の設定", () => {
  test("K1405-UI-011 /notifications で自分の口（getMe）を待つ間：見出し「お知らせ」・説明・写すボタン（押せない形・title なし）は出たまま、タブは無く棒の箱 1。答えでタブが出る", async ({
    page,
  }) => {
    const mk = await mockOps(page);
    const release = mk.hold("me");
    await holdApi(page, /\/api\/v1\/me\/notification-settings/);
    await openAt(page, owner.token, "/notifications");
    await expect(page.locator(`${NOTIFY} h1`)).toHaveText("お知らせ");
    await expect(page.locator(`${NOTIFY} .k-desc`)).toHaveText("ワークスペースごとに決める");
    const copy = page.getByRole("button", { name: "この設定をほかのワークスペースにも写す", exact: true });
    await expect(copy).toHaveAttribute("aria-disabled", "true");
    await expect(copy).not.toHaveAttribute("title");
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect(boxes(page)).toHaveCount(1);
    release();
    await expect(page.getByRole("tab").first()).toBeVisible();
  });

  test("K1405-UI-012 タブの中の知らせの口を待つ間：タブは出たまま・パネルに棒の箱 1。答え（503）でパネルに「もう一度読む」・棒 0", async ({
    page,
  }) => {
    await mockOps(page);
    const nt = await holdApi(page, /\/api\/v1\/me\/notification-settings/);
    await openAt(page, owner.token, "/notifications");
    await expect(page.getByRole("tab").first()).toBeVisible();
    await expect(page.getByRole("tabpanel").locator(".k-skel-box")).toHaveCount(1);
    nt.release(503);
    await expect(page.getByRole("button", { name: "もう一度読む", exact: true })).toBeVisible();
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1405-UI-013 /account で自分の口を待つ間：見出し「プロフィール」・説明は出たまま、棒の箱 3。答えで「自分」の区画・棒 0", async ({
    page,
  }) => {
    const mk = await mockOps(page);
    const release = mk.hold("me");
    await openAt(page, owner.token, "/account");
    await expect(page.locator(`${PROFILE} h1`)).toHaveText("プロフィール");
    await expect(page.locator(`${PROFILE} .k-desc`)).toHaveText("アカウント全体に効く");
    await expect(boxes(page)).toHaveCount(3);
    release();
    await expect(card(page, "自分")).toBeVisible();
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1405-UI-014 /mfa-setup で端末の口を待つ間：「入っている端末」「最近の安全の記録」の区画は出たまま・すべて切るは押せない形で title なし・両方の区画に棒・読み上げは 1 つ。答え（503）で棒 0", async ({
    page,
  }) => {
    await mockOps(page);
    const ss = await holdApi(page, /\/api\/v1\/me\/sessions$/);
    await openAt(page, owner.token, "/mfa-setup");
    const devices = card(page, "入っている端末");
    const all = devices.getByRole("button", { name: "この端末以外をすべて切る", exact: true });
    await expect(devices.locator(".k-page-loading-body")).toBeVisible();
    await expect(all).toHaveAttribute("aria-disabled", "true");
    await expect(all).not.toHaveAttribute("title");
    await expect(card(page, "最近の安全の記録").locator(".k-skel-bar")).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "読み込んでいます" })).toHaveCount(1);
    ss.release(503);
    await expect(devices.getByRole("button", { name: "もう一度読む", exact: true })).toBeVisible();
    await expect(page.locator(".k-page-loading-body")).toHaveCount(0);
  });

  test("K1405-UI-015 幅 375・768・1440 で記録・設定・メンバーの 1 人・お知らせの口を待つ間：見出しが見え、横溢れ 0（scrollWidth − clientWidth）", async ({
    page,
  }) => {
    const ops = await mockOps(page);
    const mk = await mockApi(page);
    for (const [path, h1] of [
      ["/audit", `${LOG} h1`],
      ["/settings/company", `${SET} h1`],
      [MEMBER_PATH, `${MEMBER} h1`],
      ["/notifications", `${NOTIFY} h1`],
    ] as const) {
      for (const width of [375, 768, 1440]) {
        const at = `${path} 幅 ${width}`;
        // 口を止めるのは頁ごと。次の頁へ移る前に全部放して棒が消えるのを待つ（止めたままの要求を残して頁を替えない・K-1562）
        const open = [ops.hold("audit"), ops.hold("settings"), ops.hold("me"), mk.hold("getMember")];
        await openLive(page, path, width);
        await expect(page.locator(h1), at).toBeVisible();
        await expect(loadingBody(page), at).toBeVisible();
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(over, at).toBe(0);
        for (const go of open) go();
        await expect(loadingBody(page), `${at}：放した後は棒 0`).toHaveCount(0);
      }
    }
  });
});

test.describe("K-1405 下絵の置き場", () => {
  test("K1405-UI-016 下絵の置き場 /dev/mock/v104-pages のこの葉の 6 つの状態が幅 1440 と 375 で開け、「この状態はまだありません」が出ず、棒の箱が見え、横溢れ 0", async ({
    page,
  }) => {
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 900 });
      for (const id of STATES) {
        expect((await page.goto(MOCK(id)))?.status(), id).toBe(200);
        await expect(page.locator(`[data-mock="${id}"]`), id).toBeVisible();
        await expect(page.getByText("この状態はまだありません", { exact: false }), id).toHaveCount(0);
        await expect(page.locator(".k-page-loading-body").first(), id).toBeVisible();
        expect(await overflowX(page), `${id} 幅 ${width}`).toBeLessThanOrEqual(0);
      }
    }
  });

  test("K1405-UI-017 記録の読み込み中：下絵 v104-pages-audit と本番の /audit（管理者・記録の口を待つ間）で、第 2 ナビの今の項目・見出し・補足・言葉の欄の数・札の字・棒の箱と行の数が同じ", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(MOCK("v104-pages-audit"));
    await expect(loadingBody(page)).toBeVisible();
    const drawn = await auditShape(page);
    const mk = await mockOps(page);
    const release = mk.hold("audit");
    await openLive(page, "/audit");
    await expect(wsName(page)).toHaveText(WS_NAME);
    await expect(loadingBody(page)).toBeVisible();
    expect(await auditShape(page)).toEqual(drawn);
    release();
    await expect(page.locator(`${LOG} .k-f10w-entry`)).toHaveCount(MORE.length);
    await expect(loadingBody(page)).toHaveCount(0);
  });

  test("K1405-UI-018 メンバーの 1 人の読み込み中：下絵 v104-pages-member と本番の /members/<id>（人の口を待つ間）で、第 2 ナビの今の項目・見出しの棒・頭のボタンの字と押せなさ・棒の箱の数が同じ", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(MOCK("v104-pages-member"));
    await expect(loadingBody(page)).toBeVisible();
    const drawn = await memberShape(page);
    const mk = await mockApi(page);
    const release = mk.hold("getMember");
    await openLive(page, MEMBER_PATH);
    await expect(wsName(page)).toHaveText(WS_NAME);
    await expect(loadingBody(page)).toBeVisible();
    expect(await memberShape(page)).toEqual(drawn);
    release();
    await expect(page.locator(`${MEMBER} h1`)).toHaveText("鈴木 一郎");
    await expect(loadingBody(page)).toHaveCount(0);
  });
});
