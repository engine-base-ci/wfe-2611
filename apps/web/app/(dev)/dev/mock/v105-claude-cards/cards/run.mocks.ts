// v1.0.5 下絵 v105-claude-cards（係 cd3）：カード「実行の進み」の MOCKS の行。cd1 の mocks.tsx がこれを集める。
//   1 つの id ＝ 1 つの状態。行は { id, card, label, ticket, note, user, reply } の順と引用符を崩さない（機械が読む）。
//   ticket は範囲の表の番号（T14 渡す／実行・道具は T7）。note に「カードが呼ぶ道具」を書く。
//   user／reply は会話の枠（frame.tsx の Frame）の上に出す利用者の文と Claude の返事（下絵だけ）。
//   道具の名前（すべて Kaname の MCP の口 /mcp の道具・操作ごと）：
//     run_get（読む：チケットと今の実行を読む・画面だけ visibility app でも呼ぶ）／run_start（始める）／run_progress（進みを残す）／
//     run_result（結果：成果物と確認項目の答えを残し承認を頼む）／run_stop（止める：Kaname に止めた印・画面だけ visibility app）
//   画面の側の動き：ui/message（会話に文を送る）・ui/open-link（Kaname で開く）・ui/request-display-mode（横の面／全画面）
export interface RunMockRow {
  id: string;
  card: "run";
  label: string;
  ticket: string;
  note: string;
  user: string;
  reply: string;
}

const ASK = "EG-119 の一次返信を進めて";
const READY =
  "EG-119 の実施事項と確認項目を読みました。下のカードから頼むと、Kaname の道具で読み・書き・記録しながら進めます。";
export const RUN_PROMPT =
  "EG-119「問い合わせ（山田様）に一次返信する」の実施事項を、Kaname の道具で進めてください。終わったら確認項目で確かめ、成果物と記録を Kaname に残して、承認を待ってください。";
const STARTED = "始めます。進みは下のカードに出ます。";

// prettier-ignore
export const RUN_MOCKS: readonly RunMockRow[] = [
  { id: "run-loading", card: "run", label: "実行の進み：読み込み中", ticket: "K-1522", note: "Claude が run_get を呼ぶとカードが出て 1 回読む。最後の形と同じ並びの棒（回る印は使わない）。", user: ASK, reply: READY },
  { id: "run-before", card: "run", label: "実行の進み：普通（始める前）", ticket: "K-1522", note: "カードは run_get の答え。「Claude に頼む」＝ui/message で下の文を会話に送る（押しただけでは Kaname に書かない）。「Kaname で開く」＝ui/open-link。", user: ASK, reply: READY },
  { id: "run-sent", card: "run", label: "実行の進み：送った後（始まるのを待つ）", ticket: "K-1522", note: "ui/message で送った後。Claude が run_start を呼ぶまで。カードは run_get を聞き直して「進んでいます」に替わる。", user: RUN_PROMPT, reply: STARTED },
  { id: "run-running", card: "run", label: "実行の進み：進んでいる", ticket: "K-1522", note: "Claude が run_start で始め、run_progress で進みを残すたび値が替わる。「止める」→同じカードで確かめ。「記録を開く」＝ui/request-display-mode（横の面／全画面）。375 は「Kaname で記録を開く」＝ui/open-link。", user: RUN_PROMPT, reply: STARTED },
  { id: "run-asking", card: "run", label: "実行の進み：Claude が会話で聞いている", ticket: "K-1522", note: "Claude が run_progress で「聞いています」を残した。答えは会話の欄（カードに欄は置かない）。", user: RUN_PROMPT, reply: "値引きの条件は 5% で書いてよいですか？ ワークスペースの決まりでは 3〜5% です。" },
  { id: "run-stop-confirm", card: "run", label: "実行の進み：止めるの確かめ", ticket: "K-1522", note: "下の 2 つが「やめる／止める」に替わる（小窓なし）。「止める」＝run_stop（画面だけ・印が先）→ 印が付いたら ui/message で「止めて」を送る。", user: RUN_PROMPT, reply: STARTED },
  { id: "run-stopped", card: "run", label: "実行の進み：止めた（送った後）", ticket: "K-1522", note: "run_stop で印が付き、会話に「止めて」を送った後。以後 Claude の書き込み（run_progress・run_result・本文を変える道具）は Kaname が断る。「もう一度頼む」＝ui/message。", user: "EG-119 の仕事を止めてください", reply: "止めました。途中までの下書きは Kaname に残っています。" },
  { id: "run-failed", card: "run", label: "実行の進み：エラー（10 分記録が届かない）", ticket: "K-1522", note: "run_progress が 10 分無い・Claude が run_result で失敗を残した。以後の書き込みは断る。", user: RUN_PROMPT, reply: STARTED },
  { id: "run-done", card: "run", label: "実行の進み：結果（承認待ち）", ticket: "K-1522", note: "Claude が run_result を呼んだ後。承認は Claude の中でしない。「Kaname で承認する」＝ui/open-link。", user: RUN_PROMPT, reply: "返信の下書きを本文に入れ、承認を頼みました。Kaname で確かめてください。" },
  { id: "run-records", card: "run", label: "実行の進み：記録（横の面・全画面の形）", ticket: "K-1522", note: "「記録を開く」で開く広い形（web・デスクトップだけ）。記録は run_get で読む。止める＝run_stop。モバイルは出さず Kaname で開く。", user: RUN_PROMPT, reply: STARTED },
  { id: "run-empty", card: "run", label: "実行の進み：空（実施事項が無い）", ticket: "K-1522", note: "run_get の答えで実施事項 0 件。頼むは灰で押せない。「Kaname で実施事項を書く」＝ui/open-link。", user: ASK, reply: "EG-119 には実施事項がまだありません。" },
  { id: "run-off-plan", card: "run", label: "実行の進み：押せない（プラン）", ticket: "K-1522", note: "run_get がプランで不可と返す（判定は T8 の 1 か所）。run_start も断る。断りにはチケットの中身が無いので、題「Claude に頼めません」・副題と値なし（決め P25）。", user: ASK, reply: READY },
  { id: "run-off-role", card: "run", label: "実行の進み：押せない（役割・閲覧のみ）", ticket: "K-1522", note: "run_get が役割で不可と返す。run_start も断る。", user: ASK, reply: READY },
  { id: "run-off-busy", card: "run", label: "実行の進み：押せない（PC の AI が動いている）", ticket: "K-1522", note: "1 チケット 1 実行。run_get が「ほかの実行」と返す。run_start も断る。", user: ASK, reply: READY },
  { id: "run-off-stop", card: "run", label: "実行の進み：押せない（止めるは頼んだ人と管理者だけ）", ticket: "K-1522", note: "ほかの人が Claude で同じチケットを見たとき。run_stop は断る。", user: "EG-119 は今どこまで進んでる？", reply: "高本さんが Claude に頼んだ実行が進んでいます。" },
  { id: "run-error-read", card: "run", label: "実行の進み：エラー（読み込めない）", ticket: "K-1522", note: "run_get が失敗。「もう一度読む」＝run_get を呼び直す。", user: ASK, reply: READY },
  { id: "run-error-send", card: "run", label: "実行の進み：エラー（会話に送れなかった）", ticket: "K-1522", note: "ui/message を Claude の側が断った。Kaname には何も書いていない。「文を写す」で手で送れる。", user: ASK, reply: READY },
  { id: "run-error-stop", card: "run", label: "実行の進み：エラー（止めた印を付けられなかった）", ticket: "K-1522", note: "run_stop が失敗。印が付くまで ui/message は送らない。", user: RUN_PROMPT, reply: STARTED },
  { id: "run-auth", card: "run", label: "実行の進み：ログインが切れた", ticket: "K-1522", note: "run_get が 401。「Kaname にログインする」＝ui/open-link。ほかのカードと同じ形。", user: ASK, reply: READY },
];
