// K-1679「カレンダーの月を、日ごとの先の 2 件と正しい『ほか N 件』だけで先に出す」の画面の試験（実 Chrome・口は網の手前で差し替え）。
//   行 ID（K1679-UI-…）は 11_tickets/K-1679.md の表の行と 1 対 1。土台は f7-list-mock.ts の mockMine（days_from の答えは list-mock.ts の byDays が本物の形に直す）。
//   口の答えは 1 つの行の並び（s.rows）から作る：月＝days_from・日の小窓＝due_from と due_to が同じ・期限なし＝due=none。50 件ずつは cursor（次の番目）で切る。
//   時計は 2026-11-02 月曜 10:00 日本時間に止める。固定の待ちは使わない
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { gate, item, ok, open, overflowX } from "./list-mock";
import { SALES, mockMine, queryOf, type Reply } from "./f7-list-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const PATH = `/tickets?view=calendar&scope=${SALES}`;
const LOAD_FAILED = "読み込めませんでした。";
type Row = Omit<ReturnType<typeof item>, "due_on"> & { due_on: string | null };
const t = (i: number, due: string | null): Row => item(i, { number: `EG-${i}`, title: `チケット ${i}`, due_on: due });
const many = (n: number, from: number, due: string | null) => Array.from({ length: n }, (_, k) => t(from + k, due));

type Kind = "month" | "day" | "none";
interface Server {
  rows: Row[];
  calls: { kind: Kind; q: Record<string, string> }[];
  /** 次の読みの答えを替える（返さなければいつもの答え。止める時は待ってから返す） */
  before: (kind: Kind, q: Record<string, string>) => Reply | undefined | Promise<Reply | undefined>;
}
const kindOf = (q: Record<string, string>): Kind => (q["due"] === "none" ? "none" : q["days_from"] ? "month" : "day");
const of = (s: Server, kind: Kind) => s.calls.filter((c) => c.kind === kind).map((c) => c.q);
const failed: Reply = { status: 500, body: { error: "error", code: "INTERNAL" } };

async function setup(page: Page, rows: Row[]): Promise<Server> {
  const s: Server = { rows, calls: [], before: () => undefined };
  await mockMine(page, {
    reply: async (sp) => {
      const q = queryOf(sp);
      const kind = kindOf(q);
      s.calls.push({ kind, q });
      const own = await s.before(kind, q);
      if (own) return own;
      const hit = s.rows.filter((r) =>
        kind === "none"
          ? r.due_on === null
          : r.due_on !== null && r.due_on >= (q["due_from"] ?? "") && r.due_on <= (q["due_to"] ?? "9"),
      );
      if (kind === "month") return ok(hit, { next_cursor: null });
      const from = Number(q["cursor"] ?? "0");
      return ok(hit.slice(from, from + 50), { next_cursor: from + 50 < hit.length ? String(from + 50) : null });
    },
  });
  await page.route(/\/api\/v1\/tickets\/[^/?]+$/, async (route: Route) => {
    const req = route.request();
    if (req.method() !== "PATCH") return route.fallback();
    const id = new URL(req.url()).pathname.split("/").pop();
    const due = (req.postDataJSON() as { due_on: string }).due_on;
    s.rows = s.rows.map((r) => (r.id === id ? { ...r, due_on: due } : r));
    return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":{"changed":true}}' });
  });
  await page.clock.setFixedTime(new Date(NOW));
  return s;
}
const grid = (p: Page) => p.getByRole("table", { name: "2026年 11月", exact: true, includeHidden: true });
async function openCal(page: Page, width = 1440) {
  await open(page, PATH, width);
  await expect(grid(page)).toBeVisible();
}
const dateBtn = (p: Page, label: string) =>
  p.getByRole("button", { name: `${label}を開く`, exact: true, includeHidden: true });
const cellOf = (p: Page, label: string): Locator => dateBtn(p, label).locator("xpath=ancestor::td");
const moreOf = (p: Page, label: string, n: number) =>
  cellOf(p, label).getByRole("button", { name: new RegExp(`ほか ${n} 件`), includeHidden: true });
const dlg = (p: Page, title: string) => p.getByRole("dialog", { name: title, exact: true });
const rowsIn = (d: Locator) => d.locator("li").filter({ has: d.page().locator("a") });
const tray = (p: Page) =>
  p.getByRole("complementary", { name: "期限が決まっていないもの", exact: true, includeHidden: true });
const trayRows = (p: Page) => tray(p).locator("li");
const button = (l: Locator, name: string) => l.getByRole("button", { name, exact: true });

/** 小窓の中で EG-<n> を to へ動かす */
async function moveIn(d: Locator, n: number, to: string) {
  await button(d, `EG-${n} の日を動かす`).click();
  await d.getByLabel("動かす先", { exact: true }).fill(to);
  await send(d);
}
async function send(d: Locator) {
  await d.getByRole("textbox", { name: "理由", exact: true }).fill("先方の都合");
  await button(d, "動かす").click();
}

test("K1679-UI-001 開く：月の口は 1 回（days_from＝格子の最初の日・limit と cursor なし）で、1 日 130 件の日も「ほか 128 件」が正しく出る。日の小窓の読みは、開くまで 0 回", async ({
  page,
}) => {
  const s = await setup(page, [...many(130, 300, "2026-11-12"), t(101, "2026-11-05")]);
  await openCal(page);
  await expect(moreOf(page, "11月12日（木）", 128)).toBeVisible();
  await expect(cellOf(page, "11月12日（木）").getByRole("link")).toHaveCount(2);
  await expect(cellOf(page, "11月5日（木）").getByRole("button", { name: /ほか/ })).toHaveCount(0);
  await expect.poll(() => of(s, "month")).toHaveLength(1);
  await expect
    .poll(() => of(s, "month")[0])
    .toEqual({
      view: "all",
      scope_id: SALES,
      due_from: "2026-11-01",
      due_to: "2026-12-05",
      sort: "due_on",
      days_from: "2026-11-01",
    });
  expect(of(s, "day")).toHaveLength(0);
});

test("K1679-UI-002 日の小窓：「ほか 58 件」で開くと、その日だけを 50 件読み、「もっと見る」で残りの 10 件が足されて「もっと見る」が消える。読む間は共通の読み込み中の形", async ({
  page,
}) => {
  const s = await setup(page, [...many(60, 300, "2026-11-12"), t(101, "2026-11-05")]);
  await openCal(page);
  const g = gate();
  s.before = async (kind) => {
    if (kind === "day") await g.wait;
    return undefined;
  };
  await moreOf(page, "11月12日（木）", 58).click();
  const d = dlg(page, "11/12（木）");
  await expect(d.locator('.k-page-loading-body[aria-busy="true"]')).toHaveCount(1);
  await expect(rowsIn(d)).toHaveCount(0);
  g.open();
  await expect(rowsIn(d)).toHaveCount(50);
  await expect(d.locator(".k-page-loading-body")).toHaveCount(0);
  await button(d, "もっと見る").click();
  await expect(rowsIn(d)).toHaveCount(60);
  await expect(button(d, "もっと見る")).toHaveCount(0);
  await expect.poll(() => of(s, "day").length).toBe(2);
  await expect
    .poll(() => of(s, "day")[0])
    .toMatchObject({ due_from: "2026-11-12", due_to: "2026-11-12", sort: "due_on", limit: "50" });
  await expect.poll(() => of(s, "day")[1]).toMatchObject({ cursor: "50" });
  await expect.poll(() => of(s, "month").length).toBe(1);
});

test("K1679-UI-003 日の小窓が読めない：1 回目が 500 なら小窓の中に共通の失敗の形と「もう一度」（格子はそのまま）、押すと出る。続きが 500 なら読んだ 50 件を残して文と「もう一度」、押すと続きだけを読む", async ({
  page,
}) => {
  const s = await setup(page, many(60, 300, "2026-11-12"));
  await openCal(page);
  s.before = (kind) => (kind === "day" ? failed : undefined);
  await dateBtn(page, "11月12日（木）").click();
  const d = dlg(page, "11/12（木）");
  await expect(d.locator('[data-state="error"]')).toContainText(LOAD_FAILED);
  await expect(moreOf(page, "11月12日（木）", 58)).toHaveCount(1);
  s.before = () => undefined;
  await button(d, "もう一度").click();
  await expect(rowsIn(d)).toHaveCount(50);
  s.before = (kind) => (kind === "day" ? failed : undefined);
  await button(d, "もっと見る").click();
  await expect(d.getByRole("alert")).toContainText(LOAD_FAILED);
  await expect(rowsIn(d)).toHaveCount(50);
  s.before = () => undefined;
  await button(d, "もう一度").click();
  await expect(rowsIn(d)).toHaveCount(60);
  await expect(d.getByRole("alert")).toHaveCount(0);
  await expect.poll(() => of(s, "day").map((q) => q["cursor"])).toEqual([undefined, undefined, "50", "50"]);
});

test("K1679-UI-004 期限を別の日へ動かす：前の日は「ほか 3 件」→「ほか 2 件」、後の日は「ほか 1 件」が出る。読み直すのは前と後の日の 1 日ずつだけ（月の全部は読み直さない）。開いた小窓からその行が消える", async ({
  page,
}) => {
  const s = await setup(page, [...many(5, 101, "2026-11-05"), ...many(2, 201, "2026-11-09"), t(301, "2026-11-20")]);
  await openCal(page);
  await moreOf(page, "11月5日（木）", 3).click();
  const d = dlg(page, "11/5（木）");
  await expect(rowsIn(d)).toHaveCount(5);
  await moveIn(d, 101, "2026-11-09");
  await expect(moreOf(page, "11月5日（木）", 2)).toHaveCount(1);
  await expect(moreOf(page, "11月9日（月）", 1)).toHaveCount(1);
  await expect(cellOf(page, "11月5日（木）")).not.toContainText("EG-101");
  await expect(cellOf(page, "11月5日（木）")).toContainText("EG-103");
  await expect(cellOf(page, "11月20日（金）")).toContainText("EG-301");
  await expect(rowsIn(d)).toHaveCount(4);
  await expect(d).not.toContainText("EG-101");
  await expect
    .poll(() =>
      of(s, "month")
        .slice(1)
        .map((q) => `${q["due_from"]}〜${q["due_to"]}`)
        .sort(),
    )
    .toEqual(["2026-11-05〜2026-11-05", "2026-11-09〜2026-11-09"]);
});

test("K1679-UI-005 動かした後の日の読みが 500：前の格子を黙って残さず月を読み直し、それも 500 なら月の失敗の形と「もう一度」。押すと正しい件数の格子が出る", async ({
  page,
}) => {
  const s = await setup(page, many(5, 101, "2026-11-05"));
  await openCal(page);
  await dateBtn(page, "11月5日（木）").click();
  const d = dlg(page, "11/5（木）");
  s.before = (kind) => (kind === "month" ? failed : undefined);
  await moveIn(d, 101, "2026-11-09");
  await expect(page.locator('[data-state="error"]')).toContainText(LOAD_FAILED);
  await expect(grid(page)).toHaveCount(0);
  s.before = () => undefined;
  await page.getByRole("button", { name: "もう一度", exact: true }).click();
  await expect(moreOf(page, "11月5日（木）", 2)).toHaveCount(1);
  await expect(cellOf(page, "11月9日（月）")).toContainText("EG-101");
});

test("K1679-UI-006 期限なしの列：60 件なら 50 件と「50 件以上」、「もっと見る」で 60 件になり「もっと見る」が消える。続きが 500 なら読んだ行を残して「もう一度」。次の月へ移っても、足した行は残り読み直さない", async ({
  page,
}) => {
  const s = await setup(page, [t(101, "2026-11-05"), ...many(60, 500, null)]);
  await openCal(page);
  await expect(trayRows(page)).toHaveCount(50);
  await expect(tray(page).getByRole("heading")).toContainText("50 件以上");
  s.before = (kind) => (kind === "none" ? failed : undefined);
  await button(tray(page), "もっと見る").click();
  await expect(tray(page).getByRole("alert")).toContainText(LOAD_FAILED);
  await expect(trayRows(page)).toHaveCount(50);
  s.before = () => undefined;
  await button(tray(page), "もう一度").click();
  await expect(trayRows(page)).toHaveCount(60);
  await expect(tray(page).getByRole("heading")).toContainText("60 件");
  await expect(tray(page).getByRole("heading")).not.toContainText("以上");
  await expect(button(tray(page), "もっと見る")).toHaveCount(0);
  await page.getByRole("button", { name: "次の月", exact: true }).click();
  await expect(page.getByRole("table", { name: "2026年 12月", exact: true })).toBeVisible();
  await expect(trayRows(page)).toHaveCount(60);
  await expect.poll(() => of(s, "none").map((q) => q["cursor"])).toEqual([undefined, "50", "50"]);
});

test("K1679-UI-007 期限なしの行に日を入れる：続きを足した後に 1 件を 11/20 へ落として動かすと、右の列からその行だけが消えて 59 件・同じ番号は 2 つ無い。11/20 のセルと小窓に出る。期限なしは読み直さない", async ({
  page,
}) => {
  const s = await setup(page, [t(101, "2026-11-20"), ...many(60, 500, null)]);
  await openCal(page);
  await button(tray(page), "もっと見る").click();
  await expect(trayRows(page)).toHaveCount(60);
  await trayRows(page).filter({ hasText: "EG-501" }).dragTo(cellOf(page, "11月20日（金）"));
  const d = dlg(page, "11/20（金）");
  await expect(d.getByLabel("動かす先", { exact: true })).toHaveValue("2026-11-20");
  await send(d);
  await expect(trayRows(page)).toHaveCount(59);
  await expect(trayRows(page).filter({ hasText: "EG-501" })).toHaveCount(0);
  const numbers = await trayRows(page).evaluateAll((els) => els.map((e) => e.firstElementChild?.textContent ?? ""));
  expect(new Set(numbers).size).toBe(59);
  await expect(cellOf(page, "11月20日（金）")).toContainText("EG-501");
  await expect(rowsIn(d)).toHaveCount(2);
  await expect.poll(() => of(s, "none").length).toBe(2);
});

test("K1679-UI-008 続きを読んでいる途中で行に日を入れる：遅れて届いた続きの答え（動かす前の中身）で、外した行が戻らない", async ({
  page,
}) => {
  const s = await setup(page, [t(101, "2026-11-20"), ...many(60, 500, null)]);
  await openCal(page);
  await expect(trayRows(page)).toHaveCount(50);
  const g = gate();
  const stale = ok(many(11, 549, null).concat(t(500, null)), { next_cursor: null });
  s.before = async (kind, q) => {
    if (kind !== "none" || !q["cursor"]) return undefined;
    await g.wait;
    return stale;
  };
  await button(tray(page), "もっと見る").click();
  await expect.poll(() => of(s, "none").length).toBe(2);
  await trayRows(page).filter({ hasText: "EG-500" }).dragTo(cellOf(page, "11月20日（金）"));
  await send(dlg(page, "11/20（金）"));
  await expect(trayRows(page).filter({ hasText: "EG-500" })).toHaveCount(0);
  s.before = () => undefined;
  g.open();
  await expect(rowsIn(dlg(page, "11/20（金）"))).toHaveCount(2);
  await expect.poll(() => of(s, "none").length).toBe(3);
  await expect(trayRows(page)).toHaveCount(50);
  await expect(trayRows(page).filter({ hasText: "EG-500" })).toHaveCount(0);
});

test("K1679-UI-009 幅 320・375・768・1024・1440：期限なしの「もっと見る」と、日の小窓の「もっと見る」を出したまま横溢れ 0", async ({
  page,
}) => {
  await setup(page, [...many(60, 300, "2026-11-12"), ...many(60, 500, null)]);
  for (const w of [320, 375, 768, 1024, 1440]) {
    await openCal(page, w);
    await expect(button(tray(page), "もっと見る")).toBeVisible();
    expect(await overflowX(page), `格子 幅 ${w}`).toBe(0);
    await dateBtn(page, "11月12日（木）").click();
    const d = dlg(page, "11/12（木）");
    await expect(button(d, "もっと見る")).toBeVisible();
    expect(await overflowX(page), `小窓 幅 ${w}`).toBe(0);
    expect(await d.evaluate((e) => e.scrollWidth - e.clientWidth), `小窓の中 幅 ${w}`).toBeLessThanOrEqual(0);
  }
});
