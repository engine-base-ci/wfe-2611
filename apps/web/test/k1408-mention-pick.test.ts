// K-1408「AI と話す欄（components/ai/composer.tsx）の @ の候補も、字のそろえの部品で絞る」の形の試験（ブラウザなし）。
//   絞り方は components/ai/mention-pick.ts の mentionCandidates（K-1408 が作る・中で K-1407 の matchesSearch を使う）。composer.tsx はこれを呼ぶ。
//   行 ID（K1408-MP-…）は 11_tickets/K-1408.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { describe, expect, it } from "vitest";
import { mentionCandidates } from "@/components/ai/mention-pick";

type M = { kind: "task" | "person" | "staff"; label: string; name: string };
const person = (name: string): M => ({ kind: "person", label: "人", name });
const ALL: M[] = [
  person("鈴木 健"),
  person("鈴木 一郎"),
  person("スズキ ハナ"),
  person("Anne-Marie 佐々木"),
  person("田中 太郎"),
];
const names = (xs: readonly M[]) => xs.map((x) => x.name);

describe("K-1408 @ の候補", () => {
  it("K1408-MP-001 空白をはさまずに打つ「鈴木健」：鈴木 健だけ（鈴木 一郎は出ない）", () => {
    expect(names(mentionCandidates(ALL, "鈴木健"))).toEqual(["鈴木 健"]);
  });
  it("K1408-MP-002 表記ゆらぎ：半角カナ「ｽｽﾞｷ」でスズキ ハナ・全角「ＡＮＮＥ」と U+2212 の「Anne−Marie」で Anne-Marie 佐々木", () => {
    expect(names(mentionCandidates(ALL, "ｽｽﾞｷ"))).toEqual(["スズキ ハナ"]);
    expect(names(mentionCandidates(ALL, "ＡＮＮＥ"))).toEqual(["Anne-Marie 佐々木"]);
    expect(names(mentionCandidates(ALL, "Anne−Marie"))).toEqual(["Anne-Marie 佐々木"]);
  });
  it("K1408-MP-003 空の @（字なし）：並びの頭から 8 件まで（候補が 10 件なら 8 件）", () => {
    const ten = Array.from({ length: 10 }, (_, i) => person(`人 ${i}`));
    expect(names(mentionCandidates(ten, ""))).toEqual(names(ten.slice(0, 8)));
  });
  it("K1408-MP-004 当たる候補が 9 件以上でも 8 件まで。合わない字は 0 件", () => {
    const many = Array.from({ length: 12 }, (_, i) => person(`鈴木 ${i}`));
    expect(mentionCandidates(many, "鈴木")).toHaveLength(8);
    expect(mentionCandidates(ALL, "佐藤")).toEqual([]);
  });
});
