// v1.0.7 K-1592「ガントを絞り込みの全件・開始から期限までの期間で出し、外れた親を薄く残す」の画面の試験（実 Chrome・実装より先に積む）。
//   下絵：.ticket-flow の外の下絵 gantt-range-parents（案 A：字を薄く＋点線の帯）。正のモック：/dev/mock/f7/f7-gantt-ctx（絞り込みの外の親）。
//   口は一覧の listTickets だけ：棒は view=all・帯の欄・fields=start_on・limit=100（due_from は付けない）を next_cursor が無くなるまで・2,000 件で止める。
//     帯が完了の欄を持たなければ、完了以外（done=false・sort=due_on）を先に読み、残りを完了（done=true・sort=due_on_desc）で埋める（下の bars と fills）。
//   絞り込みの外の親は ids（uuid をコンマで）・fields=start_on で読む（帯の欄・言葉・scope_id は付けない）。期限なしは due=none（K-1582 のまま）。
//   棒を動かした・日を入れた後の 1 行の読みは、帯の欄つきの ids（scope_id が付く・下の ones）。
//   網の手前で差し替える（f7-list-mock.ts の mockMine・k1582-gantt-nodate-btn.spec.ts と同じ形）。時計は 2026-11-02 月曜 10:00 日本時間に止める。
//   固定の待ちは「来ないことを見る」所だけ（kit.ts の quietFor で少し待ってから数える）。ほかは出るまで待つ（expect・poll）。
//   日の目盛りの 1 日は 32、週の 1 週は 72（正本の gantt-cell-day・gantt-cell-week）。
//   レビューの直し 2 回目（UI-014〜019・MK-002）：読みを 2 つに分けて捨てる読みを無くす・見た帯の答えを 30 秒使い回す・1 行の読みが落ちても全件を読み直さない・
//   帯に合わなくなった行を外す・週と月の目盛りでも切った端の点線と矢印が見える。
//   レビューの直し（UI-010〜013 と UI-003・006・008 の足し）：読みの回数（開いたとき・棒を動かした後は 1 行だけ・要らなくなった読みは止める）・
//   上限を超えたら完了以外を先に・切った端の矢印・暗い画面でも見える線の色・本体に焦点を置いて左右の矢印で送る。
//   テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { kPickMany } from "../_lib/kselect";
import { field, mineBtn, stageChip } from "./band-kit";
import { ME, SALES, STAGE_DONE, SUZUKI, idOf, item, mockMine, ok, queryOf } from "./f7-list-mock";
import { countWrites, quietFor } from "./kit";
import { gate, open } from "./list-mock";
import { expectPeek, peek } from "./peek-kit";
import { mockPriorities } from "./priorities-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const PATH = `/tickets?view=gantt&scope=${SALES}`;
const DAY = 32;
const WEEK = 72;
const CAP_NOTE = "多いため最初の 2,000 件だけ出しています。帯で絞ってください";
const TAKAMOTO = { id: ME, display_name: "高本" };
const SUZUKI_P = { id: SUZUKI, display_name: "鈴木" };

type Row = ReturnType<typeof item>;
const g = (
  i: number,
  title: string,
  start: string | null,
  due: string | null,
  o: { parent?: number; who?: typeof TAKAMOTO; done?: boolean } = {},
): Row =>
  item(i, {
    number: `EG-${i}`,
    title,
    start_on: start,
    due_on: due,
    parent_ticket_id: o.parent ? idOf(o.parent) : null,
    depth: o.parent ? 2 : 1,
    assignee: o.who ?? TAKAMOTO,
    ...(o.done ? { stage: { id: STAGE_DONE, name: "完了", key: "done" } } : {}),
  });
// 新料金プランの公開（高本）→ 請求書の様式（高本）→ 請求書の項目を決める（鈴木）。料金表の文言（鈴木）は新料金プランの直の子
const ALL: Row[] = [
  g(206, "旧料金の締め", "2026-08-17", "2026-08-20", { done: true }),
  g(203, "請求書の項目を決める", "2026-11-05", "2026-11-12", { parent: 202, who: SUZUKI_P }),
  g(205, "問い合わせ窓口の案内", "2026-11-04", "2026-11-10"),
  g(204, "料金表の文言", "2026-11-09", "2026-11-20", { parent: 201, who: SUZUKI_P }),
  g(202, "請求書の様式", "2026-11-02", "2026-12-18", { parent: 201 }),
  g(201, "新料金プランの公開", "2026-10-19", "2027-01-29"),
];

interface G {
  /** 棒の読み（帯に完了の欄が無ければ done=false・sort=due_on） */
  bars: URLSearchParams[];
  /** 残りを完了で埋める読み（done=true・sort=due_on_desc） */
  fills: URLSearchParams[];
  /** 絞り込みの外の親の読み（ids・scope_id なし） */
  ids: URLSearchParams[];
  /** 棒を動かした・日を入れた後の 1 行の読み（ids・scope_id つき） */
  ones: URLSearchParams[];
  none: URLSearchParams[];
  /** 棒の口の答え（問い合わせから） */
  rows: (q: URLSearchParams) => Row[];
  /** 棒の読みが何回目でも next_cursor を返す（上限を見る） */
  endless: boolean;
  /** 1 行の読みを落とす（null は落とさない） */
  oneFail: { status: number; body: Record<string, unknown> } | null;
  /** 棒の口の答えを 1 回の頁の件数で切る（0 は切らない）。続きの鍵は「何件目から」 */
  pageSize: number;
  /** 棒の口の答えを止めておく（問い合わせごと。返した約束が解けるまで答えない） */
  hold: (q: URLSearchParams) => Promise<void> | undefined;
  /** 今の行（PATCH で書き替わる） */
  all: Row[];
  patches: { id: string; body: Record<string, unknown> }[];
}
async function setup(
  page: Page,
  o: Partial<Pick<G, "rows" | "endless" | "pageSize" | "hold">> & { extra?: Row[] } = {},
) {
  const g0: G = {
    bars: [],
    fills: [],
    ids: [],
    ones: [],
    none: [],
    oneFail: null,
    all: [...ALL, ...(o.extra ?? [])],
    patches: [],
    pageSize: o.pageSize ?? 0,
    hold: o.hold ?? (() => undefined),
    rows:
      o.rows ??
      ((q) => {
        let out = g0.all;
        const who = q.get("assignee_ids");
        if (who) out = out.filter((r) => r.assignee.id === who);
        if (q.get("done") === "false") out = out.filter((r) => r.stage.key !== "done");
        if (q.get("done") === "true") out = out.filter((r) => r.stage.key === "done");
        return out;
      }),
    endless: o.endless ?? false,
  };
  await mockMine(page, {
    reply: async (q) => {
      if (q.get("due") === "none") {
        g0.none.push(q);
        return ok(
          g0.all.filter((r) => r.due_on === null && r.stage.key !== "done"),
          { next_cursor: null },
        );
      }
      if (q.get("ids") !== null) {
        const want = new Set((q.get("ids") ?? "").split(","));
        // 1 行の読み（scope_id つき）は帯の欄で絞る・親の読み（scope_id なし）は絞らない
        const one = q.get("scope_id") !== null;
        (one ? g0.ones : g0.ids).push(q);
        if (one && g0.oneFail) return g0.oneFail;
        return ok(
          (one ? g0.rows(q) : g0.all).filter((r) => want.has(r.id)),
          { next_cursor: null },
        );
      }
      const fill = q.get("sort") === "due_on_desc";
      (fill ? g0.fills : g0.bars).push(q);
      if (!fill) await g0.hold(q);
      if (g0.endless && !fill) {
        const n = g0.bars.length;
        const page100 = Array.from({ length: 100 }, (_, k) =>
          g(3000 + n * 100 + k, `たくさん ${n}-${k}`, "2026-11-03", "2026-11-06"),
        );
        return ok(page100, { next_cursor: `c-${n}` });
      }
      const rows = g0.rows(q);
      if (g0.pageSize === 0) return ok(rows, { next_cursor: null });
      const from = Number(q.get("cursor") ?? 0);
      const to = from + g0.pageSize;
      return ok(rows.slice(from, to), { next_cursor: to < rows.length ? String(to) : null });
    },
  });
  // 期限を動かす口（updateTicket）：送られた体を覚え、今の行を書き替える（k482-gantt.spec.ts と同じ形）
  await page.route(/\/api\/v1\/tickets\/[^/?]+$/, async (route: Route) => {
    const req = route.request();
    if (req.method() !== "PATCH") return route.fallback();
    const id = new URL(req.url()).pathname.split("/").pop()!;
    const body = req.postDataJSON() as Record<string, unknown>;
    g0.patches.push({ id, body });
    g0.all = g0.all.map((r) =>
      r.id === id
        ? {
            ...r,
            due_on: body["due_on"] as string,
            start_on: (body["start_on"] as string | undefined) ?? (r as { start_on?: string | null }).start_on,
          }
        : r,
    );
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { changed: true } }),
    });
  });
  await mockPriorities(page);
  await page.clock.setFixedTime(new Date(NOW));
  return g0;
}

const tools = (p: Page) => p.getByRole("group", { name: "ガントの道具", exact: true });
const bar = (p: Page, number: string): Locator => p.locator(".wx-bar").filter({ hasText: number });
const ctxBar = (p: Page, number: string): Locator =>
  p.locator(".wx-bar").filter({ has: p.locator(`.k-f7-gantt-bar[data-ctx][title*="${number}"]`) });
const gridRow = (p: Page, text: string): Locator => p.locator(".wx-grid .wx-row").filter({ hasText: text }).first();
const chips = (p: Page) => p.locator(".wx-grid").getByText("絞り込みの外", { exact: true });
const legend = (p: Page) => p.getByRole("list", { name: "状態の色", exact: true });
const lastOf = (xs: URLSearchParams[]) => queryOf(xs[xs.length - 1] ?? new URLSearchParams());
const body = (p: Page) => p.getByRole("group", { name: "ガントの本体（左右の矢印で横に送る）", exact: true });
const moveDlg = (p: Page) => p.getByRole("dialog", { name: "期限を動かしますか", exact: true });
/** 絞り込みの外の親の点線の帯（中身）と、切った端の矢印 */
const ctxBody = (p: Page, number: string) => p.locator(`.k-f7-gantt-bar[data-ctx][title*="${number}"]`);
const clipMark = (p: Page, number: string, side: "start" | "end") =>
  ctxBody(p, number).locator(`.k-f7-gantt-clip[data-side="${side}"]`);
/** 正本の色の名前（CSS 変数）を、描いた色（rgb(…)）で読む */
const tokenColor = (p: Page, name: string) =>
  p.evaluate((n) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${n})`;
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, name);
/** 棒をつかんで dx（px）だけ横に動かして離す（日の目盛り・k482-gantt.spec.ts と同じ動かし方） */
async function dragBar(page: Page, b: Locator, dx: number) {
  const box = (await b.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y, { steps: 5 });
  await page.mouse.move(x + dx, y, { steps: 5 });
  await page.mouse.up();
}

/** 本体の横に送る箱（svar の .wx-chart のうち横に溢れている物）の位置と幅 */
const chartScroll = (p: Page) =>
  p.evaluate(() => {
    const els = [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-body .wx-chart")];
    const el = els.find((e) => e.scrollWidth > e.clientWidth) ?? els[els.length - 1];
    return el ? { left: el.scrollLeft, width: el.scrollWidth, client: el.clientWidth } : null;
  });
/** 本体を横に送る（-1 は右の端まで） */
const scrollChart = (p: Page, left: number) =>
  p.evaluate((x) => {
    const els = [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-body .wx-chart")];
    const el = els.find((e) => e.scrollWidth > e.clientWidth) ?? els[els.length - 1];
    if (el) el.scrollLeft = x < 0 ? el.scrollWidth : x;
  }, left);

async function openGantt(page: Page, g0: G, path = PATH) {
  await open(page, path, 1440);
  await expect.poll(() => g0.bars.length).toBeGreaterThan(0);
  await expect(tools(page).getByRole("button", { name: "今日", exact: true })).toBeEnabled();
  // 本体を最初の位置に置き終えるまで待つ（置く前に試験が横に送ると、後から最初の位置へ置き直されて送った分が消える）
  await expect(page.locator(".k-f7-gantt-frame[data-placed]")).toBeAttached();
}

test("K1592-UI-001 帯で絞っていない：棒の口は view=all・due_from なし・担当者の欄なし（fields=start_on・sort=due_on・limit=100）。全員分の棒（高本の EG-205・鈴木の EG-203）が出る。親は答えに在るので ids の口は 0 回・「絞り込みの外」の札も上限の一言も無い", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  await expect(bar(page, "EG-205")).toBeVisible();
  await expect(bar(page, "EG-203")).toBeVisible();
  const q = queryOf(g0.bars[0]!);
  expect(q).toMatchObject({ view: "all", scope_id: SALES, fields: "start_on", sort: "due_on", limit: "100" });
  for (const k of ["due_from", "due_to", "assignee_id", "assignee_ids", "ids"]) expect(q[k], k).toBeUndefined();
  // 帯に完了の欄が無い：完了以外を 1 回・残りを完了（期限の新しい順）で 1 回（レビューの直し 2 回目）
  expect(g0.bars.map((x) => x.get("done"))).toEqual(["false"]);
  expect(g0.fills.map((x) => [x.get("done"), x.get("sort")])).toEqual([["true", "due_on_desc"]]);
  expect(g0.ids).toHaveLength(0);
  await expect(chips(page)).toHaveCount(0);
  await expect(page.locator(".k-f7-gantt-bar[data-ctx]")).toHaveCount(0);
  await expect(page.getByText(CAP_NOTE)).toHaveCount(0);
});

test("K1592-UI-002 帯で担当者［鈴木］を選ぶ：棒の口に assignee_ids＝鈴木（due_from なし）が付いて読み直し、答えの EG-203・EG-204 だけが棒（高本の EG-205 は出ない）。外れた親は ids の口 1 回（EG-202・EG-201・帯の欄なし）で読む", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  await expect(bar(page, "EG-205")).toBeVisible();
  await kPickMany(page, field(page, "担当者"), [/鈴木/]);
  await expect.poll(() => lastOf(g0.bars)["assignee_ids"]).toBe(SUZUKI);
  expect(lastOf(g0.bars)["due_from"]).toBeUndefined();
  await expect(bar(page, "EG-203")).toBeVisible();
  await expect(bar(page, "EG-204")).toBeVisible();
  await expect(bar(page, "EG-205")).toHaveCount(0);
  await expect.poll(() => g0.ids.length).toBe(1);
  const iq = queryOf(g0.ids[0]!);
  expect(new Set(iq["ids"]!.split(","))).toEqual(new Set([idOf(202), idOf(201)]));
  expect(iq).toMatchObject({ view: "all", fields: "start_on" });
  for (const k of ["assignee_ids", "scope_id", "q", "done", "sort"]) expect(iq[k], k).toBeUndefined();
});

test("K1592-UI-003 絞り込みの外の親：鈴木の答えが EG-203 だけなら、ids の口を 2 回（EG-202 → その親 EG-201）読み、子の上に 新料金プランの公開 → 請求書の様式 → EG-203 の段で出す（字下げも 1 段ずつ深い）。2 つの親は「絞り込みの外」の札・点線の棒（data-ctx）・指を置くと「絞り込みの外の親：EG-201 新料金プランの公開」と動かせない旨。凡例に「絞り込みの外の親」と「1 件（ほかに絞り込みの外の親 2 件）・2026/11/5〜2026/11/12」。薄い親は期間を広げない（はみ出た側を切る）。切った端は点線の帯の外に矢印（端の線は点線のまま・二重にしない）。点線と凡例の見本の線の色は --k-on-surface-variant", async ({
  page,
}) => {
  const g0 = await setup(page, {
    rows: (q) => (q.get("assignee_ids") === SUZUKI ? ALL.filter((r) => r.number === "EG-203") : ALL),
  });
  await openGantt(page, g0, `${PATH}&assignee_ids=${SUZUKI}`);
  await expect(bar(page, "EG-203")).toBeVisible();
  await expect.poll(() => g0.ids.length).toBe(2);
  expect(queryOf(g0.ids[0]!)["ids"]).toBe(idOf(202));
  expect(queryOf(g0.ids[1]!)["ids"]).toBe(idOf(201));
  const top = gridRow(page, "新料金プランの公開");
  const mid = gridRow(page, "請求書の様式");
  const leaf = gridRow(page, "EG-203");
  const [a, b, c] = [await top.boundingBox(), await mid.boundingBox(), await leaf.boundingBox()];
  expect(a!.y).toBeLessThan(b!.y);
  expect(b!.y).toBeLessThan(c!.y);
  const textX = async (l: Locator) => (await l.locator(".wx-text").first().boundingBox())!.x;
  expect(await textX(top)).toBeLessThan(await textX(mid));
  expect(await textX(mid)).toBeLessThan(await textX(leaf));
  await expect(chips(page)).toHaveCount(2);
  await expect(top).toContainText("絞り込みの外");
  await expect(leaf).not.toContainText("絞り込みの外");
  await expect(page.locator(".k-f7-gantt-bar[data-ctx]")).toHaveCount(2);
  const tip = await page.locator('.k-f7-gantt-bar[data-ctx][title*="EG-201"]').getAttribute("title");
  expect(tip).toContain("絞り込みの外の親：EG-201 新料金プランの公開");
  expect(tip).toContain("押すと開きます。ここでは期間を動かせません");
  await expect(legend(page)).toContainText("絞り込みの外の親");
  await expect(legend(page)).toContainText("1 件（ほかに絞り込みの外の親 2 件）・2026/11/5〜2026/11/12");
  // 期間は EG-203 と今日から（10/26〜11/22）。新料金プラン（10/19〜1/29）は両端、請求書の様式（11/2〜12/18）は右の端で切る
  await expect(page.locator('.k-f7-gantt-bar[data-ctx][title*="EG-201"]')).toHaveAttribute("data-clip", "both");
  await expect(page.locator('.k-f7-gantt-bar[data-ctx][title*="EG-202"]')).toHaveAttribute("data-clip", "end");
  await expect(page.locator(".k-f7-gantt-body").getByText("2026年12月")).toHaveCount(0);
  // 切った端の矢印（下絵 gantt-range-parents）：切った側にだけ 1 つずつ・点線の帯の外・端の線は点線のまま
  await expect(clipMark(page, "EG-201", "start")).toHaveCount(1);
  await expect(clipMark(page, "EG-201", "end")).toHaveCount(1);
  await expect(clipMark(page, "EG-202", "end")).toHaveCount(1);
  await expect(clipMark(page, "EG-202", "start")).toHaveCount(0);
  const band202 = (await ctxBody(page, "EG-202").boundingBox())!;
  const arrow202 = (await clipMark(page, "EG-202", "end").boundingBox())!;
  expect(arrow202.width).toBeGreaterThan(0);
  expect(arrow202.x).toBeGreaterThanOrEqual(band202.x + band202.width - 2);
  const band201 = (await ctxBody(page, "EG-201").boundingBox())!;
  const arrow201 = (await clipMark(page, "EG-201", "start").boundingBox())!;
  expect(arrow201.x + arrow201.width).toBeLessThanOrEqual(band201.x + 2);
  const line = (l: Locator) =>
    l.evaluate((el) => {
      const s = getComputedStyle(el);
      return { left: s.borderLeftStyle, right: s.borderRightStyle, color: s.borderTopColor };
    });
  const want = await tokenColor(page, "--k-on-surface-variant");
  expect(await line(ctxBody(page, "EG-201"))).toEqual({ left: "dashed", right: "dashed", color: want });
  expect(await line(ctxBody(page, "EG-202"))).toEqual({ left: "dashed", right: "dashed", color: want });
  expect((await line(legend(page).locator(".k-f7-gantt-swatch[data-ctx]"))).color).toBe(want);
  expect(await clipMark(page, "EG-202", "end").evaluate((el) => getComputedStyle(el).color)).toBe(want);
});

test("K1592-UI-004 絞り込みの外の親の棒は動かせない：つかんで 64 動かして離しても「期限を動かしますか」は出ず、棒の位置も同じ・書く口は 0 回。押すと ① 右の窓で開く（URL に open=EG-202）", async ({
  page,
}) => {
  const g0 = await setup(page, {
    rows: (q) => (q.get("assignee_ids") === SUZUKI ? ALL.filter((r) => r.number === "EG-203") : ALL),
  });
  const writes = countWrites(page);
  await openGantt(page, g0, `${PATH}&assignee_ids=${SUZUKI}`);
  const b = ctxBar(page, "EG-202");
  await expect(b).toBeVisible();
  const box = (await b.boundingBox())!;
  const [x, y] = [box.x + Math.min(box.width / 2, 120), box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 2 * DAY, y, { steps: 5 });
  await page.mouse.move(x + 4 * DAY, y, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole("dialog", { name: "期限を動かしますか", exact: true })).toHaveCount(0);
  expect(Math.round((await b.boundingBox())!.x)).toBe(Math.round(box.x));
  await expect(peek(page)).toHaveCount(0);
  expect(
    await page.locator('.k-f7-gantt-bar[data-ctx][title*="EG-202"]').evaluate((el) => getComputedStyle(el).cursor),
  ).toBe("pointer");
  await b.click({ position: { x: Math.min(box.width / 2, 120), y: box.height / 2 } });
  await expectPeek(page, "side");
  await expect.poll(() => new URL(page.url()).searchParams.get("open")).toBe("EG-202");
  expect(writes.n).toBe(0);
});

test("K1592-UI-005 完了も出す：完了の EG-206（8/17〜8/20）は薄い棒（data-done）で、期間に入る（左の端まで送ると 2026年8月）。帯の［完了以外］で done=false を付けて読み直すと EG-206 は消え、期間も 8 月を含まない", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  await scrollChart(page, 0);
  await expect(page.locator(".k-f7-gantt-body").getByText("2026年8月").first()).toBeVisible();
  await expect(bar(page, "EG-206").locator(".k-f7-gantt-bar")).toHaveAttribute("data-done", "true");
  const [reads, fills] = [g0.bars.length, g0.fills.length];
  await stageChip(page, "完了以外").click();
  // 帯の読みが 1 回増える（最初の読みも done=false なので、数で見る）。帯が完了の欄を持つので完了の読みは増えない
  await expect.poll(() => g0.bars.length).toBe(reads + 1);
  expect(lastOf(g0.bars)["done"]).toBe("false");
  await expect(bar(page, "EG-206")).toHaveCount(0);
  expect(g0.fills.length).toBe(fills);
  await scrollChart(page, 0);
  await expect(page.locator(".k-f7-gantt-body").getByText("2026年8月")).toHaveCount(0);
});

test("K1592-UI-006 期間は一番早い開始（8/17）〜一番遅い期限（1/29）に余白：本体は横に送れ（中の幅が見える幅より広い）、開いたときは今日を左から 7 日の所（左の端 10/26＝期間の最初 8/10 から 77 日）。右の端まで送ると 2027年2月。「今日」で最初の位置に戻り、目盛りを替えても「今日」でも口は読み直さない", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  await expect(bar(page, "EG-205")).toBeVisible();
  const s0 = (await chartScroll(page))!;
  expect(s0.width).toBeGreaterThan(s0.client);
  expect(Math.abs(s0.left - 77 * DAY)).toBeLessThanOrEqual(2);
  const chart = (await page.locator(".k-f7-gantt-body .wx-chart").last().boundingBox())!;
  const today = (await page.locator(".k-f7-gantt-today").first().boundingBox())!;
  expect(Math.abs(today.x - chart.x - 7 * DAY)).toBeLessThanOrEqual(4);
  await scrollChart(page, -1);
  await expect(page.locator(".k-f7-gantt-body").getByText("2027年2月").first()).toBeVisible();
  const reads = g0.bars.length;
  const fills = g0.fills.length;
  const none = g0.none.length;
  await tools(page).getByRole("button", { name: "今日", exact: true }).click();
  await expect.poll(async () => Math.abs((await chartScroll(page))!.left - 77 * DAY)).toBeLessThanOrEqual(2);
  const seg = tools(page).getByRole("group", { name: "目盛り", exact: true });
  await seg.getByRole("button", { name: "月", exact: true }).click();
  await expect(seg.getByRole("button", { name: "月", exact: true })).toHaveAttribute("aria-pressed", "true");
  await seg.getByRole("button", { name: "日", exact: true }).click();
  await tools(page).getByRole("button", { name: "今日", exact: true }).click();
  await expect.poll(async () => Math.abs((await chartScroll(page))!.left - 77 * DAY)).toBeLessThanOrEqual(2);
  // 来ないことを見る：押した後に少し待ってから数える（ids の口も増えない）
  await quietFor(page, 500);
  await expect.poll(() => g0.bars.length).toBe(reads);
  await expect.poll(() => g0.fills.length).toBe(fills);
  await expect.poll(() => g0.none.length).toBe(none);
  expect(g0.ids.length).toBe(0);
});

test("K1592-UI-007 道具に「前へ」「次へ」は無い（‹ › の字のボタンも無い）。今日・日週月・まとめ方は在る", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  for (const name of ["前へ", "次へ", "‹", "›"])
    await expect(tools(page).getByRole("button", { name }), name).toHaveCount(0);
  await expect(tools(page).getByRole("button", { name: "今日", exact: true })).toBeVisible();
  await expect(tools(page).getByRole("group", { name: "目盛り", exact: true }).getByRole("button")).toHaveCount(3);
  await expect(tools(page).getByRole("combobox", { name: "まとめ方", exact: true })).toBeVisible();
});

test("K1592-UI-008 読む上限：完了以外（done=false）の口が何回でも next_cursor を返すとき、20 回（2,000 件）で止め、完了は読まない（捨てる読みが無い・口は 20 回）。凡例の上に「多いため最初の 2,000 件だけ出しています。帯で絞ってください」（role=status）。凡例の数は「2,000 件」（一言と同じ書き方）。その後は読まない", async ({
  page,
}) => {
  const g0 = await setup(page, { endless: true });
  await open(page, PATH, 1440);
  await expect(page.getByRole("status").filter({ hasText: CAP_NOTE })).toBeVisible();
  expect(g0.bars).toHaveLength(20);
  expect(queryOf(g0.bars[19]!)["cursor"]).toBe("c-19");
  for (const q of g0.bars)
    expect(queryOf(q)).toMatchObject({
      view: "all",
      scope_id: SALES,
      done: "false",
      fields: "start_on",
      sort: "due_on",
      limit: "100",
    });
  await expect(legend(page)).toContainText("2,000 件");
  await expect(legend(page)).not.toContainText("2000 件");
  await quietFor(page, 500);
  await expect.poll(() => g0.bars.length).toBe(20);
  expect(g0.fills.length).toBe(0);
});

test("K1592-UI-009 目盛りを替えたら、左の端に見えていた日を保つ：日の目盛りで左の端を 10/5（期間の最初 8/10 から 56 日）にして［週］を押すと、週の目盛りでも左の端は 10/5 の週（8 週 × 72）", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  await expect(bar(page, "EG-205")).toBeVisible();
  // 左の端に置く日は、週の目盛りでも左の端まで送れる所から選ぶ（期間の終わりに近い日は、週の目盛りでは本体の幅より右に残りが無く、右の端で止まる）
  await scrollChart(page, 56 * DAY);
  await expect.poll(async () => (await chartScroll(page))!.left).toBe(56 * DAY);
  await tools(page)
    .getByRole("group", { name: "目盛り", exact: true })
    .getByRole("button", { name: "週", exact: true })
    .click();
  await expect.poll(async () => Math.abs((await chartScroll(page))!.left - 8 * WEEK)).toBeLessThanOrEqual(WEEK / 2);
  // 右の端で止まった位置ではない（送れる残りがある）
  const s = (await chartScroll(page))!;
  expect(s.width - s.client - s.left).toBeGreaterThan(WEEK);
});

test("K1592-UI-010 開いたときの読みの回数：完了以外の答えが 3 頁（100 件ずつ・250 件）・完了が 0 件なら、棒の口は 3 回（続きの鍵を順に渡す）と完了の口 1 回（done=true・sort=due_on_desc）だけ・期限なしの口は 1 回・親が答えに在るので ids の口は 0 回。その後は読まない", async ({
  page,
}) => {
  const many = Array.from({ length: 250 }, (_, k) => g(1000 + k, `たくさん ${k}`, "2026-11-03", "2026-11-06"));
  const g0 = await setup(page, { rows: (q) => (q.get("done") === "true" ? [] : many), pageSize: 100 });
  await openGantt(page, g0);
  await expect(legend(page)).toContainText("250 件");
  expect(g0.bars.map((q) => q.get("cursor"))).toEqual([null, "100", "200"]);
  expect(g0.bars.every((q) => q.get("done") === "false" && q.get("sort") === "due_on")).toBe(true);
  expect(g0.fills.map((q) => [q.get("done"), q.get("cursor")])).toEqual([["true", null]]);
  await quietFor(page, 500);
  await expect.poll(() => g0.bars.length).toBe(3);
  await expect.poll(() => g0.fills.length).toBe(1);
  await expect.poll(() => g0.none.length).toBe(1);
  expect(g0.ids.length).toBe(0);
});

test("K1592-UI-011 棒を動かした後は、その 1 行だけを読み直す：EG-205 を 3 日後ろへ動かして「11/13 にする」と、PATCH 1 回の後に一覧の口は 1 回だけ（view=all・scope_id・ids=EG-205 の id・fields=start_on・limit=1＝帯の欄つきの 1 行の読み）。棒の口・完了の口・期限なしの口・親の口は読み直さず、棒は右へ動き、凡例の件数と期間はそのまま", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  const b = bar(page, "EG-205");
  await expect(b).toBeVisible();
  const x0 = (await b.boundingBox())!.x;
  const [reads, fills, none] = [g0.bars.length, g0.fills.length, g0.none.length];
  await dragBar(page, b, 3 * DAY);
  await moveDlg(page).getByRole("textbox", { name: "理由", exact: true }).fill("先方の都合で後ろへ");
  await moveDlg(page).getByRole("button", { name: "11/13 にする", exact: true }).click();
  await expect(moveDlg(page)).toHaveCount(0);
  await expect.poll(() => g0.patches.length).toBe(1);
  await expect.poll(() => g0.patches[0]?.id).toBe(idOf(205));
  await expect.poll(() => g0.ones.length).toBe(1);
  expect(queryOf(g0.ones[0]!)).toEqual({
    view: "all",
    scope_id: SALES,
    ids: idOf(205),
    fields: "start_on",
    limit: "1",
  });
  await expect.poll(async () => (await bar(page, "EG-205").boundingBox())!.x - x0).toBeGreaterThan(2 * DAY);
  await expect(legend(page)).toContainText("6 件・2026/8/17〜2027/1/29");
  await quietFor(page, 500);
  await expect.poll(() => g0.bars.length).toBe(reads);
  await expect.poll(() => g0.fills.length).toBe(fills);
  await expect.poll(() => g0.none.length).toBe(none);
  await expect.poll(() => g0.ones.length).toBe(1);
  expect(g0.ids.length).toBe(0);
});

test("K1592-UI-012 要らなくなった読みは止める：最初の棒の口（帯の欄なしの読み）の答えを待っている間に帯の［完了以外］を押すと、待っていた読みは取り消され（網の上で止まる）、帯の読みの答えだけが棒になる（完了の EG-206 は出ない）。止めた読みの続き（完了の口）は呼ばれない", async ({
  page,
}) => {
  const first = gate();
  let held = 0;
  // 1 回目の棒の読みだけ止める（帯を替えた後の読みも done=false なので、問い合わせでなく順番で見分ける）
  const g0 = await setup(page, { hold: () => (held++ === 0 ? first.wait : undefined) });
  const stopped: URL[] = [];
  page.on("requestfailed", (req) => {
    const u = new URL(req.url());
    if (/\/api\/v1\/tickets$/.test(u.pathname) && u.searchParams.get("sort") === "due_on") stopped.push(u);
  });
  await open(page, PATH, 1440);
  await expect.poll(() => g0.bars.length).toBe(1);
  await stageChip(page, "完了以外").click();
  await expect.poll(() => g0.bars.length).toBe(2);
  await expect.poll(() => stopped.length).toBe(1);
  expect(stopped[0]!.searchParams.get("done")).toBe("false");
  await expect(bar(page, "EG-205")).toBeVisible();
  await expect(bar(page, "EG-206")).toHaveCount(0);
  first.open();
  await quietFor(page, 500);
  await expect(bar(page, "EG-206")).toHaveCount(0);
  await expect.poll(() => g0.bars.length).toBe(2);
  // 止めた読みは続き（完了の口）へ進まない・帯の読み（完了の欄つき）は完了を読まない
  expect(g0.fills).toHaveLength(0);
});

test("K1592-UI-013 キーで横に送る：道具の［まとめ方］の次の Tab で本体（名前「ガントの本体（左右の矢印で横に送る）」）に焦点が来て、輪が出る。→ で 1 日（32）右へ・← で左へ・End で右の端・Home で「今日」の位置（左の端 10/26）。↑・↓ では横に動かない。口は読み直さない", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  await expect(bar(page, "EG-205")).toBeVisible();
  const home = 77 * DAY;
  await expect.poll(async () => Math.abs((await chartScroll(page))!.left - home)).toBeLessThanOrEqual(2);
  const reads = g0.bars.length;
  await tools(page).getByRole("combobox", { name: "まとめ方", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(body(page)).toBeFocused();
  expect(await body(page).evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
  const at = async () => Math.round((await chartScroll(page))!.left);
  const start = await at();
  await page.keyboard.press("ArrowRight");
  await expect.poll(at).toBe(start + DAY);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect.poll(at).toBe(start - DAY);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await quietFor(page, 300);
  expect(await at()).toBe(start - DAY);
  await page.keyboard.press("End");
  await expect
    .poll(async () => {
      const s = (await chartScroll(page))!;
      return Math.abs(s.left - (s.width - s.client));
    })
    .toBeLessThanOrEqual(2);
  await page.keyboard.press("Home");
  await expect.poll(async () => Math.abs((await at()) - home)).toBeLessThanOrEqual(2);
  await quietFor(page, 300);
  await expect.poll(() => g0.bars.length).toBe(reads);
  expect(g0.ids.length).toBe(0);
});

/** 切った端のある絞り込みの外の親の、帯と矢印の置き場を測る（行＝.wx-bar の上下・期間の端＝横に送る箱の中身の左右） */
const clipBoxes = (p: Page) =>
  p.evaluate(() => {
    const els = [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-body .wx-chart")];
    const scroller = els.find((e) => e.scrollWidth > e.clientWidth) ?? els[els.length - 1]!;
    const sr = scroller.getBoundingClientRect();
    const edge = { left: sr.left - scroller.scrollLeft, right: sr.left - scroller.scrollLeft + scroller.scrollWidth };
    return [...document.querySelectorAll<HTMLElement>(".k-f7-gantt-bar[data-ctx][data-clip]")].map((band) => {
      const b = band.getBoundingClientRect();
      const row = band.closest(".wx-bar")!.getBoundingClientRect();
      const marks = [...band.querySelectorAll<SVGElement>(".k-f7-gantt-clip")].map((m) => {
        const r = m.getBoundingClientRect();
        return { side: m.dataset["side"], left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      return {
        title: band.title,
        clip: band.dataset["clip"],
        style: getComputedStyle(band).borderLeftStyle,
        band: { left: b.left, right: b.right, top: b.top, bottom: b.bottom },
        row: { top: row.top, bottom: row.bottom },
        marks,
        edge,
      };
    });
  });
type ClipBox = Awaited<ReturnType<typeof clipBoxes>>[number];
/** 1 つの親：点線の帯は幅 16 以上・矢印は切った側の数だけで幅 16・帯と重ならない・期間の端と行の中 */
function expectClipShown(c: ClipBox, label: string) {
  const MARK = 16;
  expect(c.style, label).toBe("dashed");
  expect(c.band.right - c.band.left, `${label} 帯の幅`).toBeGreaterThanOrEqual(MARK - 0.5);
  expect(c.marks.map((m) => m.side).sort(), label).toEqual(
    c.clip === "both" ? ["end", "start"] : [c.clip === "start" ? "start" : "end"],
  );
  for (const m of c.marks) {
    expect(m.right - m.left, `${label} 矢印の幅`).toBeGreaterThanOrEqual(MARK - 0.5);
    if (m.side === "start") expect(m.right, `${label} 左の矢印は帯の外`).toBeLessThanOrEqual(c.band.left + 0.5);
    else expect(m.left, `${label} 右の矢印は帯の外`).toBeGreaterThanOrEqual(c.band.right - 0.5);
    expect(m.left, `${label} 期間の左の端`).toBeGreaterThanOrEqual(c.edge.left - 0.5);
    expect(m.right, `${label} 期間の右の端`).toBeLessThanOrEqual(c.edge.right + 0.5);
    expect(m.top, `${label} 行の上`).toBeGreaterThanOrEqual(c.row.top - 0.5);
    expect(m.bottom, `${label} 行の下`).toBeLessThanOrEqual(c.row.bottom + 0.5);
  }
  expect(c.band.left, `${label} 帯は期間の左の端の内`).toBeGreaterThanOrEqual(c.edge.left - 0.5);
  expect(c.band.right, `${label} 帯は期間の右の端の内`).toBeLessThanOrEqual(c.edge.right + 0.5);
  expect(c.band.top, `${label} 帯は行の中`).toBeGreaterThanOrEqual(c.row.top - 0.5);
  expect(c.band.bottom, `${label} 帯は行の中`).toBeLessThanOrEqual(c.row.bottom + 0.5);
}
const scaleBtn = (p: Page, name: "日" | "週" | "月") =>
  tools(p).getByRole("group", { name: "目盛り", exact: true }).getByRole("button", { name, exact: true });
const STALE_NOTE = "変更は保存しました。表示を新しくできなかったので、前の内容のままです";
/** EG-205 を 3 日後ろへ動かして「11/13 にする」まで押す */
async function moveEg205(page: Page) {
  await dragBar(page, bar(page, "EG-205"), 3 * DAY);
  await moveDlg(page).getByRole("textbox", { name: "理由", exact: true }).fill("先方の都合で後ろへ");
  await moveDlg(page).getByRole("button", { name: "11/13 にする", exact: true }).click();
  await expect(moveDlg(page)).toHaveCount(0);
}

test("K1592-UI-014 見た帯の答えは 30 秒使い回す：［自分だけ］を押して読み、外して元の帯へ戻っても棒の口・完了の口は増えない（手元の答えで鈴木の EG-203 が戻る）。もう一度［自分だけ］にしても増えない。時計を 31 秒進めてから帯を替えると、その帯を読み直す", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  await expect(bar(page, "EG-203")).toBeVisible();
  expect([g0.bars.length, g0.fills.length]).toEqual([1, 1]);
  await mineBtn(page).click();
  await expect.poll(() => g0.bars.length).toBe(2);
  expect(lastOf(g0.bars)["assignee_ids"]).toBe(ME);
  await expect(bar(page, "EG-203")).toHaveCount(0);
  await expect.poll(() => g0.fills.length).toBe(2);
  // 元の帯へ戻る：30 秒のうちは手元の答え（口は増えない）
  await mineBtn(page).click();
  await expect(bar(page, "EG-203")).toBeVisible();
  await mineBtn(page).click();
  await expect(bar(page, "EG-203")).toHaveCount(0);
  await expect(bar(page, "EG-205")).toBeVisible();
  await quietFor(page, 500);
  expect([g0.bars.length, g0.fills.length]).toEqual([2, 2]);
  // 31 秒後：帯を替えると、その帯（元の帯）を読み直す
  await page.clock.setFixedTime(new Date(Date.parse(NOW) + 31_000));
  await mineBtn(page).click();
  await expect.poll(() => g0.bars.length).toBe(3);
  expect(lastOf(g0.bars)["assignee_ids"]).toBeUndefined();
  await expect(bar(page, "EG-203")).toBeVisible();
});

test("K1592-UI-015 1 行の読み直しが落ちた（500）：棒を動かして PATCH が成功した後の 1 行の読みが 500 でも、全件は読み直さず、画面は失敗の表示にならない（棒は出たまま・「もう一度」は出ない）。知らせ「変更は保存しました。表示を新しくできなかったので、前の内容のままです」と［読み直す］が出て、押すと棒の口を 1 回読み直して棒が動く", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  const b = bar(page, "EG-205");
  await expect(b).toBeVisible();
  const x0 = (await b.boundingBox())!.x;
  const [reads, fills] = [g0.bars.length, g0.fills.length];
  g0.oneFail = { status: 500, body: { error: "error", code: "INTERNAL" } };
  await moveEg205(page);
  await expect.poll(() => g0.patches.length).toBe(1);
  await expect.poll(() => g0.ones.length).toBe(1);
  await expect(page.getByRole("status").filter({ hasText: STALE_NOTE })).toBeVisible();
  const again = page.getByRole("button", { name: "読み直す", exact: true });
  await expect(again).toBeVisible();
  // 画面は失敗の表示にならない・全件は読み直さない・棒は前の位置のまま
  await quietFor(page, 500);
  await expect(page.getByRole("button", { name: "もう一度", exact: true })).toHaveCount(0);
  await expect(b).toBeVisible();
  expect([g0.bars.length, g0.fills.length, g0.ones.length]).toEqual([reads, fills, 1]);
  g0.oneFail = null;
  await again.click();
  await expect.poll(() => g0.bars.length).toBe(reads + 1);
  await expect.poll(async () => (await bar(page, "EG-205").boundingBox())!.x - x0).toBeGreaterThan(2 * DAY);
});

test("K1592-UI-016 1 行の読み直しが 429：retry_after_sec＝12 なら、同じ知らせに「送りすぎです。12秒たってから、もう一度お試しください」が付き、［読み直す］は出さない。全件は読み直さない（棒の口・完了の口は増えない）・棒は出たまま", async ({
  page,
}) => {
  const g0 = await setup(page);
  await openGantt(page, g0);
  await expect(bar(page, "EG-205")).toBeVisible();
  const [reads, fills] = [g0.bars.length, g0.fills.length];
  g0.oneFail = { status: 429, body: { error: "rate_limited", code: "RATE_LIMITED", retry_after_sec: 12 } };
  await moveEg205(page);
  await expect.poll(() => g0.ones.length).toBe(1);
  await expect(page.getByRole("status").filter({ hasText: STALE_NOTE })).toBeVisible();
  await expect(page.getByText("送りすぎです。12秒たってから、もう一度お試しください", { exact: true })).toBeVisible();
  await quietFor(page, 500);
  await expect(page.getByRole("button", { name: "読み直す", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "もう一度", exact: true })).toHaveCount(0);
  await expect(bar(page, "EG-205")).toBeVisible();
  expect([g0.bars.length, g0.fills.length, g0.ones.length]).toEqual([reads, fills, 1]);
});

test("K1592-UI-017 帯が［完了］のとき、期限なしの行に日を入れても完了でない棒は残らない：done=true の帯で「EG-150 に日を入れる」→ 11/12 に決めると、1 行の読みは帯の欄つき（done=true・ids）で、答えに無いので EG-150 の棒は出ない。全件は読み直さない", async ({
  page,
}) => {
  const g0 = await setup(page, { extra: [g(150, "来期の提案", null, null)] });
  await openGantt(page, g0, `${PATH}&done=true`);
  await expect(bar(page, "EG-206")).toBeVisible();
  const reads = g0.bars.length;
  expect(lastOf(g0.bars)["done"]).toBe("true");
  await tools(page).getByRole("button", { name: "期限なし 1 件", exact: true }).click();
  await page.getByRole("button", { name: "EG-150 に日を入れる", exact: true }).click();
  const d = page.getByRole("dialog", { name: "期限を決めますか", exact: true });
  await d.getByRole("textbox", { name: "期限", exact: true }).fill("2026-11-12");
  await d.getByRole("textbox", { name: "理由", exact: true }).fill("来期の提案日を決めた");
  await d.getByRole("button", { name: "11/12 にする", exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect.poll(() => g0.patches.length).toBe(1);
  await expect.poll(() => g0.ones.length).toBe(1);
  expect(queryOf(g0.ones[0]!)).toEqual({
    view: "all",
    scope_id: SALES,
    done: "true",
    ids: idOf(150),
    fields: "start_on",
    limit: "1",
  });
  await quietFor(page, 500);
  await expect(bar(page, "EG-150")).toHaveCount(0);
  await expect(bar(page, "EG-206")).toBeVisible();
  expect(g0.bars.length).toBe(reads);
  expect(g0.fills.length).toBe(0);
});

test("K1592-UI-018 同じ行を続けて動かす：1 回目の 1 行の読みの答えを待っている間にもう一度動かすと、1 回目の読みは取り消され（網の上で止まる）、後から届いても棒は 2 回目の位置のまま（古い答えが新しい答えを上書きしない）", async ({
  page,
}) => {
  const g0 = await setup(page);
  const first = gate();
  const stopped: URL[] = [];
  page.on("requestfailed", (req) => {
    const u = new URL(req.url());
    if (/\/api\/v1\/tickets$/.test(u.pathname) && u.searchParams.get("ids") === idOf(205)) stopped.push(u);
  });
  // 1 回目の 1 行の読みだけ、答えを止める
  await page.route(
    (u) => /\/api\/v1\/tickets$/.test(u.pathname) && u.searchParams.get("ids") === idOf(205),
    async (route) => {
      if (stopped.length === 0 && g0.patches.length === 1) await first.wait;
      await route.fallback();
    },
  );
  await openGantt(page, g0);
  const b = bar(page, "EG-205");
  await expect(b).toBeVisible();
  const x0 = (await b.boundingBox())!.x;
  await moveEg205(page);
  await expect.poll(() => g0.patches.length).toBe(1);
  // 2 回目：手元の行はまだ前の位置（期限 11/10）なので、6 日後ろへ動かして 11/16（月）にする
  await dragBar(page, bar(page, "EG-205"), 6 * DAY);
  await moveDlg(page).getByRole("textbox", { name: "理由", exact: true }).fill("さらに後ろへ");
  await moveDlg(page).getByRole("button", { name: "11/16 にする", exact: true }).click();
  await expect(moveDlg(page)).toHaveCount(0);
  await expect.poll(() => g0.patches.length).toBe(2);
  await expect.poll(() => stopped.length).toBe(1);
  await expect.poll(async () => (await bar(page, "EG-205").boundingBox())!.x - x0).toBeGreaterThan(5 * DAY);
  first.open();
  await quietFor(page, 500);
  expect((await bar(page, "EG-205").boundingBox())!.x - x0).toBeGreaterThan(5 * DAY);
  await expect(page.getByRole("status").filter({ hasText: STALE_NOTE })).toHaveCount(0);
});

test("K1592-UI-019 週・月の目盛りでも切った端の点線と矢印が見える：期間の最後の日（11/22）から始まる絞り込みの外の親（見えている分が 1 日）でも、日・週・月のどの目盛りでも点線の帯は幅 16 以上・矢印は幅 16 で見え、帯と矢印は重ならず、期間の端（本体の横に送る箱の中身）からも自分の行からもはみ出さない。両端で切った親・右の端で切った親も同じ", async ({
  page,
}) => {
  // EG-203（鈴木）だけが答え。その親 EG-202（11/2〜12/18）・EG-201（10/19〜1/29）に加えて、
  // 期間の最後の日 11/22 から始まる親 EG-210（11/22〜1/29）の子 EG-211（鈴木・11/9〜11/11）を足す
  const late = g(210, "来期の準備", "2026-11-22", "2027-01-29");
  const kid = g(211, "準備の下調べ", "2026-11-09", "2026-11-11", { parent: 210, who: SUZUKI_P });
  const g0 = await setup(page, {
    extra: [late, kid],
    rows: (q) =>
      q.get("assignee_ids") === SUZUKI ? [...ALL, kid].filter((r) => ["EG-203", "EG-211"].includes(r.number)) : ALL,
  });
  await openGantt(page, g0, `${PATH}&assignee_ids=${SUZUKI}`);
  await expect(bar(page, "EG-203")).toBeVisible();
  await expect(page.locator(".k-f7-gantt-bar[data-ctx]")).toHaveCount(3);
  for (const name of ["日", "週", "月"] as const) {
    await scaleBtn(page, name).click();
    await expect(scaleBtn(page, name)).toHaveAttribute("aria-pressed", "true");
    await expect(ctxBody(page, "EG-210")).toHaveAttribute("data-clip", "end");
    await scrollChart(page, -1);
    await expect(clipMark(page, "EG-210", "end")).toBeVisible();
    const boxes = await clipBoxes(page);
    expect(
      boxes.map((c) => c.title).filter((t) => t.includes("EG-210")),
      name,
    ).toHaveLength(1);
    expect(boxes.length, name).toBeGreaterThanOrEqual(2);
    for (const c of boxes) expectClipShown(c, `${name}・${c.title.split("\n")[0]}`);
  }
});

test("K1592-MK-001 モック /dev/mock/f7/f7-gantt-ctx：絞り込みの外の親の行に「絞り込みの外」の札・点線の棒（data-ctx）・凡例に「絞り込みの外の親」と件数の字・道具に「前へ」「次へ」は無い", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dev/mock/f7/f7-gantt-ctx");
  await expect(chips(page).first()).toBeVisible();
  await expect(page.locator(".k-f7-gantt-bar[data-ctx]").first()).toBeAttached();
  // 切った端の矢印（両端で切った親 1 つ＋右の端で切った親 1 つ＝3 つ）
  await expect(page.locator(".k-f7-gantt-bar[data-ctx] .k-f7-gantt-clip")).toHaveCount(3);
  await expect(legend(page)).toContainText("絞り込みの外の親");
  await expect(legend(page)).toContainText("ほかに絞り込みの外の親");
  for (const name of ["前へ", "次へ"]) await expect(tools(page).getByRole("button", { name }), name).toHaveCount(0);
});

test("K1592-MK-002 モック /dev/mock/f7/f7-gantt-ctx の週の目盛り：［週］を押すと、切った端のある絞り込みの外の親（両端・右の端）は点線の帯が幅 16 以上・矢印が見え、帯と矢印は重ならず、期間の端からも行からもはみ出さない（月の目盛りは実の画面の K1592-UI-019 が見る・モックの親は 8 日分しか無いので月では描けない）", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dev/mock/f7/f7-gantt-ctx");
  await expect(chips(page).first()).toBeVisible();
  await scaleBtn(page, "週").click();
  await expect(scaleBtn(page, "週")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".k-f7-gantt-bar[data-ctx][data-clip] .k-f7-gantt-clip")).toHaveCount(3);
  const boxes = await clipBoxes(page);
  expect(boxes.map((c) => c.clip).sort()).toEqual(["both", "end"]);
  for (const c of boxes) expectClipShown(c, `週・${c.title.split("\n")[0]}`);
});
