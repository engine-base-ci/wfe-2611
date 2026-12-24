// v1.0.7 K-1582「ガントの道具：［開始・期限が無い N 件］を［期限なし N 件］にする・0 件ならボタンを出さない・中身の無い［表示設定］（準備中）を外す」の画面の試験
//   （実 Chrome・実装より先に積む）。正のモック：/dev/mock/f7/f7-gantt-nodate（小窓を開いた形）・/dev/mock/v104-pages/v104-pages-gantt（読み込み中）。
//   口は一覧の listTickets だけ（棒：fields=start_on／期限なし：due=none）。網の手前で差し替える（f7-list-mock.ts の mockMine・k1448-gantt-band.spec.ts と同じ形）。
//   時計は 2026-11-02 月曜 10:00 日本時間に止める。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Page } from "@playwright/test";
import { item, mockMine, ok, SALES } from "./f7-list-mock";
import { open } from "./list-mock";
import { mockPriorities } from "./priorities-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const PATH = `/tickets?view=gantt&scope=${SALES}`;
const tools = (p: Page) => p.getByRole("group", { name: "ガントの道具", exact: true });
const bar = (p: Page, number: string) => p.locator(".wx-bar").filter({ hasText: number });
/** 道具の中の期限なしのボタン（字の頭で探す。前の名前「開始・期限が無い」も別に数える） */
const noDate = (p: Page) => tools(p).getByRole("button", { name: /^期限なし/ });
const oldName = (p: Page) => tools(p).getByRole("button", { name: /開始・期限が無い/ });
const settings = (p: Page) => tools(p).getByRole("button", { name: /表示設定/ });
const tray = (p: Page) => p.getByRole("dialog", { name: "期限なし", exact: true });
const t = (i: number, due: string | null, start: string | null = null) =>
  item(i, { number: `EG-${i}`, title: `チケット ${i}`, due_on: due, start_on: start });

interface G {
  none: URLSearchParams[];
  noneRows: Record<string, unknown>[];
  /** 書いた後の 1 行の読み直し（ids・K-1592）に返す行：日を入れた後の行（本物の口は書いた後の行を返す） */
  dated: Record<string, unknown>[];
  more: boolean;
  /** 棒の答えを止める（読み込み中を見る） */
  hold: Promise<void> | null;
}
async function setup(page: Page, o: Partial<Pick<G, "noneRows" | "more" | "hold">> = {}) {
  const g: G = {
    none: [],
    noneRows: o.noneRows ?? [t(150, null)],
    dated: [],
    more: o.more ?? false,
    hold: o.hold ?? null,
  };
  await mockMine(page, {
    reply: async (q) => {
      if (q.get("due") === "none") {
        g.none.push(q);
        return ok(g.noneRows, { next_cursor: g.more ? "c-next" : null });
      }
      const ids = q.get("ids");
      if (ids !== null) {
        const want = new Set(ids.split(","));
        return ok(
          g.dated.filter((r) => want.has(String(r["id"]))),
          { next_cursor: null },
        );
      }
      if (g.hold) await g.hold;
      return ok([t(126, "2026-11-05", "2026-11-02"), t(127, "2026-11-10")], { next_cursor: null });
    },
  });
  await mockPriorities(page);
  await page.clock.setFixedTime(new Date(NOW));
  return g;
}
async function openGantt(page: Page, g: G) {
  await open(page, PATH, 1440);
  await expect(bar(page, "EG-126")).toBeVisible();
  await expect.poll(() => g.none.length).toBeGreaterThan(0);
}

test("K1582-UI-001 期限なしが 1 件：道具のボタンの字は「期限なし 1 件」（前の名前「開始・期限が無い」は無い）。押すと小窓（名前「期限なし」・題「期限なし 1 件」・行 EG-150）", async ({
  page,
}) => {
  const g = await setup(page);
  await openGantt(page, g);
  await expect(noDate(page)).toHaveText("期限なし 1 件");
  await expect(oldName(page)).toHaveCount(0);
  await noDate(page).click();
  await expect(noDate(page)).toHaveAttribute("aria-expanded", "true");
  await expect(tray(page)).toBeVisible();
  await expect(tray(page).getByRole("heading", { level: 2 })).toHaveText("期限なし 1 件");
  await expect(tray(page)).toContainText("EG-150");
  await expect(page.getByText(/開始・期限が無い/)).toHaveCount(0);
});

test("K1582-UI-002 読んだ分のほかにまだある（next_cursor あり）：ボタンは「期限なし 2 件以上」・小窓の題も「期限なし 2 件以上」", async ({
  page,
}) => {
  const g = await setup(page, { noneRows: [t(150, null), t(151, null)], more: true });
  await openGantt(page, g);
  await expect(noDate(page)).toHaveText("期限なし 2 件以上");
  await noDate(page).click();
  await expect(tray(page).getByRole("heading", { level: 2 })).toHaveText("期限なし 2 件以上");
});

test("K1582-UI-003 期限なしが 0 件：期限なしの口は読む（due=none 1 回以上）が、道具にボタンは無い（前の名前のボタンも無い）・小窓も無い。棒は出る", async ({
  page,
}) => {
  const g = await setup(page, { noneRows: [] });
  await openGantt(page, g);
  await expect(bar(page, "EG-127")).toBeVisible();
  await expect(tools(page).getByRole("button", { name: "今日", exact: true })).toBeEnabled();
  await expect(noDate(page)).toHaveCount(0);
  await expect(oldName(page)).toHaveCount(0);
  await expect(tray(page)).toHaveCount(0);
});

test("K1582-UI-004 道具に［表示設定］は無い（準備中の押せない形も出さない）：読み込み中も答えの後も 0", async ({
  page,
}) => {
  let release = () => {};
  const hold = new Promise<void>((res) => (release = res));
  const g = await setup(page, { hold });
  await open(page, PATH, 1440);
  await expect(tools(page)).toBeVisible();
  await expect(settings(page)).toHaveCount(0);
  await expect(tools(page).locator('[title*="表示設定"]')).toHaveCount(0);
  release();
  await expect(bar(page, "EG-126")).toBeVisible();
  await expect.poll(() => g.none.length).toBeGreaterThan(0);
  await expect(noDate(page)).toHaveText("期限なし 1 件");
  await expect(settings(page)).toHaveCount(0);
});

test("K1582-UI-005 棒の口を待つ間：期限なしのボタンは数なしの「期限なし」で押せない形（ネイティブの disabled）。答えで「期限なし 1 件」の押せる形", async ({
  page,
}) => {
  let release = () => {};
  const hold = new Promise<void>((res) => (release = res));
  await setup(page, { hold });
  await open(page, PATH, 1440);
  await expect(tools(page)).toBeVisible();
  await expect(noDate(page)).toHaveText("期限なし");
  await expect(noDate(page)).toHaveJSProperty("disabled", true);
  release();
  await expect(noDate(page)).toHaveText("期限なし 1 件");
  await expect(noDate(page)).toHaveJSProperty("disabled", false);
});

test("K1582-UI-006 最後の 1 件に日を入れる（PATCH 成功）：期限なしが 0 件になり、ボタンと小窓が消える", async ({
  page,
}) => {
  const g = await setup(page);
  await page.route(/\/api\/v1\/tickets\/[^/]+$/, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    // 書けた行：1 行の読み直し（ids）はこの行を返す（本物の口と同じ・K-1592）
    g.dated = [t(150, "2026-11-12")];
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { changed: true } }),
    });
  });
  await openGantt(page, g);
  await noDate(page).click();
  await page.getByRole("button", { name: "EG-150 に日を入れる", exact: true }).click();
  const d = page.getByRole("dialog", { name: "期限を決めますか", exact: true });
  await d.getByRole("textbox", { name: "期限", exact: true }).fill("2026-11-12");
  await d.getByRole("textbox", { name: "理由", exact: true }).fill("来期の提案日を決めた");
  await d.getByRole("button", { name: "11/12 にする", exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(bar(page, "EG-150")).toBeVisible();
  await expect(noDate(page)).toHaveCount(0);
  await expect(tray(page)).toHaveCount(0);
});

test("K1582-MK-001 モック /dev/mock/f7/f7-gantt-nodate：ボタン「期限なし 4 件」・小窓（名前「期限なし」・題「期限なし 4 件」）・［表示設定］は無い・前の名前は頁に無い", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dev/mock/f7/f7-gantt-nodate");
  await expect(noDate(page)).toHaveText("期限なし 4 件");
  await expect(tray(page).getByRole("heading", { level: 2 })).toHaveText("期限なし 4 件");
  await expect(settings(page)).toHaveCount(0);
  await expect(page.getByText(/開始・期限が無い/)).toHaveCount(0);
});

test("K1582-MK-002 モック /dev/mock/v104-pages/v104-pages-gantt（読み込み中）：ボタンは「期限なし」で押せない形・［表示設定］は無い", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dev/mock/v104-pages/v104-pages-gantt");
  await expect(noDate(page)).toHaveText("期限なし");
  await expect(noDate(page)).toHaveJSProperty("disabled", true);
  await expect(settings(page)).toHaveCount(0);
});
