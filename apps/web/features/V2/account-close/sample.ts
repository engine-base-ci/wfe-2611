// ワークスペースを消す /settings/close の仮の値（K-2005）。顧客は ENGINE BASE・見ている人は 高本 聖斗・メンバーはほかに 3 人
//   日付：手続きを始めた日 12/26・取り消せるのは 14 日・完全に消えるのは 1/9
import type { AccountCloseViewProps, FateGroup, Prereq } from "./views";

const GRACE = 14;

const GROUPS: readonly FateGroup[] = [
  {
    key: "model",
    title: "ワークスペースの決め",
    rows: [
      { name: "会社モデル", fate: "delete", detail: "目標・台帳の形・担当業務・ルールごと消える" },
      { name: "目標と配分", fate: "delete", detail: "改訂の履歴も消える" },
      { name: "グループ", fate: "delete", detail: "営業・受託開発・経理の 3 つとも消える" },
      { name: "ルール", fate: "delete", detail: "運営のルールは運営に残る" },
      { name: "プラン", fate: "stop", detail: "解約。日割りで最後の請求をする" },
    ],
  },
  {
    key: "work",
    title: "仕事",
    rows: [
      { name: "タスク", fate: "delete", detail: "進行中のものも消える" },
      { name: "承認待ち", fate: "delete", detail: "3 件。破棄する（外に出ない）" },
      { name: "仮説と施策", fate: "delete", detail: "検証の結果も消える" },
      { name: "自動の仕事", fate: "stop", detail: "3 本。止まってから消える" },
    ],
  },
  {
    key: "data",
    title: "データ",
    rows: [
      { name: "台帳のデータ", fate: "delete", detail: "案件 6 件・請求 5 件・問い合わせ 10 件" },
      { name: "添付ファイル", fate: "delete", detail: "14 個・22 MB" },
      { name: "会話と記憶", fate: "delete", detail: "全員分が消える" },
      { name: "記録", fate: "keep", detail: "法令で要る分だけ残る" },
      { name: "請求の記録", fate: "keep", detail: "法令で 7 年。運営が別に保管する" },
    ],
  },
  {
    key: "people",
    title: "人と AI",
    rows: [
      { name: "自分のAI", fate: "delete", detail: "全員分が、記憶ごと消える" },
      { name: "AI社員", fate: "delete", detail: "止まって消える。運営が配った定義は運営に残る" },
      { name: "メンバー", fate: "keep", detail: "アカウントは消えない（ほかのワークスペースはそのまま）" },
      { name: "招待", fate: "stop", detail: "全部取り消す" },
      { name: "通知", fate: "stop", detail: "止まる" },
    ],
  },
  {
    key: "links",
    title: "つなぎと鍵",
    rows: [
      { name: "預けたログイン情報", fate: "delete", detail: "消える。戻せない" },
      { name: "PC の接続", fate: "stop", detail: "全員の端末と PC の接続を切る" },
      { name: "外部サービスの連携", fate: "stop", detail: "切れる。相手の側の許可も取り消す" },
      { name: "支払い方法", fate: "delete", detail: "カードの情報は、決済会社の側で消える" },
    ],
  },
];

const PAUSE_GROUPS: readonly FateGroup[] = [
  {
    key: "stops",
    title: "止まるもの",
    rows: [
      { name: "AI社員", fate: "stop", detail: "休止のあいだは動かない。消えない" },
      { name: "自分のAI", fate: "stop", detail: "止まる。記憶は残る" },
      { name: "自動の仕事", fate: "stop", detail: "止まる。再開で戻る" },
      { name: "PC の接続", fate: "stop", detail: "切る" },
      { name: "招待", fate: "stop", detail: "止まる。再開で戻る" },
      { name: "通知", fate: "stop", detail: "止まる。運営のお知らせだけ届く" },
    ],
  },
  {
    key: "stays",
    title: "残るもの",
    rows: [
      { name: "会社モデル・台帳・添付", fate: "keep", detail: "休止のあいだも読める" },
      { name: "会話と記憶・記録", fate: "keep", detail: "残る。休止と再開も記録に残る" },
      { name: "承認待ち", fate: "keep", detail: "残る（外に出ない）" },
      { name: "プランと請求", fate: "keep", detail: "休止のあいだは請求なし。プランはそのまま" },
      { name: "問い合わせ", fate: "keep", detail: "休止のあいだもできる" },
    ],
  },
];

const PREREQS: readonly Prereq[] = [
  {
    key: "approvals",
    title: "承認待ち 3 件を片づけた",
    detail: "消えるときに破棄されます（外に出ません）。11 月分の請求書は、送ってから消すなら先に承認してください",
    done: false,
  },
  {
    key: "auto",
    title: "動いている自動の仕事 3 本を止めた",
    detail: "案件の取り込みが途中のまま消えると、台帳に半端が残ります",
    done: true,
  },
  {
    key: "members",
    title: "メンバー 3 人に伝えた",
    detail: "手続きを始めると、全員に知らせが届きます。佐藤さんに任せたAI社員も、14 日を過ぎると止まります",
    done: false,
  },
  {
    key: "credentials",
    title: "預けたログイン情報を、ほかで使う予定が無い",
    detail: "消えると戻せません。freee の連携は、freee の側でも外してください",
    done: true,
  },
];
const PREREQ_EXPORT: Prereq = {
  key: "export",
  title: "会社モデル・台帳・記録を書き出した",
  detail: "12/1 の書き出しのあと、31 件増えています。もう一度書き出してください",
  done: false,
};

const KEPT: readonly string[] = [
  "請求の記録（法令で 7 年・運営が別に保管）",
  "メンバーのアカウント（ほかのワークスペースはそのまま）",
  "運営が配ったAI社員・ひな形の定義（運営のもの。このワークスペースの設定は消える）",
];

const NOTE_PAUSE =
  "消すと、私の記憶も消えます。「使わない期間があるだけ」なら、休止（料金なし・AI社員と自動の仕事だけ止める）があります。";

const NO_EXPORT: AccountCloseViewProps = {
  mode: "check",
  workspace: "ENGINE BASE",
  graceDays: GRACE,
  aiName: "高本AI",
  groups: GROUPS,
  pauseGroups: PAUSE_GROUPS,
  prereqs: PREREQS,
  aiNote: NOTE_PAUSE,
  exportFirst: false,
  atOnce: [
    "メンバー全員に知らせが届く",
    "どの画面にも「あと 14 日で消えます」の帯が出る",
    "全員いつもどおり使える（何も止まらない）",
  ],
  afterGrace: [
    "会社モデル・台帳・添付・会話・記憶を完全に消す",
    "全員の端末と PC の接続を切る",
    "預けたログイン情報を消す（戻せません）",
    "AI社員と自動の仕事を止める。承認待ちは破棄する（外に出ない）",
    "招待と通知を止める",
  ],
  kept: KEPT,
  timeline: [
    { when: "手続きを始めた日", what: "メンバー全員に知らせが届く。どの画面にも「あと 14 日で消えます」と出る" },
    { when: "14 日のあいだ", what: "全員いつもどおり使える。消す権限のある人は、本人確認をして取り消せる" },
    { when: "14 日を過ぎたら", what: "運営が完全に消し、消したことの証明をメールで送る（運営は中身を見ない）" },
    { when: "7 年", what: "請求の記録だけ、運営が法令に従って別に保管する" },
  ],
  typed: "",
};

/** いつもの形：チケットの目的どおり「持ち出してから消す」 */
export const CLOSE: AccountCloseViewProps = {
  ...NO_EXPORT,
  exportFirst: true,
  prereqs: [PREREQ_EXPORT, ...PREREQS],
  aiNote: `${NOTE_PAUSE}消すなら、先に書き出しをもう一度。12/1 の書き出しに、そのあとの 31 件が入っていません。`,
  kept: [...KEPT, "あなたが書き出したファイル（あなたの手元）"],
};

export const CLOSE_NO_EXPORT: AccountCloseViewProps = NO_EXPORT;

export const CLOSE_PAUSE: AccountCloseViewProps = { ...CLOSE, mode: "pause" };

export const CLOSE_FORM: AccountCloseViewProps = { ...CLOSE, mode: "close" };

export const CLOSE_READY: AccountCloseViewProps = { ...CLOSE_FORM, typed: CLOSE.workspace };

export const CLOSE_DIALOG: AccountCloseViewProps = { ...CLOSE_FORM, confirmInDialog: true };

export const CLOSE_CLOSING: AccountCloseViewProps = {
  ...CLOSE,
  mode: "closing",
  closing: { daysLeft: GRACE, by: "高本 聖斗", at: "12/26 10:12", deleteOn: "1/9" },
};

export const CLOSE_EMPTY: AccountCloseViewProps = {
  ...CLOSE,
  prereqs: [],
  aiNote: "まだ台帳にも会話にも、データがありません。消えるのは、設定と私の記憶だけです。",
};

export const CLOSE_STOPPED: AccountCloseViewProps = {
  ...CLOSE,
  stopped: "消す手続き・休止・持ち出しは、AI が止まっていてもいつもどおりできます。",
};

export const CLOSE_DENIED: AccountCloseViewProps = { ...CLOSE, denied: true };
