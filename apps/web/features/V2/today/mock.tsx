// 今日 /today の下絵（K-2001）。見た目だけの部品 views.tsx に仮の値 sample.ts を渡すだけ
import type { V2Screen } from "@/features/V2/types";
import { TODAY, TODAY_DIGEST, TODAY_EVENING, TODAY_MEMBER } from "./sample";
import { TODAY_DETAIL, TODAY_EVENING_DETAIL, TODAY_MORNING_DETAIL } from "./sample";
import { TODAY_MORNING, TODAY_SETUP_BODY, TODAY_STOPPED } from "./sample";
import { TODAY_VIEWER_TEXT } from "./sample";
import { TodayDigestView, TodayMemberView, TodaySetupView } from "./views";
import { TodayStoppedView, TodayView, TodayViewerView } from "./views";

export const SCREEN: V2Screen = {
  id: "today",
  frame: "work",
  crumbs: [{ label: "今日" }],
  states: [
    { key: "default", label: "いつもの形（今日を確定した後の日中）", render: () => <TodayView {...TODAY} /> },
    { key: "morning", label: "朝：候補から今日のタスクを決める", render: () => <TodayView {...TODAY_MORNING} /> },
    { key: "evening", label: "夕方：残りを整理する", render: () => <TodayView {...TODAY_EVENING} /> },
    { key: "digest", label: "昨日の会話をまとめた", render: () => <TodayDigestView {...TODAY_DIGEST} /> },
    { key: "member", label: "担当者の見え方（配られた分だけ）", render: () => <TodayMemberView {...TODAY_MEMBER} /> },
    {
      key: "viewer",
      label: "閲覧のみの人の見え方",
      render: () => <TodayViewerView date={TODAY.date} text={TODAY_VIEWER_TEXT} />,
    },
    {
      key: "setup",
      label: "はじめの設定の前（AI もデータもまだ無い）",
      render: () => <TodaySetupView body={TODAY_SETUP_BODY} />,
    },
    { key: "stopped", label: "自動実行が止まっている", render: () => <TodayStoppedView {...TODAY_STOPPED} /> },
    {
      key: "detail",
      label: "スマホ幅：行を押して中身を開いた所（いつもの形）",
      render: () => <TodayView {...TODAY_DETAIL} />,
    },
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
