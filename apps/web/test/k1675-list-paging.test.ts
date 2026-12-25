// K-1675「チケットの木の一覧を 50 行ずつ読み、もっと見るで続ける」の画面の段の単体の試験（ブラウザなし）。
//   行 ID（K1675-UN-010〜）は 11_tickets/K-1675.md の表の行と 1 対 1（UN-001〜009 は API の段＝apps/api/test/features/F7/k1675-list-tree.test.ts）。
//   見る物：features/F4/ticket-list/list-tree.ts（行の足し方・件数・開け閉め）と list-tree-read.ts（続きの読み・読み直し）。口（lib/api/call）だけを差し替える。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { beforeEach, describe, expect, it, vi } from "vitest";

type Query = Record<string, string | number>;
type Asked = { query: Query; signal?: AbortSignal };
const st = vi.hoisted(() => ({
  asked: [] as { query: Record<string, string | number>; signal?: AbortSignal }[],
  answer: (async () => null) as (a: { query: Record<string, string | number> }, n: number) => Promise<unknown>,
}));
vi.mock("@/lib/api/call", () => ({
  call: (_op: string, a: Asked) => {
    st.asked.push(a);
    return st.answer(a, st.asked.length);
  },
}));

import {
  ALL_CLOSED,
  ALL_OPEN,
  closedIn,
  foldWith,
  isOpenIn,
  mergeRows,
  totalsOf,
  treeFrom,
  visibleRows,
} from "@/features/F4/ticket-list/list-tree";
import { MORE_CALLS, readTreeAgain, readTreeMore, type TreeRead } from "@/features/F4/ticket-list/list-tree-read";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";

const row = (id: string, at: { depth?: number; parent?: string; kids?: number } = {}): ListItem => ({
  id,
  number: id,
  title: `題 ${id}`,
  kind: null,
  stage: null,
  assignee: null,
  delegated_to_clone: false,
  due_on: null,
  overdue: false,
  updated_at: "2026-12-24T00:00:00Z",
  tree: { depth: at.depth ?? 0, parent_id: at.parent ?? null, child_count: at.kids ?? 0, context: false },
});
const rows = (n: number, from = 0) => Array.from({ length: n }, (_, i) => row(`r${from + i}`));
const kids = (n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => row(`k${from + i}`, { depth: 1, parent: "p" }));
const page = (data: ListItem[], next: string | null, total = 999) => ({
  ok: true,
  status: 200,
  data,
  meta: { next_cursor: next, tree: { total, context_total: 1 } },
});
const FAILED = { ok: false, status: 500, kind: "failed", code: "INTERNAL", message: null, fields: {}, body: {} };
const idsOf = (xs: readonly { id: string }[]) => xs.map((x) => x.id);
const limits = () => st.asked.map((a) => [a.query["limit"], a.query["cursor"] ?? null]);
const QUERY = { view: "all" as const, q: "言葉" };

beforeEach(() => {
  st.asked.length = 0;
});

describe("手元の行", () => {
  it("K1675-UN-010 続きの行を足す（mergeRows）：同じ id は 1 行にし、後から来た値を後から来た所に置く。元の組は変えない", () => {
    const have = [row("a"), row("b"), row("c")];
    const got = mergeRows(have, [{ ...row("b"), title: "新しい題" }, row("d")]);
    expect(idsOf(got)).toEqual(["a", "c", "b", "d"]);
    expect(got[2]?.title).toBe("新しい題");
    expect(idsOf(have)).toEqual(["a", "b", "c"]);
  });

  it("K1675-UN-011 まだ届いていない子と親：「子 N」は答えの数（手元の子の数ではない）・手元に子が無ければ最初の子は無い。親がまだ手元に無い子も落とさず出し、閉じた親の子として隠さない。親が後から届いたら、その親の開け閉めに従う", () => {
    const parent = treeFrom([row("p", { kids: 60 })]).rows[0];
    expect(parent?.kids).toBe(60);
    expect(parent?.firstKid).toBeNull();
    const child = row("k0", { depth: 1, parent: "p" });
    const alone = treeFrom([child, row("x")]);
    expect(idsOf(visibleRows(alone, closedIn(alone, ALL_CLOSED)))).toEqual(["k0", "x"]);
    const later = treeFrom([child, row("x"), row("p", { kids: 1 })]);
    expect(idsOf(visibleRows(later, closedIn(later, ALL_CLOSED)))).toEqual(["x", "p"]);
  });

  it("K1675-UN-012 答えの件数（totalsOf）：meta.tree の total・context_total。欄が無い・数でない・負の数は total を「分からない」（null）・context_total を 0 にする", () => {
    expect(totalsOf({ tree: { total: 2000, context_total: 3 } })).toEqual({ total: 2000, contextTotal: 3 });
    const none = { total: null, contextTotal: 0 };
    for (const meta of [{}, { tree: null }, { tree: { total: "9", context_total: -1 } }, { tree: { total: 1.5 } }])
      expect(totalsOf(meta), JSON.stringify(meta)).toEqual(none);
  });

  it("K1675-UN-013 開け閉め：「すべて閉じる」の後に届いた親も閉じたまま、その後に開いた 1 つだけが開く。「すべて開く」の形では後から届いた親は開いている。もうその形なら同じ組を返す", () => {
    const tree = treeFrom([row("p1", { kids: 1 }), row("p2", { kids: 1 }), row("late", { kids: 1 })]);
    expect([...closedIn(tree, ALL_CLOSED)]).toEqual(["p1", "p2", "late"]);
    const one = foldWith(ALL_CLOSED, ["p2"], true);
    expect([...closedIn(tree, one)]).toEqual(["p1", "late"]);
    expect([...closedIn(tree, foldWith(one, ["p2"], false))]).toEqual(["p1", "p2", "late"]);
    expect([...closedIn(tree, foldWith(ALL_OPEN, ["p1"], false))]).toEqual(["p1"]);
    expect(isOpenIn(ALL_OPEN, "まだ無い")).toBe(true);
    expect(isOpenIn(ALL_CLOSED, "まだ無い")).toBe(false);
    expect(foldWith(ALL_OPEN, ["p1"], true)).toBe(ALL_OPEN);
    expect(ALL_CLOSED.flipped.size).toBe(0);
  });
});

/** 続きの読みを 1 回押す。届いた頁を got に溜める */
function press(o: { rows: ListItem[]; closed?: string[]; signal?: AbortSignal }) {
  const got: TreeRead[] = [];
  const closed = new Set(o.closed ?? []);
  const done = readTreeMore({
    query: QUERY,
    rows: o.rows,
    next: "c0",
    signal: o.signal ?? new AbortController().signal,
    visible: (xs) => visibleRows(treeFrom(xs), closed).length,
    onPage: (now) => got.push(now),
  });
  return { got, done };
}

describe("続きの読み（readTreeMore）", () => {
  it("K1675-UN-014 1 回の押し：見える行が増えれば口は 1 回だけ（tree=true・limit=50・続きの鍵・絞り込みの欄・signal）。続きがあっても先に読まない。件数と次の鍵は新しい答えの値", async () => {
    st.answer = async () => page(rows(50, 50), "c1", 1234);
    const { got, done } = press({ rows: rows(50) });
    expect(await done).toBe("done");
    expect(st.asked.map((a) => a.query)).toEqual([{ ...QUERY, tree: "true", limit: 50, cursor: "c0" }]);
    expect(st.asked[0]?.signal).toBeInstanceOf(AbortSignal);
    expect(got).toHaveLength(1);
    expect(got[0]?.rows).toHaveLength(100);
    expect([got[0]?.next, got[0]?.totals]).toEqual(["c1", { total: 1234, contextTotal: 1 }]);
  });

  it("K1675-UN-015 閉じた親の子ばかり：見える行が増えるまで limit=100 で続ける。増えたら止まる。もう出ている行だけの答え（重なり）でも続ける", async () => {
    const answers = [page(kids(50, 50), "c1"), page(kids(100, 100), "c2"), page(kids(5), "c3"), page([row("x")], "c4")];
    st.answer = async (_a, n) => answers[n - 1];
    const { got, done } = press({ rows: [row("p", { kids: 200 }), ...kids(49)], closed: ["p"] });
    expect(await done).toBe("done");
    expect(limits()).toEqual([
      [50, "c0"],
      [100, "c1"],
      [100, "c2"],
      [100, "c3"],
    ]);
    expect(got.at(-1)?.next).toBe("c4");
    expect(got.at(-1)?.rows.at(-1)?.id).toBe("x");
  });

  it("K1675-UN-016 1 回の押しで口は 10 回まで（増えなくても止まり、続きの鍵を残す）。終わり（続きの鍵なし）まで来たらそこで止まる", async () => {
    st.answer = async (_a, n) => page(kids(100, n * 100), `c${n}`);
    const { got, done } = press({ rows: [row("p", { kids: 5000 })], closed: ["p"] });
    expect(await done).toBe("done");
    expect(MORE_CALLS).toBe(10);
    expect(st.asked).toHaveLength(10);
    expect(got.at(-1)?.next).toBe("c10");
    st.asked.length = 0;
    st.answer = async (_a, n) => page(kids(100, n * 100), n === 3 ? null : `c${n}`);
    const end = press({ rows: [row("p", { kids: 300 })], closed: ["p"] });
    expect(await end.done).toBe("done");
    expect(st.asked).toHaveLength(3);
    expect(end.got.at(-1)?.next).toBeNull();
  });

  it("K1675-UN-017 途中の失敗：失敗した口の答えを返し、それまでに読めた頁は渡してある（やり直さない）。届かなければ答えは null。止めた読みは「止めた」で、行を渡さない", async () => {
    st.answer = async (_a, n) => (n === 2 ? FAILED : page(kids(50, 50), "c1"));
    const half = press({ rows: [row("p", { kids: 200 })], closed: ["p"] });
    expect(await half.done).toEqual({ failed: FAILED });
    expect(half.got.map((g) => g.next)).toEqual(["c1"]);
    expect(st.asked).toHaveLength(2);
    st.answer = async () => {
      throw new TypeError("届かない");
    };
    expect(await press({ rows: rows(1) }).done).toEqual({ failed: null });
    const stop = new AbortController();
    st.answer = async () => {
      stop.abort();
      return page(rows(50, 50), "c1");
    };
    const stopped = press({ rows: rows(1), signal: stop.signal });
    expect(await stopped.done).toBe("stopped");
    expect(stopped.got).toHaveLength(0);
  });
});

describe("読み直し（readTreeAgain）", () => {
  it("K1675-UN-018 手元にあった行数（150）に届くまで 1 頁目から limit=100 で読み、揃ってから 1 つの答えで返す。件数と鍵は最後の答えの値。途中の失敗・止めた読みは、読めた分を返さない", async () => {
    const two = [page(rows(100), "c1", 300), page(rows(100, 100), "c2", 299)];
    st.answer = async (_a, n) => two[n - 1];
    const signal = new AbortController().signal;
    const got = await readTreeAgain(QUERY, 150, signal);
    expect(limits()).toEqual([
      [100, null],
      [100, "c1"],
    ]);
    expect(got).toMatchObject({ next: "c2", totals: { total: 299, contextTotal: 1 } });
    if (got !== "stopped" && "rows" in got) expect(got.rows).toHaveLength(200);
    st.asked.length = 0;
    st.answer = async (_a, n) => (n === 2 ? FAILED : page(rows(100), "c1"));
    expect(await readTreeAgain(QUERY, 150, signal)).toEqual({ failed: FAILED });
    st.asked.length = 0;
    const stop = new AbortController();
    st.answer = async () => {
      stop.abort();
      return page(rows(100), "c1");
    };
    expect(await readTreeAgain(QUERY, 150, stop.signal)).toBe("stopped");
    expect(st.asked).toHaveLength(1);
  });

  it("K1675-UN-019 読み直しは止まる：新しい行の無い答えに続きの鍵が付いていても続けない・終わりまで来たら手元の行数に届かなくても返す", async () => {
    st.answer = async () => page(rows(100), "同じ鍵");
    expect(await readTreeAgain(QUERY, 500, new AbortController().signal)).toMatchObject({ next: "同じ鍵" });
    expect(st.asked).toHaveLength(2);
    st.asked.length = 0;
    st.answer = async () => page([], null, 0);
    expect(await readTreeAgain(QUERY, 500, new AbortController().signal)).toMatchObject({ rows: [], next: null });
    expect(st.asked).toHaveLength(1);
  });
});
