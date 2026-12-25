// 取り込み /import の下絵（K-2005）。状態は元の下絵 v1-import の 3 つ（いつもの形・空・AI が止まっている）＋見る権限が無い役
import type { V2Screen } from "@/features/V2/types";
import { IMPORT, IMPORT_DENIED, IMPORT_EMPTY, IMPORT_STOPPED } from "./sample";
import { ImportView } from "./views";

export const SCREEN: V2Screen = {
  id: "import",
  frame: "work",
  crumbs: [{ label: "取り込み" }],
  states: [
    {
      key: "default",
      label: "読んだ結果が 3 件（確認待ち）・取り込み済みが 2 件",
      render: () => <ImportView {...IMPORT} />,
    },
    { key: "empty", label: "まだ何も入れていない", render: () => <ImportView {...IMPORT_EMPTY} /> },
    {
      key: "stopped",
      label: "AI が止まっている（入れた 1 件が読むのを待っている）",
      render: () => <ImportView {...IMPORT_STOPPED} />,
    },
    {
      key: "noaccess",
      label: "見る権限が無い役（メンバー・閲覧のみ）",
      render: () => <ImportView {...IMPORT_DENIED} />,
    },
  ],
};
