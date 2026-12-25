// 目標 /goals の下絵（K-2002）。見た目の部品 views.tsx に仮の値 sample.ts を渡すだけ。
import type { V2Screen } from "@/features/V2/types";
import { AI_NAME, GOALS, GOALS_MEMBER, GOALS_SOLO, GOALS_UNALLOCATED, REPAIR_HREF, SUB } from "./sample";
import { GoalsEmptyView, GoalsView } from "./views";

export const SCREEN: V2Screen = {
  id: "goals",
  frame: "work",
  crumbs: [{ label: "目標" }],
  states: [
    { key: "default", label: "階層で見る：会社から自分まで（管理者）", render: () => <GoalsView {...GOALS} /> },
    {
      key: "timeline",
      label: "タイムライン：目標と施策の期間・検証の時期",
      render: () => <GoalsView {...GOALS} tab="timeline" />,
    },
    { key: "given", label: "降ろした数：上から配った目標", render: () => <GoalsView {...GOALS} tab="given" /> },
    {
      key: "stacked",
      label: "積み上がった数：下から上がってきた実績",
      render: () => <GoalsView {...GOALS} tab="stacked" />,
    },
    {
      key: "unallocated-none",
      label: "未配分：未配分は無い・行き先のないタスクが 3 件",
      render: () => <GoalsView {...GOALS} tab="unallocated" />,
    },
    {
      key: "spent",
      label: "かけたもの：予算・実コスト・時間と出たもの",
      render: () => <GoalsView {...GOALS} tab="spent" />,
    },
    {
      key: "unallocated",
      label: "未配分がある：親 − 子 を赤で出す",
      render: () => <GoalsView {...GOALS_UNALLOCATED} />,
    },
    { key: "solo", label: "一人社長：会社＝あなたの 1 段", render: () => <GoalsView {...GOALS_SOLO} /> },
    { key: "member", label: "担当者：会社の目標は見えない", render: () => <GoalsView {...GOALS_MEMBER} /> },
    { key: "empty", label: "目標が 0 件", render: () => <GoalsEmptyView aiName={AI_NAME} sub={SUB} /> },
    {
      key: "stopped",
      label: "自分のAIが止まっている",
      render: () => <GoalsView {...GOALS} stoppedRepairHref={REPAIR_HREF} />,
    },
  ],
};
