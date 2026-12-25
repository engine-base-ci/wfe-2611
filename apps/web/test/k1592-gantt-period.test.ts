// v1.0.7 K-1592「ガントを絞り込みの全件・開始から期限までの期間で出し、外れた親を薄く残す」の単体の試験（純粋な関数だけ・ブラウザ不要）。
//   features/F7/gantt/gantt-period.ts（期間 periodOf・開いたときの左の端 leftStartOf）と、口の答えの木（tree・span）から棒を作る gantt-view.tsx の rowsOf・gantt-chart.tsx の toTasks。
//     木・並び・期限の無い親の範囲は口が作る（K-1678・apps/api/test/features/F7/k1678-gantt-pages.test.ts）。ここでは答えのとおりに棒になることを見る。
//   gantt-view・gantt-chart が読み込む部品と口は使わないので空の物に差し替える。
//   行 ID（K1592-UN-…）は 11_tickets/K-1592.md の表の行に 1 対 1 で結ぶ。テストはチケットを作る人が書き、実装する人は変えない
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

import { toTasks } from "@/features/F7/gantt/gantt-chart";
import { CTX_HINT, CTX_LABEL, leftStartOf, periodOf } from "@/features/F7/gantt/gantt-period";
import type { GanttItem } from "@/features/F7/gantt/gantt-read";
import { rowsOf } from "@/features/F7/gantt/gantt-view";

const TODAY = "2026-12-24"; // 木曜
interface At {
  parent?: string;
  depth?: number;
  kids?: number;
  ctx?: boolean;
  due?: string | null;
  span: [string, string];
}
/** 口の答えの 1 行 */
const r = (id: string, at: At): GanttItem => ({
  id,
  number: id.toUpperCase(),
  title: `題 ${id}`,
  due_on: at.due === undefined ? at.span[1] : at.due,
  start_on: at.span[0],
  parent_ticket_id: at.parent ?? null,
  tree: { depth: at.depth ?? 0, parent_id: at.parent ?? null, child_count: at.kids ?? 0, context: at.ctx ?? false },
  span: { start: at.span[0], end: at.span[1] },
});
const DEC: [string, string] = ["2026-12-01", "2026-12-28"];
const order = (rows: readonly { id: string }[]) => rows.map((n) => n.id);
/** YYYY-MM-DD → 棒の日付 */
const day = (ymd: string) => new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));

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

  it("K1592-UN-005 決めた字：絞り込みの外の親の名前と指を置いたときの 2 行目", () => {
    expect(CTX_LABEL).toBe("絞り込みの外の親");
    expect(CTX_HINT).toBe("押すと開きます。ここでは期間を動かせません");
  });
});

describe("口の答えの木から棒（rowsOf・toTasks）", () => {
  it("K1592-UN-006 答えに在る親：親の下に子・子の下に孫（親子孫の段）。並びは答えの順のまま。子を持つ行だけが親の帯", () => {
    const rows = rowsOf([
      r("x", { span: DEC }),
      r("p", { kids: 1, span: ["2026-12-01", "2026-12-30"] }),
      r("c1", { parent: "p", depth: 1, kids: 1, span: DEC }),
      r("g1", { parent: "c1", depth: 2, span: DEC }),
    ]);
    expect(order(rows)).toEqual(["x", "p", "c1", "g1"]);
    expect(rows.map((n) => [n.parentId ?? "", n.kind])).toEqual([
      ["", "task"],
      ["", "parent"],
      ["p", "parent"],
      ["c1", "task"],
    ]);
    expect(toTasks(rows).map((t) => t.parent)).toEqual([0, 0, 2, 3]);
    expect(rows.some((n) => n.ctx)).toBe(false);
  });

  it("K1592-UN-007 絞り込みの外の親（答えの context）：子の上に ctx の親・2 段外れていれば 2 段とも ctx（新料金プラン → 請求書の様式 → 項目）。棒はその親の開始〜期限で、期間の外へはみ出た側を切る", () => {
    const items = [
      r("a", { span: ["2026-12-10", "2026-12-10"] }),
      r("plan", { ctx: true, kids: 1, span: ["2026-11-02", "2027-03-26"] }),
      r("form", { ctx: true, kids: 1, parent: "plan", depth: 1, span: ["2026-12-01", "2027-01-20"] }),
      r("item", { parent: "form", depth: 2, span: ["2026-12-15", "2026-12-15"] }),
    ];
    const rows = rowsOf(items);
    expect(order(rows)).toEqual(["a", "plan", "form", "item"]);
    expect(rows[1]).toMatchObject({ ctx: true, kind: "parent", start: day("2026-11-02"), end: day("2027-03-26") });
    expect(rows[2]).toMatchObject({ ctx: true, parentId: "plan" });
    expect(rows[3]).toMatchObject({ parentId: "form" });
    expect(rows[3]!.ctx).toBeUndefined();
    const cut = rowsOf(items, { from: "2026-11-30", to: "2027-01-03" });
    expect(cut[1]).toMatchObject({ clip: "both", start: day("2026-11-30"), end: day("2027-01-03") });
    expect(cut[2]).toMatchObject({ clip: "end", start: day("2026-12-01"), end: day("2027-01-03") });
  });

  it("K1592-UN-008 日付の無い親（答えの期限なしの親・日の無い ctx の親）は、答えの範囲（子を合わせた span）の帯。絞り込みに合う期限なしの親は ctx にしない", () => {
    const rows = rowsOf([
      r("own", { due: null, kids: 2, span: ["2026-12-01", "2027-01-10"] }),
      r("k1", { parent: "own", depth: 1, span: ["2026-12-01", "2026-12-10"] }),
      r("k2", { parent: "own", depth: 1, span: ["2027-01-10", "2027-01-10"] }),
      r("far", { due: null, ctx: true, kids: 1, span: ["2026-12-05", "2026-12-12"] }),
      r("k3", { parent: "far", depth: 1, span: ["2026-12-05", "2026-12-12"] }),
    ]);
    expect(rows[0]).toMatchObject({ kind: "parent", start: day("2026-12-01"), end: day("2027-01-10") });
    expect(rows[0]!.ctx).toBeUndefined();
    expect(rows[3]).toMatchObject({ ctx: true, start: day("2026-12-05"), end: day("2026-12-12") });
    expect(order(rows)).toEqual(["own", "k1", "k2", "far", "k3"]);
  });

  it("K1592-UN-009 見えない親（答えの parent_id が null）の子は一番上の段・親の id が元の行に在っても木の外の親は使わない", () => {
    const hidden = { ...r("c", { span: DEC }), parent_ticket_id: "hidden" };
    const rows = rowsOf([hidden, r("both", { kids: 1, span: DEC }), r("d", { parent: "both", depth: 1, span: DEC })]);
    expect(rows[0]!.parentId).toBeUndefined();
    expect(rows[1]!.ctx).toBeUndefined();
    expect(toTasks(rows).map((t) => t.parent)).toEqual([0, 0, 2]);
  });

  it("K1592-UN-010 行が多い（2,000 件・親 100 件）でも並びは答えの順のまま・全部の子が親の下に出る", () => {
    const items = Array.from({ length: 100 }, (_, p) => [
      r(`p${p}`, { kids: 19, span: DEC }),
      ...Array.from({ length: 19 }, (_, k) => r(`c${p}-${k}`, { parent: `p${p}`, depth: 1, span: DEC })),
    ]).flat();
    const rows = rowsOf(items);
    expect(order(rows)).toEqual(order(items));
    const tasks = toTasks(rows);
    expect(tasks).toHaveLength(2000);
    expect(tasks.filter((t) => t.parent !== 0)).toHaveLength(1900);
  });
});
