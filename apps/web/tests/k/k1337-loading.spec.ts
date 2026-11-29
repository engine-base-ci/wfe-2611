// K-1337「読み込み中の印を積み石の部品にし、画面の読み込み中と入口の箱の中の待ちを替える」の画面の試験（実 Chrome）。
//   正の絵：04_design/logo/kit/loading.svg（下から順に石が持ち上がる・1.4 秒で 1 巡・中 0.18 秒・上 0.36 秒遅れ）。
//   見本は /dev/k/states（[data-sample="loading"]）。/verify-email は確定の口を答えさせず（hold）、時計を止めて進める。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1337.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";

const MINT = "rgb(60, 200, 168)";
const NAVY_DARK = "rgb(157, 181, 232)";
const BOX = '.k-auth-card[data-part="auth-box"]';
const LINK_TOKEN = "k222_link_0123456789abcdefghijklmnopqrstuv";

async function guard(page: Page) {
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (r) => {
    // 確定の口は答えない（確定中のまま）。ほかは 401
    if (new URL(r.request().url()).pathname === "/api/v1/auth/sign-up/verify") return new Promise<void>(() => {});
    return r.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ code: "UNAUTHENTICATED" }),
    });
  });
}
async function openSample(page: Page) {
  await guard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/dev/k/states"))?.status()).toBe(200);
  const sample = page.locator('[data-sample="loading"]');
  await expect(sample.getByText("読み込んでいます…", { exact: true })).toBeVisible();
  return sample;
}
async function openVerify(page: Page, width = 1440) {
  await guard(page);
  await page.clock.install({ time: new Date("2026-11-29T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-11-29T00:00:01Z"));
  await page.setViewportSize({ width, height: 1000 });
  await page.goto(`/verify-email?token=${encodeURIComponent(LINK_TOKEN)}`);
  await expect(page.locator(`${BOX} h1`)).toBeVisible();
}
const rect = (page: Page, sel: string) =>
  page
    .locator(sel)
    .first()
    .evaluate((e) => e.getBoundingClientRect().toJSON() as DOMRect);

test("K1337-UI-001 見本の読み込み中：積み石の印 1 つ（石 3 つ・幅 24）・回る輪が無い・字「読み込んでいます…」・印は字の左で枠の左端にそろう", async ({
  page,
}) => {
  const sample = await openSample(page);
  const box = sample.locator('[data-state="loading"]');
  await expect(box.locator(".k-brand-loading")).toHaveCount(1);
  await expect(box.locator(".k-brand-loading-stone")).toHaveCount(3);
  await expect(box.locator(".k-spin")).toHaveCount(0);
  await expect(box).toHaveText("読み込んでいます…");
  const m = await box.evaluate((el) => {
    const mark = el.querySelector(".k-brand-loading")!.getBoundingClientRect();
    const span = [...el.querySelectorAll("span")].find((s) => s.textContent === "読み込んでいます…")!;
    const r = document.createRange();
    r.selectNodeContents(span);
    const frame = el.closest('[data-sample="loading"]')!.getBoundingClientRect();
    return {
      w: mark.width,
      h: mark.height,
      right: mark.right,
      left: mark.left,
      text: r.getBoundingClientRect().left,
      frame: frame.left,
    };
  });
  expect(Math.round(m.w)).toBe(24);
  expect(Math.abs(m.w - m.h)).toBeLessThanOrEqual(1);
  expect(m.right).toBeLessThanOrEqual(m.text);
  expect(Math.abs(m.left - m.frame)).toBeLessThanOrEqual(2);
});

test("K1337-UI-002 /verify-email の確定中：2.9 秒では出ず 3.1 秒で印（幅 24・回る輪 0）と文 13px。印の縦の真ん中は文の 1 行目と 1px 以内", async ({
  page,
}) => {
  await openVerify(page);
  await page.clock.runFor(2900);
  await expect(page.getByText("登録を確定しています")).toHaveCount(0);
  await page.clock.runFor(200);
  const st = page.locator(BOX).getByRole("status");
  await expect(st).toHaveText("登録を確定しています…");
  await expect(st.locator(".k-brand-loading")).toHaveCount(1);
  await expect(st.locator(".k-spin")).toHaveCount(0);
  expect(await st.evaluate((e) => getComputedStyle(e).fontSize)).toBe("13px");
  const d = await st.evaluate((el) => {
    const mark = el.querySelector(".k-brand-loading")!.getBoundingClientRect();
    const span = [...el.querySelectorAll("span")].find((s) => (s.textContent ?? "").includes("登録を確定しています"))!;
    const r = document.createRange();
    r.selectNodeContents(span);
    const line = r.getClientRects()[0]!;
    return { w: mark.width, mid: mark.top + mark.height / 2, line: line.top + line.height / 2 };
  });
  expect(Math.round(d.w)).toBe(24);
  expect(Math.abs(d.mid - d.line)).toBeLessThanOrEqual(1);
});

test("K1337-UI-003 見本の石 3 つが動く：どれも動きを持ち、長さ 1400ms・中の石と上の石の遅れは 180ms と 360ms", async ({
  page,
}) => {
  const sample = await openSample(page);
  const t = await sample.locator(".k-brand-loading").evaluate((el) =>
    [...el.querySelectorAll(".k-brand-loading-stone")].map((s) => {
      const a = s.getAnimations();
      const timing = a[0]?.effect?.getTiming();
      return {
        n: a.length,
        dur: Number(timing?.duration ?? 0),
        delay: Number(timing?.delay ?? 0),
        top: s.hasAttribute("data-top"),
      };
    }),
  );
  expect(t).toHaveLength(3);
  expect(t.every((x) => x.n >= 1 && x.dur === 1400)).toBe(true);
  expect(t.map((x) => x.delay).sort((a, b) => a - b)).toEqual([0, 180, 360]);
  expect(t.find((x) => x.top)?.delay).toBe(360);
});

test("K1337-UI-004 動きを減らす設定：石の動きが 0・石 3 つとも見える（不透明度 1）・印の大きさは同じ", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const sample = await openSample(page);
  const t = await sample.locator(".k-brand-loading").evaluate((el) => ({
    w: el.getBoundingClientRect().width,
    stones: [...el.querySelectorAll(".k-brand-loading-stone")].map((s) => ({
      n: s.getAnimations().length,
      op: getComputedStyle(s).opacity,
    })),
  }));
  expect(Math.round(t.w)).toBe(24);
  expect(t.stones).toHaveLength(3);
  expect(t.stones.every((s) => s.n === 0 && s.op === "1")).toBe(true);
});

test("K1337-UI-005 暗いテーマの見本：上の石はミント・ほかの石は暗いテーマの primary", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "k-theme", value: "dark", url: String(baseURL) }]);
  const sample = await openSample(page);
  const f = await sample.locator(".k-brand-loading").evaluate((el) =>
    [...el.querySelectorAll(".k-brand-loading-stone")].map((s) => ({
      top: s.hasAttribute("data-top"),
      fill: getComputedStyle(s).fill,
    })),
  );
  expect(f.filter((x) => x.top).map((x) => x.fill)).toEqual([MINT]);
  expect(f.filter((x) => !x.top).map((x) => x.fill)).toEqual([NAVY_DARK, NAVY_DARK]);
});

for (const w of [320, 375, 768, 1024, 1440]) {
  test(`K1337-UI-006 /verify-email の確定中（幅 ${w}）：横溢れ 0・印と文の塊の中心が箱の中心と 2px 以内`, async ({
    page,
  }) => {
    await openVerify(page, w);
    await page.clock.runFor(3100);
    const st = page.locator(BOX).getByRole("status");
    await expect(st.locator(".k-brand-loading")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
      0,
    );
    const box = await rect(page, BOX);
    const c = await st.evaluate((el) => {
      const mark = el.querySelector(".k-brand-loading")!.getBoundingClientRect();
      const span = [...el.querySelectorAll("span")].find((s) =>
        (s.textContent ?? "").includes("登録を確定しています"),
      )!;
      const r = document.createRange();
      r.selectNodeContents(span);
      const t = r.getBoundingClientRect();
      return (Math.min(mark.left, t.left) + Math.max(mark.right, t.right)) / 2;
    });
    expect(Math.abs(c - (box.x + box.width / 2))).toBeLessThanOrEqual(2);
  });
}
