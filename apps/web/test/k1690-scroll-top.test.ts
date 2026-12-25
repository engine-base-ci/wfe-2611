// K-1690「別の画面へ移ったら頁の頭から見せる」の決まり（lib/scroll-top.ts の goesTop）。行 ID は 11_tickets/K-1690.md の表と 1 対 1
import { describe, expect, it } from "vitest";
import { goesTop } from "../lib/scroll-top";

const base = { from: "/workspace/ticket-settings", to: "/workspace/ai", popped: null, hash: "" };

describe("goesTop（K-1690）", () => {
  it("K1690-UT-001 道が替わったら頭へ戻す", () => {
    expect(goesTop(base)).toBe(true);
  });
  it("K1690-UT-002 同じ道の中（問いだけが替わる）では触らない", () => {
    expect(goesTop({ ...base, to: base.from })).toBe(false);
  });
  it("K1690-UT-003 戻る・進むで着いた道では触らない。別の道へ戻った記録が残っていても、次に押して移った先は頭へ", () => {
    expect(goesTop({ ...base, popped: "/workspace/ai" })).toBe(false);
    expect(goesTop({ ...base, popped: "/audit" })).toBe(true);
  });
  it("K1690-UT-004 # の付いた道では触らない", () => {
    expect(goesTop({ ...base, hash: "#ticket-talk" })).toBe(false);
  });
});
