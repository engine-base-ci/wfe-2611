// 目標を改訂する の下絵（K-2003）。元の下絵 06_mockup/v1/v1-goal-edit.html の状態を並べる
import type { V2Screen } from "@/features/V2/types";
import { EDIT, EDIT_SOLO } from "./sample";
import { GoalEditView } from "./views";

export const SCREEN: V2Screen = {
  id: "goal-edit",
  frame: "work",
  crumbs: [{ label: "目標", href: "/goals" }, { label: "目標を改訂する" }],
  states: [
    { key: "default", label: "改訂：数を直し、逆算の案を見る", render: () => <GoalEditView {...EDIT} /> },
    {
      key: "end",
      label: "無くす・終える：紐づくものの行き先を決める（行き先なしは赤）",
      render: () => <GoalEditView {...EDIT} tab="end" />,
    },
    {
      key: "impact",
      label: "下への影響：変わる配分とタスク",
      render: () => <GoalEditView {...EDIT} tab="impact" />,
    },
    { key: "history", label: "版の履歴", render: () => <GoalEditView {...EDIT} tab="history" /> },
    {
      key: "solo",
      label: "層が無い会社（一人社長）：逆算は自分と AI社員の 2 行",
      render: () => <GoalEditView {...EDIT_SOLO} />,
    },
    {
      key: "ai-stopped",
      label: "AI が止まっている（人の部分はそのまま）",
      render: () => <GoalEditView {...EDIT} aiStopped />,
    },
  ],
};
