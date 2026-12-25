// v1.0.7 K-1594「チケットの一覧で親の下に子と孫を段で並べ、開け閉めできるようにする」の単体の試験（純粋な関数だけ・ブラウザ不要）。
//   features/F4/ticket-list/list-tree.ts（口の答えの行の組 treeFrom・描く行 visibleRows・祖先 ancestorsOf・字下げと字・件数の字）。
//   K-1675 で、木の並び・段・子の数・絞り込みの外の親は口が決めるようになった（並びの決まりそのものは apps/api/test/features/F7/k1675-list-tree*.test.ts が見る）。
//   ここは、画面が口の答えをそのまま描く形にすることを見る。
//   行 ID（K1594-UN-…）は 11_tickets/K-1594.md の表の行に 1 対 1 で結ぶ。テストはチケットを作る人が書き、実装する人は変えない
import { describe, expect, it } from "vitest";
import {
  INDENT_MAX,
  LIST_CTX_HINT,
  LIST_CTX_LABEL,
  TREE_PAGE_SIZE,
  ancestorsOf,
  countTextOf,
  deepLabelOf,
  indentOf,
  levelLabelOf,
  mergeRows,
  toggleLabelOf,
  treeFrom,
  visibleRows,
  type ListTree,
} from "../features/F4/ticket-list/list-tree";
import type { ListItem } from "../features/F4/ticket-list/use-ticket-list";

/** 口の答えの 1 行。at は tree の欄（渡さなければ欄の無い行） */
const r = (id: string, at?: { depth?: number; parent?: string; kids?: number; ctx?: boolean }): ListItem => ({
  id,
  number: id.toUpperCase(),
  title: `題 ${id}`,
  kind: null,
  stage: null,
  assignee: null,
  delegated_to_clone: false,
  due_on: null,
  overdue: false,
  updated_at: "2026-12-24T00:00:00Z",
  ...(at
    ? {
        tree: {
          depth: at.depth ?? 0,
          parent_id: at.parent ?? null,
          child_count: at.kids ?? 0,
          context: at.ctx === true,
        },
      }
    : {}),
});
const ids = (t: ListTree) => t.rows.map((x) => x.id);
const shape = (t: ListTree) => t.rows.map((x) => `${x.id}:${x.depth}${x.ctx ? "*" : ""}`);
/** p（子 2）→ c1（子 1）→ g1・c2／x */
const FAMILY = [
  r("p", { kids: 2 }),
  r("c1", { depth: 1, parent: "p", kids: 1 }),
  r("g1", { depth: 2, parent: "c1" }),
  r("c2", { depth: 1, parent: "p" }),
  r("x", {}),
];

describe("決めた数と字", () => {
  it("K1594-UN-001 続けて読むときは 1 回 100 件・字下げは 2 段で止める。札・指を置いたときの字・つまみの名前・「n 段目」", () => {
    expect(TREE_PAGE_SIZE).toBe(100);
    expect(INDENT_MAX).toBe(2);
    expect(LIST_CTX_LABEL).toBe("絞り込みの外");
    expect(LIST_CTX_HINT).toBe("絞り込みの外の親。条件に合う子があるので出しています");
    expect(toggleLabelOf("EG-100", 3, true)).toBe("EG-100 の子 3 件を閉じる");
    expect(toggleLabelOf("EG-100", 3, false)).toBe("EG-100 の子 3 件を開く");
    expect([0, 1, 2, 3, 4].map(indentOf)).toEqual([0, 1, 2, 2, 2]);
    expect([0, 1, 2, 3, 4].map(deepLabelOf)).toEqual(["", "", "", "4 段目", "5 段目"]);
  });
});

describe("口の答えの行の組（treeFrom）", () => {
  it("K1594-UN-002 答えの順のまま、段（depth 0・1・2）・親の id・子の数・手元に在る最初の子・開け閉めできる行（parents）を持つ。親子の無い組はどれも一番上の段", () => {
    const t = treeFrom(FAMILY);
    expect(shape(t)).toEqual(["p:0", "c1:1", "g1:2", "c2:1", "x:0"]);
    expect(t.rows.map((x) => x.parentId)).toEqual([null, "p", "c1", "p", null]);
    expect(t.rows.map((x) => x.kids)).toEqual([2, 1, 0, 0, 0]);
    expect(t.rows.map((x) => x.firstKid)).toEqual(["c1", "g1", null, null, null]);
    expect(t.parents).toEqual(["p", "c1"]);
    expect(t.hits).toBe(5);
    const flat = treeFrom([r("b", {}), r("a", {}), r("c", {})]);
    expect(shape(flat)).toEqual(["b:0", "a:0", "c:0"]);
    expect(flat.parents).toEqual([]);
  });

  it("K1594-UN-003 並び：画面で並べ直さない。更新の時刻や番号が答えの順と合わなくても、答えの順のまま", () => {
    const rows = [
      { ...r("z", { kids: 1 }), updated_at: "2026-01-01T00:00:00Z" },
      { ...r("k", { depth: 1, parent: "z" }), updated_at: "2026-12-24T00:00:00Z" },
      { ...r("a", {}), updated_at: "2026-06-01T00:00:00Z" },
    ];
    expect(ids(treeFrom(rows))).toEqual(["z", "k", "a"]);
  });

  it("K1594-UN-004 絞り込みの外の親（tree.context）：薄い親（ctx）として答えの所に出す・2 段とも ctx。件数（hits）に入れない。開け閉めはできる", () => {
    const t = treeFrom([
      r("y", {}),
      r("g", { kids: 1, ctx: true }),
      r("m", { depth: 1, parent: "g", kids: 1, ctx: true }),
      r("k", { depth: 2, parent: "m" }),
    ]);
    expect(shape(t)).toEqual(["y:0", "g:0*", "m:1*", "k:2"]);
    expect(t.hits).toBe(2);
    expect(t.parents).toEqual(["g", "m"]);
  });

  it("K1594-UN-005 答えに在る行だけを出す：親の id が在っても、手元に無い親の行は作らない（子は落とさず答えの段のまま）", () => {
    const t = treeFrom([r("k", { depth: 1, parent: "m" }), r("y", {})]);
    expect(shape(t)).toEqual(["k:1", "y:0"]);
    expect(t.parents).toEqual([]);
    expect(shape(treeFrom([]))).toEqual([]);
  });

  it("K1594-UN-006 見えない親の子：口が一番上の段（parent_id なし）で返した行は、parent_ticket_id が在っても一番上の段・つまみを持つ親にならない", () => {
    const t = treeFrom([{ ...r("a", {}), parent_ticket_id: "gone" }, r("c", {})]);
    expect(shape(t)).toEqual(["a:0", "c:0"]);
    expect(t.rows[0]?.parentId).toBeNull();
    expect(t.parents).toEqual([]);
  });

  it("K1594-UN-007 深い段（5 段）：depth は口の段のまま（0〜4）・字下げは 2 段で止まり、4 段目からは「n 段目」と書く", () => {
    const t = treeFrom(
      ["a", "b", "c", "d", "e"].map((id, i, all) => r(id, { depth: i, ...(i > 0 ? { parent: all[i - 1]! } : {}) })),
    );
    expect(shape(t)).toEqual(["a:0", "b:1", "c:2", "d:3", "e:4"]);
    expect(t.rows.map((x) => indentOf(x.depth))).toEqual([0, 1, 2, 2, 2]);
    expect(t.rows.map((x) => deepLabelOf(x.depth))).toEqual(["", "", "", "4 段目", "5 段目"]);
  });

  it("K1594-UN-008 輪になった親の値が来ても止まらない（描く行・祖先のどちらも終わる・行は減らない）。同じ id が 2 回来たら 1 行（後から来た値）", () => {
    const loop = treeFrom([r("a", { parent: "b", kids: 1 }), r("b", { depth: 1, parent: "a", kids: 1 }), r("x", {})]);
    expect(visibleRows(loop, new Set(["none"])).map((x) => x.id)).toEqual(["a", "b", "x"]);
    expect(ancestorsOf(loop, "a")).toEqual(["b"]);
    expect(ancestorsOf(treeFrom([r("s", { parent: "s" })]), "s")).toEqual([]);
    const dup = treeFrom(mergeRows([r("a", {})], [{ ...r("a", {}), title: "後の行" }]));
    expect(shape(dup)).toEqual(["a:0"]);
    expect(dup.rows[0]?.row.title).toBe("後の行");
    expect(dup.hits).toBe(1);
  });

  it("K1594-UN-009 行が多い（2,000 件・親 100 件）：全部の行が答えの順で 1 回ずつ出る・親の子の数は答えの数", () => {
    const rows = Array.from({ length: 100 }, (_, p) => [
      r(`p${p}`, { kids: 19 }),
      ...Array.from({ length: 19 }, (_, c) => r(`c${p}-${c}`, { depth: 1, parent: `p${p}` })),
    ]).flat();
    const t = treeFrom(rows);
    expect(ids(t)).toEqual(rows.map((x) => x.id));
    expect(new Set(ids(t)).size).toBe(2000);
    expect(t.hits).toBe(2000);
    expect(t.parents).toHaveLength(100);
    expect(t.rows[0]?.kids).toBe(19);
    expect(t.rows[0]?.firstKid).toBe("c0-0");
    expect(visibleRows(t, new Set(t.parents))).toHaveLength(100);
  });
});

describe("開け閉めと件数", () => {
  const t = treeFrom(FAMILY);

  it("K1594-UN-010 描く行（visibleRows）：閉じた親の子孫を外す（子を閉じれば孫だけ・親を閉じれば子も孫も。子が開いていても親が閉じていれば出ない）。何も閉じていなければ全部", () => {
    expect(visibleRows(t, new Set()).map((x) => x.id)).toEqual(["p", "c1", "g1", "c2", "x"]);
    expect(visibleRows(t, new Set(["c1"])).map((x) => x.id)).toEqual(["p", "c1", "c2", "x"]);
    expect(visibleRows(t, new Set(["p"])).map((x) => x.id)).toEqual(["p", "x"]);
    expect(visibleRows(t, new Set(["p", "c1"])).map((x) => x.id)).toEqual(["p", "x"]);
    expect(visibleRows(t, new Set(["x", "nothing"])).map((x) => x.id)).toEqual(["p", "c1", "g1", "c2", "x"]);
  });

  it("K1594-UN-011 祖先（ancestorsOf）：近い順に返す。一番上の段・木に無い行は空", () => {
    expect(ancestorsOf(t, "g1")).toEqual(["c1", "p"]);
    expect(ancestorsOf(t, "c2")).toEqual(["p"]);
    expect(ancestorsOf(t, "p")).toEqual([]);
    expect(ancestorsOf(t, "none")).toEqual([]);
  });

  it("K1594-UN-012 件数の字：全部出したら「5 件」、続きがある間は「2,000 件中 50 件を表示」（3 桁ごとに区切る）。絞り込みの外の親があれば補足「（ほかに絞り込みの外の親 2 件）」", () => {
    expect(countTextOf(5, { total: 5, contextTotal: 0 }, false)).toEqual({ main: "5 件", extra: "" });
    expect(countTextOf(2, { total: 2, contextTotal: 2 }, false)).toEqual({
      main: "2 件",
      extra: "（ほかに絞り込みの外の親 2 件）",
    });
    expect(countTextOf(50, { total: 2000, contextTotal: 0 }, true)).toEqual({
      main: "2,000 件中 50 件を表示",
      extra: "",
    });
    expect(countTextOf(1000, { total: 12345, contextTotal: 1200 }, true)).toEqual({
      main: "12,345 件中 1,000 件を表示",
      extra: "（ほかに絞り込みの外の親 1,200 件）",
    });
    expect(countTextOf(2000, { total: 2000, contextTotal: 0 }, false).main).toBe("2,000 件");
    expect(countTextOf(0, { total: 0, contextTotal: 0 }, false)).toEqual({ main: "0 件", extra: "" });
  });

  it("K1594-UN-013 tree の欄の無い答え（口がまだ前の物）：どの行も普通の行（ctx=false）・一番上の段・つまみなしで、答えの順のまま出る。件数は手元の数だけを書く", () => {
    const old = treeFrom([{ ...r("k"), parent_ticket_id: "m" }, r("m"), r("y")]);
    expect(shape(old)).toEqual(["k:0", "m:0", "y:0"]);
    expect(old.parents).toEqual([]);
    expect(old.hits).toBe(3);
    expect(countTextOf(old.hits, { total: null, contextTotal: 0 }, false)).toEqual({ main: "3 件", extra: "" });
    expect(countTextOf(old.hits, { total: null, contextTotal: 0 }, true)).toEqual({ main: "3 件を表示", extra: "" });
  });

  it("K1594-UN-014 段の読み上げの字（levelLabelOf）：2・3 段目だけ「2 段目」「3 段目」。1 段目と、見える字「n 段目」が出る 4 段目からは空（2 回読まない）", () => {
    expect([0, 1, 2, 3, 4].map(levelLabelOf)).toEqual(["", "2 段目", "3 段目", "", ""]);
    for (const d of [0, 1, 2, 3, 4]) expect(levelLabelOf(d) !== "" && deepLabelOf(d) !== "").toBe(false);
  });
});
