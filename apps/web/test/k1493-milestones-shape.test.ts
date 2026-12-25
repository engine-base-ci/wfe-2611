// K-1493「チケットの設定 › 節目」の単体の試験（画面の外の、決まった形だけ）：
//   口の答え → 部品の値・保存の差分・入れた値の誤り・使っている節目を消すときの決め方（milestones-shape.ts）。ブラウザ・口は使わない。
//   行 ID は 11_tickets/K-1493.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { describe, expect, it } from "vitest";
import {
  deletePlan,
  milestonePatch,
  milestoneProblems,
  shapeMilestones,
} from "../features/F9/settings/milestones-shape";

type In = Parameters<typeof shapeMilestones>[0][number];
const m = (id: string, position: number, over: Partial<In> = {}): In => ({
  id,
  name: id,
  due_on: "2026-12-25",
  description: null,
  position,
  color_key: "indigo",
  ticket_count: 0,
  ...over,
});

describe("K-1493 節目の部品の値", () => {
  it("K1493-SH-001 shapeMilestones：position の順（同じなら id の順）・顔の期日は MM/DD・used は ticket_count（null は 0）・説明は null を空の字に", () => {
    const rows = shapeMilestones([
      m("c", 30, { due_on: "2027-03-31", ticket_count: null }),
      m("b", 10, { due_on: "2027-01-15", ticket_count: 6, description: "保守" }),
      m("a", 10, { due_on: "2026-12-25", ticket_count: 14 }),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(rows.map((r) => r.dueMmdd)).toEqual(["12/25", "01/15", "03/31"]);
    expect(rows.map((r) => r.used)).toEqual([14, 6, 0]);
    expect(rows.map((r) => r.description)).toEqual(["", "保守", ""]);
    expect(Object.keys(rows[0]!).sort()).toEqual(["description", "due", "dueMmdd", "id", "name", "tone", "used"]);
  });

  it("K1493-SH-002 milestonePatch と milestoneProblems：変えた欄だけ（名前は前後の空白〔半角・全角・タブ・改行〕を落として比べ、落とした字を送る・説明を空にしたら null）・同じなら空・誤りは 名前 空／41 字・期日 空・説明 501 字（字数はコードポイント）", () => {
    const base = { name: "12 月の締め", due: "2026-12-25", description: "" };
    expect(milestonePatch(base, { ...base })).toEqual({});
    expect(milestonePatch(base, { ...base, name: "　12 月の締め\t" })).toEqual({});
    expect(milestonePatch(base, { ...base, name: " 12 月の請求の締め " })).toEqual({ name: "12 月の請求の締め" });
    expect(milestonePatch(base, { ...base, due: "2026-12-28" })).toEqual({ due_on: "2026-12-28" });
    expect(milestonePatch(base, { ...base, description: "請求を送る" })).toEqual({ description: "請求を送る" });
    expect(milestonePatch({ ...base, description: "請求を送る" }, { ...base, description: "  " })).toEqual({
      description: null,
    });
    expect(milestoneProblems({ name: "", due: "", description: "" })).toEqual({
      name: "名前を入れてください",
      due: "期日を選んでください",
    });
    expect(milestoneProblems({ name: "　", due: "2026-12-25", description: "" })).toEqual({
      name: "名前を入れてください",
    });
    expect(milestoneProblems({ name: "字".repeat(41), due: "2026-12-25", description: "" })).toEqual({
      name: "名前は 40 字までです",
    });
    expect(milestoneProblems({ name: "😀".repeat(40), due: "2026-12-25", description: "説".repeat(500) })).toEqual({});
    expect(milestoneProblems({ name: "a", due: "2026-12-25", description: "説".repeat(501) })).toEqual({
      description: "説明は 500 字までです",
    });
  });

  it("K1493-SH-003 deletePlan：使っていない → 確かめだけ（移すか外すかを出さない）・使っている → 初めは移す（移す先は消す節目を除いた並びの先頭）・ほかが無い → 外すだけ（移すは押せない）・ボタンの字は「N 件を移して消す」「N 件の節目を外して消す」「消す」", () => {
    const rows = shapeMilestones([m("a", 10, { ticket_count: 14 }), m("b", 20, { ticket_count: 6 }), m("c", 30)]);
    expect(deletePlan(rows, "c")).toEqual({ used: 0, canMove: false, how: null, moveTo: null, label: "消す" });
    expect(deletePlan(rows, "a")).toEqual({
      used: 14,
      canMove: true,
      how: "move",
      moveTo: "b",
      label: "14 件を移して消す",
    });
    expect(deletePlan(rows, "a", "clear")).toEqual({
      used: 14,
      canMove: true,
      how: "clear",
      moveTo: null,
      label: "14 件のマイルストーンを外して消す",
    });
    const one = shapeMilestones([m("a", 10, { ticket_count: 14 })]);
    expect(deletePlan(one, "a")).toEqual({
      used: 14,
      canMove: false,
      how: "clear",
      moveTo: null,
      label: "14 件のマイルストーンを外して消す",
    });
  });
});
