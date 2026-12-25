// チケットを押して開く 3 段の窓（features/F4/ticket-peek・v1.0.4 の R6・R11）の試験の道具（K-1410 が置く・K-1411〜K-1415 が使う）。
//   窓は Base UI の Dialog（role="dialog"・class k-peek・data-place="side"｜"center"）。頭は「中央で開く」（side）・「このチケットに移動する」（center）・
//   「ほかの操作」（side・詳細の頁と同じ「…」・つなぐのは K-1415。つなぐ前と読み込み中は押せない形）・「閉じる」。中（.k-peek-body）だけがスクロールする。
//   待つのは窓が出た・消えた・字が出たの形だけ（固定の待ちは使わない）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Locator, type Page } from "@playwright/test";

/** 開いている窓（1 つだけのはず） */
export const peek = (page: Page): Locator => page.locator('[role="dialog"].k-peek');
/** 窓の置き場（side｜center） */
export const placeOf = (page: Page): Promise<string | null> => peek(page).getAttribute("data-place");
export const head = (page: Page): Locator => peek(page).locator(".k-peek-head");
export const expandBtn = (page: Page): Locator => head(page).getByRole("button", { name: "中央で開く", exact: true });
export const moveLink = (page: Page): Locator =>
  head(page).getByRole("link", { name: "このチケットに移動する", exact: true });
export const closeBtn = (page: Page): Locator => head(page).getByRole("button", { name: "閉じる", exact: true });
export const moreBtn = (page: Page): Locator => head(page).getByRole("button", { name: "ほかの操作", exact: true });
export const body = (page: Page): Locator => peek(page).locator(".k-peek-body");

/** 窓の箱（画面の座標） */
export const rectOf = (l: Locator) =>
  l.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
  });

/** 窓が開いて、置き場が place になるまで待つ */
export async function expectPeek(page: Page, place: "side" | "center"): Promise<void> {
  await expect(peek(page)).toBeVisible();
  await expect(peek(page)).toHaveAttribute("data-place", place);
}

/** 窓が閉じた（窓も被せも無い） */
export async function expectClosed(page: Page): Promise<void> {
  await expect(peek(page)).toHaveCount(0);
  await expect(page.locator(".k-peek-backdrop")).toHaveCount(0);
}

/** 窓の中を下へ回して、中だけが動き、背の頁（頁全体と本文の箱・K-1730）は動かないかを数で返す */
export async function scrollInside(
  page: Page,
): Promise<{ inner: number; doc: number; headY0: number; headY1: number }> {
  const headY0 = (await rectOf(head(page))).y;
  const b = await rectOf(body(page));
  await page.mouse.move(b.x + b.w / 2, b.y + Math.min(b.h / 2, 200));
  await page.mouse.wheel(0, 600);
  await expect.poll(() => body(page).evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  const inner = await body(page).evaluate((e) => e.scrollTop);
  const doc = await page.evaluate(() =>
    Math.max(
      document.documentElement.scrollTop,
      ...[...document.querySelectorAll("main.k-main")].map((e) => e.scrollTop),
    ),
  );
  const headY1 = (await rectOf(head(page))).y;
  return { inner, doc, headY0, headY1 };
}

/** 横にはみ出した長さ（0 ならはみ出していない） */
export const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** URL の問い合わせ（読む物だけ） */
export const queryOf = (page: Page): URLSearchParams => new URL(page.url()).searchParams;
