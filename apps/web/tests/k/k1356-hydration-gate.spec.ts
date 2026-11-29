// K-1356「サーバーで描いた画面が見えてから React の手当て（hydration）が付くまでの間に押すと、押したのが捨てられる」を
//   画面の根の 1 か所で消す試験（実 Chrome）。正の絵は持たない（見た目を変えない葉）。
//   直し：根の layout・global-error と、Suspense の境目ごと（GatedSuspense）を HydrationGate で包む。サーバーで描いた形は
//   aria-disabled="true"（その中の押せる物・打つ欄は Playwright の enabled・editable の待ちに掛かる）で、手当てが付いたら外し data-hydrated を立てる。
//   手当てが付かない回を決まって作るため、画面の JS（/_next/static/chunks）を網の手前で止める。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";

const GATE = "[data-k-gate]";
const PLAIN = "/dev/k/showcase"; // Suspense の無い頁
const SUSPENSE = "/login"; // Suspense の境目のある頁（useSearchParams）
const blockJs = (page: Page) => page.route(/\/_next\/static\/chunks\//, (r) => r.abort());
const hydrated = async (page: Page) => {
  await expect(page.locator(`${GATE}[data-hydrated]`).first()).toBeAttached();
  await expect(page.locator(`${GATE}:not([data-hydrated])`)).toHaveCount(0);
};

test('K1356-UI-001 手当ての前：根の門が aria-disabled="true"・data-hydrated 無し。中の押せる物は disabled と読まれ、押しは enabled を待って時間切れ', async ({
  page,
}) => {
  await blockJs(page);
  await page.goto(PLAIN);
  const gate = page.locator(GATE).first();
  await expect(gate).toHaveAttribute("aria-disabled", "true");
  await expect(gate).not.toHaveAttribute("data-hydrated", /.*/);
  const btn = page.locator(`${GATE} button`).first();
  await expect(btn).toBeVisible();
  await expect(btn).toBeDisabled();
  const err = await btn.click({ timeout: 1_000 }).then(
    () => null,
    (e: unknown) => String(e),
  );
  expect(err, "手当ての前の押しは通らない").toMatch(/Timeout|not enabled|disabled/i);
});

test("K1356-UI-002 手当ての後：どの門も data-hydrated・aria-disabled 無し。押せる物は enabled（同じボタンが押せる）", async ({
  page,
}) => {
  await page.goto(PLAIN);
  await hydrated(page);
  await expect(page.locator(`${GATE}[aria-disabled]`)).toHaveCount(0);
  await expect(page.locator(`${GATE} button:not([disabled]):not([aria-disabled])`).first()).toBeEnabled();
});

test("K1356-UI-003 見た目を変えない：門（.k-gate）は display: contents。手当ての前と後で、見出しと最初のボタンの箱（x・y・幅・高さ）が同じ", async ({
  page,
}) => {
  const boxes = async () => {
    const h = await page.locator("h1, h2").first().boundingBox();
    const b = await page.locator(`${GATE} button`).first().boundingBox();
    return { h, b };
  };
  await page.goto(PLAIN);
  await hydrated(page);
  expect(
    await page
      .locator(GATE)
      .first()
      .evaluate((el) => getComputedStyle(el).display),
  ).toBe("contents");
  const after = await boxes();
  const other = await page.context().newPage();
  try {
    await blockJs(other);
    await other.goto(PLAIN);
    await expect(other.locator(GATE).first()).toHaveAttribute("aria-disabled", "true");
    const h = await other.locator("h1, h2").first().boundingBox();
    const b = await other.locator(`${GATE} button`).first().boundingBox();
    expect({ h, b }).toEqual(after);
  } finally {
    await other.close();
  }
});

test("K1356-UI-004 Suspense の境目：門が根と境目の 2 つ以上。手当ての前は境目の中のボタンも disabled、後はどの門も外れる", async ({
  page,
}) => {
  await page.goto(SUSPENSE);
  await hydrated(page);
  expect(await page.locator(GATE).count(), "根と Suspense の境目の門").toBeGreaterThanOrEqual(2);
  await expect(page.locator(`${GATE} ${GATE} button`).first()).toBeEnabled();
  await blockJs(page);
  await page.reload();
  await expect(page.locator(`${GATE} ${GATE}`).first()).toHaveAttribute("aria-disabled", "true");
  await expect(page.locator(`${GATE} ${GATE} button`).first()).toBeDisabled();
});

test("K1356-UI-005 頁を丸ごと読み直す（window.location）：新しい頁は門が閉じた形から始まり、手当ての後に外れる", async ({
  page,
}) => {
  await page.goto(PLAIN);
  await hydrated(page);
  await blockJs(page);
  await page.evaluate(() => window.location.assign(window.location.href));
  await page.waitForLoadState("domcontentloaded");
  await expect(page.locator(GATE).first()).toHaveAttribute("aria-disabled", "true");
  await page.unroute(/\/_next\/static\/chunks\//);
  await page.evaluate(() => window.location.reload());
  await hydrated(page);
});

test("K1356-UI-006 根で落ちたときの受け皿（global-error・K-30）も門を持ち、手当ての後に外れる（「もう一度」が押せる）", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "k-boom-root", value: "1", url: baseURL ?? "http://127.0.0.1:3123" }]);
  await page.goto(PLAIN);
  await expect(page.getByRole("heading", { level: 1, name: "読み込めませんでした。" })).toBeVisible();
  await hydrated(page);
  await expect(page.locator(GATE).getByRole("button", { name: "もう一度" })).toBeEnabled();
});
