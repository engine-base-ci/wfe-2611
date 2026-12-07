// K-1413「ホバーの面が端や線にくっつかない（R10）」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/v104-detail の v104-hover-list（一覧の行）・v104-hover-peek（右の窓の頭の ×）・v104-hover-center（中央の窓の「このチケットに移動する」）。
//   下絵は撮るために [data-hover] を付けた形、本番は本物のマウスを乗せた :hover。両方の計算した見た目（面の色・内側の影・角丸）が同じかを比べる。
//   面を離す間は正本の hover-face の gap（2px）。行の高さ・幅は変えない。字の検査は apps/web/test/k1413-hover-face.test.ts。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { idOf, items, mockList, ok, open, rowsOf } from "./list-mock";
import { closeBtn, expandBtn, expectPeek, head, moveLink, rectOf } from "./peek-kit";

const ALL = "/tickets?view=all";
const GAP = 2;
const PROPS = ["background-color", "box-shadow", "border-top-left-radius"] as const;

type Style = Record<(typeof PROPS)[number], string>;
const styleOf = (l: Locator): Promise<Style> =>
  l.evaluate(
    (e, props) => Object.fromEntries(props.map((p) => [p, getComputedStyle(e).getPropertyValue(p)])) as Style,
    [...PROPS],
  );

/** 内側の影 1 つずつの、ずれと広がりの絶対値の大きい方（px）。影が無ければ空 */
const gapsOf = (shadow: string): number[] =>
  shadow
    .split(/,(?![^(]*\))/)
    .filter((one) => one.includes("inset"))
    .map((one) => {
      const n = (one.replace(/rgba?\([^)]*\)/, "").match(/-?[\d.]+px/g) ?? []).map((v) => Math.abs(parseFloat(v)));
      return Math.max(n[0] ?? 0, n[1] ?? 0, n[3] ?? 0);
    });

/** 下絵の状態を開き、[data-hover] が付いた要素の見た目を読む */
async function mockStyle(browser: Browser, id: string, sel: string, width = 1440) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  const p = await ctx.newPage();
  await p.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await p.goto(`/dev/mock/v104-detail/${id}`);
  const el = p.locator(`${sel}[data-hover], [data-hover] ${sel}`).first();
  await expect(el).toBeVisible();
  const v = await styleOf(el);
  await ctx.close();
  return v;
}

async function listPage(page: Page, width = 1440) {
  await mockList(page, { list: () => ok(items(6), { next_cursor: null }) });
  await open(page, ALL, width);
  await expect(rowsOf(page)).toHaveCount(6);
}

test("K1413-UI-001 一覧の行にマウスを乗せる（1440・375）：td の面は選んだ色・上下と左右の端の td に 2px の内側の影（面が行の線と表の端から離れる）。乗せても行の高さは変わらない", async ({
  page,
}) => {
  for (const w of [1440, 375] as const) {
    await listPage(page, w);
    const row = rowsOf(page).nth(2);
    const h0 = (await rectOf(row)).h;
    await row.hover();
    const tds = row.locator("td");
    const first = await styleOf(tds.first());
    const mid = await styleOf(tds.nth(2));
    const last = await styleOf(tds.last());
    expect(gapsOf(mid["box-shadow"]), `幅 ${w} の中の td：上下の 2 つがちょうど ${GAP}px`).toEqual([GAP, GAP]);
    expect(gapsOf(first["box-shadow"]), "左端の td は上・下・左の 3 つ").toEqual([GAP, GAP, GAP]);
    expect(gapsOf(last["box-shadow"]), "右端の td は上・下・右の 3 つ").toEqual([GAP, GAP, GAP]);
    expect(mid["background-color"]).not.toBe("rgba(0, 0, 0, 0)");
    expect((await rectOf(row)).h).toBe(h0);
  }
});

test("K1413-UI-002 一覧の行のホバーは下絵 v104-hover-list と同じ見た目（面の色・内側の影・角丸）", async ({
  page,
  browser,
}) => {
  const want = await mockStyle(browser, "v104-hover-list", "td");
  await listPage(page);
  const row = rowsOf(page).nth(2);
  await row.hover();
  expect(await styleOf(row.locator("td").first())).toEqual(want);
});

test("K1413-UI-003 ① を開いている間の行（data-open）も、ホバーと同じ離した面（マウスを窓の中へ動かし、行の :hover が外れてから読む）", async ({
  page,
}) => {
  await listPage(page);
  await rowsOf(page).first().getByRole("link", { name: "チケット 1" }).click();
  await expectPeek(page, "side");
  const b = await rectOf(page.locator(".k-peek-body"));
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  const open = page.locator("tbody tr[data-open]");
  await expect.poll(() => open.evaluate((e) => e.matches(":hover"))).toBe(false);
  const tds = open.locator("td");
  expect(gapsOf((await styleOf(tds.nth(2)))["box-shadow"])).toEqual([GAP, GAP]);
  expect(gapsOf((await styleOf(tds.first()))["box-shadow"])).toEqual([GAP, GAP, GAP]);
  expect(gapsOf((await styleOf(tds.last()))["box-shadow"])).toEqual([GAP, GAP, GAP]);
});

test("K1413-UI-004 右の窓の頭の × にマウスを乗せる：面は角丸で、頭の上下の端と右の端から離れている（頭の余白の内側）。下絵 v104-hover-peek と同じ見た目", async ({
  page,
  browser,
}) => {
  const want = await mockStyle(browser, "v104-hover-peek", ".k-peek-icon");
  await listPage(page);
  await rowsOf(page).first().getByRole("link", { name: "チケット 1" }).click();
  await expectPeek(page, "side");
  await closeBtn(page).hover();
  // 本番は全部品共通の移ろい（globals.css の transition・--dur）が効くので、乗せた直後の 1 回読みは動きの始めの色になる。落ち着くまで待って読む
  await expect.poll(() => styleOf(closeBtn(page))).toEqual(want);
  const h = await rectOf(head(page));
  const b = await rectOf(closeBtn(page));
  expect(b.y - h.y).toBeGreaterThanOrEqual(GAP);
  expect(h.bottom - b.bottom).toBeGreaterThanOrEqual(GAP);
  expect(h.right - b.right).toBeGreaterThanOrEqual(GAP);
  expect(parseFloat((await styleOf(closeBtn(page)))["border-top-left-radius"])).toBeGreaterThan(0);
});

test("K1413-UI-005 中央の窓の「このチケットに移動する」にマウスを乗せる：下絵 v104-hover-center と同じ見た目で、頭の上下の端から離れている", async ({
  page,
  browser,
}) => {
  const want = await mockStyle(browser, "v104-hover-center", ".k-peek-act");
  await listPage(page);
  await rowsOf(page).first().getByRole("link", { name: "チケット 1" }).click();
  await expandBtn(page).click();
  await expectPeek(page, "center");
  await moveLink(page).hover();
  // 本番は全部品共通の移ろい（globals.css の transition・--dur）が効くので、乗せた直後の 1 回読みは動きの始めの色になる。落ち着くまで待って読む
  await expect.poll(() => styleOf(moveLink(page))).toEqual(want);
  const h = await rectOf(head(page));
  const b = await rectOf(moveLink(page));
  expect(b.y - h.y).toBeGreaterThanOrEqual(GAP);
  expect(h.bottom - b.bottom).toBeGreaterThanOrEqual(GAP);
});

test("K1413-UI-006 詳細の頁（/tickets/<id>）：題名の上の小さな行の操作（ボタン）と題名の間が 2px 以上空く（くっつかない）。K-1454（v1.0.4・R15）で頭の段の札の行と題名の行は、上の行 .k-ntop と題名 h1 に替わった", async ({
  page,
}) => {
  await mockList(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/tickets/${idOf(1)}`);
  const t = page.locator("article.k-nticket");
  await expect(t.locator("h1")).toBeVisible();
  const acts = await rectOf(t.locator(".k-ntop-acts"));
  const h1 = await rectOf(t.locator("h1"));
  expect(h1.y - acts.bottom).toBeGreaterThanOrEqual(GAP);
});

test("K1413-UI-007 暗い見た目：一覧の行のホバーの面の外側（内側の影の色）は表の地の色で、明るい見た目の色と違う（白い枠にならない）", async ({
  page,
  context,
  baseURL,
}) => {
  await listPage(page);
  await rowsOf(page).nth(2).hover();
  const light = (await styleOf(rowsOf(page).nth(2).locator("td").nth(2)))["box-shadow"];
  await context.addCookies([{ name: "k-theme", value: "dark", url: String(baseURL) }]);
  await listPage(page);
  const row = rowsOf(page).nth(2);
  await row.hover();
  const dark = (await styleOf(row.locator("td").nth(2)))["box-shadow"];
  expect(dark).not.toBe(light);
  const bg = await page
    .locator(".k-list-panel")
    .first()
    .evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(dark).toContain(bg);
});

test("K1413-UI-008 共通の表（.k-table・開発の頁 /dev/k の表）の行にマウスを乗せる：td の面は色つき・上下に 2px の内側の影で、影の色は表の箱の地（card）", async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "" }));
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/dev/k"))?.status()).toBe(200);
  const row = page.locator(".k-table tbody tr").first();
  await expect(row).toBeVisible();
  await row.hover();
  const td = await styleOf(row.locator("td").nth(1));
  expect(gapsOf(td["box-shadow"])).toEqual([GAP, GAP]);
  const card = await page
    .locator(".k-table-wrap")
    .first()
    .evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(td["box-shadow"]).toContain(card);
  expect(td["background-color"]).not.toBe(card);
});

test("K1413-UI-009 幅 375・768・1440 で一覧の行にマウスを乗せる：内側の影だけで面を離すので、横の溢れ（scrollWidth − clientWidth）は 0 のまま", async ({
  page,
}) => {
  const bad: string[] = [];
  for (const w of [375, 768, 1440] as const) {
    await listPage(page, w);
    await rowsOf(page).nth(2).hover();
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (o > 0) bad.push(`幅 ${w}：${o}px`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
});
