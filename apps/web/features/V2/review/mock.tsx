// ふりかえり /review の下絵（K-2002）。見た目の部品 views.tsx に仮の値 sample.ts を渡すだけ。
import type { V2Screen } from "@/features/V2/types";
import { AI_NAME, MEMBER_REVIEW, REPAIR_HREF, REVIEW } from "./sample";
import { ReviewEmptyView, ReviewNoAccessView, ReviewView } from "./views";

export const SCREEN: V2Screen = {
  id: "review",
  frame: "work",
  crumbs: [{ label: "ふりかえり" }],
  states: [
    { key: "default", label: "月次：できた所・できなかった所を木で読む", render: () => <ReviewView {...REVIEW} /> },
    { key: "quarterly", label: "四半期：前の期との比較", render: () => <ReviewView {...REVIEW} tab="quarterly" /> },
    {
      key: "carry",
      label: "繰り越し：未達を翌月に上乗せし、守れないなら見直しを提案",
      render: () => <ReviewView {...REVIEW} tab="carry" />,
    },
    { key: "empty", label: "ふりかえりが 0 件", render: () => <ReviewEmptyView aiName={AI_NAME} /> },
    {
      key: "stopped",
      label: "自分のAIが止まっている",
      render: () => <ReviewView {...REVIEW} stoppedRepairHref={REPAIR_HREF} />,
    },
    { key: "noaccess", label: "見る役でない人（担当者）が開いた", render: () => <ReviewNoAccessView /> },
    {
      key: "share",
      label: "仮の案：管理者が「見せる相手」の小窓を開いた",
      render: () => <ReviewView {...REVIEW} shareOpen />,
    },
    {
      key: "member",
      label: "仮の案：担当者に月次だけを見せた時の見え方",
      render: () => <ReviewView {...MEMBER_REVIEW} />,
    },
  ],
};
