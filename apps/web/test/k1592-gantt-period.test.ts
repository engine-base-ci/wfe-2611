// v1.0.7 K-1592「ガントを絞り込みの全件・開始から期限までの期間で出し、外れた親を薄く残す」の単体の試験（純粋な関数だけ・ブラウザ不要）。
//   features/F7/gantt/gantt-period.ts（期間 periodOf・開いたときの左の端 leftStartOf・行の木 treeOf・答えに無い親 missingParents）。
//   行 ID（K1592-UN-…）は 11_tickets/K-1592.md の表の行に 1 対 1 で結ぶ。テストはチケットを作る人が書き、実装する人は変えない
import { describe, expect, it } from "vitest";
import {
  CTX_HINT,
  CTX_LABEL,
  DEPTH_MAX,
  GANTT_CAP,
  leftStartOf,
  missingParents,
  periodOf,
  treeOf,
  type Row,
} from "../features/F7/gantt/gantt-period";

const TODAY = "2026-12-24"; // 木曜
const r = (id: string, o: { due?: string | null; start?: string | null; parent?: string | null } = {}): Row => ({
  id,
  number: id.toUpperCase(),
  title: `題 ${id}`,
  due_on: o.due === undefined ? "2026-12-28" : o.due,
  start_on: o.start ?? null,
  parent_ticket_id: o.parent ?? null,
});
const order = (nodes: ReturnType<typeof treeOf>) => nodes.map((n) => n.id);

describe("期間（periodOf）", () => {
  it("K1592-UN-001 日と週：一番早い開始日〜一番遅い期限に前後 7 日の余白・月曜はじまり日曜おわりにそろえる（2026-11-10〜2027-03-19 → 2026-11-02〜2027-03-28）", () => {
    const spans = [
      { start: "2026-11-10", end: "2026-11-20" },
      { start: "2027-01-05", end: "2027-03-19" },
    ];
    expect(periodOf(spans, TODAY, "day")).toEqual({ from: "2026-11-02", to: "2027-03-28" });
    expect(periodOf(spans, TODAY, "week")).toEqual({ from: "2026-11-02", to: "2027-03-28" });
  });

  it("K1592-UN-002 月：前後に 1 か月の余白・1 日はじまり月末おわり（2026-11-10〜2027-03-19 → 2026-10-01〜2027-04-30）", () => {
    const spans = [
      { start: "2026-11-10", end: "2026-11-20" },
      { start: "2027-01-05", end: "2027-03-19" },
    ];
    expect(periodOf(spans, TODAY, "month")).toEqual({ from: "2026-10-01", to: "2027-04-30" });
  });

  it("K1592-UN-003 今日が組の外なら今日まで広げる（組が全部先・全部前のどちらも）・組が空なら今日の前後だけ・開始と期限が逆の行も小さい方から大きい方", () => {
    expect(periodOf([{ start: "2027-02-01", end: "2027-02-10" }], TODAY, "day")).toEqual({
      from: "2026-12-14",
      to: "2027-02-21",
    });
    expect(periodOf([{ start: "2026-06-01", end: "2026-06-03" }], TODAY, "day").to).toBe("2027-01-03");
    expect(periodOf([], TODAY, "day")).toEqual({ from: "2026-12-14", to: "2027-01-03" });
    expect(periodOf([{ start: "2027-01-20", end: "2027-01-10" }], TODAY, "day").to).toBe("2027-01-31");
  });

  it("K1592-UN-004 開いたときの左の端（leftStartOf）：日＝今日の週の月曜の 1 週前・週＝4 週前・月＝今月の 2 か月前の 1 日（前の見える範囲の最初の日と同じ）", () => {
    expect(leftStartOf("day", TODAY)).toBe("2026-12-14");
    expect(leftStartOf("week", TODAY)).toBe("2026-11-23");
    expect(leftStartOf("month", TODAY)).toBe("2026-10-01");
    expect(leftStartOf("day", "2026-11-02")).toBe("2026-10-26");
  });

  it("K1592-UN-005 決めた数と字：読む上限は 2,000 件・親をたどるのは 5 段・絞り込みの外の親の名前と指を置いたときの 2 行目", () => {
    expect(GANTT_CAP).toBe(2000);
    expect(DEPTH_MAX).toBe(5);
    expect(CTX_LABEL).toBe("絞り込みの外の親");
    expect(CTX_HINT).toBe("押すと開きます。ここでは期間を動かせません");
  });
});

describe("行の木（treeOf・missingParents）", () => {
  it("K1592-UN-006 答えに在る親：親の下に子・子の下に孫（親子孫の段）。並びは答えの順（親は自分の位置）。期限の無い行は棒にせず、親でもなければ出さない", () => {
    const items = [
      r("c1", { due: "2026-12-20", parent: "p" }),
      r("g1", { due: "2026-12-21", parent: "c1" }),
      r("x", { due: "2026-12-22" }),
      r("p", { due: "2026-12-30" }),
      r("nodate", { due: null }),
    ];
    const t = treeOf(items);
    expect(order(t)).toEqual(["x", "p", "c1", "g1"]);
    expect(t.find((n) => n.id === "c1")).toMatchObject({ parentId: "p", parent: true, ctx: false });
    expect(t.find((n) => n.id === "g1")).toMatchObject({ parentId: "c1", parent: false });
    expect(t.find((n) => n.id === "p")).toMatchObject({ parentId: "", parent: true });
  });

  it("K1592-UN-007 絞り込みの外の親（ids で読んだ行）：子の上に ctx の親・2 段外れていれば 2 段とも ctx（新料金プラン → 請求書の様式 → 項目）。ctx の親は一番早く出る子の位置に置く。棒はその親の開始〜期限", () => {
    const items = [r("a", { due: "2026-12-10" }), r("item", { due: "2026-12-15", parent: "form" })];
    const parents = [
      r("form", { due: "2027-01-20", start: "2026-12-01", parent: "plan" }),
      r("plan", { due: "2027-03-26", start: "2026-11-02" }),
    ];
    const t = treeOf(items, parents);
    expect(order(t)).toEqual(["a", "plan", "form", "item"]);
    expect(t.find((n) => n.id === "plan")).toMatchObject({
      ctx: true,
      parent: true,
      start: "2026-11-02",
      end: "2027-03-26",
    });
    expect(t.find((n) => n.id === "form")).toMatchObject({ ctx: true, parentId: "plan" });
    expect(t.find((n) => n.id === "item")).toMatchObject({ ctx: false, parentId: "form" });
  });

  it("K1592-UN-008 日付の無い親（答えの期限なしの親・日の無い ctx の親）は子の一番早い開始〜一番遅い期限の帯。答えに在る期限なしの親は ctx にしない", () => {
    const items = [
      r("k1", { due: "2026-12-10", start: "2026-12-01", parent: "own" }),
      r("k2", { due: "2027-01-10", parent: "own" }),
      r("own", { due: null }),
      r("k3", { due: "2026-12-12", start: "2026-12-05", parent: "far" }),
    ];
    const t = treeOf(items, [r("far", { due: null })]);
    expect(t.find((n) => n.id === "own")).toMatchObject({
      ctx: false,
      parent: true,
      start: "2026-12-01",
      end: "2027-01-10",
    });
    expect(t.find((n) => n.id === "far")).toMatchObject({ ctx: true, start: "2026-12-05", end: "2026-12-12" });
    expect(order(t)).toEqual(["own", "k1", "k2", "far", "k3"]);
  });

  it("K1592-UN-009 見えない親（どこにも無い親）の子は一番上の段・答えと ids の両方に在る親は答えの行（ctx にしない）・missingParents は答えに無い親の id を重なりなく返す", () => {
    const items = [r("c", { parent: "hidden" }), r("d", { parent: "both" }), r("both", { due: "2027-01-05" })];
    const t = treeOf(items, [r("both")]);
    expect(t.find((n) => n.id === "c")).toMatchObject({ parentId: "" });
    expect(t.find((n) => n.id === "both")).toMatchObject({ ctx: false });
    expect(
      missingParents(
        [r("a", { parent: "p1" }), r("b", { parent: "p1" }), r("c", { parent: "p2" }), r("p2")],
        new Set(["a", "b", "c", "p2"]),
      ),
    ).toEqual(["p1"]);
  });

  it("K1592-UN-010 行が多い（2,000 件・親 100 件）でも並びは答えの順のまま・全部の子が親の下に出る", () => {
    const items: Row[] = [];
    for (let p = 0; p < 100; p++)
      for (let k = 0; k < 19; k++) items.push(r(`c${p}-${k}`, { due: "2027-01-01", parent: `p${p}` }));
    for (let p = 0; p < 100; p++) items.push(r(`p${p}`, { due: "2027-02-01" }));
    const t = treeOf(items);
    expect(t).toHaveLength(2000);
    expect(t.filter((n) => n.parentId !== "")).toHaveLength(1900);
    expect(t[0]!.id).toBe("p0");
  });
});
