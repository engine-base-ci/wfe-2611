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
    expect(mid["box-shadow"], `幅 ${w} の中の td`).toContain(`inset`);
    expect(mid["box-shadow"]).toContain(`${GAP}px`);
    expect(first["box-shadow"].split("inset").length - 1, "左端の td は上・下・左の 3 つ").toBe(3);
    expect(last["box-shadow"].split("inset").length - 1, "右端の td は上・下・右の 3 つ").toBe(3);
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

test("K1413-UI-003 ① を開いている間の行（data-open）も、ホバーと同じ離した面", async ({ page }) => {
  await listPage(page);
  await rowsOf(page).first().getByRole("link", { name: "チケット 1" }).click();
  await expectPeek(page, "side");
  const s = await styleOf(page.locator("tbody tr[data-open] td").nth(2));
  expect(s["box-shadow"]).toContain("inset");
  expect(s["box-shadow"]).toContain(`${GAP}px`);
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
  expect(await styleOf(closeBtn(page))).toEqual(want);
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
  expect(await styleOf(moveLink(page))).toEqual(want);
  const h = await rectOf(head(page));
  const b = await rectOf(moveLink(page));
  expect(b.y - h.y).toBeGreaterThanOrEqual(GAP);
  expect(h.bottom - b.bottom).toBeGreaterThanOrEqual(GAP);
});

test("K1413-UI-006 詳細の頁（/tickets/<id>）：頭の段の札の行と、題名の行の操作（ボタン）の間が 2px 以上空く（くっつかない）", async ({
  page,
}) => {
  await mockList(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/tickets/${idOf(1)}`);
  const card = page.locator(".k-detail-card");
  await expect(card.locator(".k-page-head h1")).toBeVisible();
  const meta = await rectOf(card.locator(".k-page-head").locator("xpath=preceding-sibling::*[1]"));
  const acts = await rectOf(card.locator(".k-page-head"));
  expect(acts.y - meta.bottom).toBeGreaterThanOrEqual(GAP);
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
