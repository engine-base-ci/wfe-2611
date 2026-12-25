// 下絵と見本だけが使う、会社のマスタの既定の値（K-1623）：状態 7 つ（並びは初めの段のまま）と種別 4 つ・優先度 3 つ。
//   色の鍵は「チケットの項目」の初めの値と同じ。本番の画面は口の答えの color_key だけを読み、ここを読まない
import type { ColorTagDir } from "@/components/k/color-tag";

export const SAMPLE_STAGES = [
  { id: "stage-todo", key: "todo", name: "未着手", color_key: "gray" },
  { id: "stage-doing", key: "doing", name: "作業中", color_key: "indigo" },
  { id: "stage-hold", key: "hold", name: "保留", color_key: "brown" },
  { id: "stage-checking", key: "checking", name: "確認中", color_key: "violet" },
  { id: "stage-awaiting_approval", key: "awaiting_approval", name: "承認待ち", color_key: "orange" },
  { id: "stage-running", key: "running", name: "実行中", color_key: "blue" },
  { id: "stage-done", key: "done", name: "完了", color_key: "green" },
] as const;

export const SAMPLE_KINDS = [
  { id: "kind-task", name: "タスク", color_key: "teal" },
  { id: "kind-issue", name: "課題", color_key: "orange" },
  { id: "kind-qa", name: "QA", color_key: "red" },
  { id: "kind-meeting", name: "会議", color_key: "violet" },
] as const;

export const SAMPLE_PRIORITIES: readonly { key: string; name: string; color_key: string; dir: ColorTagDir }[] = [
  { key: "high", name: "高", color_key: "red", dir: "up" },
  { key: "mid", name: "中", color_key: "amber", dir: "flat" },
  { key: "low", name: "低", color_key: "gray", dir: "down" },
];

type Colored = { readonly color_key: string };
/** 名前から見本のマスタの 1 件（無い名前は色なし＝灰） */
export const sampleStage = (name: string): Colored | undefined => SAMPLE_STAGES.find((s) => s.name === name);
export const sampleKind = (name: string): Colored | undefined => SAMPLE_KINDS.find((k) => k.name === name);
