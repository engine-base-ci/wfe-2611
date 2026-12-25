// K-1610「探す：チケットの本文の言葉の検索」の画面の試験（実 Chrome）。行 ID（K1610-UI-…）は 11_tickets/K-1610.md の行の表と 1 対 1。決めは D-193.1。
//   口 search（GET /api/v1/search）の チケットの snippet は 1 行目が「番号・段の名前」、本文だけで当たった物は \n の後に前後の抜き書き。
//   ⌘K の探す箱（K-471）は 1 行目を番号（左）と段の札に、2 行目を題名の下の小さな字（.k-f7-hit-snippet）に出す。題名で当たった物は今までどおり抜き書きなし。
//   口は網の手前で差し替える（tests/k/list-mock.ts・tests/k/f7-shell-mock.ts の mockShell・mockSearch）。口の記録は expect.poll で待って読む。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { TICKET_A, mockSearch, mockShell, type Hit } from "./f7-shell-mock";
import { items, mockList, open } from "./list-mock";

const TICKET_BODY = "0193c5a0-0000-7000-8000-000000000140";
const ROWS: Hit[] = [
  {
    kind: "ticket",
    id: TICKET_A,
    title: "セイコー様へ 11月分の請求書を送る",
    snippet: "EG-128・承認待ち",
    url: `/tickets/${TICKET_A}`,
  },
  {
    kind: "ticket",
    id: TICKET_BODY,
    title: "月末の作業",
    snippet: "EG-140・作業中\n…前の段落です。 月末に請求書を送ります。 後の段落…",
    url: `/tickets/${TICKET_BODY}`,
  },
];

const panel = (p: Page) => p.locator("section.k-f7-search");
const panelInput = (p: Page) => panel(p).locator(".k-f7-search-input");
const hits = (p: Page) => panel(p).locator(".k-f7-hit");

test("K1610-UI-001 本文だけで当たったチケット：番号は左・段は札・題名の下に前後の抜き書き（探した字は強調）。題名で当たったチケットは抜き書きを出さない", async ({
  page,
}) => {
  await mockList(page, { list: () => ({ status: 200, body: { data: items(3), meta: { next_cursor: null } } }) });
  await mockShell(page, { approvals: 2 });
  const m = await mockSearch(page, ROWS);
  await open(page, "/tickets", 1440);
  await expect(page.locator('table[aria-label="チケットの一覧"] tbody tr[data-ticket]')).toHaveCount(3);
  await page.keyboard.press("Control+k");
  await expect(panelInput(page)).toBeFocused();
  await panelInput(page).fill("請求書");
  await expect.poll(() => m.calls.map((q) => q.get("q"))).toEqual(["請求書"]);
  await expect(hits(page)).toHaveCount(2);
  const byTitle = hits(page).nth(0);
  await expect(byTitle.locator(".k-f7-hit-lead")).toHaveText("EG-128");
  await expect(byTitle).toContainText("承認待ち");
  await expect(byTitle.locator(".k-f7-hit-snippet")).toHaveCount(0);
  const byBody = hits(page).nth(1);
  await expect(byBody.locator(".k-f7-hit-lead")).toHaveText("EG-140");
  await expect(byBody.locator(".k-f7-hit-title")).toHaveText("月末の作業");
  await expect(byBody).toContainText("作業中");
  await expect(byBody.locator(".k-f7-hit-snippet")).toHaveText("…前の段落です。 月末に請求書を送ります。 後の段落…");
  await expect(byBody.locator(".k-f7-hit-snippet .k-f7-hit-mark")).toHaveText(["請求書"]);
  // 段の札に抜き書きが混ざらない（1 行目と 2 行目を分けて読む）
  await expect(byBody.locator(".k-color-tag")).toHaveText("作業中");
});

// ---- 正のモック f7-search-excerpt（K-1610 が持ち主・/dev/mock/f7。口は呼ばない） ----

const MOCK_ID = "f7-search-excerpt";
const MOCK_EXCERPT =
  "…締めの後に、取引先ごとの金額を確かめます。月末にセイコー様へ請求書を送り、控えを経理のフォルダに置きます。送った日をチケットに…";

for (const width of [375, 1440] as const) {
  test(`K1610-UI-002 正のモック ${MOCK_ID}（幅 ${width}）：抜き書きは切らずに折り返して全部の字が出る（行数で切らない・「…」で詰めない）・当たった言葉は題名と同じ印・題名で当たった行は抜き書きなし・横のはみ出し 0`, async ({
    page,
  }) => {
    await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
    await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "モックは口を呼ばない" }));
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    expect((await page.goto(`/dev/mock/f7/${MOCK_ID}`))?.status()).toBe(200);
    await expect(page.locator(`[data-mock="${MOCK_ID}"]`)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(hits(page)).toHaveCount(2);
    const byTitle = hits(page).nth(0);
    await expect(byTitle.locator(".k-f7-hit-lead")).toHaveText("EG-128");
    await expect(byTitle.locator(".k-f7-hit-title .k-f7-hit-mark")).toHaveText(["請求書"]);
    await expect(byTitle.locator(".k-f7-hit-snippet")).toHaveCount(0);
    const byBody = hits(page).nth(1);
    await expect(byBody.locator(".k-f7-hit-lead")).toHaveText("EG-140");
    await expect(byBody.locator(".k-f7-hit-title")).toHaveText("月末の作業");
    await expect(byBody.locator(".k-color-tag")).toHaveText("作業中");
    const snippet = byBody.locator(".k-f7-hit-snippet");
    await expect(snippet).toBeVisible();
    await expect(snippet).toHaveText(MOCK_EXCERPT);
    await expect(snippet.locator(".k-f7-hit-mark")).toHaveText(["請求書"]);
    const shape = await snippet.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        whiteSpace: cs.whiteSpace,
        textOverflow: cs.textOverflow,
        lineClamp: cs.getPropertyValue("-webkit-line-clamp"),
        lineHeight: parseFloat(cs.lineHeight),
        height: el.getBoundingClientRect().height,
        hiddenX: el.scrollWidth - el.clientWidth,
        hiddenY: el.scrollHeight - el.clientHeight,
      };
    });
    expect(shape.whiteSpace).not.toBe("nowrap");
    expect(shape.textOverflow).not.toBe("ellipsis");
    expect(shape.lineClamp).toBe("none");
    // 67 字の抜き書きは 1 行に収まらない幅なので、2 行以上に折り返している（1 行に切っていない）
    expect(shape.height).toBeGreaterThanOrEqual(shape.lineHeight * 2 - 1);
    expect(shape.hiddenX).toBeLessThanOrEqual(0);
    expect(shape.hiddenY).toBeLessThanOrEqual(0);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBe(0);
  });
}
