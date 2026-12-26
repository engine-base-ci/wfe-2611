// 自分のAIとAI社員のやりとり（/ai/thread）の仮の値（K-2006）。ワークスペースは ENGINE BASE
//   管理者・マネージャーの見え方は 高本 聖斗（高本AI）、メンバーの見え方は 佐藤 花子（佐藤AI）
import type { CloneThreadViewProps, ThreadData, ThreadRow } from "./views";

/** 一覧：差し戻し中 3 件と、終わった物の新しい 3 件 */
const ROWS: readonly ThreadRow[] = [
  {
    id: "t-101",
    staff: "経理社員",
    work: "A 社 請求書の作成",
    count: 2,
    now: { label: "承認待ちへ", tone: "success" },
  },
  {
    id: "t-102",
    staff: "営業社員",
    work: "案件サイト 新着の取り込み",
    count: 1,
    now: { label: "直している", tone: "progress" },
  },
  {
    id: "t-103",
    staff: "CS社員",
    work: "C 社 問い合わせへの返信",
    count: 3,
    now: { label: "あなたの答え待ち", tone: "warning" },
  },
  {
    id: "t-098",
    staff: "経理社員",
    work: "B 社 着手金の請求書",
    count: 1,
    now: { label: "終わり", tone: "neutral" },
    done: "12/24",
  },
  {
    id: "t-097",
    staff: "CS社員",
    work: "近況メール（12 月）",
    count: 0,
    now: { label: "終わり", tone: "neutral" },
    done: "12/23",
  },
  {
    id: "t-096",
    staff: "営業社員",
    work: "アプローチ文の下書き 4 件",
    count: 2,
    now: { label: "終わり", tone: "neutral" },
    done: "12/22",
  },
];

/** 管理者・マネージャー（高本 聖斗）の見え方の土台 */
const BASE = {
  title: "自分のAIとAI社員のやりとり",
  sub: "高本AIがAI社員に返しているものを探して開き、何を直させたかを追います",
  cloneName: "高本AI",
  rows: ROWS,
  total: 44,
  mview: "list",
  backHref: "?state=list",
} as const;

/** 1 件のやりとり（高本AI が 経理社員 に 2 回差し戻して、承認待ちに上げた） */
const T_INVOICE: ThreadData = {
  id: "t-101",
  title: "経理社員・A 社 請求書の作成",
  badge: { label: "承認待ちへ", tone: "success" },
  ask: "高本AI が 2 回差し戻して、承認待ちに上げました。読むだけです。伝えたいことがあれば下の欄に書きます",
  lines: [
    { kind: "day", label: "12/25（金）" },
    {
      kind: "msg",
      id: "m1",
      side: "ai",
      who: "高本AI → 経理社員",
      time: "06:33",
      text: "A 社の請求書、金額が 税抜 1,660,000 円 になっています。契約は 税込 1,826,000 円 です。税込の表示に直してください。",
    },
    {
      kind: "msg",
      id: "m2",
      side: "ai",
      who: "経理社員",
      time: "06:35",
      text: "直しました。税込 1,826,000 円（内 消費税 166,000 円）。内訳の行も足しました。",
    },
    {
      kind: "msg",
      id: "m3",
      side: "ai",
      who: "高本AI → 経理社員",
      time: "06:36",
      text: "確認しました。期日が「請求日から 30 日」になっていますが、A 社との契約は 月末締め翌月末払い です。期日を 1/31 にしてください。",
    },
    { kind: "msg", id: "m4", side: "ai", who: "経理社員", time: "06:38", text: "期日を 2027-01-31 にしました。" },
    { kind: "msg", id: "m5", side: "ai", who: "高本AI", time: "06:42", text: "OK です。承認待ちに上げます。" },
    { kind: "sys", text: "承認待ちへ・12/25 06:42" },
  ],
  composerLabel: "高本AI に伝える",
  composerPlaceholder: "高本AI に伝える（例：A 社は来月から税込を先に書いて）",
  facts: [
    { k: "AI社員", v: "経理社員" },
    { k: "仕事", v: "A 社 請求書の作成" },
    { k: "差し戻し", v: "2 回" },
    { k: "今", v: "承認待ち" },
    { k: "かかった時間", v: "9 分" },
  ],
  learned: {
    who: "高本AI",
    text: "A 社は「税込を先に書く」「月末締め翌月末払い」。次からは差し戻しなしで作れるよう、担当業務のルールに足しました。",
  },
  log: [
    { at: "06:31", who: "経理社員", what: "請求書を下書き" },
    { at: "06:33", who: "高本AI", what: "差し戻し：税込に", mark: "back" },
    { at: "06:35", who: "経理社員", what: "税込に直した" },
    { at: "06:36", who: "高本AI", what: "差し戻し：期日", mark: "back" },
    { at: "06:38", who: "経理社員", what: "期日を直した" },
    { at: "06:42", who: "高本AI", what: "承認待ちへ", mark: "wait" },
  ],
  now: "高本 聖斗の承認待ち",
  link: { href: "/approvals", label: "承認待ちを見る" },
};

/** 高本AI が判断できず、人に聞いている */
const T_ASK: ThreadData = {
  id: "t-103",
  title: "CS社員・C 社 問い合わせへの返信",
  badge: { label: "あなたの答え待ち", tone: "warning" },
  ask: "高本AI が判断できず、あなたに聞いています。下の答えから選ぶか、欄に書いて伝えます",
  lines: [
    {
      kind: "msg",
      id: "a1",
      side: "ai",
      who: "高本AI → あなた",
      time: "06:21",
      text: "C 社の問い合わせ、3 回直させましたが、値引きに応じるかどうかは私では決められません。前にあなたは「初回は値引きしない」と言っていましたが、C 社は紹介の案件です。どうしますか？",
    },
  ],
  choices: ["値引きしない", "1 割まで", "私が直接返す"],
  composerLabel: "高本AI に伝える",
  composerPlaceholder: "ここに書く",
  log: [
    { at: "06:10", who: "CS社員", what: "一次返信を下書き" },
    { at: "06:12", who: "高本AI", what: "差し戻し：値段の話をしない", mark: "back" },
    { at: "06:15", who: "CS社員", what: "直した（値引きの質問に答えていない）" },
    { at: "06:16", who: "高本AI", what: "差し戻し：質問には答える", mark: "back" },
    { at: "06:20", who: "CS社員", what: "直した（1 割引で回答）" },
    { at: "06:21", who: "高本AI", what: "判断できない → あなたに聞く", mark: "wait" },
  ],
  now: "あなたの答え待ち",
};

/** メンバー（佐藤 花子）の見え方：自分のAI とのやりとりだけ */
const T_MEMBER: ThreadData = {
  id: "s-201",
  title: "A 社 演出の実装",
  badge: { label: "差し戻し 1 回", tone: "warning" },
  ask: "佐藤AI が下書きを直して、タスクに付けました。終わったらタスクで「終わり」を押します",
  lines: [
    { kind: "msg", id: "s1", side: "me", who: "あなた", time: "10:01", text: "演出の 2 つ目、前回の型で下書きして" },
    {
      kind: "msg",
      id: "s2",
      side: "ai",
      who: "佐藤AI",
      time: "10:02",
      text: "フェード → 拡大の型で 1 案作りました。尺が 2.4 秒で、前回の 1.8 秒より長いです。短くしますか？",
    },
    { kind: "msg", id: "s3", side: "me", who: "あなた", time: "10:05", text: "2.0 秒にして" },
    {
      kind: "msg",
      id: "s4",
      side: "ai",
      who: "佐藤AI",
      time: "10:06",
      text: "2.0 秒に直しました。実装のタスクに付けています。終わったら「終わり」を押してください。",
    },
  ],
  composerLabel: "佐藤AI に伝える",
  composerPlaceholder: "佐藤AI に伝える",
  log: [
    { at: "10:02", who: "佐藤AI", what: "下書き（2.4 秒）" },
    { at: "10:05", who: "あなた", what: "2.0 秒に", mark: "back" },
    { at: "10:06", who: "佐藤AI", what: "直してタスクに付けた", mark: "now" },
  ],
  note: "承認は要りません（外に出ない作業）。外に出るものは 田中 美咲 さんの承認待ちに入ります。",
};

/** 1 件のやりとり（高本AI が 経理社員 に 2 回差し戻して、承認待ちに上げた） */
export const THREAD: CloneThreadViewProps = { ...BASE, thread: T_INVOICE, openHref: "?state=open" };
/** スマホ幅：行を押して中身を開いた所 */
export const THREAD_OPEN: CloneThreadViewProps = { ...THREAD, mview: "detail", backHref: "?state=default" };
/** 高本AI が判断できず、人に聞いている */
export const THREAD_ASK: CloneThreadViewProps = {
  ...BASE,
  thread: T_ASK,
  mview: "detail",
  openHref: "?state=ask",
};
/** 一覧だけ（まだ行を選んでいない） */
export const THREAD_LIST: CloneThreadViewProps = { ...BASE, openHref: "?state=open" };
/** 差し戻し中が 0 件 */
export const THREAD_EMPTY: CloneThreadViewProps = { ...BASE, rows: [], total: 0, openHref: "?state=open" };
/** メンバー（佐藤 花子）の見え方：自分のAI とのやりとりだけ */
export const THREAD_MEMBER: CloneThreadViewProps = {
  title: "佐藤AI とのやりとり",
  sub: "佐藤AIとのやりとりのうち、あなたの分だけを探して開きます",
  cloneName: "佐藤AI",
  rows: [
    {
      id: "s-201",
      staff: "佐藤AI",
      work: "A 社 演出の実装",
      count: 1,
      now: { label: "直した → タスクに付けた", tone: "progress" },
    },
    {
      id: "s-198",
      staff: "佐藤AI",
      work: "B 社 トップページの文言",
      count: 0,
      now: { label: "終わり", tone: "neutral" },
      done: "12/23",
    },
  ],
  total: 2,
  thread: T_MEMBER,
  mview: "detail",
  openHref: "?state=member",
  backHref: "?state=member",
};
