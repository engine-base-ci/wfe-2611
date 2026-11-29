// K-1338「ようこその部品を作り、はじめの設定の最初の画面を初めて開いたときに 1 回だけ出す」の画面の試験（実 Chrome）。
//   正の絵：04_design/logo/kit/welcome-animation.svg（下の石が転がって止まり、上の 2 つが落ちて乗り、名前が出る）。
//   口は claude-code-mock.ts の mock（PC の一覧・外枠）の後に、はじめの設定の進み具合 /api/auth-ext/setup-state を差し替える（後から足した route が先に効く）。
//   ようこその「見た」はこの端末の localStorage の kaname.welcome.seen。固定の待ちは使わない（閉じるのは動きの終わり＋1.2 秒なので、待つのは expect の時間切れまで）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1338.md の表と 1 対 1
import { expect, test, type Page, type Route } from "@playwright/test";
import { mock } from "./claude-code-mock";

const MINT = "rgb(60, 200, 168)";
const SEEN = "kaname.welcome.seen";
const welcome = (page: Page) => page.getByRole("dialog", { name: "Kaname へようこそ" });
const skip = (page: Page) => welcome(page).getByRole("button", { name: "飛ばす", exact: true });

async function setup(page: Page, step: number | "fail", o: { seen?: boolean; width?: number; path?: string } = {}) {
  const m = await mock(page, []);
  await page.route(/\/api\/auth-ext\/setup-state$/, async (route: Route) => {
    if (step === "fail")
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: "INTERNAL" }) });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { step, total: 6 } }) });
  });
  if (o.seen) await page.addInitScript((k) => window.localStorage.setItem(k, "2026-11-28T00:00:00.000Z"), SEEN);
  const w = o.width ?? 1440;
  await page.setViewportSize({ width: w, height: w <= 375 ? 812 : 900 });
  expect((await page.goto(o.path ?? "/setup/bridge"))?.status()).toBe(200);
  return m;
}
const seenValue = (page: Page) => page.evaluate((k) => window.localStorage.getItem(k), SEEN);
const parts = (page: Page) =>
  welcome(page).evaluate((el) => ({
    stones: [...el.querySelectorAll(".k-brand-welcome-stone")].map((s) => ({
      top: s.hasAttribute("data-top"),
      fill: getComputedStyle(s).fill,
      op: Number(getComputedStyle(s).opacity),
      anims: s.getAnimations().filter((a) => a.playState === "running").length,
    })),
    words: [...el.querySelectorAll(".k-brand-welcome-word")].map((w) => ({
      op: Number(getComputedStyle(w).opacity),
      anims: w.getAnimations().length,
    })),
  }));

test("K1338-UI-001 step 0・初めて：ようこそが 1 つ（石 3 つ・上がミント・名前の線）・焦点は［飛ばす］。名前が出たあと閉じ、見た印が入り、焦点は h1", async ({
  page,
}) => {
  await setup(page, 0);
  await expect(welcome(page)).toHaveCount(1);
  const p = await parts(page);
  expect(p.stones).toHaveLength(3);
  expect(p.stones.filter((s) => s.top).map((s) => s.fill)).toEqual([MINT]);
  expect(p.words).toHaveLength(1);
  await expect(skip(page)).toBeFocused();
  await expect(welcome(page)).toHaveCount(0, { timeout: 15_000 });
  expect(await seenValue(page)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  await expect(page.locator("h1").first()).toBeFocused();
});

test("K1338-UI-002 開いた直後：下の石だけが動いている（中と上の石は見えない）・名前は見えない", async ({ page }) => {
  await setup(page, 0);
  await expect(welcome(page)).toHaveCount(1);
  const p = await parts(page);
  const moving = p.stones.filter((s) => s.anims > 0);
  expect(moving.length).toBeGreaterThanOrEqual(1);
  expect(p.stones.filter((s) => s.op === 0)).toHaveLength(2);
  expect(p.words.every((w) => w.op === 0)).toBe(true);
});

test("K1338-UI-003 見た印が在る端末で開く：ようこそは出ず、PC をつなぐの本文が出る", async ({ page }) => {
  await setup(page, 0, { seen: true });
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
});

for (const c of [
  { name: "step 1（もう PC をつないだ）", step: 1, path: "/setup/bridge" },
  { name: "from つき（ほかの画面からつなぎ直しに来た）", step: 0, path: "/setup/bridge?from=%2Fsettings%2Fapp" },
]) {
  test(`K1338-UI-004 ${c.name}：ようこそは出ない`, async ({ page }) => {
    await setup(page, c.step, { path: c.path });
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(welcome(page)).toHaveCount(0);
    expect(await seenValue(page)).toBeNull();
  });
}

test("K1338-UI-005 動きを減らす設定：どの石と名前も動かず見える（出来上がりの形）・その後閉じる", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setup(page, 0);
  await expect(welcome(page)).toHaveCount(1);
  const p = await parts(page);
  expect(p.stones.every((s) => s.anims === 0 && s.op === 1)).toBe(true);
  expect(p.words.every((w) => w.anims === 0 && w.op === 1)).toBe(true);
  await expect(welcome(page)).toHaveCount(0, { timeout: 5_000 });
  expect(await seenValue(page)).not.toBeNull();
});

for (const how of ["飛ばす", "Escape"] as const) {
  test(`K1338-UI-006 ${how === "飛ばす" ? "［飛ばす］を押す" : "Esc を押す"}：すぐ閉じて見た印が入る。下の画面の口は先に呼ばれている`, async ({
    page,
  }) => {
    const m = await setup(page, 0);
    await expect(welcome(page)).toHaveCount(1);
    await expect.poll(() => m.apiSent.some((s) => s.includes("/api/v1/bridge/devices"))).toBe(true);
    if (how === "飛ばす") await skip(page).click();
    else await page.keyboard.press("Escape");
    await expect(welcome(page)).toHaveCount(0, { timeout: 1_000 });
    expect(await seenValue(page)).not.toBeNull();
  });
}

test("K1338-UI-007 進み具合の口が 500：ようこそは出ず、PC をつなぐの本文は出る", async ({ page }) => {
  await setup(page, "fail");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
});

for (const w of [320, 375, 768, 1440]) {
  test(`K1338-UI-008 幅 ${w}：横溢れ 0・絵と［飛ばす］が窓の内側`, async ({ page }) => {
    await setup(page, 0, { width: w });
    await expect(welcome(page)).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    const r = await welcome(page).evaluate((el) => {
      const art = el.querySelector(".k-brand-welcome-art")!.getBoundingClientRect();
      const btn = el.querySelector(".k-brand-welcome-skip")!.getBoundingClientRect();
      return { art, btn, vw: window.innerWidth, vh: window.innerHeight };
    });
    expect(r.art.left).toBeGreaterThanOrEqual(0);
    expect(r.art.right).toBeLessThanOrEqual(r.vw);
    expect(r.btn.left).toBeGreaterThanOrEqual(0);
    expect(r.btn.right).toBeLessThanOrEqual(r.vw);
    expect(r.btn.bottom).toBeLessThanOrEqual(r.vh);
  });
}

test("K1338-UI-009 手順 1 の失敗（localStorage に書くと例外）：［飛ばす］で閉じ、誤りの字を出さず焦点は h1・見た印は入らない", async ({ page }) => {
  await page.addInitScript((k) => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === k) throw new DOMException("書けない（試験）", "QuotaExceededError");
      return orig.call(this, key, value);
    };
  }, SEEN);
  await setup(page, 0);
  await expect(welcome(page)).toHaveCount(1);
  await skip(page).click();
  await expect(welcome(page)).toHaveCount(0, { timeout: 1_000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.locator("h1").first()).toBeFocused();
  expect(await seenValue(page)).toBeNull();
});
