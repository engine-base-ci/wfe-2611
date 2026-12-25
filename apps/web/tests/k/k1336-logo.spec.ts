// K-1336「ロゴの部品（積み石）を作り、入口の枠・運営のログイン・運営の外枠の仮のロゴ（「K」の四角）を置き換える」の画面の試験（実 Chrome）。
//   正の絵：04_design/logo/kit/kaname-logo-kit.html の横組み・シンボル。色は正本のトークン（石＝primary・上の石＝brand-mint・K-1335）。
//   入口の枠は口を呼ばない（/api は 599）。運営は ops-mock.ts の mockOps の後に signInOps で入る。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1336.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { bridgeRow, loginAs, signupViaApi } from "../_lib/api";
import { mockShell } from "./f7-shell-mock";
import { mockList, open } from "./list-mock";
import { local, mockOps, signInOps } from "./ops-mock";

const MINT = "rgb(60, 200, 168)";
const NAVY = "rgb(34, 52, 92)";
const NAVY_DARK = "rgb(157, 181, 232)";

async function guard(page: Page) {
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (r) => r.fulfill({ status: 599, body: "入口の枠の試験は口を呼ばない" }));
}
async function openAuth(page: Page, path: string, width = 1440) {
  await guard(page);
  await page.setViewportSize({ width, height: 900 });
  expect((await page.goto(path))?.status()).toBe(200);
  await page.evaluate(() => document.fonts.ready);
}
/** ロゴの中の石の塗り（上の石 data-top が先頭・残りは描いた順）と名前の線の塗り */
async function fills(page: Page, root: string) {
  return page.locator(root).evaluate((el) => {
    const stones = [...el.querySelectorAll(".k-brand-stone")].map((s) => ({
      top: s.hasAttribute("data-top"),
      fill: getComputedStyle(s).fill,
      w: s.getBoundingClientRect().width,
    }));
    const word = el.querySelector(".k-brand-word");
    return { stones, word: word ? getComputedStyle(word).fill : null };
  });
}
/** 字が「K」だけの要素の数（仮のロゴの四角） */
const lonelyK = (page: Page, root: string) =>
  page
    .locator(root)
    .evaluate(
      (el) =>
        [...el.querySelectorAll("*")].filter((e) => e.children.length === 0 && e.textContent?.trim() === "K").length,
    );
const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function expectLogo(page: Page, root: string, ink: string) {
  await expect(page.locator(`${root} .k-brand-logo`)).toHaveCount(1);
  const f = await fills(page, `${root} .k-brand-logo`);
  expect(f.stones).toHaveLength(3);
  expect(f.stones.filter((s) => s.top).map((s) => s.fill)).toEqual([MINT]);
  expect(f.stones.filter((s) => !s.top).map((s) => s.fill)).toEqual([ink, ink]);
  expect(f.word).toBe(ink);
  expect(await lonelyK(page, root)).toBe(0);
  await expect(page.locator(`${root} .k-auth-mark`)).toHaveCount(0);
  await expect(page.locator(root)).toContainText("Kaname");
  if (root !== ".k-auth-logo") return;
  // 入口の枠：名前入りの高さは正本の段 28px。枠（.k-auth）は縦に真ん中へ寄せるので、ロゴの上と足元の下の余白は同じ（キャンバスとの突き合わせは y を入口の箱から比べるので、ここで高さと寄せを見る・K-1336）
  // 測る 3 つ（枠・頭・ロゴ）が見えるのを待ってから測る（ページの中の querySelector は待たない・K1354-MEAS-006）
  await expect(page.locator(".k-auth")).toBeVisible();
  await expect(page.locator(".k-auth-logo")).toBeVisible();
  await expect(page.locator(".k-auth-logo .k-brand-logo")).toBeVisible();
  const g = await page.evaluate(() => {
    const frame = document.querySelector(".k-auth")!.getBoundingClientRect();
    const logo = document.querySelector(".k-auth-logo .k-brand-logo")!.getBoundingClientRect();
    const head = document.querySelector(".k-auth-logo")!.getBoundingClientRect();
    const last = document.querySelector(".k-auth")!.lastElementChild!.getBoundingClientRect();
    return { h: logo.height, top: head.top - frame.top, bottom: frame.bottom - last.bottom };
  });
  expect(Math.abs(g.h - 28)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(g.top - g.bottom)).toBeLessThanOrEqual(2);
}

test("K1336-UI-001 /login の頭は積み石の印と名前の線：石 3 つ（上がミント・ほかと名前が紺）・「K」の四角が無い・字の中身に Kaname", async ({
  page,
}) => {
  await openAuth(page, "/login");
  await expectLogo(page, ".k-auth-logo", NAVY);
});

test("K1336-UI-002 暗いテーマの /login：上の石はミントのまま・ほかの石と名前は暗いテーマの primary", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "k-theme", value: "dark", url: String(baseURL) }]);
  await openAuth(page, "/login");
  await expectLogo(page, ".k-auth-logo", NAVY_DARK);
});

test("K1336-UI-003 /signup の頭も同じロゴ（石 3 つ・名前の線・「K」の四角が無い）", async ({ page }) => {
  await openAuth(page, "/signup");
  await expectLogo(page, ".k-auth-logo", NAVY);
});

test("K1336-UI-004 運営の /ops（幅 1440）：左のメニューの頭が石 3 つの印・Kaname と運営の字・「K」の四角と .k-op-mark が無い", async ({
  page,
  baseURL,
}) => {
  await mockOps(page);
  await signInOps(page, local(baseURL), "/ops", 1440);
  const top = page.locator(".k-nav-top").first();
  await expect(top.locator(".k-brand-stone")).toHaveCount(3);
  await expect(top).toContainText("Kaname");
  await expect(top).toContainText("運営");
  expect(await lonelyK(page, ".k-nav-top")).toBe(0);
  await expect(page.locator(".k-op-mark")).toHaveCount(0);
});

test("K1336-UI-005 運営の /ops（幅 375）：上の帯の印が石 3 つの SVG・「K」だけの要素が無い", async ({
  page,
  baseURL,
}) => {
  await mockOps(page);
  await signInOps(page, local(baseURL), "/ops", 375);
  const bar = page.locator("header.k-bar").first();
  await expect(bar.locator(".k-brand-stone")).toHaveCount(3);
  expect(await lonelyK(page, "header.k-bar")).toBe(0);
  await expect(page.locator(".k-op-mark")).toHaveCount(0);
});

test("K1336-UI-006 運営のログイン /ops/login：頭にロゴ 1 つと「運営」の札・「K」の四角が無い", async ({ page }) => {
  await openAuth(page, "/ops/login");
  await expect(page.locator(".k-auth-logo .k-brand-logo")).toHaveCount(1);
  await expect(page.locator(".k-auth-logo .k-op-tag")).toHaveText("運営");
  expect(await lonelyK(page, ".k-auth-logo")).toBe(0);
});

for (const w of [320, 768, 1024, 1440]) {
  test(`K1336-UI-007 幅 ${w}：/login と /ops で横に溢れない・印の石が潰れていない`, async ({ page, baseURL }) => {
    await openAuth(page, "/login", w);
    expect(await overflowX(page)).toBe(0);
    const a = await fills(page, ".k-auth-logo .k-brand-logo");
    expect(a.stones.every((s) => s.w > 0)).toBe(true);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mockOps(page);
    await signInOps(page, local(baseURL), "/ops", w);
    expect(await overflowX(page)).toBe(0);
    const stones = await page
      .locator(".k-brand-stone:visible")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
    expect(stones.length).toBeGreaterThanOrEqual(3);
    expect(stones.every((x) => x > 0)).toBe(true);
  });
}

// K-1680（2026-12-25 決める人）：いちばん下は「印だけ 20」から「印と名前の横並び」に替わった。細いレール（畳んだとき・1023 以下）は印だけ
test("K1336-UI-008 社内・/tickets：左のメニューのいちばん後ろに横並びのロゴ（石 3 つ・その右に名前の線・はみ出さない・aria-hidden）・細いレールでは印だけが真ん中・頭は会社の印のまま・幅 375 の下のタブには出さない", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page);
  await open(page, "/tickets", 1440);
  const menu = page.locator('nav[aria-label="メニュー"]');
  await expect(menu).toBeVisible();
  const read = () =>
    menu.evaluate((nav) => {
      const brand = nav.querySelector(".k-nav-brand")!;
      const nr = nav.getBoundingClientRect();
      const br = brand.getBoundingClientRect();
      const stone = brand.querySelector(".k-brand-symbol")!.getBoundingClientRect();
      const word = brand.querySelector(".k-brand-wordmark")!.getBoundingClientRect();
      return {
        isLast: nav.lastElementChild === brand,
        stones: brand.querySelectorAll(".k-brand-stone").length,
        hidden: brand.getAttribute("aria-hidden") === "true",
        wordShown: word.width > 0,
        wordRight: word.width > 0 && word.left >= stone.right,
        // K-1900：印と名前の間は 4（前は 10 で空きすぎに見えた）。名前が出ていない時は見ない
        gapTight: word.width > 0 ? word.left - stone.right <= 4.5 : null,
        inside: br.left >= nr.left && Math.max(stone.right, word.right) <= nr.right && br.bottom <= nr.bottom,
        centered: Math.abs((stone.left + stone.right) / 2 - (nr.left + nr.right) / 2) <= 2,
        head: !!document.querySelector(".k-ws-mark"),
      };
    });
  const base = { isLast: true, stones: 3, hidden: true, inside: true, head: true };
  expect(await read()).toEqual({ ...base, wordShown: true, wordRight: true, gapTight: true, centered: false });
  await page.setViewportSize({ width: 900, height: 900 });
  await expect.poll(read).toEqual({ ...base, wordShown: false, wordRight: false, gapTight: null, centered: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator('nav[aria-label="下のタブ"]')).toBeVisible();
  await expect(page.locator('nav[aria-label="下のタブ"] .k-brand-stone')).toHaveCount(0);
});

test("K1336-UI-009 はじめの設定の頭（/onboard/interview・wizard-layout）：印が石 3 つ・上がミント・前の放射の線の印が無い", async ({
  page,
}) => {
  const u = await signupViaApi();
  await loginAs(page, u.token);
  await bridgeRow(u);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/onboard/interview");
  const head = page.locator('[data-frame="wizard"] header').first();
  await expect(head).toBeVisible({ timeout: 15_000 });
  const f = await head.evaluate((el) => ({
    stones: [...el.querySelectorAll(".k-brand-stone")].map((s) => ({
      top: s.hasAttribute("data-top"),
      fill: getComputedStyle(s).fill,
    })),
    radial: el.querySelectorAll('path[d^="M12 12 3 5"]').length,
  }));
  expect(f.stones).toHaveLength(3);
  expect(f.stones.filter((s) => s.top).map((s) => s.fill)).toEqual([MINT]);
  expect(f.radial).toBe(0);
});
