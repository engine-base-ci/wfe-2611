// K-1935「配るもの › プラン：［プランを足す］」の単体の試験（画面の外の、決まった形だけ）：
//   小窓の値 → 口の体（proposeOpsPlanAdd）、新しいプランの案（listPlanProposals の 1 行）→ プランの頁の箱・決める頁の字
//   （features/F12/ops2/plan-add-shape.ts）。時刻は日本の暦。ブラウザ・口は使わない。行 ID は 11_tickets/K-1935.md の表
import { describe, expect, it } from "vitest";
import {
  ADD_NOTICE,
  addBody,
  addBox,
  addErrors,
  addFacts,
  addSteps,
  addTitle,
  emptyAddForm,
  isAddProposal,
  waitingAdds,
  type PlanAddForm,
} from "../features/F12/ops2/plan-add-shape";
import type { PlanProposal } from "../features/F12/ops2/plans-shape";

const form = (o: Partial<PlanAddForm> = {}): PlanAddForm => ({
  name: "スタート",
  price: "8000",
  members: "5",
  trial: "14",
  base: "team",
  reason: "小さな会社が入りやすくするため",
  ...o,
});
const proposal = (o: Record<string, unknown> = {}): PlanProposal =>
  ({
    id: "p1",
    plan_key: "p1a2b3c4d",
    plan_name: "スタート",
    from_version: null,
    to_version: 1,
    before: {},
    changes: {
      price_monthly: 8000,
      member_limit: 5,
      trial_days: 14,
      name: "スタート",
      base_plan_key: "team",
      base_plan_name: "チーム",
    },
    existing_policy: "keep",
    notice_days: null,
    new_from: null,
    reason: "小さな会社が入りやすくするため",
    state: "waiting",
    proposer: { member_id: "m1", name: "佐野 美穂" },
    decider: null,
    return_reason: null,
    created_at: "2026-12-26T01:40:00Z",
    submitted_at: "2026-12-26T01:40:00Z", // 日本の 12/26 10:40
    decided_at: null,
    can_edit: false,
    can_decide: true,
    ...o,
  }) as unknown as PlanProposal;

describe("K-1935 プランを足す小窓と、新しいプランの案の形", () => {
  it("K1935-UN-001 始めの値：お試しは 0、元にするプランは渡した鍵（渡さなければ空）。ほかは空", () => {
    expect(emptyAddForm("free")).toEqual({ name: "", price: "", members: "", trial: "0", base: "free", reason: "" });
    expect(emptyAddForm().base).toBe("");
  });

  it("K1935-UN-002 正しい値は誤り 0 で、口の体になる（名前と理由は前後の空白を落とし、数は数にする）", () => {
    const f = form({ name: "  スタート ", reason: " 小さな会社が入りやすくするため\n", price: " 8000 " });
    expect(addErrors(f)).toEqual({});
    expect(addBody(f)).toEqual({
      name: "スタート",
      price_monthly: 8000,
      member_limit: 5,
      trial_days: 14,
      base_plan_key: "team",
      reason: "小さな会社が入りやすくするため",
    });
  });

  it("K1935-UN-003 空の小窓は 5 つの欄に誤りの字が付き（お試しは 0 で正しい）、口の体は作らない", () => {
    const e = addErrors(emptyAddForm());
    expect(e).toEqual({
      name: "名前を入れてください",
      price: "0 〜 10,000,000 の整数で入れてください",
      members: "1 〜 10,000 の整数で入れてください",
      base: "元にするプランを選んでください",
      reason: "理由を入れてください",
    });
    expect(addBody(emptyAddForm())).toBeNull();
  });

  it("K1935-UN-004 値の範囲：値段 0 と 10,000,000 は通り 10,000,001・小数・負・全角は誤り。人数 0 と 10,001 は誤り。お試し 365 は通り 366 は誤り。名前 41 字・理由 1001 字は誤り", () => {
    const bad = (o: Partial<PlanAddForm>) => Object.keys(addErrors(form(o)));
    expect(bad({ price: "0" })).toEqual([]);
    expect(bad({ price: "10000000" })).toEqual([]);
    for (const price of ["10000001", "1.5", "-1", "８０００", ""]) expect(bad({ price }), price).toEqual(["price"]);
    for (const members of ["0", "10001", "x"]) expect(bad({ members }), members).toEqual(["members"]);
    expect(bad({ members: "10000" })).toEqual([]);
    expect(bad({ trial: "365" })).toEqual([]);
    expect(bad({ trial: "366" })).toEqual(["trial"]);
    expect(bad({ name: "あ".repeat(40) })).toEqual([]);
    expect(addErrors(form({ name: "あ".repeat(41) })).name).toBe("名前は 40 字までです");
    expect(bad({ reason: "あ".repeat(1000) })).toEqual([]);
    expect(addErrors(form({ reason: "あ".repeat(1001) })).reason).toBe("理由は 1000 字までです");
  });

  it("K1935-UN-005 新しいプランの案は from_version が null の物だけ。待っている物だけを箱にする（下書き・決めた・差し戻した・値段の案は入れない）", () => {
    expect(isAddProposal(proposal())).toBe(true);
    expect(isAddProposal(proposal({ from_version: 1 }))).toBe(false);
    const list = [
      proposal({ id: "a" }),
      proposal({ id: "b", state: "decided" }),
      proposal({ id: "c", state: "returned" }),
      proposal({ id: "d", from_version: 1, to_version: 2 }),
      proposal({ id: "e" }),
    ];
    expect(waitingAdds(list).map((p) => p.id)).toEqual(["a", "e"]);
  });

  it("K1935-UN-006 プランの頁の箱：名前、中身（値段・人数・お試し・元にするプランの名前）、だれがいつ出したか（姓・日本の時刻）。値段 0 は「／月」を付けない", () => {
    expect(addBox(proposal())).toEqual({
      id: "p1",
      name: "スタート",
      facts: "¥8,000 ／月・税別 ・ 5 人まで ・ お試し 14 日 ・ 使えるものはチームと同じ",
      by: "佐野 が 12/26 10:40 に出した ・ 決める人を待っている",
    });
    const free = addBox(
      proposal({ changes: { price_monthly: 0, member_limit: 3, trial_days: 0, base_plan_key: "free" } }),
    );
    expect(free.facts.startsWith("¥0 ・ 3 人まで ・ ")).toBe(true);
    expect(free.facts.endsWith("使えるものはfreeと同じ")).toBe(true); // 名前が無ければ鍵を出す
  });

  it("K1935-UN-007 決める頁：見出しは「新しいプラン「名前」の案」、行は 名前・値段・人数・無料期間・使えるもの の 5 つ、決めると起きることは 3 つで、お知らせは出ないと書く。決める口に送る字は決まった 1 つ", () => {
    const p = proposal();
    expect(addTitle(p)).toBe("新しいプラン「スタート」の案");
    expect(addFacts(p).map(([k]) => k)).toEqual(["名前", "値段（月・税別）", "人数", "無料期間", "使えるもの"]);
    expect(addFacts(p)[1]).toEqual(["値段（月・税別）", "¥8,000"]);
    expect(addFacts(p)[4]).toEqual(["使えるもの", "チームと同じ"]);
    expect(addSteps(p)).toEqual([
      "プラン「スタート」v1 ができる（¥8,000 ／月・税別・5 人まで）",
      "いまの顧客は居ないので、お知らせは出ない",
      "決めたらすぐ、運営のプランの一覧と、顧客の「プランを変える」にスタートが出る",
    ]);
    expect(ADD_NOTICE).toBe("新しいプランを出しました");
  });
});
