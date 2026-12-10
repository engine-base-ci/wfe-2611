// v1.0.5 下絵 v105-claude-cards（係 cd1）：カード「1 本を確かめる」（範囲 T11・道具は T7）の MOCKS の行。mocks.tsx が集める。
//   purpose：会話の中で 1 本のチケットの今（状態・担当・期限・確認項目の進み・最後の更新）を確かめ、Claude に頼むか Kaname で開く。
//   行は { id, card, label, ticket, note, user, reply, tool } の順と引用符を崩さない（機械が読む）。
//   道具（Kaname の MCP の口 /mcp・操作ごと）：get_ticket（読む：1 本を読む。Claude が番号を渡す・画面も「もう一度読む」で呼ぶ。cd2 の確かめのカードと同じ名前）。
//   画面の側の動き：ui/message（「Claude に頼む」＝会話に「<番号>「<題名>」を進めて」を送る → Claude が run_get で「実行の進み」のカードを出し、そこで頼む）・
//     ui/open-link（Kaname で開く＝そのチケットの頁）。更新・記録・渡すはカードに置かず、会話で頼む（cd2 の確かめのカード）
export interface OneMockRow {
  id: string;
  card: "one";
  label: string;
  ticket: string;
  note: string;
  user: string;
  reply: string;
  tool: string;
}

const ASK = "EG-119 を確かめて";
const READY = "EG-119 は作業中で、確認項目は 3 つのうち 1 つが済んでいます。期限は 11/04 です。";
const TOOL = "get_ticket";

// prettier-ignore
export const ONE_MOCKS: readonly OneMockRow[] = [
  { id: "one-normal", card: "one", label: "1 本：普通（作業中）", ticket: "K-1520", note: "Claude が get_ticket を呼んだ答え。値は 状態・担当・期限・確認項目・最後の更新 の 5 つ。「Claude に頼む」＝ui/message で「EG-119「問い合わせ（山田様）に一次返信する」を進めて」を送る（Kaname には書かない・頼む前の確かめは「実行の進み」のカード）。「Kaname で開く」＝ui/open-link。", user: ASK, reply: READY, tool: TOOL },
  { id: "one-sent", card: "one", label: "1 本：送った後（会話に送った）", ticket: "K-1520", note: "「Claude に頼む」を押した後。同じ頼みを二重に送らないよう灰にし、送った字を出す。続きは Claude が run_get で「実行の進み」のカードを出す。", user: ASK, reply: READY, tool: TOOL },
  { id: "one-loading", card: "one", label: "1 本：読み込み中", ticket: "K-1520", note: "get_ticket の答えを待つ間。最後の形と同じ並びの棒。", user: ASK, reply: "EG-119 を読んでいます。", tool: TOOL },
  { id: "one-notfound", card: "one", label: "1 本：空（開けない：消された・見る権限が無い）", ticket: "K-1520", note: "get_ticket が「無い」と返す。消された物と見る権限の無い物は同じ字（あるかどうかを漏らさない）。「Kaname で開く」はチケットの一覧を開く。", user: "EG-099 を確かめて", reply: "EG-099 は開けませんでした。", tool: TOOL },
  { id: "one-error", card: "one", label: "1 本：エラー（読み込めない）", ticket: "K-1520", note: "get_ticket が失敗。「もう一度読む」＝画面から get_ticket を呼び直す（app.callServerTool）。", user: ASK, reply: "EG-119 を読めませんでした。", tool: TOOL },
  { id: "one-viewer", card: "one", label: "1 本：押せない（役割・閲覧のみ）", ticket: "K-1520", note: "get_ticket の答えに「頼めない：役割」。見るのはできる。「Claude に頼む」は灰と理由。run_start も Kaname が断る（T8 の判定）。", user: ASK, reply: READY, tool: TOOL },
  { id: "one-plan", card: "one", label: "1 本：押せない（プラン）", ticket: "K-1520", note: "get_ticket の答えに「頼めない：プラン」（判定は T8 の 1 か所）。「Claude に頼む」は灰と理由。", user: ASK, reply: READY, tool: TOOL },
  { id: "one-busy", card: "one", label: "1 本：押せない（もう Claude が進めている）", ticket: "K-1520", note: "1 チケット 1 実行。get_ticket の答えに今の実行がある。「Claude に頼む」は灰と理由（進みは「実行の進み」のカードか Kaname で）。", user: ASK, reply: "EG-119 は Claude が 10:42 から進めています。", tool: TOOL },
  { id: "one-done", card: "one", label: "1 本：押せない（完了）", ticket: "K-1520", note: "完了したチケット。頼む物が無いので「Claude に頼む」は灰と理由。", user: "JD-112 を確かめて", reply: "JD-112 は 10/30 に完了しています。", tool: TOOL },
  { id: "one-auth", card: "one", label: "1 本：ログインが切れた", ticket: "K-1520", note: "get_ticket が 401。「Kaname にログインする」＝ui/open-link。ほかのカードと同じ形（run-auth と同じ）。", user: ASK, reply: "Kaname へのログインが切れています。", tool: TOOL },
];
