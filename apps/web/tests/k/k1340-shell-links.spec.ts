// K-1340「左のメニューの行き先をアプリの中の移り（next/link）に替え、頁を読み直さない」の画面の試験（実 Chrome）。
//   v1.0.2 のバグ（2026-11-29 決める人が踏んだ）：サイドバーのタブを押すと、サイドバーごと一度消えてから次の画面が出る。
//   元：左のメニューの項目が素の <a href> で、押すと文書をまるごと読み直していた。前の試験は道を直に開くだけで、移る間を見ていなかった。
//   見張り：押す前に window.__k1340 を置き（読み直すと消える）、描きの回ごとに左のメニューが在るかを数える。
//   本文の口の答えは問わない（外枠だけを見る）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1340.md の表と 1 対 1
//   v1.0.6.1（K-1563・D-192.1）：運営の左のメニューはできることに無い項目を出さない。UI-004・007 が押す［お知らせ］は notice を持つ人にだけ出るので、
//   運営の外枠の答えを既定のできること（inquiry・money）に notice を足した人にした（押す物・見る物は替えない・11_tickets/K-1563.md「前からの試験を替えた所」）
import { expect, test, type Page } from "@playwright/test";
import { mockShell, pathCalls } from "./f7-shell-mock";
import { me, meBody } from "./f10-ops-kit";
import { mockList, open } from "./list-mock";
import { local, MENU as OPS_MENU, mockOps, shellOf, signInOps, uid } from "./ops-mock";

const MEMBER_MENU = 'nav[aria-label="メニュー"]';

/** 見張りを置く：読み直しの印・左のメニューの要素の印・描きの回ごとの「無かった回」の数 */
async function watch(page: Page, menu: string) {
  await page.evaluate((sel) => {
    const w = window as unknown as Record<string, unknown>;
    w["__k1340"] = 1;
    w["__k1340miss"] = 0;
    const el = document.querySelector(sel) as (Element & { __k1340el?: number }) | null;
    if (el) el.__k1340el = 1;
    const tick = () => {
      const now = document.querySelector(sel);
      const r = now?.getBoundingClientRect();
      if (!now || !r || r.width <= 0 || r.height <= 0) w["__k1340miss"] = Number(w["__k1340miss"]) + 1;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, menu);
}
async function after(page: Page, menu: string) {
  return page.evaluate((sel) => {
    const w = window as unknown as Record<string, unknown>;
    const el = document.querySelector(sel) as (Element & { __k1340el?: number }) | null;
    return {
      kept: w["__k1340"] === 1,
      miss: Number(w["__k1340miss"] ?? -1),
      same: el?.__k1340el === 1,
      docs: performance.getEntriesByType("navigation").length,
    };
  }, menu);
}
async function openMember(page: Page, path = "/tickets", width = 1440) {
  await mockList(page);
  const m = await mockShell(page, { approvals: 2 });
  // 自分の設定（/account）の本文は getMe（GET /api/v1/me）を読んで h1 を出す。mockList・mockShell はこの口を置かないので、ここで答える（K-1340 の試験の誤り・2026-11-29）
  if (path === "/account")
    await page.route(
      (u) => u.pathname === "/api/v1/me",
      (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(meBody(me())) }),
    );
  await open(page, path, width);
  // 767 以下は左のメニューを出さず（display: none）下のタブに替わる（K138-SH-014）
  await expect(page.locator(width >= 768 ? MEMBER_MENU : 'nav[aria-label="下のタブ"]')).toBeVisible();
  await expect(page.locator("#k-main h1").first()).toBeVisible();
  return m;
}
/** 運営の外枠の作り物：既定のできること（inquiry・money）に notice を足した人（左のメニューに［お知らせ］が出る・D-192.1） */
async function mockOpsWithNotice(page: Page) {
  const m = await mockOps(page);
  m.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: uid(0x9a1), caps: ["inquiry", "money", "notice"] } }) },
  });
  return m;
}
// 左のメニューの行き先は、数の印（aria-label「N 件」・本線の前から）があると名前が「承認待ち 2 件」になる。名前の頭と数の印だけを許して当てる（前例 k138-shell.spec.ts の /^承認待ち/）
const navName = (name: string) => new RegExp(`^${name}(\\s*\\d+\\s*件)?$`);
const navLink = (page: Page, menu: string, name: string) =>
  page.locator(menu).getByRole("link", { name: navName(name) });

test("K1340-UI-001 社内・/tickets で左の［承認待ち］：/approvals へ移り、頁を読み直さない（印が残る・文書の読み込みは 1 つのまま）", async ({
  page,
}) => {
  await openMember(page);
  await watch(page, MEMBER_MENU);
  await navLink(page, MEMBER_MENU, "承認待ち").click();
  await page.waitForURL((u) => u.pathname === "/approvals");
  const a = await after(page, MEMBER_MENU);
  expect(a.kept).toBe(true);
  expect(a.docs).toBe(1);
});

test("K1340-UI-002 社内・/account で自分の設定の第 2 ナビの［ログインと安全］：道が移り、頁を読み直さない", async ({
  page,
}) => {
  await openMember(page, "/account");
  const sub = page.locator('aside[aria-label="自分の設定の中"]');
  await expect(sub).toBeVisible();
  await watch(page, MEMBER_MENU);
  const link = sub.getByRole("link", { name: "ログインと安全", exact: true });
  const want = new URL((await link.getAttribute("href"))!, "http://x").pathname;
  await link.click();
  await page.waitForURL((u) => u.pathname === want);
  const a = await after(page, MEMBER_MENU);
  expect(a.kept).toBe(true);
  expect(a.docs).toBe(1);
});

test("K1340-UI-003 社内・/approvals で［チケットを作る］：/tickets?new=1 へ移り、頁を読み直さない", async ({
  page,
}) => {
  await openMember(page, "/approvals");
  await watch(page, MEMBER_MENU);
  await page.getByRole("button", { name: "チケットを作る", exact: true }).first().click();
  await page.waitForURL((u) => u.pathname === "/tickets" && u.searchParams.get("new") === "1");
  const a = await after(page, MEMBER_MENU);
  expect(a.kept).toBe(true);
  expect(a.docs).toBe(1);
});

test("K1340-UI-004 運営・/ops で左の［お知らせ］：/ops/notices・読み直さない・左のメニューは同じ要素のまま・無かった回 0", async ({
  page,
  baseURL,
}) => {
  await mockOpsWithNotice(page);
  await signInOps(page, local(baseURL), "/ops", 1440);
  await expect(page.locator(OPS_MENU)).toBeVisible();
  await watch(page, OPS_MENU);
  await navLink(page, OPS_MENU, "お知らせ").click();
  await page.waitForURL((u) => u.pathname === "/ops/notices");
  const a = await after(page, OPS_MENU);
  expect(a.kept).toBe(true);
  expect(a.same).toBe(true);
  expect(a.miss).toBe(0);
});

test("K1340-UI-005 社内・幅 375 の下のタブで［承認待ち］：/approvals・読み直さない", async ({ page }) => {
  await openMember(page, "/tickets", 375);
  const sel = 'nav[aria-label="下のタブ"]';
  await expect(page.locator(sel)).toBeVisible();
  await watch(page, sel);
  await page.locator(sel).getByRole("link", { name: /承認/ }).first().click();
  await page.waitForURL((u) => u.pathname === "/approvals");
  const a = await after(page, sel);
  expect(a.kept).toBe(true);
  expect(a.docs).toBe(1);
});

test("K1340-UI-006 社内・左の［承認待ち］を 2 回続けて押す：/approvals に 1 回分移り、読み直さず、getShell の読みは増えない", async ({
  page,
}) => {
  const m = await openMember(page);
  const before = pathCalls(m).filter((p) => p === "/api/v1/shell").length;
  await watch(page, MEMBER_MENU);
  const link = navLink(page, MEMBER_MENU, "承認待ち");
  await link.click();
  await link.click();
  await page.waitForURL((u) => u.pathname === "/approvals");
  await expect(page.locator("#k-main h1").first()).toBeVisible();
  const a = await after(page, MEMBER_MENU);
  expect(a.kept).toBe(true);
  await expect.poll(() => pathCalls(m).filter((p) => p === "/api/v1/shell").length).toBe(before);
});

const DRAWER = "#k-op-drawer";
const SCRIM = ".k-op-scrim";
async function openOpsDrawer(page: Page, baseURL: string | undefined) {
  await mockOpsWithNotice(page);
  await signInOps(page, local(baseURL), "/ops", 375);
  await page.getByRole("button", { name: "メニューを開く", exact: true }).click();
  await expect(page.locator(DRAWER)).toBeVisible();
  await watch(page, DRAWER);
}

test("K1340-UI-007 運営・幅 375 の /ops：引き出しを開いて［お知らせ］を押すと /ops/notices へ移り、移った後は引き出しと幕が閉じている・読み直さない", async ({
  page,
  baseURL,
}) => {
  await openOpsDrawer(page, baseURL);
  await page.locator(DRAWER).locator(".k-nav-item", { hasText: "お知らせ" }).click();
  await page.waitForURL((u) => u.pathname === "/ops/notices");
  await expect(page.locator(DRAWER)).toHaveCount(0);
  await expect(page.locator(SCRIM)).toHaveCount(0);
  expect((await after(page, DRAWER)).kept).toBe(true);
});

test("K1340-UI-008 運営・幅 375 の /ops：引き出しの、いまの所と同じ行き先［ワークスペース］を押すと、道は /ops のまま引き出しと幕が閉じる", async ({
  page,
  baseURL,
}) => {
  await openOpsDrawer(page, baseURL);
  await page.locator(DRAWER).locator(".k-nav-item", { hasText: "ワークスペース" }).click();
  await expect(page.locator(DRAWER)).toHaveCount(0);
  await expect(page.locator(SCRIM)).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe("/ops");
});
