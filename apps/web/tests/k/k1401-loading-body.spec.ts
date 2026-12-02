// K-1401「読み込み中は棒にする（LoadingBody）」の見本の試験（実 Chrome）。見本は /dev/k/states の [data-sample="loading-body"]（この葉が足す）と
//   [data-sample="loading"]（積み石 BrandLoading のまま・K-1337 の見本）。行 ID は 11_tickets/K-1401.md の表と 1 対 1。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, width = 1440): Promise<void> {
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.setViewportSize({ width, height: 900 });
  expect((await page.goto("/dev/k/states"))?.status()).toBe(200);
}
const body = (page: Page) => page.locator('[data-sample="loading-body"] .k-page-loading-body');

test("K1401-UI-001 見本の棒：待たずに出る（時計を進めない）・棒は面の色（surface-variant）で角丸あり・透けだけが 1.6 秒で明滅・読み上げは「読み込んでいます…」", async ({
  page,
}) => {
  await open(page);
  await expect(body(page)).toBeVisible();
  await expect(body(page).getByRole("status")).toHaveText("読み込んでいます…");
  const bar = body(page).locator(".k-skel-bar").first();
  await expect(bar).toBeVisible();
  const s = await bar.evaluate((el) => {
    const c = getComputedStyle(el);
    const probe = document.createElement("span");
    probe.style.background = "var(--k-surface-variant)";
    el.parentElement!.appendChild(probe);
    const want = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { bg: c.backgroundColor, want, name: c.animationName, dur: c.animationDuration, r: c.borderTopLeftRadius };
  });
  expect(s.bg).toBe(s.want);
  expect(s.name).toBe("k-skel-pulse");
  expect(s.dur).toBe("1.6s");
  expect(s.r).not.toBe("0px");
});

test("K1401-UI-002 動きを減らす設定：棒の明滅が止まる（animation-name none）・棒は見えたまま", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const bar = body(page).locator(".k-skel-bar").first();
  await expect(bar).toBeVisible();
  expect(await bar.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});

test("K1401-UI-003 幅 375：棒は行の中で縮み、横溢れ 0。積み石の見本（[data-sample=loading]）は今のまま（積み石 1 つ・字は待ってから）", async ({
  page,
}) => {
  await open(page, 375);
  await expect(body(page)).toBeVisible();
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBe(0);
  const brand = page.locator('[data-sample="loading"]');
  await expect(brand.getByText("読み込んでいます…", { exact: true })).toBeVisible();
  await expect(brand.locator(".k-brand-loading")).toHaveCount(1);
  await expect(brand.locator(".k-skel-bar")).toHaveCount(0);
});
