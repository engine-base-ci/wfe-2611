// 今日 /today の下絵（K-2001）。今日はタスクにまとめた：タスクの画面（同じ部品 TasksView）に「まとめた」の知らせを付けて出す。
//   ほかの状態（昨日の会話・担当者の見え方・はじめの設定の前・AI が止まっている・見られない）はタスクの下絵 v2-tasks に在る
import type { V2Screen } from "@/features/V2/types";
import { TODAY, TODAY_DETAIL, TODAY_EVENING, TODAY_EVENING_DETAIL } from "./sample";
import { TODAY_MORNING, TODAY_MORNING_DETAIL } from "./sample";
import { TodayView } from "./views";

export const SCREEN: V2Screen = {
  id: "today",
  frame: "work",
  crumbs: [{ label: "タスク" }],
  states: [
    { key: "default", label: "タスクにまとめた（日中のいつもの形）", render: () => <TodayView {...TODAY} /> },
    { key: "morning", label: "タスクにまとめた（朝：候補から決める）", render: () => <TodayView {...TODAY_MORNING} /> },
    {
      key: "evening",
      label: "タスクにまとめた（夕方：残りを整理する）",
      render: () => <TodayView {...TODAY_EVENING} />,
    },
    { key: "detail", label: "スマホ幅：行を押して中身を開いた所", render: () => <TodayView {...TODAY_DETAIL} /> },
    {
      key: "morning-detail",
      label: "スマホ幅：行を押して中身を開いた所（朝）",
      render: () => <TodayView {...TODAY_MORNING_DETAIL} />,
    },
    {
      key: "evening-detail",
      label: "スマホ幅：行を押して中身を開いた所（夕方）",
      render: () => <TodayView {...TODAY_EVENING_DETAIL} />,
    },
  ],
};
