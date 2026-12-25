// K-1614「探す：PC がつながらない間は言葉の一致だけで探し、そう出す」の画面の試験（実 Chrome）。行 ID（K1614-UI-…）は 11_tickets/K-1614.md の行の表と 1 対 1。
//   決めは D-193.4・D-098.7・D-099.5：言葉の一致だけで探した時は「いまは言葉の一致だけで探しています」と出す（探せたふりをしない）。
//   口 search（GET /api/v1/search）の答えの封筒は { data, meta: { mode } }。mode が lexical の時だけ、⌘K の探す箱の結果の上に 1 行出す。
//   hybrid の時・meta が無い時は出さない。1 行は今の部品の字の形（.k-f7-search-note）のまま（新しい色・寸法を作らない）。
//   口は網の手前で差し替える（tests/k/list-mock.ts・tests/k/f7-shell-mock.ts の mockShell・mockSearch）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { TICKET_A, mockSearch, mockShell, type Hit } from "./f7-shell-mock";
import { items, mockList, open } from "./list-mock";

const LINE = "いまは言葉の一致だけで探しています";
const ROWS: Hit[] = [
  {
    kind: "ticket",
    id: TICKET_A,
    title: "セイコー様へ 11月分の請求書を送る",
    snippet: "EG-128・承認待ち",
    url: `/tickets/${TICKET_A}`,
  },
];

const panel = (p: Page) => p.locator("section.k-f7-search");
const panelInput = (p: Page) => panel(p).locator(".k-f7-search-input");
const hits = (p: Page) => panel(p).locator(".k-f7-hit");
const line = (p: Page) => panel(p).locator('[data-search-mode="lexical"]');

/** 一覧を開き、⌘K で探す箱を開いて字を打つ。口の答えは meta を付けた形に差し替える */
async function searchWith(page: Page, rows: Hit[], meta: Record<string, unknown> | null, q: string): Promise<void> {
  await mockList(page, { list: () => ({ status: 200, body: { data: items(3), meta: { next_cursor: null } } }) });
  await mockShell(page, { approvals: 2 });
  const m = await mockSearch(page, rows, {
    answer: () => ({ status: 200, body: meta ? { data: rows, meta } : { data: rows } }),
  });
  await open(page, "/tickets", 1440);
  await expect(page.locator('table[aria-label="チケットの一覧"] tbody tr[data-ticket]')).toHaveCount(3);
  await page.keyboard.press("Control+k");
  await expect(panelInput(page)).toBeFocused();
  await panelInput(page).fill(q);
  await expect.poll(() => m.calls.map((c) => c.get("q"))).toEqual([q]);
}

test("K1614-UI-001 言葉だけで探した時（meta.mode が lexical）：結果の上に「いまは言葉の一致だけで探しています」が 1 行だけ出る。結果の行は今までどおり出て、先頭の行が選ばれている", async ({
  page,
}) => {
  await searchWith(page, ROWS, { mode: "lexical" }, "請求書");
  await expect(hits(page)).toHaveCount(1);
  await expect(line(page)).toHaveCount(1);
  await expect(line(page)).toBeVisible();
  await expect(line(page)).toHaveText(LINE);
  // 1 行は結果の行より上（箱の中の並び）
  const order = await panel(page).evaluate((box) => {
    const note = box.querySelector('[data-search-mode="lexical"]');
    const hit = box.querySelector(".k-f7-hit");
    return note && hit ? Boolean(note.compareDocumentPosition(hit) & Node.DOCUMENT_POSITION_FOLLOWING) : null;
  });
  expect(order).toBe(true);
  await expect(hits(page).nth(0).locator(".k-f7-hit-lead")).toHaveText("EG-128");
  await expect(hits(page).nth(0)).toHaveAttribute("aria-current", "true");
});

for (const [name, meta] of [
  ["hybrid", { mode: "hybrid" }],
  ["meta なし", null],
  ["知らない値", { mode: "something" }],
] as const) {
  test(`K1614-UI-002 言葉とベクトルの両方で探した時・印が無い時（${name}）：1 行は出ない。結果は出る`, async ({
    page,
  }) => {
    await searchWith(page, ROWS, meta, "請求書");
    await expect(hits(page)).toHaveCount(1);
    await expect(line(page)).toHaveCount(0);
    await expect(panel(page)).not.toContainText(LINE);
  });
}

test("K1614-UI-003 言葉だけで探して 0 件：「合うものがありません」の箱と一緒に 1 行が出る（探せたふりをしない）", async ({
  page,
}) => {
  await searchWith(page, [], { mode: "lexical" }, "去年揉めた取引先");
  await expect(panel(page)).toContainText("「去年揉めた取引先」に合うものがありません");
  await expect(hits(page)).toHaveCount(0);
  await expect(line(page)).toHaveCount(1);
  await expect(line(page)).toHaveText(LINE);
});

// ---- 正のモック f7-search-lexical（K-1614 が持ち主・/dev/mock/f7。口は呼ばない） ----

const MOCK_ID = "f7-search-lexical";

for (const width of [375, 1440] as const) {
  test(`K1614-UI-004 正のモック ${MOCK_ID}（幅 ${width}）：結果の上に 1 行・字の形は探す箱の小さな字（.k-f7-search-note）と同じ・切らずに全部出る・結果の行が続く・横のはみ出し 0`, async ({
    page,
  }) => {
    await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
    await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "モックは口を呼ばない" }));
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    expect((await page.goto(`/dev/mock/f7/${MOCK_ID}`))?.status()).toBe(200);
    await expect(page.locator(`[data-mock="${MOCK_ID}"]`)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(line(page)).toHaveCount(1);
    await expect(line(page)).toBeVisible();
    await expect(line(page)).toHaveText(LINE);
    await expect(line(page)).toHaveClass(/(^|\s)k-f7-search-note(\s|$)/);
    expect(await hits(page).count()).toBeGreaterThan(0);
    const shape = await line(page).evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        whiteSpace: cs.whiteSpace,
        textOverflow: cs.textOverflow,
        hiddenX: el.scrollWidth - el.clientWidth,
        hiddenY: el.scrollHeight - el.clientHeight,
      };
    });
    expect(shape.whiteSpace).not.toBe("nowrap");
    expect(shape.textOverflow).not.toBe("ellipsis");
    expect(shape.hiddenX).toBeLessThanOrEqual(0);
    expect(shape.hiddenY).toBeLessThanOrEqual(0);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBe(0);
  });
}
