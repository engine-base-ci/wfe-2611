import type { V2Screen } from "@/features/V2/types";
import { CREATE, CREATE_TICKET, DETAIL_GROUP, DETAIL_OPS } from "./sample";
import { DRAFT, DRAFT_SECRET, SPREAD, WORK_TYPES } from "./sample";
import { WORK_TYPES_EMPTY, WORK_TYPES_MEMBER } from "./sample";
import { WorkTypesView } from "./views";

export const SCREEN: V2Screen = {
  id: "work-types",
  frame: "work",
  crumbs: [{ label: "AI", href: "/ai" }, { label: "業務の型" }],
  states: [
    {
      key: "default",
      label: "管理者が見た形：型の表（置き場の札で絞る・検索）と、選んだ型の中身・広げたいの申請 1 件",
      render: () => <WorkTypesView {...WORK_TYPES} />,
    },
    {
      key: "detail",
      label: "型を開いた形（右の中身・スマホ幅は中身だけ）：欄と説明だけ（直せる人には「欄を直す」）",
      render: () => <WorkTypesView {...WORK_TYPES} open={DETAIL_GROUP} mview="detail" />,
    },
    {
      key: "detail-ops",
      label: "はじめから使える型を開いた形（右の中身）：欄は直せない（ルールを重ねる）",
      render: () => <WorkTypesView {...WORK_TYPES} open={DETAIL_OPS} mview="detail" />,
    },
    {
      key: "create",
      label: "「＋ 型を作る」①：高本AIと話して作る",
      render: () => <WorkTypesView {...WORK_TYPES} dialog={CREATE} />,
    },
    {
      key: "create-ticket",
      label: "「＋ 型を作る」①：終わったチケットから作る",
      render: () => <WorkTypesView {...WORK_TYPES} dialog={CREATE_TICKET} />,
    },
    {
      key: "draft",
      label: "「＋ 型を作る」②：高本AIが埋めた下書きを欄ごとに直す（検査を通った）",
      render: () => <WorkTypesView {...WORK_TYPES} dialog={DRAFT} />,
    },
    {
      key: "draft-secret",
      label: "「＋ 型を作る」②：パスワードらしい字が在って保存できない",
      render: () => <WorkTypesView {...WORK_TYPES} dialog={DRAFT_SECRET} />,
    },
    {
      key: "member",
      label: "メンバーが見た形：申請は届かない・自分の型の 1 つを営業に申請中",
      render: () => <WorkTypesView {...WORK_TYPES_MEMBER} />,
    },
    {
      key: "spread",
      label: "自分の型の「広げる」を押した：グループか会社に申請する小窓",
      render: () => <WorkTypesView {...WORK_TYPES_MEMBER} dialog={SPREAD} />,
    },
    {
      key: "empty",
      label: "会社・グループ・自分の型が 0 件（はじめから使える型だけ）",
      render: () => <WorkTypesView {...WORK_TYPES_EMPTY} />,
    },
    { key: "error", label: "読み込めなかった", render: () => <WorkTypesView {...WORK_TYPES} failed /> },
  ],
};
