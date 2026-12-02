// v1.0.4 K-1495「検索条件の帯の節目を押せる形にする」の単体の試験（純粋な関数・ブラウザなし）。行 ID（K1495-UN-…）は 11_tickets/K-1495.md の行の表に 1 対 1。
//   帯の URL の欄に milestone_id（1 つ・uuid）を足す（band-params.ts・K-1446）。形の外は落とし、マスタに無い id は読んだ後に外す。
//   保存の小窓の要約（summary.ts・K-479）に「節目：<名前>」。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { BAND_KEYS, MILESTONE_KEY, carryBand, cleanBand, keepMilestone } from "../features/F4/ticket-list/band-params";
import { FILTER_KEYS } from "../features/F7/saved/filter-params";
import { summaryOf } from "../features/F7/saved/summary";

const M1 = "0193c5a0-0000-7000-8000-00000000e001";
const M2 = "0193c5a0-0000-7000-8000-00000000e002";
/** 版の桁が 0（入口の isUuid が断る形） */
const V0 = "3fa85f64-5717-0562-b3fc-2c963f66afa6";

describe("帯の節目（band-params.ts・filter-params.ts）", () => {
  it("K1495-UN-001 帯の欄と一覧の欄に milestone_id が在り（1 つずつ）、cleanBand は uuid の 1 つだけを残す（uuid でない・版の桁が 0・コンマで 2 つ は欄ごと外す）。carryBand は milestone_id を行き先に足す", () => {
    expect(MILESTONE_KEY).toBe("milestone_id");
    expect(BAND_KEYS.filter((k) => k === "milestone_id")).toHaveLength(1);
    expect(FILTER_KEYS.filter((k) => k === "milestone_id")).toHaveLength(1);
    expect(cleanBand({ milestone_id: M1 })).toEqual({ milestone_id: M1 });
    expect(cleanBand({ milestone_id: "ms-1" })).toEqual({});
    expect(cleanBand({ milestone_id: V0, done: "false" })).toEqual({ done: "false" });
    expect(cleanBand({ milestone_id: `${M1},${M2}` })).toEqual({});
    expect(cleanBand({ milestone_id: M1.toUpperCase() })).toEqual({ milestone_id: M1.toUpperCase() });
    const to = carryBand(
      new URLSearchParams("view=gantt"),
      new URLSearchParams(`view=all&milestone_id=${M1}&sort=due_on`),
    );
    expect(Object.fromEntries(to.entries())).toEqual({ view: "gantt", milestone_id: M1 });
  });

  it("K1495-UN-002 keepMilestone：マスタを読めたときだけ、マスタに無い id を外す（読めない・読む前は残す）", () => {
    const known = [{ id: M1 }, { id: M2 }];
    expect(keepMilestone(M1, known, "ok")).toBe(M1);
    expect(keepMilestone(M2.toUpperCase(), known, "ok")).toBe(M2.toUpperCase());
    expect(keepMilestone("0193c5a0-0000-7000-8000-00000000e0ff", known, "ok")).toBeNull();
    expect(keepMilestone("0193c5a0-0000-7000-8000-00000000e0ff", [], "ok")).toBeNull();
    expect(keepMilestone("0193c5a0-0000-7000-8000-00000000e0ff", [], "error")).toBe(
      "0193c5a0-0000-7000-8000-00000000e0ff",
    );
    expect(keepMilestone(M1, [], "loading")).toBe(M1);
    expect(keepMilestone(null, known, "ok")).toBeNull();
  });
});

describe("保存の小窓の要約（summary.ts）", () => {
  it("K1495-UN-003 summaryOf：節目は「節目：<名前>」を優先度の後に出し、引けない id は「節目：指定あり」", () => {
    const base = {
      q: "",
      people: [],
      kinds: [],
      stages: null,
      columns: ["kind", "number"],
      density: "normal" as const,
      priorities: [{ key: "high", name: "高" }],
      milestones: [{ id: M1, name: "12 月の締め" }],
    };
    expect(summaryOf({ ...base, extra: { priority: "high", milestone_id: M1 } })).toEqual([
      "優先度：高",
      "節目：12 月の締め",
      "列：2",
    ]);
    expect(summaryOf({ ...base, extra: { milestone_id: M2 } })).toEqual(["節目：指定あり", "列：2"]);
    expect(summaryOf({ ...base, extra: {} })).toEqual(["列：2"]);
  });
});
