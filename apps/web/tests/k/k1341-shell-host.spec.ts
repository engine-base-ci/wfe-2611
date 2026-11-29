// K-1341「社内の外枠を根の 1 か所（ShellHost）に置き、中身だけを替える」の画面の試験（実 Chrome）。
//   元の話は K-1340（サイドバーのタブを押すとサイドバーごと一度消える）。外枠が画面ごとの部品の中に在り、移るたびに作り直されていた。
//   見張り：外枠の要素に印を置き（作り直すと消える）、描きの回ごとに左のメニューが在るかを数える。本文の口の答えは問わない。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1341.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { mockShell, pathsOf } from "./f7-shell-mock";
import { mockList, open } from "./list-mock";

const MENU = 'nav[aria-label="メニュー"]';
const BAR = "header.k-bar";

async function mark(page: Page) {
  await page.evaluate(
    ([menu, bar]) => {
      const w = window as unknown as Record<string, unknown>;
      (document.querySelector(menu!) as unknown as Record<string, unknown>)["__k1341"] = 1;
      (document.querySelector(bar!) as unknown as Record<string, unknown>)["__k1341"] = 1;
      w["__k1341miss"] = 0;
      const tick = () => {
        const el = document.querySelector(menu!);
        const r = el?.getBoundingClientRect();
        if (!el || !r || r.width <= 0) w["__k1341miss"] = Number(w["__k1341miss"]) + 1;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    [MENU, BAR],
  );
}
const kept = (page: Page) =>
  page.evaluate(
    ([menu, bar]) => ({
      menu: (document.querySelector(menu!) as unknown as Record<string, unknown> | null)?.["__k1341"] === 1,
      bar: (document.querySelector(bar!) as unknown as Record<string, unknown> | null)?.["__k1341"] === 1,
      miss: Number((window as unknown as Record<string, unknown>)["__k1341miss"] ?? -1),
    }),
    [MENU, BAR],
  );
async function openTickets(page: Page) {
  await mockList(page);
  const m = await mockShell(page, { approvals: 2 });
  await open(page, "/tickets");
  await expect(page.locator(MENU)).toBeVisible();
  await expect(page.locator("#k-main h1").first()).toBeVisible();
  return m;
}
const go = async (page: Page, name: string, path: string) => {
  await page.locator(MENU).getByRole("link", { name, exact: true }).click();
  await page.waitForURL((u) => u.pathname === path);
};

test("K1341-UI-001 /tickets → ［承認待ち］→ ［チケット］：左のメニューと上の帯は同じ要素のまま・無かった回 0", async ({ page }) => {
  await openTickets(page);
  await mark(page);
  await go(page, "承認待ち", "/approvals");
  await go(page, "チケット", "/tickets");
  await expect(page.locator("#k-main h1").first()).toBeVisible();
  expect(await kept(page)).toEqual({ menu: true, bar: true, miss: 0 });
});

test("K1341-UI-002 /tickets → ［承認待ち］：今いる項目が承認待ち・上の帯のいまの場所が承認待ちの画面の物", async ({ page }) => {
  await openTickets(page);
  await go(page, "承認待ち", "/approvals");
  await expect(page.locator(MENU).locator('[aria-current="page"]')).toHaveText(/承認待ち/);
  await expect(page.locator(BAR)).toContainText("承認待ち");
});

test("K1341-UI-003 承認待ちの口が答えないまま移る：本文が読み込み中の間も左のメニューと上の帯は同じ要素で出ている", async ({ page }) => {
  await openTickets(page);
  await page.route(/\/api\/v1\/approvals\/queue/, () => new Promise<void>(() => {}));
  await mark(page);
  await go(page, "承認待ち", "/approvals");
  await expect(page.locator(MENU)).toBeVisible();
  await expect(page.locator(BAR)).toBeVisible();
  const k = await kept(page);
  expect(k.menu && k.bar).toBe(true);
  expect(k.miss).toBe(0);
});

test("K1341-UI-004 はじめの設定の門が読んでいる間の /settings/credentials：左のメニューと上の帯は出ていて、本文の中が空", async ({ page }) => {
  await mockList(page);
  await mockShell(page);
  await page.route(/\/api\/auth-ext\/setup-state$/, () => new Promise<void>(() => {}));
  await open(page, "/settings/credentials");
  await expect(page.locator(MENU)).toBeVisible();
  await expect(page.locator(BAR)).toBeVisible();
  await expect(page.locator("#k-main")).toBeAttached();
  expect((await page.locator("#k-main").innerText()).trim()).toBe("");
});

test("K1341-UI-005 /tickets を開いた最初の HTML（JS が動く前）に左のメニューが在る", async ({ page }) => {
  await mockList(page);
  await mockShell(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  const res = await page.goto("/tickets");
  expect(res?.status()).toBe(200);
  const html = (await res?.text()) ?? "";
  expect(html).toMatch(/<nav[^>]*aria-label="メニュー"/);
});

test("K1341-UI-006 /tickets → ［承認待ち］→ ［チケット］：外枠の口 getShell は全部で 1 回", async ({ page }) => {
  const m = await openTickets(page);
  await go(page, "承認待ち", "/approvals");
  await go(page, "チケット", "/tickets");
  await expect(page.locator("#k-main h1").first()).toBeVisible();
  expect(pathsOf(m).filter((p) => p === "/api/v1/shell").length).toBe(1);
});

test("K1341-UI-007 表に無い道 /help：外枠は 1 つ（上の帯 1・左のメニュー 1）", async ({ page }) => {
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (r) => r.fulfill({ status: 401, contentType: "application/json", body: '{"code":"UNAUTHENTICATED"}' }));
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/help"))?.status()).toBe(200);
  await expect(page.locator("h1").first()).toBeVisible();
  const bars = await page.locator(BAR).count();
  const menus = await page.locator(MENU).count();
  expect(bars).toBeLessThanOrEqual(1);
  expect(menus).toBeLessThanOrEqual(1);
  expect(bars).toBe(menus);
});

const FORCED = { has_password: true, passkeys: [], two_factor: false, two_factor_required: true, mfa_pending: true };
const NORMAL = { has_password: true, passkeys: [], two_factor: true, two_factor_required: false, mfa_pending: false };
/** 2 段階を付けさせる形の見出し（入口の枠の SecurityForced・K-319） */
const forcedHead = (page: Page) => page.locator('[data-auth="mfa-forced"] h1');
/** 安全の口（GET /api/v1/me/security）を答え、読んだ数を数える */
async function mockSecurity(page: Page, data: Record<string, unknown>) {
  const m = { reads: 0 };
  await page.route(/\/api\/v1\/me\/security$/, (r) => {
    if (r.request().method() !== "GET") return r.fallback();
    m.reads += 1;
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data, meta: {} }) });
  });
  return m;
}

test("K1341-UI-008 登録の直後の 2 段階を付けさせる形（mfa_pending）の /mfa-setup：2 段階の形だと分かった後は、左のメニューと上の帯が 0", async ({ page }) => {
  await mockList(page);
  await mockShell(page);
  await mockSecurity(page, FORCED);
  await open(page, "/mfa-setup");
  await expect(forcedHead(page)).toHaveText("入り方を 1 つ足してください");
  await expect(page.locator(MENU)).toHaveCount(0);
  await expect(page.locator(BAR)).toHaveCount(0);
});

test("K1341-UI-009 ゲスト（外枠の口と役の口の答えの role_id が requester）の /tickets：今の形のまま外枠が出て（左のメニュー 1・上の帯 1）、役の答えの前と後で同じ要素", async ({ page }) => {
  await mockList(page);
  await mockShell(page, { roleId: "requester" });
  let answer: () => void = () => {};
  await page.route(/\/api\/auth-ext\/me$/, (r) =>
    new Promise<void>((res) => {
      answer = () =>
        res(
          r.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ data: { member_id: "g1", tenant_id: "t1", role_id: "requester", display_name: "ゲスト", scope_id: null } }),
          }),
        );
    }),
  );
  const me = page.waitForResponse(/\/api\/auth-ext\/me$/);
  await open(page, "/tickets");
  await expect(page.locator(MENU)).toBeVisible();
  await mark(page);
  answer();
  await me;
  await expect(page.locator(MENU)).toHaveCount(1);
  await expect(page.locator(BAR)).toHaveCount(1);
  expect(await kept(page)).toEqual({ menu: true, bar: true, miss: 0 });
});

test("K1341-UI-010 /mfa-setup（ふつうの形）→ 自分の設定の［預けたログイン情報］：左のメニューと上の帯は同じ要素のまま・無かった回 0", async ({ page }) => {
  await mockList(page);
  await mockShell(page);
  await mockSecurity(page, NORMAL);
  await page.route(/\/api\/auth-ext\/setup-state$/, (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { step: 6, total: 6 } }) }),
  );
  await open(page, "/mfa-setup");
  await expect(page.locator("#security-title")).toBeVisible();
  await expect(page.locator(MENU)).toBeVisible();
  await mark(page);
  await page.getByRole("link", { name: "預けたログイン情報", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/settings/credentials");
  await expect(page.locator(MENU)).toBeVisible();
  expect(await kept(page)).toEqual({ menu: true, bar: true, miss: 0 });
});

test("K1341-UI-011 2 段階を付けさせる形の /mfa-setup で外枠なしに替わっても、描き直しが続かない（安全の口の読みは 2 回以下・2 段階の形が出たまま）", async ({ page }) => {
  await mockList(page);
  await mockShell(page);
  const sec = await mockSecurity(page, FORCED);
  await open(page, "/mfa-setup");
  await expect(forcedHead(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.locator(MENU)).toHaveCount(0);
  await expect(forcedHead(page)).toBeVisible();
  expect(sec.reads).toBeGreaterThanOrEqual(1);
  expect(sec.reads).toBeLessThanOrEqual(2);
});

test("K1341-UI-012 2 段階を付けさせる形で 2 段階を付け、答えにコードが無い：同じ /mfa-setup で一覧が出て、外枠は道を離れるまで出ない・描き直しが続かない", async ({ page }) => {
  await mockList(page);
  await mockShell(page);
  let sec: Record<string, unknown> = { ...FORCED };
  let reads = 0;
  await page.route(/\/api\/v1\/me\/(security|two-factor\/enable|two-factor\/confirm)$/, (r) => {
    const path = new URL(r.request().url()).pathname;
    const method = r.request().method();
    const json = (status: number, data: unknown) =>
      r.fulfill({ status, contentType: "application/json", body: JSON.stringify({ data, meta: {} }) });
    if (method === "GET" && path.endsWith("/me/security")) {
      reads += 1;
      return json(200, sec);
    }
    if (method === "POST" && path.endsWith("/two-factor/enable"))
      return json(201, { otpauth_uri: "otpauth://totp/Kaname:k1341?secret=JBSWY3DPEHPK3PXP&issuer=Kaname", secret: "JBSWY3DPEHPK3PXP" });
    if (method === "POST" && path.endsWith("/two-factor/confirm")) {
      sec = { ...NORMAL };
      return json(201, { backup_codes: null, token: null });
    }
    return r.fallback();
  });
  await open(page, "/mfa-setup");
  await expect(forcedHead(page)).toBeVisible();
  await page.locator('[data-part="auth-box"] .k-auth-choice', { hasText: "2 段階認証を付ける" }).click();
  const check = page.getByRole("dialog", { name: "本人か確かめます" });
  await check.getByLabel("パスワード", { exact: true }).fill("correct-horse-battery-1");
  await check.getByRole("button", { name: "確かめる" }).click();
  await page.getByLabel("確認のコード 1 けた目").click();
  await page.keyboard.type("123456");
  await expect(page.locator("#security-title")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("#security-title")).toBeVisible();
  await expect(page.locator(MENU)).toHaveCount(0);
  await expect(page).toHaveURL(/\/mfa-setup/);
  expect(reads).toBeLessThanOrEqual(3);
});
