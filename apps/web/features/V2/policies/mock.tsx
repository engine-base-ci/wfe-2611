// ルール の下絵（K-2007）：状態の並び
import type { V2Screen } from "@/features/V2/types";
import { POLICIES_ADMIN, POLICIES_EDIT, POLICIES_EMPTY } from "./sample";
import { POLICIES_GUEST, POLICIES_MEMBER, POLICIES_SOLO } from "./sample";
import { POLICIES_STOPPED } from "./sample";
import { PoliciesView } from "./views";

export const SCREEN: V2Screen = {
  id: "policies",
  frame: "work",
  crumbs: [{ label: "ルール" }],
  states: [
    {
      key: "default",
      label: "管理者：全部の範囲が見え、運営のほかは直せる",
      render: () => <PoliciesView {...POLICIES_ADMIN} />,
    },
    {
      key: "edit",
      label: "「直す」の小窓を開いた形（保存する）",
      render: () => <PoliciesView {...POLICIES_EDIT} />,
    },
    {
      key: "solo",
      label: "1 人で使う会社：運営と自分の範囲だけ",
      render: () => <PoliciesView {...POLICIES_SOLO} />,
    },
    {
      key: "member",
      label: "メンバー（グループの長）：会社は見るだけ・自分のグループと自分は直せる",
      render: () => <PoliciesView {...POLICIES_MEMBER} />,
    },
    {
      key: "guest",
      label: "ゲスト：運営と自分の範囲だけ",
      render: () => <PoliciesView {...POLICIES_GUEST} />,
    },
    {
      key: "empty",
      label: "会社・グループ・自分のルールが 0 件（運営のルールだけ）",
      render: () => <PoliciesView {...POLICIES_EMPTY} />,
    },
    {
      key: "stopped",
      label: "AI が止まっている：上に知らせの帯",
      render: () => <PoliciesView {...POLICIES_STOPPED} />,
    },
  ],
};
