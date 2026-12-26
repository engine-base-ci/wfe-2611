// ワークスペースを消す /settings/close の下絵（K-2005）。状態は元の下絵 v1-account-close の 6 つ（依存の確認・休止・退会・退会した・空・AI が止まっている）
//   ＋今の決めとの違いを見比べる形（持ち出しを出さない・本体の設定と同じ小窓で確かめる）・名前が合った形・見る権限が無い役
import type { V2Screen } from "@/features/V2/types";
import { CLOSE, CLOSE_CLOSING, CLOSE_DENIED, CLOSE_DIALOG } from "./sample";
import { CLOSE_EMPTY, CLOSE_FORM, CLOSE_NO_EXPORT } from "./sample";
import { CLOSE_PAUSE, CLOSE_READY, CLOSE_STOPPED } from "./sample";
import { AccountCloseView } from "./views";

export const SCREEN: V2Screen = {
  id: "account-close",
  frame: "work",
  crumbs: [{ label: "設定", href: "/settings/company" }, { label: "ワークスペースを消す" }],
  states: [
    {
      key: "default",
      label: "消す前の確かめ：何が消えて何が残るか・先に済ませること（先に持ち出す）",
      render: () => <AccountCloseView {...CLOSE} />,
    },
    {
      key: "no-export",
      label: "消す前の確かめ：持ち出しを出さない形（持ち出しを作らない決めのまま）",
      render: () => <AccountCloseView {...CLOSE_NO_EXPORT} />,
    },
    { key: "pause", label: "休止する（消さない）", render: () => <AccountCloseView {...CLOSE_PAUSE} /> },
    {
      key: "close",
      label: "消す手続き：名前を打つ前（主ボタンは押せない）",
      render: () => <AccountCloseView {...CLOSE_FORM} />,
    },
    { key: "close-ready", label: "消す手続き：名前が合った", render: () => <AccountCloseView {...CLOSE_READY} /> },
    {
      key: "close-dialog",
      label: "消す手続き：本体の設定と同じ小窓で名前を打つ形",
      render: () => <AccountCloseView {...CLOSE_DIALOG} />,
    },
    {
      key: "closing",
      label: "消す手続きを始めた（あと 14 日・取り消せる）",
      render: () => <AccountCloseView {...CLOSE_CLOSING} />,
    },
    {
      key: "empty",
      label: "データがまだ無い（先に済ませることが無い）",
      render: () => <AccountCloseView {...CLOSE_EMPTY} />,
    },
    { key: "stopped", label: "AI が止まっている", render: () => <AccountCloseView {...CLOSE_STOPPED} /> },
    {
      key: "noaccess",
      label: "見る権限が無い役（メンバー・閲覧のみ）",
      render: () => <AccountCloseView {...CLOSE_DENIED} />,
    },
  ],
};
