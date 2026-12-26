// 会社モデルの下絵（K-2003）。元の下絵 06_mockup/v1/v1-company-model.html の状態を並べる
import type { V2Screen } from "@/features/V2/types";
import { MODEL, MODEL_SOLO } from "./sample";
import { CompanyModelView } from "./views";

export const SCREEN: V2Screen = {
  id: "company-model",
  frame: "work",
  crumbs: [{ label: "会社モデル" }],
  states: [
    { key: "default", label: "全体：真ん中の定義と、中身の 7 つ", render: () => <CompanyModelView {...MODEL} /> },
    { key: "versions", label: "版の履歴", render: () => <CompanyModelView {...MODEL} tab="versions" /> },
    {
      key: "templates",
      label: "テンプレ（定義の写し）",
      render: () => <CompanyModelView {...MODEL} tab="templates" />,
    },
    {
      key: "solo",
      label: "層が無い会社（一人社長）：会社 → あなた → AI社員",
      render: () => <CompanyModelView {...MODEL_SOLO} />,
    },
    { key: "empty", label: "会社モデルがまだ無い", render: () => <CompanyModelView {...MODEL} empty /> },
    {
      key: "ai-stopped",
      label: "AI が止まっている（定義はそのまま見られる）",
      render: () => <CompanyModelView {...MODEL} aiStopped />,
    },
  ],
};
