// K-1640「空の表示の置き方を 1 つにそろえる・ナレッジの『ページ｜管理』はいまの面だけ選ばれた色」の画面の試験（実 Chrome）。
//   空の表示（components/k の Empty）は、外枠の本文（#k-main）に対して左右に同じ余白を持ち、残りの幅いっぱいに出る。
//   カレンダーとガントの空は、上の絞り込みの帯と左右がそろう。届いた依頼（/requests）の空と失敗は、頁の枠と見出しの中に出る。
//   同じ形：共通のタブ（components/k の Tabs）も、選んだタブだけ選ばれた形になる。
//   ログイン・外枠は本物。口は網の手前で差し替える（届いた依頼は K-898・ガントとカレンダーは K-478 の f7-list-mock・ナレッジは knowledge-mock）。
//   固定の待ちは使わない。SHOTS_DIR を渡した時だけ、その場所に画面の写真を置く（試験の合否には使わない）。
import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { ok as okReply, person } from "./credentials-mock";
import { SALES, mockMine } from "./f7-list-mock";
import { ok, open } from "./list-mock";
import { mockApprovals } from "./knowledge-approvals-mock";
import { mockKnowledge, pageInvoice } from "./knowledge-mock";
import { shellReply } from "./shell-answer";

test.use({ timezoneId: "Asia/Tokyo" });

const SHOTS = process.env["SHOTS_DIR"];
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

interface Place {
  left: number;
  right: number;
  width: number;
  main: number;
}
/** 空の箱の、外枠の本文（#k-main）に対する左右の余白と幅（小数は丸める） */
async function placeOf(page: Page, box: Locator): Promise<Place> {
  await expect(box).toBeVisible();
  const b = (await box.boundingBox())!;
  const m = (await page.locator("#k-main").boundingBox())!;
  return {
    left: Math.round(b.x - m.x),
    right: Math.round(m.x + m.width - (b.x + b.width)),
    width: Math.round(b.width),
    main: Math.round(m.width),
  };
}
const emptyBox = (page: Page, title: string) => page.locator('section.k-state[data-state="empty"]', { hasText: title });

async function openEmptyRequests(page: Page, width: number) {
  const u = await person();
  await loginAs(page, u.token);
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/(v1|auth-ext|auth)\//, (route, req) => {
    const p = new URL(req.url()).pathname;
    const send = (r: { status: number; body: unknown }) =>
      route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
    if (p === "/api/v1/shell") return send(shellReply());
    if (p === "/api/v1/client_requests") return send(okReply({ items: [], counts: { live: 0 } }));
    return send(okReply([]));
  });
  await page.setViewportSize({ width, height: 900 });
  expect((await page.goto("/requests"))?.status()).toBe(200);
}
async function openEmptyView(page: Page, view: "gantt" | "calendar", width: number) {
  await mockMine(page, { reply: () => ok([], { next_cursor: null }) });
  await open(page, `/tickets?view=${view}&scope=${SALES}`, width);
}

const TITLE = {
  requests: "届いた依頼はまだありません",
  gantt: "ガントに出すチケットがありません",
  calendar: "カレンダーに出すチケットがありません",
} as const;

/** 上の絞り込みの帯（一覧の道具）。空の箱はこの帯と左右がそろう */
const band = (page: Page) => page.locator("#k-main .k-list-main > *").first();

for (const width of [1440, 1024] as const) {
  test(`K1640-UI-001 幅 ${width}：届いた依頼の空は、本文の端にくっつかず、カレンダーの空と同じ左右の余白で幅いっぱいに出る（見出し「届いた依頼」の下）`, async ({
    page,
  }) => {
    await openEmptyView(page, "calendar", width);
    const ref = await placeOf(page, emptyBox(page, TITLE.calendar));
    expect(ref.left).toBeGreaterThan(0);
    await page.unrouteAll({ behavior: "wait" });
    await openEmptyRequests(page, width);
    const got = await placeOf(page, emptyBox(page, TITLE.requests));
    await shot(page, `2-requests-${width}`);
    expect({ left: got.left, right: got.right }).toEqual({ left: ref.left, right: ref.right });
    expect(got.width).toBe(got.main - got.left - got.right);
    await expect(
      page.locator("#k-main").getByRole("heading", { level: 1, name: "届いた依頼", exact: true }),
    ).toBeVisible();
  });

  for (const view of ["calendar", "gantt"] as const) {
    test(`K1640-UI-002 幅 ${width}・${view}：空の箱は、左に寄って縮まず、上の絞り込みの帯と左右がそろい、幅いっぱいに出る`, async ({
      page,
    }) => {
      await openEmptyView(page, view, width);
      const got = await placeOf(page, emptyBox(page, TITLE[view]));
      const ref = await placeOf(page, band(page));
      await shot(page, `3-${view}-${width}`);
      expect(got).toEqual(ref);
      expect(got.left).toBe(got.right);
    });
  }
}

test("K1640-UI-004 届いた依頼の一覧を読めない（500）ときも、失敗の箱は本文の端にくっつかず、見出し「届いた依頼」の下に出る", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/(v1|auth-ext|auth)\//, (route, req) => {
    const p = new URL(req.url()).pathname;
    const send = (r: { status: number; body: unknown }) =>
      route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
    if (p === "/api/v1/shell") return send(shellReply());
    if (p === "/api/v1/client_requests") return send({ status: 500, body: { error: "error", code: "INTERNAL" } });
    return send(okReply([]));
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/requests"))?.status()).toBe(200);
  const box = page.locator('#k-main section.k-state[data-state="error"]');
  const got = await placeOf(page, box);
  await shot(page, "2-requests-error");
  expect(got.left).toBeGreaterThan(0);
  await expect(
    page.locator("#k-main").getByRole("heading", { level: 1, name: "届いた依頼", exact: true }),
  ).toBeVisible();
});

test("K1640-UI-005 共通のタブ（components/k の Tabs）：選んだタブだけ選ばれた形（字の色・下の線・太さ）で、選んでいないタブと見分けられる", async ({
  page,
}) => {
  await page.goto("/dev/k/showcase");
  const list = page.getByRole("tablist").first();
  const on = list.locator('[role="tab"][aria-selected="true"]');
  const off = list.locator('[role="tab"][aria-selected="false"]:not([aria-disabled="true"])').first();
  await expect(on).toHaveCount(1);
  const look = (tab: Locator) =>
    tab.evaluate((el) => {
      const s = getComputedStyle(el);
      return { color: s.color, line: s.borderBottomColor, weight: s.fontWeight };
    });
  const a = await look(on);
  const b = await look(off);
  await shot(page, "1-common-tabs");
  expect(a.color).not.toBe(b.color);
  expect(a.line).not.toBe(b.line);
  expect(a.weight).not.toBe(b.weight);
});

test("K1640-UI-003 ナレッジの「ページ｜管理」：いまの面のタブだけ選ばれた色（地の色・字の色・太さ）で、もう一方と見分けられる。面を替えると入れ替わる", async ({
  page,
}) => {
  const owner = await signupViaApi("株式会社ENGINE BASE");
  const mk = await mockKnowledge(page, { pages: [pageInvoice()] });
  await mockApprovals(page, mk);
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, owner.token);
  await page.goto("/knowledge");
  const tabs = page.getByRole("tablist", { name: "ナレッジの面" });
  const pages = tabs.getByRole("tab", { name: "ページ", exact: true });
  const admin = tabs.getByRole("tab", { name: /^管理/ });
  const look = (tab: Locator) =>
    tab.evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, color: s.color, weight: s.fontWeight };
    });
  await expect(pages).toHaveAttribute("aria-selected", "true");
  // 色の移り変わりが終わった形を読む（選ばれた地は透けない）
  await expect.poll(async () => (await look(pages)).bg).not.toMatch(/^rgba\(/);
  await shot(page, "1-knowledge-pages");
  const onPages = { pages: await look(pages), admin: await look(admin) };
  expect(onPages.pages.bg).not.toBe(onPages.admin.bg);
  expect(onPages.pages.color).not.toBe(onPages.admin.color);
  expect(onPages.pages.weight).not.toBe(onPages.admin.weight);
  await admin.click();
  await expect(admin).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { level: 1, name: "承認待ち", exact: true })).toBeVisible();
  await shot(page, "1-knowledge-admin");
  // 入れ替わる：管理がさっきの「ページ」の形・ページがさっきの「管理」の形（色の移り変わりが終わるのを待つ）
  await expect.poll(() => look(admin)).toEqual(onPages.pages);
  await expect.poll(() => look(pages)).toEqual(onPages.admin);
});
