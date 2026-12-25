// K-1678「ガントの行を、API が木の並びで 50 件ずつ返す」の純粋な関数の試験（DB なし）。
// テストの名前の頭の行 ID（K1678-UN-…）は 11_tickets/K-1678.md の表の行に 1 対 1 で結ぶ。
//
// 見ること：features/F4/ticket-list/gantt.ts の buildGantt（出る行・棒の範囲・期間）が、今のガントの画面（apps/web の gantt-period の treeOf・periodOf・K-1592）と
//   同じ行・親子・範囲・期間になる（並びは決めが変わったので比べず、ここで決めた順を見る）。続きの鍵と、問い合わせ gantt の確かめ。
import { describe, expect, it } from "vitest";
import { buildGantt, type Gantt, type GanttBone } from "../../../src/features/F4/ticket-list/gantt.js";
import { parseListQuery } from "../../../src/features/F4/ticket-list/query.js";
import { buildTree, decodeTreeCursor, encodeTreeCursor, pageOf } from "../../../src/features/F4/ticket-list/tree.js";
import { periodOf, treeOf, type Row } from "../../../../web/features/F7/gantt/gantt-period.js";

const DAY_MS = 86_400_000;
/** 完了の行の位置：hooks.ts の式と同じ形（完了でない行より必ず後ろ・期限の新しい順） */
const DONE_AT = 1e10;
/** 番号から uuid（番号の順と id の順が同じ） */
const uid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const num = (id: string): number => parseInt(id.slice(-12), 16);
/** 2026-12-01 から n 日目 */
const day = (n: number): string => new Date(Date.UTC(2026, 11, 1 + n)).toISOString().slice(0, 10);

/** チケット 1 件（due・start は 2026-12-01 からの日の数・null は無し） */
interface Ticket {
  n: number;
  due: number | null;
  start?: number | null;
  parent?: number | null;
  done?: boolean;
  updated?: number;
  /** 絞り込みに合わない（見える） */
  out?: boolean;
}
const bone = (t: Ticket): GanttBone => {
  const due = t.due === null ? null : day(t.due);
  const days = due === null ? null : Date.parse(due) / DAY_MS;
  return {
    id: uid(t.n),
    parentId: t.parent === null || t.parent === undefined ? null : uid(t.parent),
    context: t.out === true,
    k0: days === null || t.out ? null : t.done ? DONE_AT - days : days,
    k1: t.out ? 0 : (t.updated ?? 0),
    start: t.start === null || t.start === undefined ? null : day(t.start),
    due,
  };
};
/** hooks.ts の 1 本目の文と同じ選び方：絞り込みに合う期限のある行と、そこから 4 つ上までの見える親（在る物だけ） */
function bonesOf(all: readonly Ticket[]): GanttBone[] {
  const byN = new Map(all.map((t) => [t.n, t]));
  const seeds = all.filter((t) => !t.out && t.due !== null);
  const shown = new Set(seeds.map((t) => t.n));
  for (const s of seeds) {
    let p = s.parent ?? null;
    for (let up = 1; up < 5 && p !== null && byN.has(p); up += 1) {
      shown.add(p);
      p = byN.get(p)!.parent ?? null;
    }
  }
  return all.filter((t) => shown.has(t.n)).map(bone);
}
const gantt = (all: readonly Ticket[]): Gantt => buildGantt(bonesOf(all));
const order = (g: Gantt): string[] => g.tree.rows.map((r) => `${num(r.id)}:${r.depth}${r.context ? "*" : ""}`);
const spanAt = (g: Gantt, n: number) => g.spans.get(uid(n));

/** 今の画面：答え（合う行・期限の無い物も）と ids で読んだ親 → treeOf。行の順は比べないので id の順にそろえる */
const webRow = (t: Ticket): Row => {
  const b = bone(t);
  return { id: b.id, parent_ticket_id: b.parentId, due_on: b.due, start_on: b.start };
};
const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : 1);
const webGantt = (all: readonly Ticket[]) =>
  treeOf(all.filter((t) => !t.out).map(webRow), all.filter((t) => t.out).map(webRow))
    .map((n) => ({ id: n.id, parentId: n.parentId || null, parent: n.parent, ctx: n.ctx, start: n.start, end: n.end }))
    .sort(byId);
const apiGantt = (g: Gantt) =>
  g.tree.rows
    .map((r) => ({ id: r.id, parentId: r.parentId, parent: r.childCount > 0, ctx: r.context, ...g.spans.get(r.id)! }))
    .sort(byId);
/** 今の画面の期間の材料（gantt-view.tsx の spansOf：絞り込みに合う期限のある行・開始が無ければ期限） */
const webSpans = (all: readonly Ticket[]) =>
  all
    .filter((t) => !t.out && t.due !== null)
    .map(bone)
    .map((b) => ({ start: b.start ?? b.due!, end: b.due! }));

/** 種つきの乱数（同じ種なら同じ組） */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}
/** 組を 1 つ作る：親は手前の行か無し（輪にならない）・見えない親・期限の無い行・開始の無い行・開始が期限より後の行・完了・絞り込みに合わない行を混ぜる */
function family(seed: number, n: number): Ticket[] {
  const rnd = random(seed);
  return Array.from({ length: n }, (_, i): Ticket => {
    const r = rnd();
    const parent = r < 0.25 || i === 0 ? null : r > 0.95 ? 9000 + i : Math.floor(rnd() * i);
    const due = rnd() < 0.35 ? null : Math.floor(rnd() * 12);
    const start = rnd() < 0.4 ? null : Math.floor(rnd() * 14) - 6;
    const [done, updated, out] = [rnd() < 0.4, Math.floor(rnd() * 3), rnd() < 0.35];
    return { n: i + 1, parent: parent === null ? null : parent + 1, due, start, done, updated, out };
  });
}
/** 切り目ごとに鍵を文字にして続きを読む */
function readAll(g: Gantt, limit: number): string[] {
  const out: string[] = [];
  let cursor: string | null = null;
  for (let i = 0; i <= g.tree.rows.length; i += 1) {
    const c = cursor === null ? null : decodeTreeCursor(cursor, "all", "gantt");
    if (cursor !== null) expect(c, "自分の出した鍵が読めない").not.toBeNull();
    const p = pageOf(g.tree, c, limit);
    out.push(...p.rows.map((r) => r.id));
    if (!p.more) return out;
    cursor = encodeTreeCursor(g.tree, p.rows[p.rows.length - 1]!, "all", "gantt");
  }
  throw new Error("続きが終わらない");
}

describe("K-1678 ガントの行・棒の範囲・期間", () => {
  it("K1678-UN-001 並び：完了でない行が先で期限の早い順・完了は後ろで期限の新しい順・同じなら更新の新しい順 → id。親の位置は自分と出ている子孫の中で一番先の行", () => {
    const g = gantt([
      { n: 1, due: 9, done: true },
      { n: 2, due: 4, done: true },
      { n: 3, due: 6 },
      { n: 4, due: 6, updated: 5 },
      { n: 5, due: 6 },
      { n: 6, due: 1, done: true },
      { n: 7, due: 8, parent: 6 },
      { n: 8, due: 2, done: true, parent: 6 },
      { n: 9, due: null },
      { n: 10, due: 7, parent: 9 },
    ]);
    expect(order(g)).toEqual(["4:0", "3:0", "5:0", "9:0", "10:1", "6:0", "7:1", "8:1", "1:0", "2:0"]);
  });

  it("K1678-UN-002 種を変えた 400 組（見えない親・期限の無い親・開始の無い行・開始が期限より後の行・完了・絞り込みの外の親）で、出る行・親子・外の親の印・棒の範囲・期間が今の画面の treeOf・periodOf と同じ。件数は合う行と外の親の数", () => {
    for (let seed = 1; seed <= 400; seed += 1) {
      const all = family(seed, 40);
      const g = gantt(all);
      const web = webGantt(all);
      expect(apiGantt(g), `種 ${seed}`).toEqual(web);
      expect([g.tree.total, g.tree.contextTotal], `種 ${seed}`).toEqual([
        web.filter((r) => !r.ctx).length,
        web.filter((r) => r.ctx).length,
      ]);
      const mine = g.period ? [{ start: g.period.from, end: g.period.to }] : [];
      for (const scale of ["day", "month"] as const)
        for (const today of [day(3), day(-200), day(200)])
          expect(periodOf(mine, today, scale), `種 ${seed}`).toEqual(periodOf(webSpans(all), today, scale));
    }
  });

  it("K1678-UN-003 棒の範囲：期限のある親は自分の日付のまま（子に合わせて伸ばさない）・期限の無い親は子の範囲を合わせた物・開始が無ければ期限。期限のある子の下の孫は、期限の無い親の範囲に入らない（今の画面と同じ）", () => {
    const g = gantt([
      { n: 1, due: null, start: -5 },
      { n: 2, due: 4, start: 2, parent: 1 },
      { n: 3, due: 9, parent: 1 },
      { n: 4, due: 30, start: 0, parent: 3 },
      { n: 5, due: 6, start: 5 },
      { n: 6, due: 20, start: 1, parent: 5 },
    ]);
    expect(spanAt(g, 1)).toEqual({ start: day(2), end: day(9) });
    expect(spanAt(g, 3)).toEqual({ start: day(9), end: day(9) });
    expect(spanAt(g, 5)).toEqual({ start: day(5), end: day(6) });
    expect(g.period).toEqual({ from: day(0), to: day(30) });
  });

  it("K1678-UN-004 期間：絞り込みの外の親の日付は入れない・開始が期限より後の行は小さい方と大きい方・期限のある行が無ければ行も期間も無い（null）", () => {
    const g = gantt([
      { n: 1, due: 90, start: -90, out: true },
      { n: 2, due: 3, start: 8, parent: 1 },
    ]);
    expect(order(g)).toEqual(["1:0*", "2:1"]);
    expect(g.period).toEqual({ from: day(3), to: day(8) });
    expect(spanAt(g, 1)).toEqual({ start: day(-90), end: day(90) });
    const none = gantt([
      { n: 1, due: null },
      { n: 2, due: null, parent: 1 },
    ]);
    expect([none.tree.rows, none.period, none.tree.total]).toEqual([[], null, 0]);
  });

  it("K1678-UN-005 輪：一番先の行の親を切って止まる。切った後に期限のある子孫が残らない親は、出す範囲が無いので行にも件数にも入れない", () => {
    expect(
      order(
        gantt([
          { n: 1, due: 4, parent: 2 },
          { n: 2, due: 2, parent: 1 },
        ]),
      ),
    ).toEqual(["2:0", "1:1"]);
    const g = gantt([
      { n: 1, due: null, parent: 2 },
      { n: 2, due: 2, parent: 1 },
    ]);
    expect(order(g)).toEqual(["2:0"]);
    expect([g.tree.total, g.tree.rows[0]!.childCount]).toEqual([1, 0]);
  });
});

describe("K-1678 続きの鍵と問い合わせ", () => {
  it("K1678-UN-006 どこで切っても（1・2・3・7・50 行ずつ）、続けて読むと全部の行が 1 回ずつ同じ順で出る（60 組・家族の途中と、完了でない行から完了の行への境目も）", () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const g = gantt(family(seed, 60));
      for (const limit of [1, 2, 3, 7, 50])
        expect(readAll(g, limit), `種 ${seed}・${limit} 行ずつ`).toEqual(g.tree.rows.map((r) => r.id));
    }
  });

  it("K1678-UN-007 鍵：base64url の 200 字まで。gantt の鍵は tree=true のどの並びでも読めず、tree=true の鍵は gantt で読めない。別の view も読めない", () => {
    const g = gantt([
      { n: 1, due: 1 },
      { n: 2, due: 2, parent: 1, done: true },
      { n: 3, due: 3, parent: 2 },
    ]);
    const last = g.tree.rows[2]!;
    const key = encodeTreeCursor(g.tree, last, "all", "gantt");
    expect(key).toMatch(/^[A-Za-z0-9_-]{1,200}$/);
    expect(decodeTreeCursor(key, "all", "gantt")).not.toBeNull();
    expect(decodeTreeCursor(key, "mine", "gantt")).toBeNull();
    const tree = buildTree(bonesOf([{ n: 1, due: 1 }]), "asc");
    for (const sort of ["due_on", "due_on_desc", "start_on", "updated_at", "created_at"] as const) {
      expect(decodeTreeCursor(key, "all", sort), sort).toBeNull();
      expect(decodeTreeCursor(encodeTreeCursor(tree, tree.rows[0]!, "all", sort), "all", "gantt"), sort).toBeNull();
    }
  });

  it("K1678-UN-008 問い合わせ：gantt は true・false と空だけ（ほかは 422・欄 gantt）。gantt=true のときは sort と tree を見ない（鍵も sort が違っても読める）", () => {
    const parse = (o: Record<string, string>) => parseListQuery({ view: "all", ...o });
    for (const bad of ["1", "TRUE", "yes"])
      expect(parse({ gantt: bad }), bad).toMatchObject({
        ok: false,
        code: "VALIDATION_ERROR",
        details: [{ field: "gantt" }],
      });
    for (const off of ["", "false"])
      expect(parse({ gantt: off }), off).toMatchObject({ ok: true, value: { gantt: false, tree: false } });
    const g = gantt([{ n: 1, due: 1 }]);
    const cursor = encodeTreeCursor(g.tree, g.tree.rows[0]!, "all", "gantt");
    for (const more of [{}, { sort: "created_at" }, { tree: "true" }, { tree: "false" }])
      expect(parse({ gantt: "true", cursor, ...more })).toMatchObject({
        ok: true,
        value: { gantt: true, cursor: null },
      });
    expect(parse({ tree: "true", cursor })).toMatchObject({ ok: false, code: "E-LST-001" });
    expect(parse({ cursor })).toMatchObject({ ok: false, code: "E-LST-001" });
  });
});
