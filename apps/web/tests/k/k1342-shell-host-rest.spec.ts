// K-1342「社内の外枠を根の 1 か所（ShellHost・K-1341）に載せ替える残りの 11 画面」の画面の試験（実 Chrome）。
//   元の話は K-1340・K-1341（サイドバーのタブを押すとサイドバーごと一度消える）。見張りは K-1341 と同じ形
//   （外枠の要素に印を置き、作り直すと消える・描きの回ごとに左のメニューが在るかを数える）。本文の口の答えは問わない。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1342.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { mockShell, pathCalls } from "./f7-shell-mock";
import { mockList, open } from "./list-mock";

const MENU = 'nav[aria-label="メニュー"]';
const BAR = "header.k-bar";

async function mark(page: Page) {
  await page.evaluate(
    ([menu, bar]) => {
      const w = window as unknown as Record<string, unknown>;
      (document.querySelector(menu!) as unknown as Record<string, unknown>)["__k1342"] = 1;
      (document.querySelector(bar!) as unknown as Record<string, unknown>)["__k1342"] = 1;
      w["__k1342miss"] = 0;
      const tick = () => {
        const el = document.querySelector(menu!);
        const r = el?.getBoundingClientRect();
        if (!el || !r || r.width <= 0) w["__k1342miss"] = Number(w["__k1342miss"]) + 1;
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
      menu: (document.querySelector(menu!) as unknown as Record<string, unknown> | null)?.["__k1342"] === 1,
      bar: (document.querySelector(bar!) as unknown as Record<string, unknown> | null)?.["__k1342"] === 1,
      miss: Number((window as unknown as Record<string, unknown>)["__k1342miss"] ?? -1),
    }),
    [MENU, BAR],
  );
async function openAt(page: Page, path: string) {
  await mockList(page);
  const m = await mockShell(page, { approvals: 1 });
  await open(page, path);
  await expect(page.locator(MENU)).toBeVisible();
  await expect(page.locator(BAR)).toBeVisible();
  return m;
}
/** 左のメニューの項目を押し、その行き先（href）の道に移るまで待つ */
async function go(page: Page, name: string) {
  const link = page.locator(MENU).getByRole("link", { name, exact: true });
  const href = await link.getAttribute("href");
  expect(href, `［${name}］の行き先`).toBeTruthy();
  const want = new URL(href!, "http://x").pathname;
  await link.click();
  await page.waitForURL((u) => u.pathname === want);
  return want;
}

test("K1342-UI-001 /members → ［届いた依頼］→ ［ワークスペースの管理］：左のメニューと上の帯は同じ要素のまま・無かった回 0", async ({
  page,
}) => {
  await openAt(page, "/members");
  await mark(page);
  expect(await go(page, "届いた依頼")).toBe("/requests");
  await go(page, "ワークスペースの管理");
  expect(await kept(page)).toEqual({ menu: true, bar: true, miss: 0 });
});

test("K1342-UI-002 /notices → ［チケット］：/tickets・同じ要素のまま・無かった回 0", async ({ page }) => {
  await openAt(page, "/notices");
  await mark(page);
  expect(await go(page, "チケット")).toBe("/tickets");
  await expect(page.locator("#k-main h1").first()).toBeVisible();
  expect(await kept(page)).toEqual({ menu: true, bar: true, miss: 0 });
});

test("K1342-UI-003 /members → ［届いた依頼］→ ［ワークスペースの管理］：外枠の口 getShell は全部で 1 回", async ({
  page,
}) => {
  const m = await openAt(page, "/members");
  await go(page, "届いた依頼");
  await go(page, "ワークスペースの管理");
  await expect(page.locator(MENU)).toBeVisible();
  await expect.poll(() => pathCalls(m).filter((p) => p === "/api/v1/shell").length).toBe(1);
});

test("K1342-UI-004 表に無い道 /help（入る前）：外枠が二重にならない", async ({ page }) => {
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
  expect(bars).toBe(menus);
});

test("K1342-UI-005 ゲスト（role_id が requester）の /members：左のメニューと上の帯が 0・main が 1 つ", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page, { roleId: "requester" });
  await page.route(/\/api\/auth-ext\/me$/, (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: { member_id: "g1", tenant_id: "t1", role_id: "requester", display_name: "ゲスト", scope_id: null },
        meta: {},
      }),
    }),
  );
  await open(page, "/members");
  await expect(page.locator("main").first()).toBeAttached();
  await expect(page.locator(MENU)).toHaveCount(0);
  await expect(page.locator(BAR)).toHaveCount(0);
  await expect(page.locator("main")).toHaveCount(1);
});
