// 下絵の会社の状態・種別のマスタ（既定の名前と、K-1620 の移しの後の既定の色の鍵）。口の答えと同じ形（color_key つき）で持ち、画面の部品には colorOf(参照) の答えを渡す。
//   一覧・カレンダー・概要・ガントの下絵が、同じ 1 つの並びを読む（画面ごとに色を持たない・K-1624）
import type { LegendStage } from "@/features/F7/gantt/views";

export const STAGES: readonly LegendStage[] = [
  { id: "st-todo", key: "todo", name: "未着手", color_key: "gray" },
  { id: "st-doing", key: "doing", name: "作業中", color_key: "indigo" },
  { id: "st-checking", key: "checking", name: "確認中", color_key: "violet" },
  { id: "st-awaiting", key: "awaiting_approval", name: "承認待ち", color_key: "orange" },
  { id: "st-running", key: "running", name: "実行中", color_key: "blue" },
  { id: "st-handing", key: "handing", name: "渡し中", color_key: "amber" },
  { id: "st-done", key: "done", name: "完了", color_key: "green" },
  { id: "st-hold", key: "hold", name: "保留", color_key: "brown" },
];
export const KINDS: readonly { id: string; name: string; color_key: string }[] = [
  { id: "kd-task", name: "タスク", color_key: "teal" },
  { id: "kd-issue", name: "課題", color_key: "orange" },
  { id: "kd-qa", name: "QA", color_key: "red" },
  { id: "kd-meeting", name: "会議", color_key: "violet" },
];

/** 名前の状態（下絵の打ち間違いは、灰にせず落として気づく） */
export function stageOf(name: string): LegendStage {
  const hit = STAGES.find((s) => s.name === name);
  if (!hit) throw new Error(`下絵の状態が無い：${name}`);
  return hit;
}
export function kindOf(name: string): (typeof KINDS)[number] {
  const hit = KINDS.find((k) => k.name === name);
  if (!hit) throw new Error(`下絵の種別が無い：${name}`);
  return hit;
}
