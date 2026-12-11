// v1.0.5 下絵 v105-claude-cards（係 cd1）：カード「一覧」（範囲 T10・道具は T7）の MOCKS の行。mocks.tsx が集める。
//   purpose：会話の中で、自分に関係するチケットの今を見渡し、確かめたい 1 本を選ぶ（深い所は Kaname で開く）。
//   行は { id, card, label, ticket, note, user, reply, tool, mode } の順と引用符を崩さない（機械が読む）。
//   道具（Kaname の MCP の口 /mcp・操作ごと）：list_tickets（読む：条件で一覧を読む。Claude が条件を渡す・画面も「もう一度読む」で呼ぶ）。
//   画面の側の動き：ui/message（行を選ぶ＝会話に「<番号> を確かめて」を送る → Claude が get_ticket で「1 本」のカードを出す）・
//     ui/open-link（Kaname で開く＝同じ条件の一覧の頁）・ui/request-display-mode（全画面で見る・web とデスクトップだけ）
export interface ListMockRow {
  id: string;
  card: "list";
  label: string;
  ticket: string;
  note: string;
  user: string;
  reply: string;
  tool: string;
  mode?: "fullscreen";
}

const ASK = "自分が担当で終わっていないチケットを見せて";
const READY = "高本さんが担当で、終わっていないチケットは 7 件です。期限を過ぎたものが 2 件あります。";
const TOOL = "list_tickets";

// prettier-ignore
export const LIST_MOCKS: readonly ListMockRow[] = [
  { id: "list-normal", card: "list", label: "一覧：普通（自分が担当・5 件を表示・ほかにもあります）", ticket: "K-1519", note: "Claude が list_tickets（担当＝自分・終わっていない）を呼んだ答え。行を選ぶ＝ui/message で「<番号> を確かめて」を会話に送る。「全画面で見る」＝ui/request-display-mode（375 には出さない）。「Kaname で開く」＝ui/open-link で同じ条件の一覧。", user: ASK, reply: READY, tool: TOOL },
  { id: "list-picked", card: "list", label: "一覧：行を選んだ後（会話に送った）", ticket: "K-1519", note: "行を選んだ後。ui/message で「EG-119 を確かめて」を送った。選んだ行に面を付け、送った字を出す。続きは Claude が get_ticket で「1 本」のカードを出す。", user: ASK, reply: READY, tool: TOOL },
  { id: "list-loading", card: "list", label: "一覧：読み込み中", ticket: "K-1519", note: "list_tickets の答えを待つ間。最後の形と同じ並びの棒（回る印は使わない）。", user: ASK, reply: "Kaname のチケットを読んでいます。", tool: TOOL },
  { id: "list-empty", card: "list", label: "一覧：空（チケットがまだ無い）", ticket: "K-1519", note: "list_tickets の答えが 0 件で、ワークスペースにチケットが 1 件も無い。作るのは会話で頼む（「作る」のカード）か Kaname で。", user: ASK, reply: "このワークスペースにはまだチケットがありません。", tool: TOOL },
  { id: "list-nohit", card: "list", label: "一覧：空（条件に合う物が 0 件）", ticket: "K-1519", note: "list_tickets の答えが 0 件（条件で絞った結果）。条件を変えるのは会話で頼む（カードに絞りの欄は置かない）。", user: "期限を過ぎた自分のチケットはある？", reply: "期限を過ぎたチケットはありません。", tool: TOOL },
  { id: "list-error", card: "list", label: "一覧：エラー（読み込めない）", ticket: "K-1519", note: "list_tickets が失敗。「もう一度読む」＝画面から list_tickets を呼び直す（app.callServerTool）。", user: ASK, reply: "Kaname のチケットを読めませんでした。", tool: TOOL },
  { id: "list-plan", card: "list", label: "一覧：押せない（プラン）", ticket: "K-1519", note: "list_tickets がプランで不可と返す（判定は T8 の 1 か所）。中身は出さず理由だけ。「全画面で見る」は灰。「Kaname で開く」は押せる。", user: ASK, reply: "このワークスペースのプランでは、Claude から一覧を見られません。", tool: TOOL },
  { id: "list-auth", card: "list", label: "一覧：ログインが切れた", ticket: "K-1519", note: "list_tickets が 401。「Kaname にログインする」＝ui/open-link。ほかのカードと同じ形（run-auth と同じ）。", user: ASK, reply: "Kaname へのログインが切れています。", tool: TOOL },
  { id: "list-full", card: "list", label: "一覧：全画面の形（web・デスクトップ）", ticket: "K-1519", note: "「全画面で見る」で開く広い形。表の列は 番号・題名・状態・担当・期限。絞りは見えるボタン（自分が担当／グループ全部・状態）で、画面から list_tickets を呼び直す。題名を押す＝ui/message。モバイルは出さない（Kaname で開く）。", user: ASK, reply: READY, tool: TOOL, mode: "fullscreen" },
];
