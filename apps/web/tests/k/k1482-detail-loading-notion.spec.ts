// K-1482「詳細の読み込み中の棒（K-1403 の DetailSkeleton）を Notion の作法の並び（上の行・題名・属性の並び・本文、広い画面は右のパネル）にそろえ、
//   読み終えたときに並びが跳ねないようにする」の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   的：本物の詳細の頁 /tickets/<id>（口は detail-body-mock.ts・詳細の口だけここで答えを止める）と、下絵の置き場の状態 v104-notion-loading。
//   跳ねないは数で見る：棒の箱（題名・属性の並び・チケット 1 枚・右のパネル）の位置と、読み終えた後の同じ物の位置の差が 2px 以内。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { TID, mockDetail } from "./detail-body-mock";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../..");
const CT = join(WEB, "features/F4/create-ticket");
const TITLE = "セイコー商事の 11 月分の請求書を送る";
/** 跳ねたと数えない差（小数の丸め） */
const NEAR = 2;

const busy = (page: Page): Locator => page.locator('.k-detail[aria-busy="true"]').filter({ visible: true });
const box = (l: Locator) =>
  l.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, bottom: r.bottom, right: r.right };
  });

/** 詳細の口（/api/v1/tickets/<id>）だけ答えを止める。release で放す。asked は頁が口を呼んだ印 */
async function stopDetail(page: Page): Promise<{ release: () => void; asked: Promise<unknown> }> {
  let open!: () => void;
  const url = new RegExp(`/api/v1/tickets/${TID}$`);
  const asked = page.waitForRequest(url);
  const held = new Promise<void>((resolve) => {
    open = resolve;
  });
  await page.route(url, (route) => held.then(() => route.fallback()));
  return { release: open, asked };
}
async function openDetail(page: Page, width: number): Promise<() => void> {
  await mockDetail(page);
  const { release, asked } = await stopDetail(page);
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  expect((await page.goto(`/tickets/${TID}`))?.status()).toBe(200);
  // 頁を待つ棒（loading.tsx）から頁の中の棒へ入れ替わり終わってから測る（入れ替わりの途中は、隠れた棒と 2 つ在る）
  await asked;
  await expect(page.locator('.k-detail[aria-busy="true"]')).toHaveCount(1);
  await expect(busy(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return release;
}

// ---- ファイル（ブラウザ不要） ----

test("K1482-MK-001 DetailSkeleton は Notion の作法の部品 NotionDetailSkeleton（features/F4/doc/notion/notion-skeleton.tsx）を返し、詳細の並べ方の CSS（./ticket-detail.css）を読む。前のカードの棒の CSS（detail-skeleton.css・.k-skel-card）は無い", () => {
  const src = readFileSync(join(CT, "detail-skeleton.tsx"), "utf8");
  expect(src).toMatch(/import \{ NotionDetailSkeleton \} from "@\/features\/F4\/doc\/notion\/notion-skeleton";/);
  expect(src).toMatch(/export function DetailSkeleton\(\)[\s\S]*<NotionDetailSkeleton \/>/);
  expect(src).toMatch(/^import "\.\/ticket-detail\.css";$/m);
  expect(src).not.toContain("detail-skeleton.css");
  expect(existsSync(join(CT, "detail-skeleton.css")), "detail-skeleton.css が残っている").toBe(false);
  const notionCss = readFileSync(join(WEB, "features/F4/doc/notion/notion.css"), "utf8");
  expect(notionCss).not.toContain(".k-skel-card");
});

// ---- 読み込み中の並び ----

test("K1482-UI-001 幅 1440 で詳細の口を待つ間：左の列にチケット 1 枚（上の行・題名の棒・属性の行 9・本文の棒 2）、右に右のパネルの棒（左の列の右）。読み上げ「読み込んでいます…」1 回", async ({
  page,
}) => {
  await openDetail(page, 1440);
  const t = busy(page).locator(".k-nsplit-main > article.k-nticket.k-skel-ticket");
  await expect(t).toHaveCount(1);
  await expect(t.locator(":scope > .k-ntop")).toHaveCount(1);
  await expect(t.locator(":scope > .k-ntitle.k-skel-title")).toHaveCount(1);
  await expect(t.locator(":scope > .k-props > .k-prop-row")).toHaveCount(9);
  await expect(t.locator(":scope > .k-skel-block")).toHaveCount(2);
  const main = await box(busy(page).locator(".k-nsplit-main"));
  const panel = await box(busy(page).locator("aside.k-detail-panel.k-skel-panel"));
  expect(panel.x).toBeGreaterThanOrEqual(main.right - NEAR);
  await expect(busy(page).getByRole("status")).toHaveText("読み込んでいます…");
});

// 幅 1024 は位置を比べない（2026-12-05 代表の答え answer=a7f46c90c8d9・D-128.218）：1024 は左の列が狭く、読み終えた上の行の操作が
//   2 行に折り返し、長い題名も 2 行になる。棒は題名の長さを前もって知れないので 2px 以内にはできない。作りは変えない。
//   ほかの幅（1440 はここ・1023／375 は UI-003・375／768／1440 は UI-004）は今のまま厳しく比べる
for (const width of [1440] as const)
  test(`K1482-UI-002 幅 ${width}：読み終えたとき跳ねない。チケット 1 枚の左端と幅・題名の上端・属性の並びの上端・右のパネルの左端が、棒の時と読み終えた後で 2px 以内`, async ({
    page,
  }) => {
    const release = await openDetail(page, width);
    const s = {
      ticket: await box(busy(page).locator("article.k-nticket")),
      title: await box(busy(page).locator(".k-skel-title")),
      props: await box(busy(page).locator(".k-props")),
      panel: await box(busy(page).locator("aside.k-detail-panel")),
    };
    release();
    const h1 = page.getByRole("heading", { level: 1, name: TITLE });
    await expect(h1).toBeVisible();
    await expect(busy(page)).toHaveCount(0);
    const r = {
      ticket: await box(page.locator(".k-detail article.k-nticket")),
      title: await box(h1),
      props: await box(page.getByRole("region", { name: "属性" })),
      panel: await box(page.getByRole("complementary", { name: "チケットのパネル" })),
    };
    const jumps = [
      ["チケットの左端", s.ticket.x, r.ticket.x],
      ["チケットの幅", s.ticket.w, r.ticket.w],
      ["題名の上端", s.title.y, r.title.y],
      ["属性の上端", s.props.y, r.props.y],
      ["パネルの左端", s.panel.x, r.panel.x],
    ]
      .filter(([, a, b]) => Math.abs((a as number) - (b as number)) > NEAR)
      .map(([n, a, b]) => `${n}：棒 ${a} → 読み終え ${b}`);
    expect(jumps, jumps.join("\n")).toEqual([]);
  });

test("K1482-UI-003 幅 1023 と 375：1 列でパネルの棒は本文の下・横溢れ 0。読み終えてもチケット 1 枚の左端と幅は 2px 以内", async ({
  page,
}) => {
  for (const width of [1023, 375] as const) {
    const release = await openDetail(page, width);
    const main = await box(busy(page).locator(".k-nsplit-main"));
    const panel = await box(busy(page).locator("aside.k-detail-panel"));
    expect(panel.y, `幅 ${width}`).toBeGreaterThanOrEqual(main.bottom - NEAR);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      `幅 ${width} の横溢れ`,
    ).toBe(0);
    const before = await box(busy(page).locator("article.k-nticket"));
    release();
    await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
    const after = await box(page.locator(".k-detail article.k-nticket"));
    expect(Math.abs(before.x - after.x), `幅 ${width} の左端`).toBeLessThanOrEqual(NEAR);
    expect(Math.abs(before.w - after.w), `幅 ${width} の幅`).toBeLessThanOrEqual(NEAR);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

test("K1482-UI-004 下絵の置き場 v104-notion-loading：幅 375・768・1440 で 200・横溢れ 0・口は 0 回で、本番と同じ棒（チケット 1 枚・属性の行 9・右のパネルの棒）が出る", async ({
  page,
}) => {
  const calls: string[] = [];
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => {
    calls.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 599, body: "" });
  });
  for (const width of [375, 768, 1440] as const) {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    expect((await page.goto("/dev/mock/v104-notion/v104-notion-loading"))?.status()).toBe(200);
    await expect(busy(page).locator("article.k-nticket.k-skel-ticket")).toBeVisible();
    await expect(busy(page).locator(".k-props > .k-prop-row")).toHaveCount(9);
    await expect(busy(page).locator("aside.k-detail-panel.k-skel-panel")).toHaveCount(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      `幅 ${width}`,
    ).toBe(0);
  }
  expect(calls).toEqual([]);
});
