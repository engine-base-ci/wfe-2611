// K-1880「題名・タブ・検索の段・右のパネルを固定し、中身だけをスクロールする」の画面の試験（実 Chrome・口は網の手前で差し替える）。
//   どの画面も同じ見方：流れる箱を一番下まで送り、(1) 頁全体は流れない (2) 残す物は同じ位置に見えている (3) 中身は実際に動いた、の 3 つを見る。
//   固定の待ちは使わない。検索の段は「はじめて開いた人」（覚えが無い）で開く
import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { welcomeSeenState } from "../_lib/welcome-seen";
import { P as TP, TID, doc as ticketDoc, mockDetail } from "./detail-body-mock";
import { P_INVOICE, P as KP, doc as pageDoc, mockKnowledge, pageInvoice } from "./knowledge-mock";
import { items, mockList, ok, open, rowsOf } from "./list-mock";
import { openRoom } from "./room-mock";
import { C1, at, composer, convList, mockTalk, msgOf, thread, view } from "./talk-mock";

// 「はじめて開いた人」：ようこその印だけを置き、検索の段の覚えは置かない
test.use({ storageState: { cookies: welcomeSeenState(process.env["BASE_URL"]).cookies, origins: [] } });

const LONG = 60;
const PAGE_TITLE = "請求書の送り方";
const topOf = async (l: Locator): Promise<number> => (await l.first().boundingBox())!.y;
const docTop = (page: Page) => page.evaluate(() => document.documentElement.scrollTop);
const band = (page: Page) => page.getByRole("region", { name: "検索条件", exact: true });
const toEnd = (box: Locator) => box.evaluate((e) => e.scrollTo(0, e.scrollHeight));

/** box を一番下まで送っても、keep は動かず見えたまま。頁全体は流れない */
async function expectKept(page: Page, box: Locator, keep: Record<string, Locator>): Promise<void> {
  const before = new Map<string, number>();
  for (const [name, l] of Object.entries(keep)) {
    await expect(l.first(), name).toBeVisible();
    before.set(name, await topOf(l));
  }
  await expect
    .poll(async () => {
      await toEnd(box);
      return box.evaluate((e) => e.scrollTop);
    }, "中身が流れる")
    .toBeGreaterThan(0);
  expect(await docTop(page), "頁全体は流れない").toBe(0);
  for (const [name, l] of Object.entries(keep)) {
    await expect(l.first(), name).toBeInViewport();
    expect(Math.abs((await topOf(l)) - before.get(name)!), `${name} は動かない`).toBeLessThanOrEqual(1);
  }
}

for (const width of [768, 1024, 1440]) {
  test(`K1880-UI-001 幅 ${width} チケットの一覧：題名・タブ・検索条件・表の見出しは動かず、行だけが流れる`, async ({
    page,
  }) => {
    await page.addInitScript(() => window.localStorage.setItem("kaname.ticket-list.group", "none"));
    await mockList(page, { list: () => ok(items(50), { next_cursor: null }) });
    await open(page, "/tickets?view=all", width);
    await expect(rowsOf(page)).toHaveCount(50);
    const box = page.locator("main.k-main .k-list-scroll");
    await expectKept(page, box, {
      題名: page.locator("header.k-page-head h1"),
      タブ: page.getByRole("navigation", { name: "チケットの見え方" }),
      検索条件: band(page),
      表の見出し: page.getByRole("table", { name: "チケットの一覧" }).locator("thead th").first(),
    });
  });
}

test("K1880-UI-002 チケットの詳細：番号と題名と右のパネルは動かず、送ると「状態・担当者・期限」の 1 行が出る。先頭へ戻ると消える", async ({
  page,
}) => {
  const long = ticketDoc(...Array.from({ length: LONG }, (_, i) => TP(`本文 ${i + 1} 行目`)));
  await mockDetail(page, { body: { doc: long, text: "本文", version: 3 } });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/tickets/${TID}`);
  const title = page.locator("h1#ticket-title");
  await expect(title).toBeVisible();
  const facts = page.locator(".k-ndetail-facts");
  await expect(facts).toHaveCount(0);
  const box = page.locator(".k-nsplit-main");
  await toEnd(box);
  await expect(facts).toBeVisible();
  for (const t of ["状態", "担当者", "期限"]) await expect(facts).toContainText(t);
  await expectKept(page, box, {
    題名: title,
    右のパネル: page.getByRole("complementary", { name: "チケットのパネル" }),
    "1 行": facts,
  });
  await box.evaluate((e) => e.scrollTo(0, 0));
  await expect(facts).toHaveCount(0);
});

test("K1880-UI-003 ナレッジ：左の木・ページの題名と操作は動かず、本文だけが流れる", async ({ page }) => {
  const owner = await signupViaApi("株式会社ENGINE BASE");
  const long = pageDoc(...Array.from({ length: LONG }, (_, i) => KP(`本文 ${i + 1} 行目`)));
  await mockKnowledge(page, { pages: [pageInvoice({ body: { doc: long, text: "本文" } })] });
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, owner.token);
  await page.goto(`/knowledge/${P_INVOICE}`);
  const title = page.getByRole("heading", { name: PAGE_TITLE, level: 1, exact: true });
  await expect(title).toBeVisible();
  // 題名の段は、送り始めにカードの上の余白の分だけ動いてから止まる。止まった所から先で動かないことを見る
  const main = page.locator("main.k-main");
  await main.evaluate((e) => e.scrollTo(0, 200));
  await expectKept(page, main, { 題名: title, 左の木: page.locator('aside[aria-label="ナレッジの木"]') });
});

test("K1880-UI-004 AI の「話す」：頭のタブ・会話の一覧・書く欄は動かず、会話だけが流れる。開いた時は新しい行が見える", async ({
  page,
}) => {
  const t = await mockTalk(page);
  const long = Array.from({ length: LONG }, (_, i) =>
    msgOf({ who: i % 2 ? "ai" : "me", at: at(0, "09:41"), text: `言葉 ${i + 1}` }),
  );
  t.on.view = () => ({ status: 200, body: { data: view({ messages: long }) } });
  await openRoom(page, `/ai/talk?c=${C1}`);
  await expect(thread(page).locator(".k-room-bubble")).toHaveCount(LONG);
  await expect(thread(page).locator(".k-room-bubble").last()).toBeInViewport();
  await expectKept(page, page.locator(".k-room-flow"), {
    タブ: page.locator(".k-room-tabs"),
    会話の一覧: convList(page),
    書く欄: composer(page),
  });
});

test("K1880-UI-020 検索の段：はじめは閉じた 1 行（言葉の欄が左の先頭・右に「条件」）。開くと欄が出て焦点は「条件」（畳む）に残り、読み直しても開いたまま。畳むと次も閉じた形", async ({
  page,
}) => {
  await mockList(page);
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  const word = band(page).getByRole("searchbox", { name: "題名か番号で絞る" });
  const openBtn = band(page).getByRole("button", { name: "検索条件を開く" });
  await expect(word).toBeVisible();
  await expect(openBtn).toContainText("条件");
  // K-1902：言葉の欄は帯の左の先頭（「条件」より左・帯の左の端から 24px 以内）
  const b0 = (await band(page).boundingBox())!;
  const w0 = (await band(page).locator(".k-filter-q").boundingBox())!;
  const o0 = (await openBtn.boundingBox())!;
  expect(w0.x - b0.x).toBeLessThanOrEqual(24);
  expect(w0.x + w0.width).toBeLessThanOrEqual(o0.x);
  await expect(band(page).getByRole("group", { name: "状態", exact: true })).toHaveCount(0);
  await openBtn.click();
  await expect(band(page).getByRole("group", { name: "状態", exact: true })).toBeVisible();
  await expect(band(page).getByRole("button", { name: "検索条件を畳む" })).toBeFocused();
  // 開いた形でも、言葉の欄は帯の最初の行の左の先頭（状態の札より上・選ぶ欄の並びの中には無い）
  const b1 = (await band(page).boundingBox())!;
  const w1 = (await band(page).locator(".k-filter-q").boundingBox())!;
  const st = (await band(page).getByRole("group", { name: "状態", exact: true }).boundingBox())!;
  expect(w1.x - b1.x).toBeLessThanOrEqual(24);
  expect(w1.y + w1.height).toBeLessThanOrEqual(st.y);
  await expect(band(page).locator(".k-filter-fields .k-filter-q")).toHaveCount(0);
  await expect(word).toHaveCount(1);
  await page.reload();
  await expect(band(page).getByRole("group", { name: "状態", exact: true })).toBeVisible();
  await band(page).getByRole("button", { name: "検索条件を畳む" }).click();
  await expect(band(page).getByRole("button", { name: "検索条件を開く" })).toBeFocused();
  await page.reload();
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(band(page).getByRole("button", { name: "検索条件を開く" })).toBeVisible();
});

test("K1880-UI-021 閉じた検索の段：効いている条件は札で見え、札を押すとその条件だけが外れる", async ({ page }) => {
  await mockList(page);
  await open(page, "/tickets?view=all&parent=none&delegated=true");
  const chips = band(page).getByRole("group", { name: "効いている条件" });
  await expect(chips.getByRole("button")).toHaveCount(2);
  await chips.getByRole("button", { name: "親子：親だけ を外す" }).click();
  await expect(chips.getByRole("button")).toHaveCount(1);
  await expect(chips.getByRole("button", { name: "AI に任せている を外す" })).toBeVisible();
  const q = new URL(page.url()).searchParams;
  expect(q.get("parent")).toBeNull();
  expect(q.get("delegated")).toBe("true");
});
