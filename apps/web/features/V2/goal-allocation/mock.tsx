// 目標の配分の下絵（K-2003）。元の下絵 06_mockup/v1/v1-goal-allocation.html の状態を並べる
import type { V2Screen } from "@/features/V2/types";
import { ALLOCATION, ALLOCATION_REMAIN, ALLOCATION_SOLO } from "./sample";
import { GoalAllocationView } from "./views";

export const SCREEN: V2Screen = {
  id: "goal-allocation",
  frame: "work",
  crumbs: [{ label: "目標", href: "/goals" }, { label: "目標の配分" }],
  states: [
    {
      key: "default",
      label: "配る：営業の受注 10 件を人と AI社員に配る",
      render: () => <GoalAllocationView {...ALLOCATION} />,
    },
    {
      key: "remain",
      label: "未配分が残っている（赤）",
      render: () => <GoalAllocationView {...ALLOCATION_REMAIN} />,
    },
    {
      key: "unassigned-none",
      label: "未配分が 0 件",
      render: () => <GoalAllocationView {...ALLOCATION} tab="unassigned" />,
    },
    {
      key: "visibility",
      label: "見せる範囲：層ごとに誰に見せるか",
      render: () => <GoalAllocationView {...ALLOCATION} tab="visibility" />,
    },
    {
      key: "units",
      label: "単位の変換：上と下で単位が違うところ",
      render: () => <GoalAllocationView {...ALLOCATION} tab="units" />,
    },
    {
      key: "mode",
      label: "配り方：合意を取る／そのまま指示する",
      render: () => <GoalAllocationView {...ALLOCATION} tab="mode" />,
    },
    {
      key: "layer",
      label: "小窓：層を足す",
      render: () => <GoalAllocationView {...ALLOCATION} dialog="layer" />,
    },
    {
      key: "unit",
      label: "小窓：単位を作る",
      render: () => <GoalAllocationView {...ALLOCATION} dialog="unit" />,
    },
    {
      key: "solo",
      label: "層が無い会社（一人社長）：自分と AI社員に配る",
      render: () => <GoalAllocationView {...ALLOCATION_SOLO} />,
    },
    { key: "empty", label: "配る目標がまだ無い", render: () => <GoalAllocationView {...ALLOCATION} empty /> },
    {
      key: "ai-stopped",
      label: "AI が止まっている（人の部分はそのまま）",
      render: () => <GoalAllocationView {...ALLOCATION} aiStopped />,
    },
  ],
};
