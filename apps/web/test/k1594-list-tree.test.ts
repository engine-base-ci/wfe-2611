// v1.0.7 K-1594「チケットの一覧で親の下に子と孫を段で並べ、開け閉めできるようにする」の単体の試験（純粋な関数だけ・ブラウザ不要）。
//   features/F4/ticket-list/list-tree.ts（行の木 treeOf・答えに無い親 missingParentIds・描く行 visibleRows・祖先 ancestorsOf・字下げと字・件数の字）。
//   行 ID（K1594-UN-…）は 11_tickets/K-1594.md の表の行に 1 対 1 で結ぶ。テストはチケットを作る人が書き、実装する人は変えない
import { describe, expect, it } from "vitest";
import {
  INDENT_MAX,
  LIST_CAP,
  LIST_CAP_NOTE,
  LIST_CTX_HINT,
  LIST_CTX_LABEL,
  TREE_PAGE_SIZE,
  ancestorsOf,
  countTextOf,
  deepLabelOf,
  indentOf,
  levelLabelOf,
  missingParentIds,
  toggleLabelOf,
  treeOf,
  visibleRows,
  type ListTree,
} from "../features/F4/ticket-list/list-tree";
import type { ListItem } from "../features/F4/ticket-list/use-ticket-list";

const r = (id: string, parent: string | null = null): ListItem => ({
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
  parent_ticket_id: parent,
});
const ids = (t: ListTree) => t.rows.map((x) => x.id);
const shape = (t: ListTree) => t.rows.map((x) => `${x.id}:${x.depth}${x.ctx ? "*" : ""}`);

describe("決めた数と字", () => {
  it("K1594-UN-001 読む上限は 2,000 件・1 回 100 件・字下げは 2 段で止める。札・指を置いたときの字・上限の一言・つまみの名前・「n 段目」", () => {
    expect(LIST_CAP).toBe(2000);
    expect(TREE_PAGE_SIZE).toBe(100);
    expect(INDENT_MAX).toBe(2);
    expect(LIST_CTX_LABEL).toBe("絞り込みの外");
    expect(LIST_CTX_HINT).toBe("絞り込みの外の親。条件に合う子があるので出しています");
    expect(LIST_CAP_NOTE).toBe("多いため最初の 2,000 件だけ出しています。帯で絞ってください");
    expect(toggleLabelOf("EG-100", 3, true)).toBe("EG-100 の子 3 件を閉じる");
    expect(toggleLabelOf("EG-100", 3, false)).toBe("EG-100 の子 3 件を開く");
    expect([0, 1, 2, 3, 4].map(indentOf)).toEqual([0, 1, 2, 2, 2]);
    expect([0, 1, 2, 3, 4].map(deepLabelOf)).toEqual(["", "", "", "4 段目", "5 段目"]);
  });
});

describe("行の木（treeOf）", () => {
  it("K1594-UN-002 親 → 子 → 孫の順に並べ、段（depth 0・1・2）・親の id・すぐ下の子・開け閉めできる行（parents）を持つ。親子の無い組は答えの順のまま", () => {
    const t = treeOf([r("p"), r("c1", "p"), r("g1", "c1"), r("c2", "p"), r("x")]);
    expect(shape(t)).toEqual(["p:0", "c1:1", "g1:2", "c2:1", "x:0"]);
    expect(t.rows.map((x) => x.parentId)).toEqual([null, "p", "c1", "p", null]);
    expect(t.rows[0]?.kids).toEqual(["c1", "c2"]);
    expect(t.rows[1]?.kids).toEqual(["g1"]);
    expect(t.rows[4]?.kids).toEqual([]);
    expect(t.parents).toEqual(["p", "c1"]);
    expect(t.hits).toBe(5);
    expect(t.ctx).toBe(0);
    const flat = treeOf([r("b"), r("a"), r("c")]);
    expect(shape(flat)).toEqual(["b:0", "a:0", "c:0"]);
    expect(flat.parents).toEqual([]);
  });

  it("K1594-UN-003 並び：兄弟は答えの順。親の位置は、その親と出ている子孫の中で一番先に来る行の位置（子が先に来る親は上に来る・孫でも同じ）", () => {
    // 答えの順：c2（p の子）→ x → p → c1（p の子）→ y → g（q の子 k の子）→ q → k
    const t = treeOf([r("c2", "p"), r("x"), r("p"), r("c1", "p"), r("y"), r("g", "k"), r("q"), r("k", "q")]);
    expect(ids(t)).toEqual(["p", "c2", "c1", "x", "y", "q", "k", "g"]);
    // 親が先に来ていれば親は自分の位置
    expect(ids(treeOf([r("p"), r("x"), r("c", "p")]))).toEqual(["p", "c", "x"]);
  });

  it("K1594-UN-004 絞り込みの外の親（ids で読んだ行）：子の上に薄い親（ctx）・2 段外れていれば 2 段とも ctx。自分の位置を持たず子孫の位置で置く。件数（hits）に入れず ctx に数える", () => {
    // 答え：y → k（m の子）。ids：m（g の子）・g
    const t = treeOf([r("y"), r("k", "m")], [r("m", "g"), r("g")]);
    expect(shape(t)).toEqual(["y:0", "g:0*", "m:1*", "k:2"]);
    expect(t.hits).toBe(2);
    expect(t.ctx).toBe(2);
    expect(t.parents).toEqual(["g", "m"]);
    // 子が先に来れば、薄い親も先
    expect(shape(treeOf([r("k", "m"), r("y")], [r("m")]))).toEqual(["m:0*", "k:1", "y:0"]);
    // 同じ薄い親の下に、答えの子が 2 つ（答えの順）
    expect(shape(treeOf([r("b", "m"), r("y"), r("a", "m")], [r("m")]))).toEqual(["m:0*", "b:1", "a:1", "y:0"]);
  });

  it("K1594-UN-005 ids の行のうち答えの行の祖先でない物は出さない（当たった子の無い親だけを残さない）。答えと ids の両方に在る行は答えの行（薄くしない）", () => {
    const t = treeOf([r("k", "m"), r("m")], [r("m"), r("z"), r("w", "z")]);
    expect(shape(t)).toEqual(["m:0", "k:1"]);
    expect(t.hits).toBe(2);
    expect(t.ctx).toBe(0);
    expect(shape(treeOf([], [r("z")]))).toEqual([]);
  });

  it("K1594-UN-006 見えない親（答えにも ids にも無い親）の子は一番上の段・つまみを持つ親にならない。missingParentIds は手元に無い親の id を重なりなく返す", () => {
    const t = treeOf([r("a", "gone"), r("b", "gone"), r("c")]);
    expect(shape(t)).toEqual(["a:0", "b:0", "c:0"]);
    expect(t.parents).toEqual([]);
    const rows = [r("a", "p1"), r("b", "p1"), r("c", "p2"), r("d", "a"), r("e")];
    expect(missingParentIds(rows, new Set(rows.map((x) => x.id)))).toEqual(["p1", "p2"]);
    expect(missingParentIds(rows, new Set([...rows.map((x) => x.id), "p1", "p2"]))).toEqual([]);
  });

  it("K1594-UN-007 深い段（5 段）：depth は木の上の段のまま（0〜4）・字下げは 2 段で止まり、4 段目からは「n 段目」と書く", () => {
    const t = treeOf([r("a"), r("b", "a"), r("c", "b"), r("d", "c"), r("e", "d")]);
    expect(shape(t)).toEqual(["a:0", "b:1", "c:2", "d:3", "e:4"]);
    expect(t.rows.map((x) => indentOf(x.depth))).toEqual([0, 1, 2, 2, 2]);
    expect(t.rows.map((x) => deepLabelOf(x.depth))).toEqual(["", "", "", "4 段目", "5 段目"]);
  });

  it("K1594-UN-008 輪になった親（a の親が b・b の親が a）は、輪の中で一番先に来る行の親を切って一番上の段に出す（止まらない・行は減らない）。自分が親の行は一番上の段。同じ id が 2 回来たら 1 行（先の行）", () => {
    expect(shape(treeOf([r("a", "b"), r("b", "a"), r("x")]))).toEqual(["a:0", "b:1", "x:0"]);
    expect(shape(treeOf([r("a", "c"), r("b", "a"), r("c", "b")]))).toEqual(["a:0", "b:1", "c:2"]);
    expect(shape(treeOf([r("s", "s")]))).toEqual(["s:0"]);
    const dup = treeOf([r("a"), { ...r("a"), title: "後の行" }, r("b", "a")]);
    expect(shape(dup)).toEqual(["a:0", "b:1"]);
    expect(dup.rows[0]?.row.title).toBe("題 a");
    expect(dup.hits).toBe(2);
  });

  it("K1594-UN-009 行が多い（2,000 件・親 100 件）：全部の行が 1 回ずつ出て、子はどれも親のすぐ下の組に入る・親の並びは答えの順", () => {
    const rows: ListItem[] = [];
    for (let i = 0; i < 2000; i++) rows.push(i < 100 ? r(`p${i}`) : r(`c${i}`, `p${i % 100}`));
    const t = treeOf(rows);
    expect(t.rows).toHaveLength(2000);
    expect(new Set(ids(t)).size).toBe(2000);
    expect(t.hits).toBe(2000);
    expect(t.parents).toHaveLength(100);
    expect(t.rows.filter((x) => x.depth === 0).map((x) => x.id)).toEqual(
      Array.from({ length: 100 }, (_, i) => `p${i}`),
    );
    for (const x of t.rows) if (x.depth === 1) expect(x.parentId).toBe(`p${Number(x.id.slice(1)) % 100}`);
    expect(t.rows[1]?.id).toBe("c100");
    expect(t.rows[0]?.kids).toHaveLength(19);
  });
});

describe("開け閉めと件数", () => {
  const t = treeOf([r("p"), r("c1", "p"), r("g1", "c1"), r("c2", "p"), r("x")]);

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

  it("K1594-UN-012 件数の字：条件に合う行だけを数え「5 件」。絞り込みの外の親があれば補足「（ほかに絞り込みの外の親 2 件）」。上限で止めたら「2,000 件まで（続きは出していません）」（3 桁ごとに区切る）", () => {
    expect(countTextOf(t, false)).toEqual({ main: "5 件", extra: "" });
    const ctx = treeOf([r("y"), r("k", "m")], [r("m", "g"), r("g")]);
    expect(countTextOf(ctx, false)).toEqual({ main: "2 件", extra: "（ほかに絞り込みの外の親 2 件）" });
    const many = treeOf(Array.from({ length: 2000 }, (_, i) => r(`r${i}`)));
    expect(countTextOf(many, true)).toEqual({ main: "2,000 件まで（続きは出していません）", extra: "" });
    expect(countTextOf(many, false).main).toBe("2,000 件");
    expect(countTextOf(treeOf([]), false)).toEqual({ main: "0 件", extra: "" });
  });

  it("K1594-UN-013 上限で切れた先の親（plain）：ids で読んだ親を普通の行（ctx=false）として子の上に出す。条件に合う数（hits）は答えの行だけ・絞り込みの外の数（ctx）は 0。plain でなければ同じ親は ctx", () => {
    const plain = treeOf([r("k", "m"), r("y")], [r("m", "g"), r("g")], true);
    expect(shape(plain)).toEqual(["g:0", "m:1", "k:2", "y:0"]);
    expect(plain.rows.every((x) => !x.ctx)).toBe(true);
    expect(plain.hits).toBe(2);
    expect(plain.ctx).toBe(0);
    expect([...plain.parents].sort()).toEqual(["g", "m"]);
    expect(countTextOf(plain, true)).toEqual({ main: "2 件まで（続きは出していません）", extra: "" });
    const faded = treeOf([r("k", "m"), r("y")], [r("m", "g"), r("g")]);
    expect(shape(faded)).toEqual(["g:0*", "m:1*", "k:2", "y:0"]);
    expect(faded.ctx).toBe(2);
    // plain でも、答えの行の祖先でない ids の行は出さない
    expect(ids(treeOf([r("y")], [r("z")], true))).toEqual(["y"]);
  });

  it("K1594-UN-014 段の読み上げの字（levelLabelOf）：2・3 段目だけ「2 段目」「3 段目」。1 段目と、見える字「n 段目」が出る 4 段目からは空（2 回読まない）", () => {
    expect([0, 1, 2, 3, 4].map(levelLabelOf)).toEqual(["", "2 段目", "3 段目", "", ""]);
    for (const d of [0, 1, 2, 3, 4]) expect(levelLabelOf(d) !== "" && deepLabelOf(d) !== "").toBe(false);
  });
});
