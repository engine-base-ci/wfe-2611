// K-1720「やり取りをチャットの形に・書く欄を 1 つの箱に・窓のやり取りは上限の高さの中だけスクロール」の画面の試験（実 Chrome）。
//   頁（右のパネル）は thread-mock、窓（右・中央）は f7-list-mock の一覧から開き、やり取りの口だけを差し替える。固定の待ちは使わない。
//   SHOTS_DIR を渡した時だけ、その場所に画面の写真を置く（試験の合否には使わない）。
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { item, mockMine, ok } from "./f7-list-mock";
import { expectPeek, peek } from "./peek-kit";
import {
  SUZU_W,
  TAKA_W,
  box,
  change,
  meta,
  mockThread,
  openThread,
  overflowX,
  panel,
  post,
  type TimelineItem,
} from "./thread-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const SHOTS = process.env["SHOTS_DIR"];
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const NUMBER = "EG-101";
const MANY = (): TimelineItem[] =>
  Array.from({ length: 20 }, (_, i) =>
    post(SUZU_W, `2025-11-01 0${Math.floor(i / 10)}:${String(10 + i).slice(-2)}`, `書き込み ${i + 1} 番目`),
  );
const rect = (l: Locator) =>
  l.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, h: r.height };
  });
const scrollOf = (l: Locator) =>
  l.evaluate((e) => ({ top: e.scrollTop, over: e.scrollHeight - e.clientHeight, view: e.clientHeight }));

/** 窓を開き、やり取りの口には items を答える */
async function openWindow(page: Page, place: "side" | "center", items: TimelineItem[]) {
  await mockMine(page, { reply: (q) => (q.get("q") === NUMBER ? ok([item(1)], { next_cursor: null }) : undefined) });
  await page.route(/\/api\/v1\/tickets\/[^/?]+\/timeline(\?|$)/, (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: items, meta: meta({ post_count: items.length }) }),
    });
  });
  await page.goto(`/tickets?view=all&open=${NUMBER}${place === "center" ? "&peek=center" : ""}`);
  await expectPeek(page, place);
  await expect(peek(page).locator("article.k-talk-post")).toHaveCount(items.length);
}

test("K1720-UI-001 更新の記録の寄せ方：自分がした更新は右（顔が右端）・ほかの人の更新は左（顔が左端）。書き込みと同じ寄せ方", async ({
  page,
}) => {
  await mockThread(page, {
    items: [
      change(TAKA_W, "2025-10-30 17:44", [{ field: "stage", from: "未着手", to: "作業中" }]),
      change(SUZU_W, "2025-10-30 17:50", [{ field: "stage", from: "作業中", to: "未着手" }]),
      post(SUZU_W, "2025-11-01 10:20", "確かめました"),
      post(TAKA_W, "2025-11-01 10:30", "ありがとうございます"),
    ],
  });
  await openThread(page);
  const lines = panel(page).locator(".k-talk-line");
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(0)).toHaveAttribute("data-own", "true");
  await expect(lines.nth(1)).not.toHaveAttribute("data-own", /.*/);
  const parts = async (l: Locator) => ({
    face: await rect(l.locator(".k-talk-avatar")),
    text: await rect(l.locator(".k-talk-line-text")),
  });
  const mine = await parts(lines.nth(0));
  const other = await parts(lines.nth(1));
  expect(mine.face.x, "自分：顔が字の右").toBeGreaterThanOrEqual(mine.text.right);
  expect(other.face.right, "ほかの人：顔が字の左").toBeLessThanOrEqual(other.text.x);
  const own = await rect(panel(page).locator("article.k-talk-post[data-own] .k-talk-avatar"));
  expect(Math.abs(own.right - mine.face.right), "自分の書き込みと右端がそろう").toBeLessThanOrEqual(1);
  await shot(page, "page");
});

test("K1720-UI-002 書く欄：@ のボタンで打つ所に @ が入り、焦点が打つ所に移って呼べる人が出る。前の字とは空白で離れる", async ({
  page,
}) => {
  await mockThread(page);
  await openThread(page);
  const candidates = panel(page).getByRole("listbox", { name: "呼べる人（このチケットを見られる人だけ）" });
  const at = panel(page).getByRole("button", { name: "人を呼ぶ", exact: true });
  await at.click();
  await expect(box(page)).toHaveValue("@");
  await expect(box(page)).toBeFocused();
  await expect(candidates).toBeVisible();
  await box(page).fill("了解です");
  await expect(candidates).toHaveCount(0);
  await at.click();
  await expect(box(page)).toHaveValue("了解です @");
  await expect(candidates).toBeVisible();
});

test("K1720-UI-003 書く欄：何も書いていない間は送れない。Enter は改行（送らない）。字が増えると箱が伸び、上限の先は打つ所の中だけがスクロールする", async ({
  page,
}) => {
  const t = await mockThread(page);
  await openThread(page);
  const send = panel(page).getByRole("button", { name: "書き込む", exact: true });
  await expectDisabled(send);
  const one = (await rect(box(page))).h;
  await box(page).fill("1 行目");
  await expect(send).toBeEnabled();
  await box(page).press("End");
  await box(page).press("Enter");
  await expect(box(page)).toHaveValue("1 行目\n");
  expect(t.posts).toHaveLength(0);
  await box(page).fill("行\n行\n行\n行");
  const four = (await rect(box(page))).h;
  expect(four, "4 行で伸びる").toBeGreaterThan(one);
  await box(page).fill("行\n".repeat(40));
  const s = await scrollOf(box(page));
  expect(s.over, "上限の先は中でスクロール").toBeGreaterThan(0);
  expect((await rect(box(page))).h).toBeLessThanOrEqual(144 + 1);
  await expect(send).toBeInViewport();
});

test("K1720-UI-004 詳細の頁（幅 1440）：やり取りが長くても、スクロールするのは時系列だけ。書く欄はパネルの下に見えたまま動かない", async ({
  page,
}) => {
  await mockThread(page, { items: MANY() });
  await openThread(page);
  const thread = panel(page).locator(".k-talk-thread").first();
  const composer = panel(page).locator(".k-talk-composer");
  const before = await rect(composer);
  expect((await scrollOf(thread)).over).toBeGreaterThan(0);
  await thread.evaluate((e) => (e.scrollTop = e.scrollHeight));
  await expect(panel(page).getByText("書き込み 20 番目")).toBeInViewport();
  expect((await rect(composer)).y, "書く欄は動かない").toBe(before.y);
  await expect(panel(page).getByRole("button", { name: "書き込む", exact: true })).toBeInViewport();
});

for (const place of ["side", "center"] as const)
  for (const width of [1440, 375] as const)
    test(`K1720-UI-005 ${place === "side" ? "右の窓" : "中央の窓"}・幅 ${width}：やり取りの高さに上限があり、超えた分は時系列だけがスクロールして書く欄は枠の下に残る。新しい書き込みを見せて開く。枠と見出しの帯で始まりが分かる。横にはみ出さない`, async ({
      page,
    }) => {
      const height = width === 375 ? 812 : 900;
      await page.setViewportSize({ width, height });
      await openWindow(page, place, MANY());
      const root = peek(page);
      const talk = root.locator(".k-talk");
      const thread = root.locator(".k-talk-thread");
      const composer = root.locator(".k-talk-composer");
      expect((await rect(talk)).h, "上限は画面の高さの 7 割まで").toBeLessThanOrEqual(height * 0.7 + 1);
      await expect.poll(async () => (await scrollOf(thread)).over, "時系列がスクロールする").toBeGreaterThan(0);
      await expect
        .poll(async () => {
          const s = await scrollOf(thread);
          return s.over - s.top;
        }, "いちばん下（新しい書き込み）を見せて開く")
        .toBeLessThanOrEqual(1);
      const box0 = await rect(root.locator(".k-nactivity"));
      const c = await rect(composer);
      expect(c.bottom, "書く欄は枠の中のいちばん下").toBeLessThanOrEqual(box0.bottom);
      expect((await rect(thread)).bottom, "時系列は書く欄の上で終わる").toBeLessThanOrEqual(c.y + 1);
      const frame = root.locator(".k-nactivity");
      expect(await frame.evaluate((e) => getComputedStyle(e).borderTopWidth)).toBe("1px");
      await expect(frame.getByRole("heading", { name: "やり取り・更新の記録" })).toBeVisible();
      expect(await overflowX(page)).toBe(0);
      await frame.scrollIntoViewIfNeeded();
      await composer.scrollIntoViewIfNeeded();
      await shot(page, `${place}-${width}`);
    });

test("K1720-UI-006 窓のやり取りが短いとき：上限まで伸ばさず中身なりの高さで、スクロールしない", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWindow(page, "side", [post(SUZU_W, "2025-11-01 10:20", "確かめました")]);
  expect((await scrollOf(peek(page).locator(".k-talk-thread"))).over).toBeLessThanOrEqual(0);
  expect((await rect(peek(page).locator(".k-talk"))).h).toBeLessThan(900 * 0.7);
});
