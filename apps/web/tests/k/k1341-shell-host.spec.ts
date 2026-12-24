// K-1341「社内の外枠を根の 1 か所（ShellHost）に置き、中身だけを替える」の画面の試験（実 Chrome）。
//   元の話は K-1340（サイドバーのタブを押すとサイドバーごと一度消える）。外枠が画面ごとの部品の中に在り、移るたびに作り直されていた。
//   見張り：外枠の要素に印を置き（作り直すと消える）、描きの回ごとに左のメニューが在るかを数える。本文の口の答えは問わない。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1341.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { mockNotices, mockSearch, mockShell, pathCalls, SALES } from "./f7-shell-mock";
import { gate, item, mockList, ok, open } from "./list-mock";
import { expectArrived } from "../_lib/arrive";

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
// 左のメニューの行き先は、数の印（aria-label「N 件」・本線の前から）があると名前が「承認待ち 2 件」になる。名前の頭と数の印だけを許して当てる（前例 k138-shell.spec.ts の /^承認待ち/）
const navName = (name: string) => new RegExp(`^${name}(\\s*\\d+\\s*件)?$`);
const go = async (page: Page, name: string, path: string) => {
  await page
    .locator(MENU)
    .getByRole("link", { name: navName(name) })
    .click();
  await page.waitForURL((u) => u.pathname === path);
};

test("K1341-UI-001 /tickets → ［承認待ち］→ ［チケット］：左のメニューと上の帯は同じ要素のまま・無かった回 0", async ({
  page,
}) => {
  await openTickets(page);
  await mark(page);
  await go(page, "承認待ち", "/approvals");
  await go(page, "チケット", "/tickets");
  await expect(page.locator("#k-main h1").first()).toBeVisible();
  expect(await kept(page)).toEqual({ menu: true, bar: true, miss: 0 });
});

test("K1341-UI-002 /tickets → ［承認待ち］：今いる項目が承認待ち・上の帯のいまの場所が承認待ちの画面の物", async ({
  page,
}) => {
  await openTickets(page);
  await go(page, "承認待ち", "/approvals");
  await expect(page.locator(MENU).locator('[aria-current="page"]')).toHaveText(/承認待ち/);
  await expect(page.locator(BAR)).toContainText("承認待ち");
});

test("K1341-UI-003 承認待ちの口が答えないまま移る：本文が読み込み中の間も左のメニューと上の帯は同じ要素で出ている", async ({
  page,
}) => {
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

// K-1576（決める人の決め 2026-12-24「そろえる」）：門が読む間の本文は空でなく、ほかの頁と同じ読み込み中の形
test("K1341-UI-004 はじめの設定の門が読んでいる間の /settings/credentials：左のメニューと上の帯は出ていて、本文は共通の読み込み中の形だけ", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page);
  await page.route(/\/api\/auth-ext\/setup-state$/, () => new Promise<void>(() => {}));
  await open(page, "/settings/credentials");
  await expect(page.locator(MENU)).toBeVisible();
  await expect(page.locator(BAR)).toBeVisible();
  await expect(page.locator("#k-main")).toBeAttached();
  await expect(page.locator('#k-main .k-page-loading-body[aria-busy="true"]')).toHaveCount(1);
  expect((await page.locator("#k-main").innerText()).trim()).toBe("読み込んでいます…");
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
  await expect.poll(() => pathCalls(m).filter((p) => p === "/api/v1/shell").length).toBe(1);
});

test("K1341-UI-007 表に無い道 /help：外枠は 1 つ（上の帯 1・左のメニュー 1）", async ({ page }) => {
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (r) =>
    r.fulfill({ status: 401, contentType: "application/json", body: '{"code":"UNAUTHENTICATED"}' }),
  );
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

test("K1341-UI-008 登録の直後の 2 段階を付けさせる形（mfa_pending）の /mfa-setup：2 段階の形だと分かった後は、左のメニューと上の帯が 0", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page);
  await mockSecurity(page, FORCED);
  await open(page, "/mfa-setup");
  await expect(forcedHead(page)).toHaveText("入り方を 1 つ足してください");
  await expect(page.locator(MENU)).toHaveCount(0);
  await expect(page.locator(BAR)).toHaveCount(0);
});

test("K1341-UI-009 ゲスト（外枠の口と役の口の答えの role_id が requester）の /tickets：今の形のまま外枠が出て（左のメニュー 1・上の帯 1）、役の答えの前と後で同じ要素", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page, { roleId: "requester" });
  // 役の口の答えは試験が放すまで止める。放す約束（gate）は口を止める前に作り、届いた問い合わせの数を数える。
  //   届いて止まったのを確かめてから放す（役の答えは、問い合わせが止まっている間に印を付けた後に返る）。放した後に届いた問い合わせも同じ約束を見てすぐ答える
  const held = gate();
  let asked = 0;
  await page.route(/\/api\/auth-ext\/me$/, async (r) => {
    asked += 1;
    await held.wait;
    await r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          member_id: "g1",
          tenant_id: "t1",
          role_id: "requester",
          display_name: "ゲスト",
          scope_id: null,
        },
      }),
    });
  });
  const me = page.waitForResponse(/\/api\/auth-ext\/me$/);
  await open(page, "/tickets");
  await expect(page.locator(MENU)).toBeVisible();
  await mark(page);
  await expect.poll(() => asked, "役の口の問い合わせが届いて止まっている").toBeGreaterThan(0);
  held.open();
  await me;
  await expect(page.locator(MENU)).toHaveCount(1);
  await expect(page.locator(BAR)).toHaveCount(1);
  expect(await kept(page)).toEqual({ menu: true, bar: true, miss: 0 });
});

test("K1341-UI-010 /mfa-setup（ふつうの形）→ 自分の設定の［預けたログイン情報］：左のメニューと上の帯は同じ要素のまま・無かった回 0", async ({
  page,
}) => {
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

test("K1341-UI-011 2 段階を付けさせる形の /mfa-setup で外枠なしに替わっても、描き直しが続かない（安全の口の読みは 2 回以下・2 段階の形が出たまま）", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page);
  const sec = await mockSecurity(page, FORCED);
  await open(page, "/mfa-setup");
  await expect(forcedHead(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.locator(MENU)).toHaveCount(0);
  await expect(forcedHead(page)).toBeVisible();
  await expect.poll(() => sec.reads).toBeGreaterThanOrEqual(1);
  await expect.poll(() => sec.reads).toBeLessThanOrEqual(2);
});

test("K1341-UI-012 2 段階を付けさせる形で 2 段階を付け、答えにコードが無い：同じ /mfa-setup で一覧が出て、外枠は道を離れるまで出ない・描き直しが続かない", async ({
  page,
}) => {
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
      return json(201, {
        otpauth_uri: "otpauth://totp/Kaname:k1341?secret=JBSWY3DPEHPK3PXP&issuer=Kaname",
        secret: "JBSWY3DPEHPK3PXP",
      });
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
  await expectArrived(page, /\/mfa-setup/);
  await expect.poll(() => reads).toBeLessThanOrEqual(3);
});

// ---- 外枠が残るようになって、外枠の中で開いたまま移る物（狭い幅の引き出し・帯の探す欄）と、外枠の外に出す分かれ道（権限で見えない・落ちた画面） ----

const TABS = 'nav[aria-label="下のタブ"]';
const SHEET = "#k-sheet";
/** 狭い幅では左のメニューが出ない（display: none）。印は下のタブと上の帯に置き、作り直すと消える */
async function markNarrow(page: Page) {
  await page.evaluate(
    ([tabs, bar]) => {
      (document.querySelector(tabs!) as unknown as Record<string, unknown>)["__k1341n"] = 1;
      (document.querySelector(bar!) as unknown as Record<string, unknown>)["__k1341n"] = 1;
    },
    [TABS, BAR],
  );
}
const keptNarrow = (page: Page) =>
  page.evaluate(
    ([tabs, bar]) => ({
      tabs: (document.querySelector(tabs!) as unknown as Record<string, unknown> | null)?.["__k1341n"] === 1,
      bar: (document.querySelector(bar!) as unknown as Record<string, unknown> | null)?.["__k1341n"] === 1,
    }),
    [TABS, BAR],
  );
async function openNarrow(page: Page, path = "/tickets") {
  await mockList(page);
  await mockShell(page, { approvals: 2 });
  await open(page, path, 375);
  await expect(page.locator(TABS)).toBeVisible();
  await expect(page.locator("#k-main h1").first()).toBeVisible();
}
/** 文書の中の main の数（開発の画面の誤りの重ね（影の木）は数えない） */
const mains = (page: Page) => page.evaluate(() => document.querySelectorAll("main").length);

test("K1341-UI-013 幅 375：下のタブの［メニュー］で開いた引き出しの［承認待ち］を押すと /approvals へ移り、移った後は引き出しが閉じている（下のタブと上の帯は同じ要素のまま）", async ({
  page,
}) => {
  await openNarrow(page);
  await markNarrow(page);
  const menuBtn = page.locator(TABS).getByRole("button", { name: "メニュー", exact: true });
  await menuBtn.click();
  await expect(page.locator(SHEET)).toBeVisible();
  await page
    .locator(SHEET)
    .getByRole("link", { name: /^承認待ち/ })
    .first()
    .click();
  await page.waitForURL((u) => u.pathname === "/approvals");
  await expect(page.locator("#approvals-title")).toBeVisible();
  await expect(page.locator(SHEET)).toHaveCount(0);
  await expect(menuBtn).toHaveAttribute("aria-expanded", "false");
  expect(await keptNarrow(page)).toEqual({ tabs: true, bar: true });
});

test("K1341-UI-014 幅 375：上の帯の［探す］で探す欄を開いたまま、ブラウザの［戻る］で前の道へ移ると、移った後は探す欄が閉じている（帯は同じ要素のまま）", async ({
  page,
}) => {
  await openNarrow(page);
  await page.locator(TABS).getByRole("link", { name: /^承認/ }).first().click();
  await page.waitForURL((u) => u.pathname === "/approvals");
  await expect(page.locator("#approvals-title")).toBeVisible();
  await markNarrow(page);
  await page.locator(BAR).getByRole("button", { name: "探す", exact: true }).click();
  await expect(page.locator(BAR)).toHaveAttribute("data-searching", "true");
  await page.locator(BAR).locator('input[name="q"]').fill("承認");
  await expect(page.locator("section.k-f7-search")).toBeVisible();
  await page.goBack();
  await page.waitForURL((u) => u.pathname === "/tickets");
  await expect(page.locator("#k-main h1").first()).toBeVisible();
  await expect(page.locator(BAR)).not.toHaveAttribute("data-searching", /.*/);
  await expect(page.locator("section.k-f7-search")).toHaveCount(0);
  await expect(page.locator(".k-f7-search-scrim")).toHaveCount(0);
  expect(await keptNarrow(page)).toEqual({ tabs: true, bar: true });
});

test("K1341-UI-015 見られる役でない人（役 viewer）の /settings/credentials：「この権限では見えない」が外枠なしで出る（左のメニュー 0・上の帯 0・main は 1 つ）", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page, { roleId: "viewer" });
  await page.route(/\/api\/auth-ext\/setup-state$/, (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { step: 6, total: 6 } }) }),
  );
  await page.route(/\/api\/auth-ext\/me$/, (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: { member_id: "v1", tenant_id: "t1", role_id: "viewer", display_name: "見る人", scope_id: null },
      }),
    }),
  );
  await open(page, "/settings/credentials");
  await expect(page.locator('[data-state="forbidden"] h1')).toHaveText("この権限では見えない");
  await expect(page.locator(MENU)).toHaveCount(0);
  await expect(page.locator(BAR)).toHaveCount(0);
  expect(await mains(page)).toBe(1);
});

test("K1341-UI-016 表の道の頁が描く途中で落ちる（/approvals の行が null で描けない）：根のエラーの画面（読み込めませんでした。）が外枠なしで出る（左のメニュー 0・上の帯 0・main は 1 つ）", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page);
  // 行の形でない答え（null の行）を返すと、承認待ちの一覧の部品が行を読むところで落ち、根の app/error.tsx が出る
  await page.route(/\/api\/v1\/approvals\/queue/, (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: [null], meta: { counts: { total: 1 }, cursor: null } }),
    }),
  );
  await open(page, "/approvals");
  await expect(page.locator(".k-error-page h1")).toContainText("読み込めませんでした");
  await expect(page.locator(MENU)).toHaveCount(0);
  await expect(page.locator(BAR)).toHaveCount(0);
  expect(await mains(page)).toBe(1);
});

test("K1341-UI-017 幅 375：上の帯の［探す］で探す欄を開いて打ち、出た結果（行き先 /approvals）を押すと /approvals へ移り、移った後は上の帯が探す欄の形のまま残らない（帯は同じ要素のまま）", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page, { approvals: 2 });
  const sm = await mockSearch(page, [
    { kind: "knowledge", id: "k1341-hit", title: "承認の決まり", snippet: "承認待ちの見方", url: "/approvals" },
  ]);
  await open(page, "/tickets", 375);
  await expect(page.locator(TABS)).toBeVisible();
  await expect(page.locator("#k-main h1").first()).toBeVisible();
  await markNarrow(page);
  await page.locator(BAR).getByRole("button", { name: "探す", exact: true }).click();
  await expect(page.locator(BAR)).toHaveAttribute("data-searching", "true");
  await page.locator(BAR).locator('input[name="q"]').fill("承認");
  await expect.poll(() => sm.calls.length).toBeGreaterThanOrEqual(1);
  const hit = page.locator("section.k-f7-search .k-f7-hit");
  await expect(hit).toHaveCount(1);
  await hit.click();
  await page.waitForURL((u) => u.pathname === "/approvals");
  await expect(page.locator("#approvals-title")).toBeVisible();
  await expect(page.locator(BAR)).not.toHaveAttribute("data-searching", /.*/);
  await expect(page.locator("section.k-f7-search")).toHaveCount(0);
  expect(await keptNarrow(page)).toEqual({ tabs: true, bar: true });
});

test("K1341-UI-018 幅 1440：/tickets → ［承認待ち］で移り、鈴で知らせの箱を開いたまま［戻る］：/tickets に戻った後は知らせの箱が 0・鈴の aria-expanded が false（左のメニューと上の帯は同じ要素のまま）", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page, { approvals: 2, unread: 0 });
  await mockNotices(page, []);
  await open(page, "/tickets");
  await expect(page.locator(MENU)).toBeVisible();
  await go(page, "承認待ち", "/approvals");
  await expect(page.locator("#approvals-title")).toBeVisible();
  await mark(page);
  const bell = page.locator(`${BAR} .k-bell`);
  await bell.click();
  await expect(page.locator("section.k-f7-notice")).toBeVisible();
  await page.goBack();
  await page.waitForURL((u) => u.pathname === "/tickets");
  await expect(page.locator("#k-main h1").first()).toBeVisible();
  await expect(page.locator("section.k-f7-notice")).toHaveCount(0);
  await expect(bell).toHaveAttribute("aria-expanded", "false");
  expect(await kept(page)).toEqual({ menu: true, bar: true, miss: 0 });
});

test("K1341-UI-019 幅 375：引き出しで、いまと同じ行き先の［チケット］（/tickets）を押すと、道は /tickets のまま引き出しが閉じる（［メニュー］の aria-expanded が false）", async ({
  page,
}) => {
  await openNarrow(page);
  const menuBtn = page.locator(TABS).getByRole("button", { name: "メニュー", exact: true });
  await menuBtn.click();
  await expect(page.locator(SHEET)).toBeVisible();
  await page
    .locator(SHEET)
    .getByRole("link", { name: /^チケット/ })
    .first()
    .click();
  await expect(page.locator(SHEET)).toHaveCount(0);
  await expect(menuBtn).toHaveAttribute("aria-expanded", "false");
  expect(new URL(page.url()).pathname).toBe("/tickets");
});

test("K1341-UI-020 /mfa-setup が描けない答えで落ちて根のエラーの画面（外枠なし）が出た後、答えを直して［もう一度］：同じ道で一覧が出て、外枠が戻る（左のメニュー 1・上の帯 1・main は 1 つ）", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page);
  // 描けない形（passkeys が並びでなく字）を返す間は、頁が作り直されるたびに落ちる（to-state.ts が並びとして読む）。押す前に正しい形へ替える
  let fixed = false;
  await page.route(/\/api\/v1\/me\/security$/, (r) => {
    if (r.request().method() !== "GET") return r.fallback();
    const data = fixed ? NORMAL : { ...NORMAL, passkeys: "broken" };
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data, meta: {} }) });
  });
  await open(page, "/mfa-setup");
  const err = page.locator(".k-error-page");
  await expect(err.locator("h1")).toContainText("読み込めませんでした");
  await expect(page.locator(MENU)).toHaveCount(0);
  fixed = true;
  // 開発の画面の誤りの重ね（影の木）が上に出ていても押せるよう、押す事件をボタンに直に送る
  await err.getByRole("button", { name: "もう一度", exact: true }).dispatchEvent("click");
  await expect(page.locator("#security-title")).toBeVisible();
  await expect(page.locator(MENU)).toHaveCount(1);
  await expect(page.locator(BAR)).toHaveCount(1);
  await expectArrived(page, /\/mfa-setup$/);
  expect(await mains(page)).toBe(1);
});

/** /tickets → ［承認待ち］で移ってから印を置く（［戻る］で /tickets に戻る形を作る） */
async function toApprovals(page: Page) {
  await open(page, "/tickets");
  await expect(page.locator(MENU)).toBeVisible();
  await go(page, "承認待ち", "/approvals");
  await expect(page.locator("#approvals-title")).toBeVisible();
  await mark(page);
}
async function backToTickets(page: Page) {
  await page.goBack();
  await page.waitForURL((u) => u.pathname === "/tickets");
  await expect(page.locator("#k-main h1").first()).toBeVisible();
}

test("K1341-UI-021 幅 1440：/approvals で自分のメニュー（button.k-me）を開いたまま［戻る］：/tickets に戻った後は箱（role=menu）が 0・aria-expanded が false（左のメニューと上の帯は同じ要素のまま）", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page, { approvals: 2 });
  await toApprovals(page);
  const me = page.locator(`${BAR} button.k-me`);
  await me.click();
  await expect(page.locator('[role="menu"]')).toBeVisible();
  await backToTickets(page);
  await expect(page.locator('[role="menu"]')).toHaveCount(0);
  await expect(me).toHaveAttribute("aria-expanded", "false");
  expect(await kept(page)).toEqual({ menu: true, bar: true, miss: 0 });
});

test("K1341-UI-022 幅 1440：/approvals で左のメニューの保存した条件の［今週の提案の操作］（…）を開いたまま［戻る］：/tickets に戻った後は箱（role=menu）が 0・aria-expanded が false", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page, {
    approvals: 2,
    savedViews: [
      {
        id: "33333333-0000-4000-8000-000000001341",
        name: "今週の提案",
        share: "self",
        scope_id: SALES,
        filters: {},
        columns: [],
        density: "normal",
        can_edit: true,
      },
    ],
  });
  await toApprovals(page);
  const more = page.locator(MENU).getByRole("button", { name: "今週の提案の操作", exact: true });
  await more.click();
  await expect(page.locator('[role="menu"]')).toBeVisible();
  await backToTickets(page);
  await expect(page.locator('[role="menu"]')).toHaveCount(0);
  await expect(more).toHaveAttribute("aria-expanded", "false");
  expect(await kept(page)).toEqual({ menu: true, bar: true, miss: 0 });
});

/** /tickets を空の一覧で開き、一覧の口（GET /api/v1/tickets の一覧）を数える。made を true にした後の答えは作った 1 件 */
async function openCountingList(page: Page) {
  const st = { made: false, calls: 0, inflight: 0 };
  // 流れている口（/api/）の数。0 になってから一覧の口の数を見る（同じ文書の中の移りでは networkidle が待ちにならない）
  const isApi = (u: string) => new URL(u).pathname.startsWith("/api/");
  page.on("request", (r) => {
    if (isApi(r.url())) st.inflight += 1;
  });
  const done = (r: { url(): string }) => {
    if (isApi(r.url())) st.inflight -= 1;
  };
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  await mockList(page, {
    list: () => {
      st.calls += 1;
      return ok(st.made ? [item(7, { title: "作った 1 件" })] : [], { next_cursor: null });
    },
  });
  await mockShell(page, { approvals: 2 });
  await open(page, "/tickets");
  await expect(page.locator(MENU)).toBeVisible();
  await expect(page.getByText("まだチケットはありません")).toBeVisible();
  return st;
}
/** 左のメニューの［チケットを作る］で作る面を開く（show(true)・道は /tickets?new=1 に替わるが外枠の木は替えない） */
async function openCreate(page: Page) {
  await page.locator(MENU).getByRole("button", { name: "チケットを作る", exact: true }).click();
  await expect(page.getByRole("region", { name: "チケットを作る", exact: true })).toBeVisible();
}

test("K1341-UI-023 /tickets で左のメニューの［チケットを作る］で作る面を開き、左のメニューの［チケット］：作る面が消えて一覧が出て作った 1 件が出る・戻った後の一覧の口はちょうど 1 回", async ({
  page,
}) => {
  const st = await openCountingList(page);
  await openCreate(page);
  st.made = true;
  st.calls = 0;
  await page
    .locator(MENU)
    .getByRole("link", { name: navName("チケット") })
    .click();
  await page.waitForURL((u) => u.pathname === "/tickets" && !u.searchParams.has("new"));
  await expect(page.getByRole("region", { name: "チケットを作る", exact: true })).toHaveCount(0);
  await expect(page.locator("#k-main")).toContainText("作った 1 件");
  await expect.poll(() => st.inflight).toBe(0);
  await expect.poll(() => st.calls).toBe(1);
});

test("K1341-UI-024 /tickets で左のメニューの［チケットを作る］で作る面を開き、［下書きのまま閉じる］：一覧が出て、閉じた後の一覧の口はちょうど 1 回", async ({
  page,
}) => {
  const st = await openCountingList(page);
  await openCreate(page);
  st.made = true;
  st.calls = 0;
  await page.getByRole("button", { name: "下書きのまま閉じる", exact: true }).click();
  await expect(page.getByRole("region", { name: "チケットを作る", exact: true })).toHaveCount(0);
  await expect(page.locator("#k-main")).toContainText("作った 1 件");
  await expect.poll(() => st.inflight).toBe(0);
  await expect.poll(() => st.calls).toBe(1);
});
