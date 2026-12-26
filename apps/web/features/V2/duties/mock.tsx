// 担当業務 の下絵（K-2007）：状態の並び
import type { V2Screen } from "@/features/V2/types";
import { DUTIES_ALL, DUTIES_EMPTY, DUTIES_GROUPS } from "./sample";
import { DUTIES_OPEN, DUTIES_SCOPES, DUTIES_SOLO } from "./sample";
import { DUTIES_STOPPED } from "./sample";
import { DUTIES_TEST } from "./sample";
import { DutiesView } from "./views";

export const SCREEN: V2Screen = {
  id: "duties",
  frame: "work",
  crumbs: [{ label: "担当業務" }],
  states: [
    {
      key: "default",
      label: "全部：担当業務の表（絞り込みと検索）と、選んだ 1 件の中身（保存する）",
      render: () => <DutiesView {...DUTIES_ALL} />,
    },
    {
      key: "groups",
      label: "グループごと：カンバン（列＝グループ）。札を動かして引き継ぐ",
      render: () => <DutiesView {...DUTIES_GROUPS} />,
    },
    {
      key: "scopes",
      label: "効く範囲：会社 → グループ → 個人 と引き継ぎ先",
      render: () => <DutiesView {...DUTIES_SCOPES} />,
    },
    {
      key: "test",
      label: "テストで動かす：定義を変えたあと、外に出さずに 1 回動かす",
      render: () => <DutiesView {...DUTIES_TEST} />,
    },
    {
      key: "solo",
      label: "1 人で使う会社：グループが無く、表 1 つ",
      render: () => <DutiesView {...DUTIES_SOLO} />,
    },
    { key: "empty", label: "担当業務が 0 件", render: () => <DutiesView {...DUTIES_EMPTY} /> },
    {
      key: "stopped",
      label: "AI が止まっている：上に知らせの帯",
      render: () => <DutiesView {...DUTIES_STOPPED} />,
    },
    {
      key: "open",
      label: "スマホ幅：行を押して中身を開いた所",
      render: () => <DutiesView {...DUTIES_OPEN} />,
    },
  ],
};
