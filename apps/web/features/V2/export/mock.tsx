// 持ち出す /export の下絵（K-2005）。状態は元の下絵 v1-export の 2 つ（いつもの形・AI が止まっている）＋はじめての書き出し・見る権限が無い役
//   空の状態は無い（持ち出す物＝設定と記録は、登録の時から必ず在る）
import type { V2Screen } from "@/features/V2/types";
import { EXPORT, EXPORT_DENIED, EXPORT_FIRST, EXPORT_STOPPED } from "./sample";
import { ExportView } from "./views";

export const SCREEN: V2Screen = {
  id: "export",
  frame: "work",
  crumbs: [{ label: "持ち出す" }],
  states: [
    { key: "default", label: "全部を選んである・書き出しの履歴が 2 件", render: () => <ExportView {...EXPORT} /> },
    { key: "first", label: "まだ 1 回も書き出していない", render: () => <ExportView {...EXPORT_FIRST} /> },
    {
      key: "stopped",
      label: "AI が止まっている（持ち出しはできる）",
      render: () => <ExportView {...EXPORT_STOPPED} />,
    },
    {
      key: "noaccess",
      label: "見る権限が無い役（メンバー・閲覧のみ）",
      render: () => <ExportView {...EXPORT_DENIED} />,
    },
  ],
};
