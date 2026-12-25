// K-1678「ガントを 50 行ずつ読み、もっと見るで続ける」の画面の段の単体の試験（ブラウザなし）。
//   行 ID（K1678-UN-009〜）は 11_tickets/K-1678.md の表の行と 1 対 1（UN-001〜008 は API の段＝apps/api/test/features/F7/k1678-gantt-pages.test.ts）。
//   見る物：features/F7/gantt/gantt-read.ts（読む手順・口は作り物を渡す）・gantt-view.tsx の rowsOf と summaryOf・gantt-chart.tsx の toTasks（どれも純な関数）。
//   gantt-view・gantt-chart が読み込む部品と口は使わないので空の物に差し替える。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it, vi } from "vitest";

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/k", () => ({ LIVE_QUERY_WAIT_MS: 0 }));
vi.mock("@/lib/api/call", () => ({ call: async () => null }));
vi.mock("@/features/F4/ticket-list/filter-band", () => ({ FilterBand: () => null, useUrlExtra: () => [{}, () => 0] }));
vi.mock("@/features/F4/ticket-list/list-more", () => ({ ListMore: () => null }));
vi.mock("@/features/F7/overview/view-empty", () => ({ ViewEmpty: () => null }));
vi.mock("@/features/F7/search/use-search", () => ({ useDebounced: (v: string) => v }));
vi.mock("@/features/F9/settings/use-milestones", () => ({ useTicketMilestones: () => ({ data: [] }) }));
vi.mock("@/features/F7/gantt/use-gantt-data", () => ({ useGanttData: () => null, useParentRow: () => null }));
vi.mock("@/features/F7/gantt/use-move-bars", () => ({ useMoveBars: () => null, NO_FOLLOW: "" }));
vi.mock("@/features/F7/gantt/hold-hint", () => ({ HoldHint: () => null }));
vi.mock("@/features/F7/gantt/move-impact-dialog", () => ({ MoveImpactDialog: () => null }));
vi.mock("@/features/F7/gantt/nodate-panel", () => ({ NoDatePanel: () => null }));
vi.mock("@/features/F7/gantt/set-due-dialog", () => ({ SetDueDialog: () => null }));

import { visibleOf } from "@/features/F4/ticket-list/list-tree";
import { MORE_CALLS } from "@/features/F4/ticket-list/list-tree-read";
import { toTasks } from "@/features/F7/gantt/gantt-chart";
import {
  pageOf,
  readAgain,
  readFor,
  readMore,
  withDue,
  withPlaced,
  type GanttItem,
  type GanttRead,
  type ListFn,
} from "@/features/F7/gantt/gantt-read";
import { rowsOf, summaryOf } from "@/features/F7/gantt/gantt-view";

interface At {
  parent?: string;
  depth?: number;
  kids?: number;
  ctx?: boolean;
  start?: string | null;
  due?: string | null;
  span?: [string, string];
}
const PERIOD = { from: "2026-10-01", to: "2027-03-31" };
const item = (id: string, at: At = {}): GanttItem => {
  const due = at.due === undefined ? "2026-11-10" : at.due;
  const start = at.start ?? null;
  const [a, b] = at.span ?? [start ?? due ?? "", due ?? ""];
  return {
    id,
    number: id.toUpperCase(),
    title: `題 ${id}`,
    due_on: due,
    start_on: start,
    parent_ticket_id: at.parent ?? null,
    tree: {
      depth: at.depth ?? (at.parent ? 1 : 0),
      parent_id: at.parent ?? null,
      child_count: at.kids ?? 0,
      context: at.ctx ?? false,
    },
    span: { start: a, end: b },
  };
};
const many = (n: number, from = 0, parent?: string): GanttItem[] =>
  Array.from({ length: n }, (_, i) => item(`r${from + i}`, parent ? { parent } : {}));
const read = (rows: GanttItem[], next: string | null, total = 999): GanttRead => ({
  rows,
  next,
  totals: { total, contextTotal: 1 },
  period: PERIOD,
});
const idsOf = (xs: readonly { id: string }[]) => xs.map((x) => x.id);
const BASE = { view: "all", scope_id: "s-1", assignee_ids: "m-1" };

/** 作り物の口：呼ばれた問い合わせと signal を覚え、n 回目（1 から）の答えを返す */
function fake(answer: (n: number) => GanttRead) {
  const calls: Readonly<Record<string, string | number>>[] = [];
  const signals: AbortSignal[] = [];
  const list: ListFn = async (q, signal) => {
    calls.push(q);
    signals.push(signal);
    return answer(calls.length);
  };
  return { list, calls, signals, limits: () => calls.map((q) => [q["limit"], q["cursor"] ?? null]) };
}
/** 「もっと見る」を 1 回押す。届くたびの手元を got に溜める */
function press(list: ListFn, o: { now: GanttRead; closed?: string[]; signal?: AbortSignal }) {
  const got: GanttRead[] = [];
  const closed = new Set(o.closed ?? []);
  const done = readMore({
    list,
    base: BASE,
    now: o.now,
    signal: o.signal ?? new AbortController().signal,
    visible: (rows) =>
      visibleOf(
        rows.map((r) => ({ id: r.id, parentId: r.tree.parent_id })),
        closed,
      ).length,
    onPage: (now) => got.push(now),
  });
  return { got, done };
}

describe("答えの行から棒（rowsOf・toTasks）", () => {
  it("K1678-UN-009 順・段・親・外の親の印は答えの tree、棒の範囲は答えの span のまま（並べ直さない・作り直さない）。期限の無い親も span の長さ。子がまだ届いていなくても child_count があれば親の帯。件名は親も子も「番号 題名」", () => {
    const rows = rowsOf([
      item("p", { due: null, kids: 60, span: ["2026-11-02", "2027-02-26"] }),
      item("c", { parent: "p", due: "2026-12-01", start: "2026-11-02" }),
      item("a", { due: "2026-11-05" }),
      item("q", { kids: 3, due: "2026-11-20", start: "2026-11-01" }),
    ]);
    expect(idsOf(rows)).toEqual(["p", "c", "a", "q"]);
    expect(rows.map((r) => r.title)).toEqual(["P 題 p", "C 題 c", "A 題 a", "Q 題 q"]);
    expect(rows.map((r) => r.kind)).toEqual(["parent", "task", "task", "parent"]);
    expect(rows[0]).toMatchObject({ start: new Date(2026, 10, 2), end: new Date(2027, 1, 26) });
    expect(rows[1]).toMatchObject({ parentId: "p", start: new Date(2026, 10, 2), end: new Date(2026, 11, 1) });
    expect(rows[2]).toMatchObject({ start: new Date(2026, 10, 5), end: new Date(2026, 10, 5) });
    expect(rows.some((r) => r.ctx)).toBe(false);
  });

  it("K1678-UN-010 親がまだ手元に無い行も落とさず、一番上の段（parent 0）で渡す。子が手元に無い親に open を付けない（表の部品が落ちる）。閉じた親は open が偽。同じ行の数の id は、行が増えて並びが替わっても同じ", () => {
    const first = rowsOf([item("k", { parent: "late", depth: 1 }), item("p", { kids: 2 })]);
    const known = new Map<string, number>();
    const numOf = (id: string) => {
      const n = known.get(id) ?? known.size + 1;
      known.set(id, n);
      return n;
    };
    const a = toTasks(first, { numOf });
    expect(a.map((t) => [t.id, t.parent])).toEqual([
      [1, 0],
      [2, 0],
    ]);
    expect(a.every((t) => !("open" in t))).toBe(true);
    expect(a[1]?.type).toBe("summary");
    const more = rowsOf([
      item("late", { kids: 1 }),
      item("k", { parent: "late" }),
      item("p", { kids: 2 }),
      item("c", { parent: "p" }),
    ]);
    const b = toTasks(more, { numOf, closed: new Set(["p"]) });
    expect(b.map((t) => [t.id, t.parent])).toEqual([
      [3, 0],
      [1, 3],
      [2, 0],
      [4, 2],
    ]);
    expect([b[0]?.open, b[2]?.open]).toEqual([true, false]);
  });

  it("K1678-UN-011 答えの形（pageOf）：件数・期間・続きの鍵を meta から読む。0 件は期間なしでよい。tree か span の無い行・行があるのに期間が無い答えは投げる（黙って行を落とさない）", () => {
    const meta = { next_cursor: "c1", tree: { total: 2000, context_total: 2 }, period: PERIOD };
    expect(pageOf([item("a")], meta)).toEqual({
      rows: [item("a")],
      next: "c1",
      totals: { total: 2000, contextTotal: 2 },
      period: PERIOD,
    });
    expect(pageOf([], { next_cursor: null, tree: { total: 0, context_total: 0 }, period: null })).toEqual({
      rows: [],
      next: null,
      totals: { total: 0, contextTotal: 0 },
      period: null,
    });
    const without = (key: string) => Object.fromEntries(Object.entries(item("a")).filter(([k]) => k !== key));
    for (const bad of [[without("tree")], [item("b"), without("span")], null])
      expect(() => pageOf(bad, meta)).toThrow();
    expect(() => pageOf([item("a")], { ...meta, period: null })).toThrow();
  });
});

describe("続きの読み（readMore）", () => {
  it("K1678-UN-012 1 回の押しで口は 1 回だけ（gantt=true・fields=start_on・limit=50・続きの鍵・帯の欄。sort と done は付けない）。続きがあっても先に読まない。同じ id が 2 回来たら 1 行（後から来た値を後から来た所に）・件数と期間は新しい答えの値", async () => {
    const f = fake(() => ({
      ...read([item("b", { due: "2026-12-24" }), item("d")], "c2", 1234),
      period: { from: "2026-09-01", to: "2027-03-31" },
    }));
    const now = read([item("a"), item("b"), item("c")], "c1");
    const { got, done } = press(f.list, { now });
    await done;
    expect(f.calls).toEqual([{ ...BASE, gantt: "true", fields: "start_on", limit: 50, cursor: "c1" }]);
    expect(got).toHaveLength(1);
    expect(idsOf(got[0]!.rows)).toEqual(["a", "c", "b", "d"]);
    expect(got[0]!.rows[2]!.span.end).toBe("2026-12-24");
    expect(got[0]).toMatchObject({ next: "c2", totals: { total: 1234 }, period: { from: "2026-09-01" } });
    expect(idsOf(now.rows)).toEqual(["a", "b", "c"]);
  });

  it("K1678-UN-013 閉じた親の子ばかりで見える行が増えない間は limit=100 で続け、増えたら止まる。1 回の押しで 10 回まで（続きの鍵は残す）。終わりまで来たらそこで止まる", async () => {
    const pages = [read(many(50, 0, "p"), "c2"), read(many(100, 50, "p"), "c3"), read([item("x")], "c4")];
    const f = fake((n) => pages[n - 1]!);
    const now = read([item("p", { kids: 200 })], "c1");
    const grown = press(f.list, { now, closed: ["p"] });
    await grown.done;
    expect(f.limits()).toEqual([
      [50, "c1"],
      [100, "c2"],
      [100, "c3"],
    ]);
    expect(grown.got.at(-1)?.next).toBe("c4");

    const deep = fake((n) => read(many(100, n * 100, "p"), `c${n + 1}`));
    const stuck = press(deep.list, { now, closed: ["p"] });
    await stuck.done;
    expect(MORE_CALLS).toBe(10);
    expect(deep.calls).toHaveLength(10);
    expect(stuck.got.at(-1)?.next).toBe("c11");

    const end = fake((n) => read(many(100, n * 100, "p"), n === 3 ? null : `c${n + 1}`));
    const last = press(end.list, { now, closed: ["p"] });
    await last.done;
    expect(end.calls).toHaveLength(3);
    expect(last.got.at(-1)?.next).toBeNull();
  });

  it("K1678-UN-014 途中の失敗：失敗をそのまま投げ、やり直さない。それまでに読めた頁は渡してある。止めた読みは、答えが届いても行を渡さず、次を読まない（口には同じ signal）", async () => {
    const failed = new Error("落ちた");
    const f = fake((n) => {
      if (n === 2) throw failed;
      return read(many(50, 0, "p"), "c2");
    });
    const now = read([item("p", { kids: 200 })], "c1");
    const half = press(f.list, { now, closed: ["p"] });
    await expect(half.done).rejects.toBe(failed);
    expect(half.got.map((g) => g.next)).toEqual(["c2"]);
    expect(f.calls).toHaveLength(2);

    const stop = new AbortController();
    const g = fake(() => {
      stop.abort();
      return read(many(50, 0, "p"), "c2");
    });
    const stopped = press(g.list, { now, closed: ["p"], signal: stop.signal });
    await expect(stopped.done).rejects.toMatchObject({ name: "AbortError" });
    expect(stopped.got).toHaveLength(0);
    expect(g.calls).toHaveLength(1);
    expect(g.signals[0]).toBe(stop.signal);
  });
});

describe("最初の頁と読み直し（readFor・readAgain）", () => {
  const signal = new AbortController().signal;
  it("K1678-UN-015 最初の頁（readFor）：手元が 50 行までなら limit=50 を 1 回だけ（続きがあっても読まない）。50 行より多かった帯に戻った時は、その行数に届くまで limit=100 で読む（行が減らない）", async () => {
    for (const want of [0, 50]) {
      const f = fake(() => read(many(50), "c1"));
      const got = await readFor(f.list, BASE, want, signal);
      expect(f.calls).toEqual([{ ...BASE, gantt: "true", fields: "start_on", limit: 50 }]);
      expect([got.rows.length, got.next]).toEqual([50, "c1"]);
    }
    const f = fake((n) => read(many(100, (n - 1) * 100), `c${n}`));
    const back = await readFor(f.list, BASE, 150, signal);
    expect(f.limits()).toEqual([
      [100, null],
      [100, "c1"],
    ]);
    expect([back.rows.length, back.next]).toEqual([200, "c2"]);
  });

  it("K1678-UN-016 動かした後（readAgain）：1 頁目から limit=100 で手元の行数に届くまで順に読み、揃ってから 1 つの答えで返す（件数・期間・鍵は最後の答え）。途中の失敗はそのまま投げ、次を読まない。止めたら次を読まない", async () => {
    const f = fake((n) => read(many(100, (n - 1) * 100), n === 3 ? null : `c${n}`, 300 - n));
    const got = await readAgain(f.list, BASE, 250, signal);
    expect(f.limits()).toEqual([
      [100, null],
      [100, "c1"],
      [100, "c2"],
    ]);
    expect(got).toMatchObject({ next: null, totals: { total: 297 }, period: PERIOD });
    expect(got.rows).toHaveLength(300);

    const failed = Object.assign(new Error("送りすぎ"), { retryAfterSec: 7 });
    const down = fake((n) => {
      if (n === 2) throw failed;
      return read(many(100), "c1");
    });
    await expect(readAgain(down.list, BASE, 250, signal)).rejects.toBe(failed);
    expect(down.calls).toHaveLength(2);

    const stop = new AbortController();
    const late = fake((n) => {
      if (n === 2) stop.abort();
      return read(many(100, (n - 1) * 100), `c${n}`);
    });
    await expect(readAgain(late.list, BASE, 250, stop.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(late.calls).toHaveLength(2);
  });
});

describe("読み直しを待つ間の手元（withDue・withPlaced）", () => {
  it("K1678-UN-017 棒を動かした行だけに書いた日付を写す：並び・ほかの行・件数はそのまま、期間は動かした先まで広げるだけ（縮めない）。元の答えは変えない。手元に無い行なら同じ組を返す", () => {
    const now = read([item("a"), item("b", { start: "2026-11-05", due: "2026-11-10" })], "c1");
    const got = withDue(now, "b", { due: "2027-04-20", start: "2027-04-15" });
    expect(idsOf(got.rows)).toEqual(["a", "b"]);
    expect(got.rows[1]).toMatchObject({
      due_on: "2027-04-20",
      start_on: "2027-04-15",
      span: { start: "2027-04-15", end: "2027-04-20" },
    });
    expect(got.rows[0]).toBe(now.rows[0]);
    expect(got.period).toEqual({ from: PERIOD.from, to: "2027-04-20" });
    expect([got.next, got.totals]).toEqual([now.next, now.totals]);
    // 右の端だけを動かしたとき（start なし）は、開始はそのまま
    expect(withDue(now, "b", { due: "2026-11-12" }).rows[1]!.span).toEqual({ start: "2026-11-05", end: "2026-11-12" });
    expect(now.rows[1]!.span).toEqual({ start: "2026-11-05", end: "2026-11-10" });
    expect(now.period).toEqual(PERIOD);
    expect(withDue(now, "z", { due: "2026-11-12" })).toBe(now);
  });

  it("K1678-UN-018 期限なしの行に日を入れた：手元に無ければその日の棒を足し（件数も 1 つ増える）、親が手元に在ればその下・親の子の数も 1 つ増える。手元に在る期限の無い親なら、日付を写すだけで行を増やさない", () => {
    const now = read(
      [item("p", { due: null, kids: 1, span: ["2026-11-02", "2026-11-20"] }), item("k", { parent: "p" })],
      null,
      2,
    );
    const row = { id: "n", number: "N", title: "題 n", due_on: null, parent_ticket_id: "p" };
    const got = withPlaced(now, row, { due: "2026-11-12" });
    expect(idsOf(got.rows)).toEqual(["p", "k", "n"]);
    expect(got.rows[2]).toMatchObject({
      due_on: "2026-11-12",
      tree: { depth: 1, parent_id: "p", child_count: 0, context: false },
      span: { start: "2026-11-12", end: "2026-11-12" },
    });
    expect(got.rows[0]!.tree.child_count).toBe(2);
    expect(got.totals.total).toBe(3);
    const top = withPlaced(now, { ...row, parent_ticket_id: "まだ無い" }, { due: "2026-11-12" });
    expect(top.rows[2]!.tree).toMatchObject({ depth: 0, parent_id: null });
    const own = withPlaced(now, { id: "p", due_on: null }, { due: "2026-12-01" });
    expect(idsOf(own.rows)).toEqual(["p", "k"]);
    expect(own.rows[0]!.span).toEqual({ start: "2026-12-01", end: "2026-12-01" });
    expect(own.totals.total).toBe(2);
  });
});

describe("件数と期間の字（summaryOf）", () => {
  it("K1678-UN-019 続きがある間「2,000 件中 50 件を表示・期間」・全部出したら「2,000 件・期間」・絞り込みの外の親は件数に入れず別に書く・0 件は空", () => {
    const totals = { total: 2000, contextTotal: 0 };
    const period = { from: "2026-11-02", to: "2027-03-26" };
    const fifty = rowsOf(many(50));
    expect(summaryOf(fifty, totals, true, period)).toBe("2,000 件中 50 件を表示・2026/11/2〜2027/3/26");
    expect(summaryOf(rowsOf(many(2000)), totals, false, period)).toBe("2,000 件・2026/11/2〜2027/3/26");
    const one = rowsOf([item("p", { ctx: true, kids: 1 }), item("a", { parent: "p" })]);
    expect(summaryOf(one, { total: 1, contextTotal: 1 }, false, period)).toBe(
      "1 件（ほかに絞り込みの外の親 1 件）・2026/11/2〜2027/3/26",
    );
    expect(summaryOf([], { total: 0, contextTotal: 0 }, false, null)).toBe("");
  });
});
