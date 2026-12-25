// K-1730「題名・タブ・検索の段・右のパネルを固定し、中身だけをスクロールする」の単体の試験
import { describe, expect, it } from "vitest";
import { scrollStep } from "@/components/k/main-scroll";
import { conditionsOf, summaryOf } from "@/features/F7/saved/summary";
import { welcomeSeenState } from "../tests/_lib/welcome-seen";

const NOW = new Date("2026-12-23T03:00:00Z");
const people = [
  { id: "p1", name: "高本" },
  { id: "p2", name: "鈴木" },
];
const kinds = [{ id: "k1", name: "請求" }];
const stages = [{ id: "s1", name: "作業中" }];
const priorities = [{ key: "high", name: "高" }];
const base = { people, kinds, stages, priorities };

describe("焦点がどこにも無いときのキーの送り", () => {
  it("K1730-UN-001 Space・PageDown は 1 画面弱、Home・End は端まで、上下は少し。知らないキーは null", () => {
    expect(scrollStep(" ", false, 1000, 5000)).toBe(900);
    expect(scrollStep(" ", true, 1000, 5000)).toBe(-900);
    expect(scrollStep("PageDown", false, 1000, 5000)).toBe(900);
    expect(scrollStep("PageUp", false, 1000, 5000)).toBe(-900);
    expect(scrollStep("End", false, 1000, 5000)).toBe(5000);
    expect(scrollStep("Home", false, 1000, 5000)).toBe(-5000);
    expect(scrollStep("ArrowDown", false, 1000, 5000)).toBe(40);
    expect(scrollStep("ArrowUp", false, 1000, 5000)).toBe(-40);
    expect(scrollStep("a", false, 1000, 5000)).toBeNull();
    expect(scrollStep("Tab", false, 1000, 5000)).toBeNull();
  });
});

describe("閉じた検索の段に出す、効いている条件", () => {
  const extra = {
    assignee_ids: "p1,p2",
    stage_id: "s1",
    kind_ids: "k1",
    priority: "high",
    parent: "none",
    delegated: "true",
  };
  it("K1730-UN-002 条件が無ければ 0 件。あれば決まった順で、名前を引いた字になる", () => {
    expect(conditionsOf({ ...base, extra: {} }, NOW)).toEqual([]);
    expect(conditionsOf({ ...base, extra }, NOW).map((c) => c.text)).toEqual([
      "担当者：高本・鈴木",
      "状態：作業中",
      "種別：請求",
      "優先度：高",
      "親子：親だけ",
      "AI に任せている",
    ]);
  });
  it("K1730-UN-003 1 つ外すと、その条件だけが消え、ほかは残る（渡した組は書き換えない）", () => {
    for (const c of conditionsOf({ ...base, extra }, NOW)) {
      const before = { ...extra };
      const rest = conditionsOf({ ...base, extra: c.drop(extra) }, NOW).map((x) => x.id);
      expect(rest, c.id).not.toContain(c.id);
      expect(rest, c.id).toHaveLength(5);
      expect(extra).toEqual(before);
    }
  });
  it("K1730-UN-004 名前を引けない条件は「指定あり」。期限は今日・今週と範囲の字", () => {
    expect(conditionsOf({ ...base, stages: null, extra: { stage_id: "x" } }, NOW)[0]?.text).toBe("状態：指定あり");
    const due = (from: string, to: string) =>
      conditionsOf({ ...base, extra: { due_from: from, due_to: to } }, NOW)[0]?.text;
    expect(due("2026-12-23", "2026-12-23")).toBe("期限：今日");
    expect(due("2026-12-21", "2026-12-27")).toBe("期限：今週");
    expect(due("2026-12-01", "2026-12-05")).toBe("期限：2026-12-01〜2026-12-05");
  });
  it("K1730-UN-005 保存の小窓の要約は、同じ条件の字の後ろに 言葉・列 が続く", () => {
    const out = summaryOf({ ...base, extra, q: " 見積 ", columns: ["a", "b"], density: "compact" }, NOW);
    expect(out.slice(0, 6)).toEqual(conditionsOf({ ...base, extra }, NOW).map((c) => c.text));
    expect(out.slice(6)).toEqual(["言葉：「見積」", "列：2（行を詰める）"]);
  });
});

describe("試験の保存状態", () => {
  it("K1730-UN-006 検索の段を開いた覚えを、開く住所と同じ port の 127.0.0.1・localhost に置く", () => {
    const of = (...urls: (string | undefined)[]) => welcomeSeenState(...urls).origins.map((o) => o.origin);
    expect(of(undefined)).toEqual(["http://127.0.0.1:3123", "http://localhost:3123"]);
    expect(of("http://localhost:4000/")).toEqual(["http://localhost:4000", "http://127.0.0.1:4000"]);
    expect(of("https://example.com")).toEqual(["https://example.com"]);
    expect(welcomeSeenState().origins[0]?.localStorage).toEqual([{ name: "kaname.ticket-list.band", value: "open" }]);
  });
});
