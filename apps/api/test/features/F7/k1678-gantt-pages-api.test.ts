// K-1678「ガントの行を、API が木の並びで 50 件ずつ返す」の口の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1678-API-…）は 11_tickets/K-1678.md の表の行に 1 対 1 で結ぶ。土台は K-472 の list.harness.ts。
//
// 試験が決める形：
//   GET /api/v1/tickets?gantt=true：絞り込みに合う期限のある行と、その親を、木の並びで返す。行に tree（K-1675 と同じ）と span = { start, end }、
//     meta に tree = { total, context_total } と period = { from, to }（0 件は null）が付く。続きは cursor
//   付けない・gantt=false・空の値は前と同じ答え
// 出る行・親子・棒の範囲・期間の正しい答えは、今のガントの画面の読み方（readBars → treeOf・K-1592）で同じ DB から作って比べる。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { periodOf, treeOf, type Row } from "../../../../web/features/F7/gantt/gantt-period.js";
import { readBars } from "../../../../web/features/F7/gantt/gantt-read.js";
import {
  expectUnreadableCursor,
  fieldsOf,
  ids,
  jst,
  list,
  listOk,
  make as makeT,
  makeWorld,
  outsideGroup,
  setCols,
  setStage,
  setupList,
  type Fixture,
  type Item,
  type Page,
  type Person,
  type World,
} from "./list.harness.js";

interface RowTree {
  depth: number;
  parent_id: string | null;
  child_count: number;
  context: boolean;
}
interface Span {
  start: string;
  end: string;
}
interface GanttPage extends Page {
  meta: Page["meta"] & {
    tree?: { total: number; context_total: number };
    period?: { from: string; to: string } | null;
  };
}

let f: Fixture;
beforeAll(async () => {
  f = await setupList();
}, 60_000);
afterAll(async () => {
  await f?.close();
});

const TODAY = jst(0);
const treeOfRow = (r: Item): RowTree => r["tree"] as RowTree;
const spanOfRow = (r: Item): Span => r["span"] as Span;
const page = (who: Person, q: string): Promise<GanttPage> => listOk(f, who, q);
const more = (q: string, cursor: string | null): string => (cursor ? `${q}&cursor=${encodeURIComponent(cursor)}` : q);
const words = (s: string): string => encodeURIComponent(s);

/** ガントの行を最後まで読む（どの頁の meta も同じ件数と期間か見る） */
async function readGantt(who: Person, q: string, limit: number) {
  const rows: Item[] = [];
  const metas: string[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 200; i += 1) {
    const p = await page(who, more(`${q}&gantt=true&limit=${limit}`, cursor));
    if (i > 0) expect(p.data.length, "続きの頁が空").toBeGreaterThan(0);
    rows.push(...p.data);
    metas.push(JSON.stringify([p.meta.tree, p.meta.period]));
    cursor = p.meta.next_cursor;
    if (!cursor) {
      expect(new Set(metas).size, "頁ごとに件数か期間が違う").toBe(1);
      return { rows, order: rows.map((r) => r.id), tree: p.meta.tree!, period: p.meta.period! };
    }
  }
  throw new Error("次の分が終わらない");
}
const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : 1);
/** 今の画面の読み方（完了以外と完了を全部読む → 親を ids で読む → treeOf）と、出る行・親子・外の親・棒の範囲・件数・期間が同じ */
async function same(who: Person, q: string, limit: number): Promise<Awaited<ReturnType<typeof readGantt>>> {
  const got = await readGantt(who, q, limit);
  const base = Object.fromEntries(new URLSearchParams(q));
  const bars = await readBars(async (query) => {
    const p = await page(who, new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])).toString());
    return { rows: p.data as Row[], cursor: p.meta.next_cursor };
  }, base);
  const web = treeOf(bars.rows, bars.parents);
  const label = `${q}・${limit} 行ずつ`;
  expect(new Set(got.order).size, label).toBe(got.order.length);
  expect(
    got.rows
      .map((r) => ({
        id: r.id,
        parent: treeOfRow(r).parent_id,
        kids: treeOfRow(r).child_count > 0,
        ctx: treeOfRow(r).context,
        ...spanOfRow(r),
      }))
      .sort(byId),
    label,
  ).toEqual(
    web
      .map((n) => ({ id: n.id, parent: n.parentId || null, kids: n.parent, ctx: n.ctx, start: n.start, end: n.end }))
      .sort(byId),
  );
  expect(got.tree, label).toEqual({
    total: web.filter((n) => !n.ctx).length,
    context_total: web.filter((n) => n.ctx).length,
  });
  const spans = bars.rows.flatMap((r) => {
    const due = r["due_on"] as string | null;
    return due ? [{ start: (r["start_on"] as string | null) ?? due, end: due }] : [];
  });
  expect(got.period === null, label).toBe(spans.length === 0);
  const mine = got.period ? [{ start: got.period.from, end: got.period.to }] : [];
  expect(periodOf(mine, TODAY, "day"), label).toEqual(periodOf(spans, TODAY, "day"));
  return got;
}

const at = (n: number): string => new Date(Date.UTC(2026, 10, 1, 0, n)).toISOString();
/** チケットを 1 件作り、期限・開始を管理の接続で直す（今日からの日の数・null は無し） */
async function put(
  w: World,
  o: Parameters<typeof makeT>[2],
  due: number | null,
  start: number | null = null,
  cols: Record<string, unknown> = {},
): Promise<string> {
  const t = await makeT(f, w, o);
  await setCols(f, t.id, {
    due_on: due === null ? null : jst(due),
    start_on: start === null ? null : jst(start),
    ...cols,
  });
  return t.id;
}

/** 期限の無い親 a（子 a1・完了の子 a2・その子 a21）・期限のある親 b（子 b1 は b の外まで）・完了 c と d・単独 e・見えない親の子 h・期限の無い単独 n */
async function stand() {
  const w = await makeWorld(f, "GT");
  const outside = await outsideGroup(f, w);
  const acct = await f.person(w.tenantId, outside, { name: "経理の人", ticketAbility: "edit" });
  const a = await put(w, { title: "公開の準備" }, null, null);
  const a1 = await put(w, { title: "料金の表", parent: a }, 5, 2);
  const a2 = await put(w, { title: "公開の案内", parent: a, assignee: w.mate }, 8);
  const a21 = await put(w, { title: "料金の案内", parent: a2 }, 20, 1);
  const b = await put(w, { title: "請求の直し" }, 3, 1);
  const b1 = await put(w, { title: "料金の請求", parent: b }, 30, 0);
  const c = await put(w, { title: "料金だけ" }, 4);
  const d = await put(w, { title: "済んだ物" }, 10, 9);
  const e = await put(w, { title: "単独", assignee: w.mate }, 1);
  const n = await put(w, { title: "期限の無い料金" }, null, 1);
  const hidden = await makeT(f, { ...w, me: acct }, { scope: outside, assignee: acct, title: "見えない親" });
  const h = await put(w, { title: "見えない親の子" }, 6, null, { parent_ticket_id: hidden.id });
  for (const id of [a2, c, d]) await setStage(f, id, "done");
  return { w, a, a1, a2, a21, b, b1, c, d, e, n, h, hidden: hidden.id, acct, outside };
}

describe("K-1678 ガントの行（gantt=true）", () => {
  it("K1678-API-001 並び・段・棒の範囲・件数・期間：完了でない物が期限の早い順に先・完了は期限の新しい順に後ろ・期限の無い単独は出ない。1・2・3・50 行ずつのどれでも同じ", async () => {
    const x = await stand();
    for (const limit of [1, 2, 3, 50]) {
      const got = await readGantt(x.w.me, "view=all&fields=start_on", limit);
      expect(got.order, `${limit} 行ずつ`).toEqual([x.e, x.b, x.b1, x.a, x.a1, x.a2, x.a21, x.h, x.d, x.c]);
      expect(got.rows.map((r) => treeOfRow(r).depth)).toEqual([0, 0, 1, 0, 1, 1, 2, 0, 0, 0]);
      const span = new Map(got.rows.map((r) => [r.id, spanOfRow(r)]));
      expect(span.get(x.a)).toEqual({ start: jst(2), end: jst(8) }); // 期限の無い親：子の範囲
      expect(span.get(x.b)).toEqual({ start: jst(1), end: jst(3) }); // 期限のある親：自分の日付のまま
      expect(span.get(x.e)).toEqual({ start: jst(1), end: jst(1) }); // 開始が無ければ期限
      expect(got.tree).toEqual({ total: 10, context_total: 0 });
      expect(got.period).toEqual({ from: jst(0), to: jst(30) });
    }
  }, 60_000);

  it("K1678-API-002 絞り込みなし／あり（言葉・完了を除く・完了だけ・担当・期限の範囲・グループ・自分に関わるもの）で、出る行・親子・外の親・棒の範囲・件数・期間が、今の画面の読み方と同じ", async () => {
    const x = await stand();
    for (const band of [
      "view=all",
      `view=all&q=${words("料金")}`,
      "view=all&done=false",
      "view=all&done=true",
      `view=all&assignee_id=${x.w.mate.id}`,
      `view=all&due_from=${jst(4)}&due_to=${jst(8)}`,
      `view=all&scope_id=${x.w.root}`,
      "view=mine",
    ])
      for (const limit of [2, 50]) await same(x.w.me, band, limit);
  }, 60_000);

  it("K1678-API-003 絞り込みの外の親：行に出て context が真・自分の期限があれば自分の範囲・件数は context_total に数え、期間には入れない。合う期限の無い親は total に数える", async () => {
    const x = await stand();
    const got = await same(x.w.me, `view=all&q=${words("料金")}`, 50);
    const row = (id: string): Item => got.rows.find((r) => r.id === id)!;
    expect(got.order).toEqual([x.a, x.a1, x.a2, x.a21, x.b, x.b1, x.c]);
    for (const id of [x.a, x.a2, x.b]) expect(treeOfRow(row(id)).context).toBe(true);
    expect(spanOfRow(row(x.a2))).toEqual({ start: jst(8), end: jst(8) });
    expect(got.tree).toEqual({ total: 4, context_total: 3 });
    const kept = await same(x.w.me, `view=all&q=${words("公開")}`, 50); // a と a2 だけが合う
    expect(kept.order).toEqual([x.a, x.a2]);
    expect(kept.tree).toEqual({ total: 2, context_total: 0 });
    expect(kept.period).toEqual({ from: jst(8), to: jst(8) });
    await setCols(f, x.b, { due_on: jst(400), start_on: jst(-400) }); // 外の親がどれだけ長くても期間は広がらない
    const again = await same(x.w.me, `view=all&q=${words("請求")}&due_from=${jst(30)}&due_to=${jst(30)}`, 50);
    expect(again.order).toEqual([x.b, x.b1]);
    expect(again.period).toEqual({ from: jst(0), to: jst(30) });
  }, 60_000);

  it("K1678-API-004 見えない物は数えない：見えない親はたどらず子を一番上に。一部だけ見える人・担当だけの人・別の会社の人・ほかの人の下書きは、行・件数・期間・親の範囲のどれにも入らない", async () => {
    const x = await stand();
    const me = await same(x.w.me, "view=all", 3);
    expect(me.order).not.toContain(x.hidden);
    expect(treeOfRow(me.rows.find((r) => r.id === x.h)!)).toMatchObject({ depth: 0, parent_id: null });
    await setCols(f, x.b1, { scope_id: x.outside, assignee_member_id: x.acct.id }); // 期間の端（0〜30 日）の行を見えなくする
    await setCols(f, x.a1, { scope_id: x.outside, assignee_member_id: x.acct.id }); // 期限の無い親の範囲を決めていた子も
    const less = await same(x.w.me, "view=all", 3);
    expect(less.tree.total).toBe(8);
    expect(less.period).toEqual({ from: jst(1), to: jst(20) });
    expect(spanOfRow(less.rows.find((r) => r.id === x.a)!)).toEqual({ start: jst(8), end: jst(8) });
    const acct = await same(x.acct, "view=all", 3);
    expect(new Set(acct.order)).toEqual(new Set([x.hidden, x.b1, x.a1]));
    const draft = (
      await f.admin.query<{ id: string }>(
        "insert into ticket_imports (tenant_id, uploaded_by, scope_id, source) values ($1, $2, $3, 'generic') returning id",
        [x.w.tenantId, x.w.mate.id, x.w.root],
      )
    ).rows[0]!.id;
    const hiddenDraft = await put(x.w, { parent: x.a }, 90, 40, { draft_import_id: draft });
    expect(await same(x.w.me, "view=all", 3)).toEqual(less);
    expect((await same(x.w.mate, "view=all", 3)).order).toContain(hiddenDraft);
    const other = await makeWorld(f, "GO");
    const only = await put(other, {}, 2);
    expect((await same(other.me, "view=all", 3)).order).toEqual([only]);
  }, 60_000);

  it("K1678-API-005 50 行の境目が家族の途中：期限の無い親と 60 人の子の 1 頁目は親と子 49。親の範囲・子の数・件数・期間は 1 頁目から、まだ返していない分も入れた値", async () => {
    const w = await makeWorld(f, "GP");
    const top = await put(w, {}, null);
    const kids: string[] = [];
    for (let i = 0; i < 60; i += 1) kids.push(await put(w, { parent: top }, i + 1, i === 59 ? -7 : null));
    const last = await put(w, {}, 70);
    const first = await page(w.me, "view=all&gantt=true");
    expect(ids(first)).toEqual([top, ...kids.slice(0, 49)]);
    expect(treeOfRow(first.data[0]!)).toEqual({ depth: 0, parent_id: null, child_count: 60, context: false });
    expect(spanOfRow(first.data[0]!)).toEqual({ start: jst(-7), end: jst(60) });
    const second = await page(w.me, more("view=all&gantt=true", first.meta.next_cursor));
    expect(ids(second)).toEqual([...kids.slice(49), last]);
    expect(treeOfRow(second.data[0]!)).toEqual({ depth: 1, parent_id: top, child_count: 0, context: false });
    expect(second.meta.next_cursor).toBeNull();
    for (const p of [first, second]) {
      expect(p.meta.tree).toEqual({ total: 62, context_total: 0 });
      expect(p.meta.period).toEqual({ from: jst(-7), to: jst(70) });
    }
  }, 60_000);

  it("K1678-API-006 付けない・gantt=false・空の値：行にも meta にも span・period・tree の鍵が無く、並び・行・続きの鍵まで付けない時と同じ（tree=true と一緒でも同じ）。gantt=true の行は、tree と span を除くと一覧の行と同じ", async () => {
    const x = await stand();
    const q = "view=all&sort=due_on&fields=start_on,priority&limit=4";
    const plain = await page(x.w.me, q);
    expect(Object.keys(plain.meta)).toEqual(["next_cursor"]);
    for (const r of plain.data) for (const key of ["tree", "span"]) expect(Object.keys(r)).not.toContain(key);
    const tree = await page(x.w.me, `${q}&tree=true`);
    expect(Object.keys(tree.meta).sort()).toEqual(["next_cursor", "tree"]);
    for (const r of tree.data) expect(Object.keys(r)).not.toContain("span");
    for (const off of ["&gantt=false", "&gantt="]) {
      expect(await page(x.w.me, q + off), off).toEqual(plain);
      expect(await page(x.w.me, `${q}&tree=true${off}`), off).toEqual(tree);
    }
    const flat = await page(x.w.me, "view=all&fields=start_on,priority&limit=100");
    const byKey = new Map(flat.data.map((r) => [r.id, r]));
    const got = await page(x.w.me, "view=all&fields=start_on,priority&limit=100&gantt=true");
    expect(got.data.length).toBe(10);
    for (const row of got.data)
      expect(Object.fromEntries(Object.entries(row).filter(([k]) => k !== "tree" && k !== "span"))).toEqual(
        byKey.get(row.id),
      );
  });

  it("K1678-API-007 0 件（当たる物が無い・期限の無い物だけ）：data は空・件数は 0 と 0・期間は null・続きの鍵は null。自分に関わるものの 1 回目は数の札も付く（前と同じ数）・続きには付かない", async () => {
    const x = await stand();
    const empty = { data: [], meta: { next_cursor: null, tree: { total: 0, context_total: 0 }, period: null } };
    expect(await page(x.w.me, `view=all&gantt=true&q=${words("どこにも無い言葉")}`)).toEqual(empty);
    expect(await page(x.w.me, "view=all&gantt=true&due=none")).toEqual(empty);
    const counts = (await page(x.w.me, "view=mine")).meta.counts;
    expect(counts).toBeTruthy();
    const first = await page(x.w.me, "view=mine&gantt=true&limit=2");
    expect(first.meta.counts).toEqual(counts);
    const next = await page(x.w.me, more("view=mine&gantt=true&limit=2", first.meta.next_cursor));
    expect(next.meta).not.toHaveProperty("counts");
    const none = await page(x.w.me, `view=mine&gantt=true&q=${words("どこにも無い言葉")}`);
    expect(none).toEqual({ data: [], meta: { ...empty.meta, counts } });
  });

  it("K1678-API-008 形と鍵：gantt が true・false 以外は 422（欄 gantt）。sort と tree は一緒に付けても見ない。読めない鍵・別の view・平らな鍵・tree=true の鍵を付けると 409・E-LST-001（逆も）", async () => {
    const x = await stand();
    for (const bad of ["1", "yes", "TRUE"]) {
      const r = await list(f, x.w.me, `view=all&gantt=${bad}`);
      expect(r.status, bad).toBe(422);
      expect(await fieldsOf(r), bad).toContain("gantt");
    }
    const first = await page(x.w.me, "view=all&gantt=true&limit=2");
    for (const extra of ["&sort=created_at", "&sort=due_on_desc", "&tree=true", "&tree=false"])
      expect(await page(x.w.me, `view=all&gantt=true&limit=2${extra}`), extra).toEqual(first);
    const key = first.meta.next_cursor!;
    expect(key).toMatch(/^[A-Za-z0-9_-]{1,200}$/);
    const second = await page(x.w.me, more("view=all&gantt=true&limit=2", key));
    expect(await page(x.w.me, more("view=all&gantt=true&limit=2&sort=start_on", key))).toEqual(second);
    const treeKey = (await page(x.w.me, "view=all&tree=true&sort=due_on&limit=2")).meta.next_cursor!;
    const flatKey = (await page(x.w.me, "view=all&sort=due_on&limit=2")).meta.next_cursor!;
    for (const [label, q] of [
      ["読めない鍵", "view=all&gantt=true&cursor=abc"],
      ["別の view", `view=mine&gantt=true&cursor=${key}`],
      ["平らな鍵をガントに", `view=all&gantt=true&sort=due_on&cursor=${flatKey}`],
      ["木の鍵をガントに", `view=all&gantt=true&sort=due_on&cursor=${treeKey}`],
      ["ガントの鍵を木に", `view=all&tree=true&sort=due_on&cursor=${key}`],
      ["ガントの鍵を平らに", `view=all&sort=due_on&cursor=${key}`],
    ] as const)
      await expectUnreadableCursor(await list(f, x.w.me, q), label);
  });

  it("K1678-API-009 途中で足された・消えた・完了になった：1 頁目の後に、最後に返した行の削除・新しい行・まだ返していない行の完了があっても、続きに返した行は 2 回出ず、ほかの行は全部出る", async () => {
    const x = await stand();
    const all = (await readGantt(x.w.me, "view=all", 50)).order;
    const first = await page(x.w.me, "view=all&gantt=true&limit=5");
    const seen = ids(first);
    await setCols(f, seen[4]!, { deleted_at: new Date().toISOString() });
    await setStage(f, x.h, "done");
    const added = await put(x.w, { title: "後から" }, 25);
    const rest: string[] = [];
    let cursor = first.meta.next_cursor;
    while (cursor) {
      const p = await page(x.w.me, more("view=all&gantt=true&limit=2", cursor));
      rest.push(...ids(p));
      cursor = p.meta.next_cursor;
    }
    expect(rest).toEqual([x.a2, x.a21, added, x.d, x.h, x.c]);
    expect(new Set([...seen, ...rest])).toEqual(new Set([...all, added]));
  });

  it("K1678-API-010 ゲスト（取引先の人）・運営の人は gantt=true でも 403・ログインなしは 401", async () => {
    const w = await makeWorld(f, "GG");
    await put(w, {}, 1);
    for (const role of ["client", "ops"] as const) {
      const r = await f.req("GET", "/tickets?view=all&gantt=true", { headers: f.as(w.me, role) });
      expect(r.status, role).toBe(403);
    }
    expect((await f.req("GET", "/tickets?view=all&gantt=true")).status).toBe(401);
  });

  it("K1678-API-011 深い段と輪：一番下だけに期限がある 6 段では親を 4 つ上まで出す（今の画面と同じ）。輪は止まって答え、範囲の無い親は出さない", async () => {
    const w = await makeWorld(f, "GL");
    let parent: string | null = null;
    const deep: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      parent = await put(w, {}, i === 5 ? 9 : null, i === 5 ? 4 : null, { parent_ticket_id: parent });
      deep.push(parent);
    }
    const got = await same(w.me, "view=all", 2);
    expect(got.order).toEqual(deep.slice(1));
    for (const r of got.rows) expect(spanOfRow(r)).toEqual({ start: jst(4), end: jst(9) });
    const loop = await makeWorld(f, "GM");
    const a = await put(loop, {}, null);
    const b = await put(loop, {}, 2, null, { parent_ticket_id: a });
    await setCols(f, a, { parent_ticket_id: b });
    const cut = await readGantt(loop.me, "view=all", 2);
    expect(cut.order).toEqual([b]);
    expect(cut.tree).toEqual({ total: 1, context_total: 0 });
  });
});
