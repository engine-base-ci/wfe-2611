// K-1338「ようこその部品を作り、ブラウザで新しく開いたときと、はじめの設定の最初の画面に出す」の画面の試験（実 Chrome）。
//   決める人の答え：動きは繰り返す（da5fda1df835）・出すのは はじめの設定の最初の画面 と アプリを開くたび（c5f1db4803bf）・
//   開くたびは ブラウザで新しく開いたとき・準備ができるまで繰り返して自動で閉じる・最低 1 周・［飛ばす］ですぐ閉じる・はじめの設定は［始める］か［飛ばす］（c8587d69883d）。
//   「見た」の記録は cookie k-welcome=shown。試験と通しでは設定の保存状態がこの cookie を置く（tests/_lib/welcome-seen.ts）ので、ここでは外して開く。
//   1 巡の長さは作り手が書く --k-brand-welcome-cycle を頁から読む（数を決め打ちしない）。固定の待ちは使わない。
//   巡を進めるのは CSS の動きの時計（document.getAnimations() の currentTime を巡の切れ目の前後へ動かす。Chrome はこのとき animationiteration を出す）。
//   page.clock は JS の時計（Date・setTimeout・requestAnimationFrame）しか動かさず CSS の動きと animationiteration は進まないので、巡を数える行では使わない。
//   page.clock を使うのは JS の時計で数える物だけ（動きを減らす設定の閉じ方 UI-011・UI-012 は時計を止めて開くだけ。K-1401 から読み込み中は待たずに棒）。
//   巡の切れ目は、下の石の k-brand-welcome-roll の animationiteration を試験が足した聞き手で数え、閉じた時の数も残す（watchCycles）
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1338.md の表と 1 対 1
import { expect, test, type Page, type Route } from "@playwright/test";
import { mock as mockPc } from "./claude-code-mock";
import { mockShell } from "./f7-shell-mock";
import { gate, ME, mockList, open } from "./list-mock";
import { local, mockOps, signInOps } from "./ops-mock";
import {
  WELCOME_COOKIE,
  WELCOME_SEEN,
  WELCOME_SETUP_COOKIE,
  WELCOME_SETUP_DONE,
  welcomeSeenState,
} from "../_lib/welcome-seen";

test.use({ storageState: { cookies: [], origins: [] } });

const MINT = "rgb(60, 200, 168)";
const welcome = (page: Page) => page.getByRole("dialog", { name: "Kaname へようこそ" });
const btn = (page: Page, name: string) => welcome(page).getByRole("button", { name, exact: true });

/** 1 巡の長さ（ms）を作り手の CSS の変数から読む */
async function cycleMs(page: Page): Promise<number> {
  const v = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--k-brand-welcome-cycle").trim(),
  );
  const n = v.endsWith("ms") ? Number(v.slice(0, -2)) : Number(v.replace(/s$/, "")) * 1000;
  expect(n, `--k-brand-welcome-cycle が読めない（${v}）`).toBeGreaterThan(1000);
  return n;
}
const seen = async (page: Page) =>
  (await page.context().cookies()).some((c) => c.name === WELCOME_COOKIE && c.value === WELCOME_SEEN);
const setupDone = async (page: Page) =>
  (await page.context().cookies()).some((c) => c.name === WELCOME_SETUP_COOKIE && c.value === WELCOME_SETUP_DONE);

type Win = Window & { __kIter?: number; __kCloseIter?: number | null; __kOpen?: boolean; __kWatch?: boolean };
/** 頁を開く前に置く：下の石の k-brand-welcome-roll の巡の切れ目を数え（__kIter）、ようこそが消えた時の数を残す（__kCloseIter） */
async function watchCycles(page: Page) {
  await page.addInitScript(() => {
    const w = window as Win;
    if (w.__kWatch) return; // 同じ頁に 2 回置いても聞き手は 1 つ（UI-017 は openApp と openSetup の両方を通る）
    w.__kWatch = true;
    w.__kIter = 0;
    w.__kCloseIter = null;
    w.__kOpen = false;
    document.addEventListener(
      "animationiteration",
      (e) => {
        if (e.animationName === "k-brand-welcome-roll") w.__kIter = (w.__kIter ?? 0) + 1;
      },
      true,
    );
    new MutationObserver(() => {
      const open = !!document.querySelector('[role="dialog"][aria-label="Kaname へようこそ"]');
      if (open) w.__kOpen = true;
      else if (w.__kOpen && w.__kCloseIter === null) w.__kCloseIter = w.__kIter ?? 0;
    }).observe(document, { childList: true, subtree: true });
  });
}
const iters = (page: Page) => page.evaluate(() => (window as Win).__kIter ?? 0);
const closeIter = (page: Page) => page.evaluate(() => (window as Win).__kCloseIter ?? null);
/** ようこその中の動き全部（石 3 つと名前・同じ 1 巡で同時に始まる）の currentTime を ms にそろえ、動きの事件が届くまで 2 こま待つ */
async function seek(page: Page, ms: number) {
  await welcome(page).evaluate((el, t) => {
    for (const a of el.getAnimations({ subtree: true })) a.currentTime = t;
  }, ms);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}
/** 巡の切れ目の手前の余白（走っている間に本物の時間で切れ目を越えないだけ空ける） */
const before = (c: number) => Math.min(1500, c / 3);
const parts = (page: Page) =>
  welcome(page).evaluate((el) => {
    const one = (e: Element) => {
      const a = e.getAnimations().filter((x) => x.playState === "running")[0] as CSSAnimation | undefined;
      return {
        top: e.hasAttribute("data-top"),
        mid: e.getAttribute("data-part") === "mid",
        fill: getComputedStyle(e).fill,
        op: Number(getComputedStyle(e).opacity),
        name: a?.animationName ?? null,
        iter: a ? Number(a.effect?.getTiming().iterations) : 0,
        dur: a ? Number(a.effect?.getTiming().duration) : 0,
      };
    };
    return {
      stones: [...el.querySelectorAll(".k-brand-welcome-stone")].map(one),
      words: [...el.querySelectorAll(".k-brand-welcome-word")].map(one),
    };
  });

/** 社内の画面を開く。shell は外枠の口の答え方（"now" すぐ・"hold" answer() まで答えない）。clock は JS の時計を入れる（数える行だけ）。
 *  ready は外枠の口が答えた（＝準備ができた）ときに解ける */
async function openApp(
  page: Page,
  path = "/tickets",
  o: { shell?: "now" | "hold"; width?: number; list?: "hold"; clock?: boolean } = {},
) {
  if (o.clock) await page.clock.install({ time: new Date("2026-11-29T09:00:00+09:00") });
  await watchCycles(page);
  await mockList(page, o.list === "hold" ? { list: () => new Promise(() => {}) } : {});
  await mockShell(page, { approvals: 1 });
  // 放す約束（gate）は口を止める前に作る。answer() が外枠の口の問い合わせより先に呼ばれても、後から届いた問い合わせは放した約束を見てすぐ答える
  const held = gate();
  if (o.shell === "hold")
    await page.route(/\/api\/v1\/shell(\?|$)/, async (route: Route) => {
      await held.wait;
      await route.fallback();
    });
  const ready = page.waitForResponse(/\/api\/v1\/shell(\?|$)/);
  ready.catch(() => {}); // 答えないまま終わる行（hold）で、待たない約束が試験の外の誤りにならない。待つ行は await で誤りを受ける
  await open(page, path, o.width ?? 1440);
  await expect(welcome(page)).toHaveCount(1);
  return { answer: () => held.open(), ready };
}

test("K1338-UI-001 印なしで /tickets：ようこそが 1 つ・石 3 つ（上がミント）・名前の線 1 つ・［飛ばす］だけ・焦点は［飛ばす］", async ({
  page,
}) => {
  await openApp(page);
  const p = await parts(page);
  expect(p.stones).toHaveLength(3);
  expect(p.stones.filter((s) => s.top).map((s) => s.fill)).toEqual([MINT]);
  expect(p.words).toHaveLength(1);
  await expect(btn(page, "飛ばす")).toBeVisible();
  await expect(btn(page, "始める")).toHaveCount(0);
  await expect(btn(page, "飛ばす")).toBeFocused();
});

test("K1338-UI-002 外枠の口がすぐ答える：1 巡目の切れ目の手前ではまだ開き、最初の切れ目で閉じて cookie が入り焦点は本文", async ({
  page,
}) => {
  const h = await openApp(page);
  await h.ready;
  const c = await cycleMs(page);
  await seek(page, c - before(c));
  expect(await iters(page)).toBe(0);
  await expect(welcome(page)).toHaveCount(1);
  await seek(page, c + 50);
  await expect(welcome(page)).toHaveCount(0, { timeout: 1000 });
  expect(await closeIter(page)).toBe(1);
  expect(await seen(page)).toBe(true);
  await expect(page.locator("h1:focus, #k-main:focus")).toHaveCount(1);
});

test("K1338-UI-003 外枠の口が答えないまま 3 巡：開いたまま・繰り返しの数は Infinity・下の石は k-brand-welcome-roll で走る", async ({
  page,
}) => {
  await openApp(page, "/tickets", { shell: "hold" });
  const c = await cycleMs(page);
  for (const k of [1, 2, 3]) {
    await seek(page, c * k + 50);
    expect(await iters(page)).toBe(k);
    await expect(welcome(page)).toHaveCount(1);
  }
  const p = await parts(page);
  const bottom = p.stones.find((s) => !s.top && !s.mid)!;
  expect(bottom.name).toBe("k-brand-welcome-roll");
  expect([...p.stones, ...p.words].every((x) => x.iter === Infinity)).toBe(true);
});

test("K1338-UI-004 外枠の口を 3 巡目の途中で答えさせる：答えた所では閉じず、その巡の切れ目（3 つ目）で閉じる", async ({
  page,
}) => {
  const h = await openApp(page, "/tickets", { shell: "hold" });
  const c = await cycleMs(page);
  await seek(page, c + 50);
  await seek(page, c * 2 + 50);
  expect(await iters(page)).toBe(2);
  h.answer();
  await h.ready;
  await seek(page, c * 3 - before(c));
  await expect(welcome(page)).toHaveCount(1);
  expect(await closeIter(page)).toBeNull();
  await seek(page, c * 3 + 50);
  await expect(welcome(page)).toHaveCount(0, { timeout: 1000 });
  expect(await closeIter(page)).toBe(3);
});

test("K1338-UI-005 開いた直後：下の石だけが k-brand-welcome-roll で動き、中と上の石と名前は見えない", async ({
  page,
}) => {
  await openApp(page);
  const p = await parts(page);
  const bottom = p.stones.find((s) => !s.top && !s.mid)!;
  expect(bottom.name).toBe("k-brand-welcome-roll");
  expect(p.stones.filter((s) => s.top || s.mid).every((s) => s.op === 0)).toBe(true);
  expect(p.words.every((w) => w.op === 0)).toBe(true);
});

test("K1338-UI-006 閉じた後：移っても・読み直しても・同じ端末の新しいタブでも出ない", async ({ page, context }) => {
  await openApp(page);
  await btn(page, "飛ばす").click();
  await expect(welcome(page)).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "メニュー", exact: true })
    .getByRole("link", { name: /^承認待ち(\s*\d+\s*件)?$/ }) // 数の印（「N 件」）があっても当たる（前例 k138-shell.spec.ts の /^承認待ち/）
    .click();
  await page.waitForURL((u) => u.pathname === "/approvals");
  await expect(welcome(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#k-main")).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
  const tab = await context.newPage();
  await tab.goto("/tickets");
  await expect(tab.locator("#k-main")).toBeVisible();
  await expect(tab.getByRole("dialog", { name: "Kaname へようこそ" })).toHaveCount(0);
});

// 誤りの知らせ（role=alert）。Next.js が移るたびに読み上げる空の要素（#__next-route-announcer__）は数えない（前例 k1003-ops-setup.spec.ts の alertOf）
const alertOf = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');
async function openSetup(page: Page, path: string, step = 0) {
  await watchCycles(page);
  await mockPc(page, []);
  // ようこそは session（useSession）が在るときだけ決める。claude-code-mock は /api/auth/get-session に答えないので、list-mock と同じ session の答えを置く
  await page.route(/\/api\/auth\/get-session$/, (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        session: { id: "s1", userId: ME, token: "t", expiresAt: "2099-01-01T00:00:00Z" },
        user: { id: ME, email: "me@example.com", name: "高本", emailVerified: true },
      }),
    }),
  );
  await page.route(/\/api\/auth-ext\/setup-state$/, (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { step, total: 6 } }) }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto(path))?.status()).toBe(200);
  await expect(welcome(page)).toHaveCount(1);
}

test("K1338-UI-007 /setup/bridge（from なし・step 0）：［始める］と［飛ばす］・焦点は［始める］・3 巡進めても開いたまま・［始める］で閉じる", async ({
  page,
}) => {
  await openSetup(page, "/setup/bridge");
  await expect(btn(page, "始める")).toBeFocused();
  await expect(btn(page, "飛ばす")).toBeVisible();
  const c = await cycleMs(page);
  for (const k of [1, 2, 3]) {
    await seek(page, c * k + 50);
    expect(await iters(page)).toBe(k);
    await expect(welcome(page)).toHaveCount(1);
  }
  await btn(page, "始める").click();
  await expect(welcome(page)).toHaveCount(0);
  expect(await seen(page)).toBe(true);
  expect(await setupDone(page)).toBe(true);
});

test("K1338-UI-008 /setup/bridge?from=…（step 0）：開いたときの形（［始める］が無い）", async ({ page }) => {
  await openSetup(page, "/setup/bridge?from=%2Fsettings%2Fapp");
  await expect(btn(page, "始める")).toHaveCount(0);
  await expect(btn(page, "飛ばす")).toBeVisible();
});

test("K1338-UI-017 /tickets で開いたときの形を閉じた後、同じブラウザで /setup/bridge（from なし・step 0）：はじめの設定の形が出て、押した後は出ない", async ({
  page,
}) => {
  await openApp(page);
  await btn(page, "飛ばす").click();
  await expect(welcome(page)).toHaveCount(0);
  expect(await seen(page)).toBe(true);
  expect(await setupDone(page)).toBe(false);
  await openSetup(page, "/setup/bridge");
  await expect(btn(page, "始める")).toBeFocused();
  await btn(page, "飛ばす").click();
  await expect(welcome(page)).toHaveCount(0);
  expect(await setupDone(page)).toBe(true);
  await page.reload();
  await expect(page.locator("h1").first()).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
});

test("K1338-UI-018 手順 2 の失敗（はじめの設定の記録 k-welcome-setup が書けない）：［始める］で閉じ・誤りの字が無い・読み直すとまた出る", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const d = Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!;
    Object.defineProperty(Document.prototype, "cookie", {
      configurable: true,
      get() {
        return d.get!.call(this);
      },
      set(v: string) {
        if (String(v).trim().startsWith("k-welcome-setup=")) return;
        d.set!.call(this, v);
      },
    });
  });
  await openSetup(page, "/setup/bridge");
  await btn(page, "始める").click();
  await expect(welcome(page)).toHaveCount(0);
  await expect(alertOf(page)).toHaveCount(0);
  expect(await setupDone(page)).toBe(false);
  await page.reload();
  await expect(welcome(page)).toHaveCount(1);
  await expect(btn(page, "始める")).toBeVisible();
});

test("K1338-UI-009 入っていない /login・/signup と運営の /ops：ようこそが 0・cookie を書かない", async ({
  page,
  baseURL,
}) => {
  await page.route(/\/api\//, (r) =>
    r.fulfill({ status: 401, contentType: "application/json", body: '{"code":"UNAUTHENTICATED"}' }),
  );
  for (const p of ["/login", "/signup"]) {
    expect((await page.goto(p))?.status()).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
    await expect(welcome(page)).toHaveCount(0);
  }
  await page.unrouteAll({ behavior: "wait" });
  await mockOps(page);
  await signInOps(page, local(baseURL), "/ops", 1440);
  await expect(page.locator('nav[aria-label="運営のメニュー"]')).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
  expect(await seen(page)).toBe(false);
});

test("K1338-UI-010 入りの印はあるが session の口が答えない /tickets と、ゲスト（requester）の /tickets：どちらもようこそが 0", async ({
  page,
}) => {
  await mockList(page);
  await mockShell(page);
  await page.route(/\/api\/auth\/get-session/, () => new Promise<void>(() => {}));
  await open(page, "/tickets");
  await expect(page.locator("#k-main")).toBeAttached();
  await expect(welcome(page)).toHaveCount(0);
  // 答えない差し替えは終わらないので待たない（"wait" は走っている差し替えの終わりを待ち 60 秒で切れる）。cookie は最後の seen で 2 つとも見る
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockList(page);
  await mockShell(page);
  await page.route(/\/api\/auth-ext\/me$/, (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: { member_id: "g1", tenant_id: "t1", role_id: "requester", display_name: "ゲスト", scope_id: null },
      }),
    }),
  );
  await open(page, "/tickets");
  await expect(page.locator("main").first()).toBeAttached();
  await expect(welcome(page)).toHaveCount(0);
  expect(await seen(page)).toBe(false);
});

test("K1338-UI-011 動きを減らす設定：動きが 0 で出来上がりの形・外枠が答えて 1 巡の長さを過ぎると閉じる", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page, "/tickets", { clock: true });
  const p = await parts(page);
  expect([...p.stones, ...p.words].every((x) => x.name === null && x.op === 1)).toBe(true);
  const c = await cycleMs(page);
  await page.clock.runFor(c + 300);
  await expect(welcome(page)).toHaveCount(0);
});

test("K1338-UI-012 読み込み中とようこそが同じ頁（K-1401 から頁の読み込み中は棒）：読み込み中の所は棒で明滅は k-skel-pulse（1600ms）・積み石の読み込みの石は 0・ようこその石は k-brand-welcome-*（名前が重ならない）", async ({
  page,
}) => {
  await openApp(page, "/tickets", { shell: "hold", list: "hold", clock: true });
  const bars = page.locator('.k-page-loading-body[data-state="loading"] .k-skel-bar');
  await expect(bars.first()).toBeVisible();
  await expect(page.locator(".k-brand-loading-stone")).toHaveCount(0);
  const ln = await bars.evaluateAll((els) =>
    els.map((e) => {
      const a = e.getAnimations()[0] as CSSAnimation | undefined;
      return { name: a?.animationName, dur: Number(a?.effect?.getTiming().duration) };
    }),
  );
  expect(ln.length).toBeGreaterThan(0);
  expect(ln.every((x) => x.name === "k-skel-pulse" && x.dur === 1600)).toBe(true);
  const p = await parts(page);
  expect(
    p.stones
      .map((s) => s.name)
      .filter((n) => n !== null)
      .every((n) => n!.startsWith("k-brand-welcome-")),
  ).toBe(true);
});

for (const how of ["飛ばす", "Escape"] as const) {
  test(`K1338-UI-013 ${how === "飛ばす" ? "［飛ばす］を押す" : "Esc を押す"}：すぐ閉じて cookie が入る。押す前に一覧の口が呼ばれている`, async ({
    page,
  }) => {
    const m = await mockList(page);
    await page.clock.install({ time: new Date("2026-11-29T09:00:00+09:00") });
    await mockShell(page, { approvals: 1 });
    await open(page, "/tickets");
    await expect(welcome(page)).toHaveCount(1);
    await expect.poll(() => m.listCalls.length).toBeGreaterThan(0);
    if (how === "飛ばす") await btn(page, "飛ばす").click();
    else await page.keyboard.press("Escape");
    await expect(welcome(page)).toHaveCount(0);
    expect(await seen(page)).toBe(true);
  });
}

test("K1338-UI-014 手順 1 の失敗（cookie が書けない）：ようこそが 0・誤りの字が無い・一覧の本文が出る", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Document.prototype, "cookie", { configurable: true, get: () => "", set: () => {} });
  });
  await mockList(page);
  await mockShell(page);
  await open(page, "/tickets");
  await expect(page.locator("#k-main h1").first()).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
  await expect(alertOf(page)).toHaveCount(0);
});

for (const w of [320, 375, 768, 1440]) {
  test(`K1338-UI-015 幅 ${w}：横溢れ 0・絵とボタンが窓の内側`, async ({ page }) => {
    await openApp(page, "/tickets", { width: w });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
      0,
    );
    const r = await welcome(page).evaluate((el) => {
      const art = el.querySelector(".k-brand-welcome-art")!.getBoundingClientRect();
      const acts = el.querySelector(".k-brand-welcome-actions")!.getBoundingClientRect();
      return { art, acts, vw: window.innerWidth, vh: window.innerHeight };
    });
    expect(r.art.left).toBeGreaterThanOrEqual(0);
    expect(r.art.right).toBeLessThanOrEqual(r.vw);
    expect(r.acts.left).toBeGreaterThanOrEqual(0);
    expect(r.acts.right).toBeLessThanOrEqual(r.vw);
    expect(r.acts.bottom).toBeLessThanOrEqual(r.vh);
  });
}

test.describe("印つき", () => {
  test.use({ storageState: welcomeSeenState() });
  test("K1338-UI-016 設定の保存状態のまま /tickets：ようこそが 0（前からの画面の試験が止まらない）", async ({
    page,
  }) => {
    await mockList(page);
    await mockShell(page);
    await open(page, "/tickets");
    await expect(page.locator("#k-main h1").first()).toBeVisible();
    await expect(welcome(page)).toHaveCount(0);
  });
});
