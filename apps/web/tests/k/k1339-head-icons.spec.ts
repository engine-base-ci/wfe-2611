// K-1339「ファビコン・アプリのアイコン・共有画像を画面の頭に付ける」の画面の試験（実 Chrome）。
//   画像は Next.js の決まりのファイル（apps/web/app の icon.svg・apple-icon.png・opengraph-image.png・twitter-image.png・favicon.ico）。
//   口は呼ばない（/api は 599）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1339.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";

const ALT = "Kaname ── 会社の要を、ひとつに";

async function openHead(page: Page, path: string) {
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (r) => r.fulfill({ status: 599, body: "頭の試験は口を呼ばない" }));
  expect((await page.goto(path))?.status()).toBe(200);
}
const pathOf = (href: string | null) => (href ? new URL(href, "http://x").pathname : null);
async function iconLinks(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]')].map((l) => ({
      rel: l.getAttribute("rel"),
      href: l.getAttribute("href"),
      type: l.getAttribute("type"),
      sizes: l.getAttribute("sizes"),
    })),
  );
}
const meta = (page: Page, sel: string) => page.locator(sel).first().getAttribute("content");

async function expectIcons(page: Page) {
  const links = await iconLinks(page);
  const icon = links.find((l) => l.rel === "icon" && pathOf(l.href) === "/icon.svg");
  expect(icon, JSON.stringify(links)).toBeTruthy();
  expect(icon!.type).toBe("image/svg+xml");
  const apple = links.find((l) => l.rel === "apple-touch-icon");
  expect(pathOf(apple?.href ?? null)).toBe("/apple-icon.png");
  expect(apple!.sizes).toBe("180x180");
}

test("K1339-UI-001 /login の頭：icon は /icon.svg（image/svg+xml）・apple-touch-icon は /apple-icon.png（180x180）", async ({
  page,
}) => {
  await openHead(page, "/login");
  await expectIcons(page);
});

test("K1339-UI-002 頭の道を開く：icon.svg・apple-icon.png・favicon.ico が 200 で決めた種類", async ({ request }) => {
  const svg = await request.get("/icon.svg");
  expect(svg.status()).toBe(200);
  expect(svg.headers()["content-type"]).toContain("image/svg+xml");
  const png = await request.get("/apple-icon.png");
  expect(png.status()).toBe(200);
  expect(png.headers()["content-type"]).toContain("image/png");
  const ico = await request.get("/favicon.ico");
  expect(ico.status()).toBe(200);
  expect(ico.headers()["content-type"]).toMatch(/image\/(x-icon|vnd\.microsoft\.icon)/);
});

test("K1339-UI-003 /login の共有の札：og:image は 1200×630・alt・twitter は summary_large_image", async ({ page }) => {
  await openHead(page, "/login");
  expect(pathOf(await meta(page, 'meta[property="og:image"]'))).toBe("/opengraph-image.png");
  expect(await meta(page, 'meta[property="og:image:width"]')).toBe("1200");
  expect(await meta(page, 'meta[property="og:image:height"]')).toBe("630");
  expect(await meta(page, 'meta[property="og:image:alt"]')).toBe(ALT);
  expect(await meta(page, 'meta[name="twitter:card"]')).toBe("summary_large_image");
  expect(pathOf(await meta(page, 'meta[name="twitter:image"]'))).toBe("/twitter-image.png");
});

test("K1339-UI-004 札の画像を開く：opengraph-image.png と twitter-image.png が 200・image/png", async ({ request }) => {
  for (const p of ["/opengraph-image.png", "/twitter-image.png"]) {
    const r = await request.get(p);
    expect(r.status(), p).toBe(200);
    expect(r.headers()["content-type"], p).toContain("image/png");
  }
});

for (const path of ["/signup", "/ops/login"]) {
  test(`K1339-UI-005 ${path} の頭も同じ icon と apple-touch-icon`, async ({ page }) => {
    await openHead(page, path);
    await expectIcons(page);
  });
}
