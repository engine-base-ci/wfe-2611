// v1.0.5 下絵 v105-claude-cards（係 cd2）：カード「作る・更新・渡すの確かめ」と「記録」の MOCKS の行。cd1 の mocks.tsx がこれを集める。
//   1 つの id ＝ 1 つの状態。行は { id, card, label, ticket, note, user, reply, tool, mode } の順（tool＝カードを出した道具・mode は全画面だけ）と引用符を崩さない（機械が読む）。
//   card：confirm＝作る・更新・渡すの確かめ（T12・T14 の渡す）／log＝記録（T13）。描くのは ./confirm-log.tsx の ConfirmLogCard（id を渡す）。
//   note に「カードが呼ぶ道具」を書く。user／reply は会話の枠（frame.tsx の Frame）の上に出す利用者の文と Claude の返事（下絵だけ）。
//   道具の名前（すべて Kaname の MCP の口 /mcp の道具・操作ごと）：
//     名前は mcp-tools.md に統一（決め P9）：get_ticket（読む：1 本を読む）／create_ticket（作る）／update_ticket（変える）／
//     create_ticket_handover（渡す）／list_audit_events（記録を読む・範囲は役割で決まる）。
//     下書き＝Claude が create_ticket／update_ticket／create_ticket_handover を direct なしで呼んだ答え（案をカードに出す・Kaname には書かない）
//     作る・変える・渡すはカードのボタンからだけ呼ぶ（visibility app）。Claude は下書きまで（代表の決め：作る／渡すは下書きを人が押す）
//   画面の側の動き：ui/message（会話に文を送る）・ui/open-link（Kaname で開く）・ui/request-display-mode（横の面／全画面）
export interface ConfirmLogMockRow {
  id: string;
  card: "confirm" | "log";
  label: string;
  ticket: string;
  note: string;
  user: string;
  reply: string;
  tool?: string;
  mode?: "inline" | "fullscreen";
}

const C_ASK = "今の話をチケットにして。セイコー商事の 11 月分の請求書、金曜までに佐藤さんに";
const C_DRAFT = "下書きを作りました。よければ下のカードで作ってください。直したい所は、このまま会話で言ってください。";
const U_ASK = "EG-128 の期限を来週の金曜にして、担当を佐藤さんに";
const U_DRAFT = "EG-128 の直す案です。変わる所だけ並べました。";
const H_ASK = "EG-121 を佐藤さんに渡して。12/9 から休みだから";
const H_DRAFT = "佐藤さんに渡す下書きです。一言は Kaname の帯にそのまま出ます。";
const L_ASK = "今日 Claude で何をしたか見せて";
const L_REPLY = "今日の記録です。Claude からした操作には札が付いています。";
const LT_ASK = "EG-128 の記録を見せて";
const LT_REPLY = "EG-128 の記録を新しい順に並べました。";

// prettier-ignore
export const CONFIRM_LOG_MOCKS: readonly ConfirmLogMockRow[] = [
  { id: "cf-create", card: "confirm", label: "作るの確かめ：普通（Claude の下書き）", ticket: "K-1521", note: "Claude が create_ticket（下書き）で出した案。「作る」＝create_ticket（direct）（画面だけ・visibility app）。「Kaname で開く」＝ui/open-link（作る画面に下書きを入れて開く）。直すは会話で（カードに欄は置かない）。", user: C_ASK, reply: C_DRAFT, tool: "create_ticket" },
  { id: "cf-redrafted", card: "confirm", label: "作るの確かめ：会話で直した後（直した所に印）", ticket: "K-1521", note: "会話で「期限は 12/10 に」と言われ、Claude が create_ticket（下書き）を呼び直した。同じカードが新しい案に替わり、変わった所に「直しました」。", user: "期限は 12/10 にして", reply: "期限を 12/10（木）に直しました。", tool: "create_ticket" },
  { id: "cf-update", card: "confirm", label: "更新の確かめ：普通（前 → 後）", ticket: "K-1521", note: "get_ticket で今の値を読み、update_ticket（下書き）で直す案。「直す」＝update_ticket（direct）（読んだ版を添えて送る・先に変わっていれば断る）。", user: U_ASK, reply: U_DRAFT, tool: "update_ticket" },
  { id: "cf-handoff", card: "confirm", label: "渡すの確かめ：普通（相手・一言）", ticket: "K-1521", note: "create_ticket_handover（下書き）の案。「渡す」＝create_ticket_handover（direct）。相手に Kaname の帯と鈴が届く。", user: H_ASK, reply: H_DRAFT, tool: "create_ticket_handover" },
  { id: "cf-loading", card: "confirm", label: "確かめ：読み込み中", ticket: "K-1521", note: "create_ticket（下書き）の答えを待つ間。最後の形と同じ並びの棒（回る印は使わない）。ボタンは出したまま押せない。", user: C_ASK, reply: "下書きを作っています。", tool: "create_ticket" },
  { id: "cf-sending", card: "confirm", label: "確かめ：押した後・送っている間", ticket: "K-1521", note: "create_ticket（direct）を待つ間。ボタンは処理中で押せない（二重に作らない）。答えが来るまでカードを閉じても作るのは 1 回。", user: C_ASK, reply: C_DRAFT, tool: "create_ticket" },
  { id: "cf-created", card: "confirm", label: "作った後（送った後）", ticket: "K-1521", note: "create_ticket（direct）の答え。記録は「あなた（Claude から）」。カードを開き直しても get_ticket で作った後の形（もう一度作れない）。「Kaname で開く」＝ui/open-link。", user: C_ASK, reply: "EG-129 を作りました。", tool: "create_ticket" },
  { id: "cf-updated", card: "confirm", label: "直した後（送った後）", ticket: "K-1521", note: "update_ticket（direct）の答え。変わった所を前 → 後で残す。「Kaname で開く」＝ui/open-link。", user: U_ASK, reply: "EG-128 を直しました。", tool: "update_ticket" },
  { id: "cf-handed", card: "confirm", label: "渡した後（返事待ち）", ticket: "K-1521", note: "create_ticket_handover（direct）の答え。相手が受ける・断るまで返事待ち。取り消し・催促は Kaname で（カードの操作は 2 つまで）。", user: H_ASK, reply: "佐藤さんに渡しました。返事が来たら Kaname の鈴で知らせます。", tool: "create_ticket_handover" },
  { id: "cf-nochange", card: "confirm", label: "更新の確かめ：空（変わる所が無い）", ticket: "K-1521", note: "update_ticket（下書き）の案が今の値と同じ。「直す」は灰で押せない＋理由。", user: "EG-128 の担当を佐藤さんに", reply: "EG-128 はもう佐藤さんが担当です。", tool: "update_ticket" },
  { id: "cf-invalid", card: "confirm", label: "作るの確かめ：エラー（期限が過ぎた日・題名が空）", ticket: "K-1521", note: "create_ticket（下書き）の答えに欄の誤り。「作る」は灰で押せない＋理由。直すのは会話か Kaname で開く。", user: "請求書のチケットを 12/1 期限で作って", reply: "下書きを作りましたが、期限が過ぎた日です。", tool: "create_ticket" },
  { id: "cf-conflict", card: "confirm", label: "更新の確かめ：エラー（先に別の人が直した）", ticket: "K-1521", note: "update_ticket（direct）が「版が違う」で断った。何も書いていない。「出し直してもらう」＝ui/message（新しい値で案を作り直して）。", user: U_ASK, reply: U_DRAFT, tool: "update_ticket" },
  { id: "cf-send-error", card: "confirm", label: "確かめ：エラー（送れなかった）", ticket: "K-1521", note: "create_ticket（direct）が通信の誤りで失敗。Kaname には何も書いていない（同じ下書きの合言葉で二重にしない）。「もう一度送る」＝create_ticket（direct）。", user: C_ASK, reply: C_DRAFT, tool: "create_ticket" },
  { id: "cf-notfound", card: "confirm", label: "渡すの確かめ：エラー（チケットが開けない）", ticket: "K-1521", note: "create_ticket_handover（下書き）が見つからない（404）。消された物と見る権限の無い物は同じ字。", user: "EG-140 を佐藤さんに渡して", reply: "EG-140 を開けませんでした。", tool: "create_ticket_handover" },
  { id: "cf-off-target", card: "confirm", label: "渡すの確かめ：押せない（相手が受け取れない）", ticket: "K-1521", note: "create_ticket_handover（下書き）の答えで相手が外れた人。「渡す」は灰＋理由。", user: "EG-121 を田中さんに渡して", reply: "田中さんには渡せません。", tool: "create_ticket_handover" },
  { id: "cf-off-role", card: "confirm", label: "確かめ：押せない（役割・閲覧のみ）", ticket: "K-1521", note: "create_ticket（下書き）が役割で作れないと返す（判定は T8 と同じ 1 か所）。create_ticket（direct）も断る。", user: C_ASK, reply: "下書きは作れましたが、作るのは閲覧のみの役割ではできません。", tool: "create_ticket" },
  { id: "cf-off-plan", card: "confirm", label: "確かめ：押せない（プラン）", ticket: "K-1521", note: "create_ticket（下書き）がプランで不可と返す（判定は T8 の 1 か所）。create_ticket（direct）も断る。", user: C_ASK, reply: C_DRAFT, tool: "create_ticket" },
  { id: "cf-auth", card: "confirm", label: "確かめ：ログインが切れた", ticket: "K-1521", note: "create_ticket（下書き）が 401。「Kaname にログインする」＝ui/open-link。ほかのカードと同じ形。", user: C_ASK, reply: "Kaname へのログインが切れています。", tool: "create_ticket" },
  { id: "lg-recent", card: "log", label: "記録：普通（管理者・会社全体・今日）", ticket: "K-1523", note: "list_audit_events（範囲・日）。値は 4 行まで。範囲は見える切り替え（メニューなし）で list_audit_events を呼び直す。「全部を見る」＝ui/request-display-mode（横の面／全画面）。375 は「Kaname で開く」＝ui/open-link。", user: L_ASK, reply: L_REPLY, tool: "list_audit_events" },
  { id: "lg-ticket", card: "log", label: "記録：1 本のチケットの記録", ticket: "K-1523", note: "list_audit_events（チケット）。get_ticket で題名を読む。範囲の切り替えは出さない（1 本の中）。", user: LT_ASK, reply: LT_REPLY, tool: "list_audit_events" },
  { id: "lg-member", card: "log", label: "記録：メンバー（自分の操作と見られるチケットだけ・会社全体は灰）", ticket: "K-1523", note: "list_audit_events が役割で範囲を絞る（メンバーは自分の操作と見られるチケット）。会社全体は灰＋理由。", user: L_ASK, reply: L_REPLY, tool: "list_audit_events" },
  { id: "lg-loading", card: "log", label: "記録：読み込み中", ticket: "K-1523", note: "list_audit_events を待つ間。行と同じ並びの棒。", user: L_ASK, reply: "記録を読んでいます。", tool: "list_audit_events" },
  { id: "lg-nothing", card: "log", label: "記録：空（まだ記録が無い）", ticket: "K-1523", note: "list_audit_events が 0 件。", user: L_ASK, reply: "今日の記録はまだありません。", tool: "list_audit_events" },
  { id: "lg-error", card: "log", label: "記録：エラー（読み込めない）", ticket: "K-1523", note: "list_audit_events が失敗。「もう一度読む」＝list_audit_events。", user: L_ASK, reply: "記録を読めませんでした。", tool: "list_audit_events" },
  { id: "lg-off-plan", card: "log", label: "記録：押せない（プラン）", ticket: "K-1523", note: "list_audit_events がプランで不可と返す（判定は T8 の 1 か所）。中身は出さない。", user: L_ASK, reply: "記録を開けませんでした。", tool: "list_audit_events" },
  { id: "lg-auth", card: "log", label: "記録：ログインが切れた", ticket: "K-1523", note: "list_audit_events が 401。「Kaname にログインする」＝ui/open-link。ほかのカードと同じ形。", user: L_ASK, reply: "Kaname へのログインが切れています。", tool: "list_audit_events" },
  { id: "lg-full", card: "log", label: "記録：横の面・全画面の形（対象は番号のボタン）", ticket: "K-1523", note: "「全部を見る」で開く広い形（web・デスクトップだけ・モバイルは Kaname で開く）。list_audit_events を日・範囲・種類で呼ぶ。行の対象（番号だけ・前 → 後は出さない＝P18）を押す＝ui/open-link。", user: L_ASK, reply: L_REPLY, tool: "list_audit_events", mode: "fullscreen" },
];
