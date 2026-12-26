// 目標 /goals の下絵（K-2002）。見た目の部品 views.tsx に仮の値 sample.ts を渡すだけ。
import type { V2Screen } from "@/features/V2/types";
import { AI_NAME, GOALS, GOALS_MEMBER, GOALS_MONTH, GOALS_SOLO, REPAIR_HREF, SUB } from "./sample";
import { GOALS_UNALLOCATED, GOALS_UNALLOCATED_FLOW, GOALS_UNALLOCATED_LOOSE } from "./sample";
import { GoalsEmptyView, GoalsView } from "./views";

export const SCREEN: V2Screen = {
  id: "goals",
  frame: "work",
  crumbs: [{ label: "目標" }],
  states: [
    {
      key: "default",
      label: "階層で見る：会社から自分まで 1 本の木・行を押すと右に中身（管理者）",
      render: () => <GoalsView {...GOALS} />,
    },
    {
      key: "given",
      label: "配分と実績：目標値の配り方と実績の積み上がり方の図・実績のグラフ（今期）",
      render: () => <GoalsView {...GOALS} tab="flow" />,
    },
    {
      key: "stacked",
      label: "配分と実績：9月のゴールだけで見る",
      render: () => <GoalsView {...GOALS_MONTH} />,
    },
    {
      key: "timeline",
      label: "タイムライン：今のチケットのガントで 目標 → 仮説・施策 → タスク・検証 をたどる",
      render: () => <GoalsView {...GOALS} tab="timeline" />,
    },
    {
      key: "unallocated-none",
      label: "目標につながっていないもの：未配分は無い・つながっていないタスクが 3 件",
      render: () => <GoalsView {...GOALS} tab="loose" />,
    },
    {
      key: "spent",
      label: "投資と成果：予算・実コスト・時間と成果",
      render: () => <GoalsView {...GOALS} tab="spent" />,
    },
    {
      key: "unallocated",
      label: "未配分がある：木の行に赤い札・上に赤い知らせ",
      render: () => <GoalsView {...GOALS_UNALLOCATED} />,
    },
    {
      key: "unallocated-flow",
      label: "未配分がある：配分と実績の図に点線の箱",
      render: () => <GoalsView {...GOALS_UNALLOCATED_FLOW} />,
    },
    {
      key: "unallocated-loose",
      label: "未配分がある：目標につながっていないもの（数字 2 件・仕事 3 件）",
      render: () => <GoalsView {...GOALS_UNALLOCATED_LOOSE} />,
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
