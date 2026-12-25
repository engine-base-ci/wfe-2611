// K-1579「チケットの詳細の見た目：窓の地の境目・書く欄の白い帯・やり取りをチャットの形に・期限の 3 つを横 1 行に」の画面の試験（実 Chrome）。
//   本物のブラウザ・本物の口・本物の DB でチケットを作り（期限切れは DB で作る：口は過去日を断る）、3 つの出し方で見る：
//   ① 右の窓（.k-peek[data-place="side"]）／② 中央の窓（data-place="center"）／③ 詳細の頁（/tickets/<id>）。
//   ほかの人の書き込みの形は、本番と同じ部品を使うやり取りの下絵（/dev/mock/f6）で見る（試験の人は 1 人なので自分の書き込みしか作れない）。
//   固定の待ちは使わない。SHOTS_DIR を渡した時だけ、その場所に画面の写真を置く（試験の合否には使わない）。
import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { clearCookiesKeepWelcome } from "../_lib/welcome-seen";
import { expectArrived } from "../_lib/arrive";
import { openTicket, setDueDays, ticketFor } from "../_lib/f7-flow";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { expandBtn, body as peekBody, expectPeek, peek } from "./peek-kit";

const SHOTS = process.env["SHOTS_DIR"];
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
test.describe.configure({ timeout: 180_000 });
test.beforeEach(async ({ context }) => {
  await clearCookiesKeepWelcome(context, test.info().project.use.baseURL);
  await ownIp(context, 79);
});

const CLEAR = "rgba(0, 0, 0, 0)";
const panel = (page: Page) => page.getByRole("complementary", { name: "チケットのパネル" });
const bg = (l: Locator) => l.evaluate((e) => getComputedStyle(e).backgroundColor);
const rect = (l: Locator) =>
  l.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, mid: r.y + r.height / 2, cx: r.x + r.width / 2 };
  });
const toBottom = (l: Locator) =>
  l.evaluate((e) => {
    e.scrollTop = e.scrollHeight;
  });

async function write(page: Page, text: string) {
  await panel(page).getByRole("textbox", { name: "書き込み", exact: true }).fill(text);
  const res = page.waitForResponse(
    (r) => r.request().method() === "POST" && /\/api\/v1\/tickets\/[^/]+\/messages$/.test(new URL(r.url()).pathname),
  );
  await panel(page).getByRole("button", { name: "書き込む", exact: true }).click();
  expect((await res).status(), "書き込みの口が受ける").toBe(201);
}

/** 期限の行：炎 → 日付の欄 → 「N 日過ぎ」が、左から順に同じ高さ（横 1 行）に並ぶ */
async function expectDueInOneLine(root: Locator, where: string) {
  const row = root.locator('.k-prop-row[data-prop="due"]').first();
  const flame = await rect(row.getByRole("img", { name: "期限切れ" }));
  const date = await rect(row.locator(".k-datefield-trigger"));
  const over = await rect(row.locator("[data-over]"));
  expect(Math.abs(flame.mid - date.mid), `${where}：炎と日付が同じ高さ`).toBeLessThanOrEqual(4);
  expect(Math.abs(over.mid - date.mid), `${where}：「N 日過ぎ」と日付が同じ高さ`).toBeLessThanOrEqual(4);
  expect(flame.right, `${where}：炎は日付の左`).toBeLessThanOrEqual(date.x + 1);
  expect(date.right, `${where}：「N 日過ぎ」は日付の右`).toBeLessThanOrEqual(over.x + 1);
}

/** 窓の中：下までスクロールしても地は 1 色（窓の地＝中の詳細の地）・書く欄は周りと同じ地・子チケット・つながりのカードの下に余白 */
async function expectPeekSurface(page: Page, where: string) {
  const inner = peekBody(page).locator(".k-detail").first().locator("> .k-root").first();
  await toBottom(peekBody(page));
  expect(await bg(peek(page)), `${where}：窓の地は中の詳細の地と同じ色`).toBe(await bg(inner));
  expect(await bg(peekBody(page)), `${where}：スクロールする所に別の地を置かない`).toBe(CLEAR);
  expect(await bg(peek(page).locator(".k-talk-composer")), `${where}：書く欄は周りと同じ地`).toBe(CLEAR);
  const card = await rect(peek(page).getByRole("region", { name: "子チケット・つながり" }));
  const win = await rect(peekBody(page));
  expect(win.bottom - card.bottom, `${where}：カードの下に余白`).toBeGreaterThanOrEqual(16);
}

/** 自分の書き込みは右に寄せた色つきの吹き出し・自分がした更新の記録も右に寄せる（K-1720） */
async function expectChat(root: Locator, where: string) {
  const thread = root.locator(".k-talk-thread").first();
  const t = await rect(thread);
  const own = thread.locator("article.k-talk-post[data-own]").first();
  const bubble = own.locator(".k-talk-body");
  const b = await rect(bubble);
  const face = await rect(own.locator(".k-talk-avatar"));
  expect(await bg(bubble), `${where}：自分の吹き出しに地の色`).not.toBe(CLEAR);
  expect(face.x, `${where}：自分の書き込みは顔が右・吹き出しがその左`).toBeGreaterThanOrEqual(b.right - 1);
  const line = await rect(thread.locator(".k-talk-line").first().locator("> span:not(.k-talk-avatar)"));
  expect(line.x - t.x, `${where}：更新の記録は左端に寄らない`).toBeGreaterThan(24);
}

test("K1579-UI-001 右の窓・中央の窓・詳細の頁：期限は横 1 行・窓の地は下まで 1 色・書く欄は周りと同じ地・カードの下に余白・やり取りはチャットの形", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const me = await newcomer(page, box, "見た目");
  const key = `ZL${randomUUID().slice(0, 6)}`;
  const title = `${key} 見積もりを先方に送る`;
  const id = await ticketFor(page, me, { title });
  await ticketFor(page, me, { title: `${key} 見積もりの数字を確かめる`, parent: id });
  await setDueDays(id, -3);

  // ③ 詳細の頁
  await openTicket(page, id, title);
  await panel(page)
    .getByRole("navigation", { name: "パネルのタブ" })
    .getByRole("button", { name: /^やり取り/ })
    .click();
  await write(page, "先方から、金曜までに欲しいと連絡がありました。");
  await write(page, "数字は確かめ終わりました。文面を直してから送ります。");
  await expect(panel(page).locator("article.k-talk-post[data-own]")).toHaveCount(2);
  await expectDueInOneLine(page.locator("#k-main"), "詳細の頁");
  await expectChat(panel(page), "詳細の頁");
  await shot(page, "page-top");

  // ① 右の窓
  await page.goto("/tickets?view=all");
  await page.getByRole("link").filter({ hasText: title }).first().click();
  await expectArrived(page, (u) => (u.searchParams.get("open") ?? "") !== "");
  await expectPeek(page, "side");
  await expect(peek(page).getByText("3 日過ぎ").first()).toBeVisible();
  await expectDueInOneLine(peek(page), "右の窓");
  await shot(page, "side-top");
  await expect(peek(page).locator("article.k-talk-post[data-own]")).toHaveCount(2);
  await expectPeekSurface(page, "右の窓");
  await expectChat(peek(page), "右の窓");
  await shot(page, "side-bottom");

  // ② 中央の窓
  await expandBtn(page).click();
  await expectPeek(page, "center");
  await expect(peek(page).getByText("3 日過ぎ").first()).toBeVisible();
  await expectDueInOneLine(peek(page), "中央の窓");
  await shot(page, "center-top");
  await expect(peek(page).locator("article.k-talk-post[data-own]")).toHaveCount(2);
  await expectPeekSurface(page, "中央の窓");
  await expectChat(peek(page), "中央の窓");
  await shot(page, "center-bottom");
});

for (const width of [1440, 375] as const) {
  test(`K1579-UI-002 幅 ${width}・やり取りの下絵：ほかの人の書き込みは左の縁つきの吹き出し・自分の書き込みは右の色つきの吹き出しで、横にはみ出さない`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/dev/mock/f6/talk-list");
    const thread = page.locator(".k-talk-thread").first();
    await expect(thread).toBeVisible();
    const own = thread.locator("article.k-talk-post[data-own] .k-talk-body").first();
    const other = thread.locator("article.k-talk-post:not([data-own]) .k-talk-body").first();
    const o = await rect(other);
    const m = await rect(own);
    const face = (post: string) => rect(thread.locator(`${post} .k-talk-avatar`).first());
    await shot(page, `mock-talk-${width}`);
    expect(await bg(own)).not.toBe(await bg(other));
    expect(
      (await face("article.k-talk-post:not([data-own])")).right,
      "ほかの人：顔が左・吹き出しがその右",
    ).toBeLessThanOrEqual(o.x + 1);
    expect((await face("article.k-talk-post[data-own]")).x, "自分：顔が右・吹き出しがその左").toBeGreaterThanOrEqual(
      m.right - 1,
    );
    expect(await other.evaluate((e) => getComputedStyle(e).borderTopColor)).not.toBe(CLEAR);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
      0,
    );
  });
}
