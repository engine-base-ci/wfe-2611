// K-1936 の単体の試験：［代わりにプランを変える］の体（features/F12/ops/ws-dialogs-shape.ts の planBody）が、
//   渡した選び肢（今あるプラン・足したプランも）の鍵を受け、選び肢に無い鍵は送らない。行 ID は 11_tickets/K-1936.md の表
import { describe, expect, it } from "vitest";
import { PLAN_CHOICES, planBody, type WsInquiry } from "../features/F12/ops/ws-dialogs-shape";

const inquiries = [{ id: "q1", state: "open" }] as unknown as WsInquiry[];
const choices = [...PLAN_CHOICES, { value: "p1a2b3c4d", label: "スタート" }];

describe("K-1936 代わりにプランを変える体", () => {
  it("K1936-UN-001 選び肢に足したプランがあれば、その鍵で体になる。選び肢を渡さなければ決まった 3 つだけ（足したプランの鍵は送らない）。問い合わせが選べていなければ送らない", () => {
    const form = { plan: "p1a2b3c4d", inquiry: "q1" };
    expect(planBody(form, inquiries, choices)).toEqual({ plan_key: "p1a2b3c4d", inquiry_id: "q1" });
    expect(planBody(form, inquiries)).toBeNull();
    expect(planBody({ plan: "team", inquiry: "q1" }, inquiries)).toEqual({ plan_key: "team", inquiry_id: "q1" });
    expect(planBody({ plan: "p1a2b3c4d", inquiry: "" }, inquiries, choices)).toBeNull();
    expect(planBody({ plan: "gold", inquiry: "q1" }, inquiries, choices)).toBeNull();
  });
});
