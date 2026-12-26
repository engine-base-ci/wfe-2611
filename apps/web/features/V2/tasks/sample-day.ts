// タスク /tasks の仮の値（K-2001）：一日の流れ（申し送り・承認待ち・朝の候補・夕方の整理・別の日）と、TasksView に渡す組。
//   前の「今日」の画面の値をここに移した。タスクの行・カンバン・ガントは sample.ts（数のつじつま：今日のタスク 3 件・見込み 1h35・会議 2h00・使える 4h00）
import type { LetterData } from "./day";
import type { TasksDigestViewProps } from "./others";
import type { ActData, TaskColData, TaskDetailData } from "./rows";
import type { TaskGroupData, TaskRowData } from "./rows";
import { AI_NAME, BOARD, DETAIL_TASK, GANTT } from "./sample";
import { G_AI, G_AI_STOPPED, G_DONE, G_TODAY } from "./sample";
import { GROUPS_FINISHED, NAV, REPAIR_HREF, TODAY_ROWS } from "./sample";
import { LANE_DONE, LANE_TODO, SOICO_ROW, TASK_ACTS, TASK_SUB } from "./sample";
import { ADD, HANDOVER } from "./sample-more";
import type { TasksViewProps } from "./views";

const TODAY_YMD = "2026-09-09";

const LETTER: LetterData = {
  at: "9/9（水）7:30",
  lead: "まず セイコー 山田様への追いメールを今日中に。承認待ちは 3 件です。",
  text: "おはようございます。夜のうちに AI社員 3 体が動きました。まずセイコー様です。山田様への追いメールが承認待ちで、先方の検討期限が明後日なので、今日中に押してもらえると間に合います。京蟻の請求書は税込の表示になっていなかったので、私が差し戻して直させました。今は問題ありません。今週の成約はあと 1 件で目標です。今日のタスクは 3 件・見込み 1 時間 35 分。会議が 2 時間あるので、13 時から 15 時が空きます。",
  links: [{ label: "AI社員の動きを見る", href: "/ai" }],
};

const SEND: readonly ActData[] = [{ label: "送る", variant: "outlined" }];
const CHECKED = { label: "高本AI確認済み", tone: "ai" } as const;
/** 承認待ちの列：作った人（AI社員）を出し、行の中で送れる */
const WAIT_COLS: readonly TaskColData[] = [
  { key: "title", label: "内容" },
  { key: "owner", label: "作った人" },
  { key: "due", label: "期限・待ち" },
  { key: "act", label: "操作" },
];

/** 承認待ち（3 件） */
const APPROVAL_ROWS: readonly TaskRowData[] = [
  {
    id: "w1",
    title: "セイコー 山田様へ 追いメール",
    level: "single",
    icon: "mail",
    owner: "AI営業社員",
    tag: CHECKED,
    due: "先方の期限 明後日",
    acts: SEND,
  },
  {
    id: "w2",
    title: "京蟻 請求書 1,826,000円（税込）",
    level: "single",
    icon: "invoice",
    owner: "AI経理社員",
    tag: CHECKED,
    due: "待ち 14 時間",
    acts: SEND,
  },
  {
    id: "w3",
    title: "X 週次の実績投稿",
    level: "single",
    icon: "post",
    owner: "AI営業社員",
    tag: CHECKED,
    due: "待ち 1 日",
    acts: SEND,
  },
];
const G_WAIT: TaskGroupData = {
  key: "wait",
  title: "承認待ち",
  count: 3,
  rows: APPROVAL_ROWS,
  cols: WAIT_COLS,
  link: { label: "承認待ちへ", href: "/approvals" },
};

/** 承認待ちの 1 件の中身（セイコー 山田様へ 追いメール） */
const DETAIL_APPROVAL: TaskDetailData = {
  tags: [
    { label: "承認待ち", tone: "warning" },
    { label: "メール送信", tone: "neutral" },
    { label: "高本AI確認済み", tone: "ai" },
    { label: "期限 9/11（明後日）", tone: "danger" },
  ],
  title: "セイコー 山田様へ 追いメール",
  ask: "このメールを山田様に送ってよいか、決めてください。先方の検討期限が 9/11 なので、今日中に送れば間に合います。",
  factsTitle: "種類・宛先・期限",
  facts: [
    { k: "種類", v: "メール送信" },
    { k: "宛先", v: "山田 様（セイコー）" },
    { k: "期限", v: "先方の検討期限 9/11" },
    { k: "作った人", v: "AI営業社員", person: "AI営業社員" },
    { k: "経路", v: "Google Workspace" },
  ],
  bodyTitle: "送る文面（全文）",
  mail: { to: "山田 様（セイコー）", subject: "ご提案の件（食品パッケージ画像編集SaaS）" },
  body: "山田様\n\n先日はお時間をいただきありがとうございました。\nご提案した画像編集SaaSについて、もしお時間があればご検討状況をお聞かせください。\nご不明な点や追加でご説明が必要な点があれば、いつでもお声がけください。\n\n高本",
  aiNote:
    "前回のやり取りで山田様はメールを好まれていたので、電話ではなくメールにしました。文面はあなたの過去の追いメール 3 通の書き方に寄せています。金額や期日には触れていません。",
  acts: [
    { label: "承認して送る", variant: "primary" },
    { label: "直してから送る", variant: "outlined" },
    { label: "止める（AI社員に戻す）", variant: "ghost" },
    { label: "誰が何をしたか", variant: "ghost", href: "/ai" },
  ],
  now: "あなた · 承認待ち",
  log: [
    { at: "06:20", who: "AI営業社員", what: "下書き" },
    { at: "06:31", who: "高本AI", what: "差し戻し：柔らかく", mark: "back" },
    { at: "06:35", who: "AI営業社員", what: "直した" },
    { at: "06:36", who: "高本AI", what: "一次確認 OK" },
    { at: "いま", who: "あなた", what: "承認待ち", mark: "now" },
  ],
};

/** 1023 以下で、選んだ行を押すと中身・「一覧へ」で戻る（状態の字は mock.tsx の並びと同じ） */
const narrow = (list: string, detail: string) =>
  ({ mview: "list", openHref: `?state=${detail}`, backHref: `?state=${list}` }) as const;

/** いつもの形：今日を確定した後の日中（リスト・今日のタスクの 1 件目を開いている） */
export const TASKS: TasksViewProps = {
  aiName: AI_NAME,
  nav: NAV,
  view: "list",
  mode: "day",
  day: { value: TODAY_YMD, today: TODAY_YMD },
  parts: {
    letter: LETTER,
    plan: "朝の計画 7:42 に確定（候補 5 → 3）",
    digest: "溜まっている分：2 日分・会話 7（記憶に使わない会話は読みません）",
    evening: { at: "18:00", text: "高本AIが残りの振り分け案（消す／明日へ／引き継いでもらう）を出します。" },
  },
  groups: [G_WAIT, G_TODAY, G_AI, G_DONE],
  detail: DETAIL_TASK,
  board: BOARD,
  gantt: GANTT,
  ...narrow("default", "detail"),
};
export const TASKS_DETAIL: TasksViewProps = { ...TASKS, mview: "detail" };
export const TASKS_BOARD: TasksViewProps = { ...TASKS, view: "board" };
export const TASKS_GANTT: TasksViewProps = { ...TASKS, view: "gantt" };

const unpick = (g: TaskGroupData): TaskGroupData => ({ ...g, rows: g.rows.map((r) => ({ ...r, selected: false })) });

/** 承認待ちの行を開いた所（右に承認の中身） */
export const TASKS_APPROVAL: TasksViewProps = {
  ...TASKS,
  groups: [
    { ...G_WAIT, rows: APPROVAL_ROWS.map((r) => (r.id === "w1" ? { ...r, selected: true } : r)) },
    unpick(G_TODAY),
    G_AI,
    G_DONE,
  ],
  detail: DETAIL_APPROVAL,
  ...narrow("approval", "approval-detail"),
};
export const TASKS_APPROVAL_DETAIL: TasksViewProps = { ...TASKS_APPROVAL, mview: "detail" };

// ---- 別の日を選んだ所（9/11 金）：その日が期限のタスクだけを出す ----
const OTHER_YMD = "2026-09-11";
const OTHER_ROWS: readonly TaskRowData[] = [
  ...TODAY_ROWS.filter((r) => r.id === "t3").map((r) => ({ ...r, selected: true })),
  SOICO_ROW,
];
export const TASKS_DATE: TasksViewProps = {
  ...TASKS,
  day: { value: OTHER_YMD, today: TODAY_YMD },
  parts: {},
  groups: [{ key: "day", title: "9月11日（金）のタスク", count: 2, rows: OTHER_ROWS }],
  detail: {
    number: "EG-135",
    tags: [
      { label: "タスク", tone: "neutral" },
      { label: "期限 9/11（金）", tone: "neutral" },
    ],
    title: "ScoliVio 会津データ受領の段取り確認",
    ask: "次の一手：高本AIの下書き（受領の手順 3 点）を読んで、先方に送る。",
    factsTitle: "状態と担当",
    facts: [
      { k: "状態", v: "未着手", stage: LANE_TODO },
      { k: "担当", v: "高本", person: "高本" },
      { k: "期限", v: "9/11（金）" },
      { k: "下書き", v: "高本AIが下書き済み" },
    ],
    goal: { title: "納期遵守 95%", value: 92, max: 100, text: "いま 92%", note: "受領が遅れると納期に響きます。" },
    time: { value: 0, max: 20, text: "実 0分 / 見込み 20分" },
    acts: TASK_ACTS,
    now: "あなた · 下書きを読む",
    log: [
      { at: "9/8", who: "高本AI", what: "下書きを作った" },
      { at: "9/11 まで", who: "あなた", what: "読んで送る", mark: "now" },
    ],
  },
  ...narrow("date", "date"),
};
/** 日を選ぶカレンダーを開いた所 */
export const TASKS_DATE_OPEN: TasksViewProps = { ...TASKS, day: { value: TODAY_YMD, today: TODAY_YMD, open: true } };

// ---- 朝：候補から今日のタスクを決める ----
const PICKED = { label: "今日の分", tone: "progress" } as const;
const CANDIDATES: readonly TaskRowData[] = [
  ...TODAY_ROWS.map((r) => (r.level === "child" ? r : { ...r, tag: PICKED })),
  SOICO_ROW,
  {
    id: "n2",
    number: "EG-112",
    title: "◇◇様 前回提案の再打診",
    level: "single",
    tag: { label: "行き先がない", tone: "danger" },
    due: "9/4",
    time: "20分",
    tone: "danger",
  },
];
export const TASKS_MORNING: TasksViewProps = {
  ...TASKS,
  mode: "morning",
  parts: {
    letter: LETTER,
    capacity: {
      stats: [
        { label: "見込み", value: "1h35" },
        { label: "使える時間", value: "4h00" },
        { label: "会議", value: "2h00" },
      ],
      note: "見込みの合計が使える時間を超えると赤になります。超えたままでも確定できますが、高本AIが「明日へ」の候補を出します。勝手には詰めません。",
      ai: "まだ 2 時間 25 分 空いています。",
      act: "SOICO も今日に入れる",
    },
  },
  groups: [G_WAIT, { key: "cand", title: "高本AIの候補", count: 5, rows: CANDIDATES }],
  detail: {
    ...DETAIL_TASK,
    tags: [
      { label: "タスク", tone: "neutral" },
      { label: "今日の候補", tone: "ai" },
    ],
    acts: [
      { label: "今日に入れる", variant: "outlined" },
      { label: "明日へ", variant: "ghost" },
      { label: "今日はやらない", variant: "ghost" },
    ],
    log: [
      { at: "07:30", who: "高本AI", what: "今日の候補に入れた" },
      { at: "いま", who: "あなた", what: "今日を確定する", mark: "now" },
    ],
    now: "あなた · 今日を確定する",
  },
  ...narrow("morning", "morning-detail"),
};
export const TASKS_MORNING_DETAIL: TasksViewProps = { ...TASKS_MORNING, mview: "detail" };

// ---- 夕方：残りを 消す／明日へ／引き継いでもらう ----
const LEFT: readonly TaskRowData[] = TODAY_ROWS.map((r) => {
  if (r.id === "t1" || r.id === "t2") return { ...r, tag: { label: "案：明日へ", tone: "ai" as const } };
  if (r.id === "t3") return { ...r, tag: { label: "案：AI事務社員に引き継ぐ", tone: "ai" as const } };
  return r;
});
export const TASKS_EVENING: TasksViewProps = {
  ...TASKS,
  mode: "evening",
  parts: {
    letter: {
      at: "9/9（水）18:00",
      lead: "残った 3 件の振り分け案です。",
      text: "残った 3 件の振り分け案です。セイコー様と京蟻は明日へ、ScoliVio の段取り確認は AI事務社員に引き継ぐのがよさそうです。実時間は目標の実コストに積みます。",
      links: [],
    },
    summary: "今日終えたのは 2 件 · 実時間 21 分（見込み 25 分）。明日の候補は朝に出し直します。",
  },
  groups: [{ key: "left", title: "残ったもの", count: 3, rows: LEFT }],
  detail: {
    ...DETAIL_TASK,
    tags: [
      { label: "タスク", tone: "neutral" },
      { label: "残った", tone: "warning" },
    ],
    acts: [
      { label: "明日へ", variant: "outlined" },
      { label: "引き継いでもらう", variant: "outlined" },
      { label: "消す", variant: "ghost" },
    ],
  },
  ...narrow("evening", "evening-detail"),
};
export const TASKS_EVENING_DETAIL: TasksViewProps = { ...TASKS_EVENING, mview: "detail" };

// ---- 終わりにした直後・AI が止まっている・小窓 ----
export const TASKS_FINISHED: TasksViewProps = {
  ...TASKS,
  groups: [G_WAIT, ...GROUPS_FINISHED],
  detail: {
    ...DETAIL_TASK,
    tags: [
      { label: "タスク", tone: "neutral" },
      { label: "完了", tone: "success" },
    ],
    facts: [
      { k: "状態", v: "完了", stage: LANE_DONE },
      ...DETAIL_TASK.facts.slice(1, 3),
      { k: "子タスク", v: "3/3 が終わり" },
    ],
    time: { value: 12, max: 30, text: "実 12分 / 見込み 30分" },
    sub: {
      ...TASK_SUB,
      title: "子タスク 3/3",
      rows: TASK_SUB.rows.map((r) => ({ ...r, stage: LANE_DONE, done: true })),
    },
    goal: { title: "あなたの受注 7件", value: 4, max: 7, text: "いま 4件・残り 3件" },
    acts: [{ label: "取り消す", variant: "ghost" }],
    now: "終わりにした（実 12分）",
  },
  finished: {
    text: "実際にかかった時間は 12分（見込み 30分）。あなたの受注に +1件 積み上がりました（3 → 4 / 7）。営業は 4 → 5 / 10 です。",
    ai: {
      text: "今日の分は全部終わりです。次は同じグループで残っている仕事から引き継げます。田中さんの △△社 提案書（明日期限）が一番近いです。",
      acts: [
        { label: "引き継げる仕事を見る", variant: "outlined" },
        { label: "今日はここまで", variant: "ghost" },
      ],
    },
  },
};

export const TASKS_STOPPED: TasksViewProps = {
  ...TASKS,
  groups: [G_WAIT, G_TODAY, G_AI_STOPPED, G_DONE],
  stopped: {
    text: "人が見る・押す物はそのままです。AI が拾う・配る・一次確認する部分だけが止まっています。",
    link: { label: "止まっているものを直す", href: REPAIR_HREF },
  },
};

export const TASKS_ADD: TasksViewProps = { ...TASKS, add: ADD };
export const TASKS_HANDOVER: TasksViewProps = { ...TASKS, handover: HANDOVER };

const FIX_OR_DROP: readonly ActData[] = [
  { label: "直す", variant: "ghost" },
  { label: "消す", variant: "ghost" },
];
const RAISE: readonly ActData[] = [
  { label: "上げ先を変える", variant: "ghost" },
  { label: "送る", variant: "outlined" },
];

export const TASKS_DIGEST: TasksDigestViewProps = {
  range: "9/8〜9/9 · 会話 7 · 承認・差し戻し 5 · 7:48 にまとめた（あなたの PC で読みました）",
  groups: [
    {
      key: "learned",
      title: "覚えた（あなたの記憶）",
      items: [
        {
          id: "l1",
          title: "京蟻の窓口は経理の鈴木さん",
          note: "好み・やり方 · セイコー 着手金の請求書 から",
          acts: FIX_OR_DROP,
        },
        {
          id: "l2",
          title: "請求書は税込を先に書く",
          note: "OK をもらった実例 · 差し戻し 1 件から",
          acts: FIX_OR_DROP,
        },
        {
          id: "l3",
          title: "追いは相手の検討期限の前日に",
          note: "決まり · 今月の受注の見込み から",
          acts: FIX_OR_DROP,
        },
      ],
    },
    {
      key: "merged",
      title: "まとめた（前と後を残しています）",
      items: [
        {
          id: "m1",
          title: "単価の記憶を 1 つにまとめた",
          note: "前：エンジニア 1 人日 55,000 円（8 月）／後：エンジニア 1 人日 60,000 円（9 月から）",
          acts: [{ label: "戻す", variant: "ghost" }],
        },
      ],
    },
    {
      key: "raise",
      title: "上のグループに上げる候補（送るまで上がりません）",
      items: [
        {
          id: "r1",
          title: "着手金は契約時に 3 割",
          note: "上げ先 会社全体 · 確かめる人：代表（高本）",
          acts: RAISE,
        },
        {
          id: "r2",
          title: "請求書の宛名は「御中」",
          note: "上げ先 経理 · 確かめる人：マネージャーがいないので 1 つ上の 会社全体 へ",
          acts: RAISE,
        },
      ],
    },
    {
      key: "dropped",
      title: "捨てた（今回だけの話）",
      items: [
        {
          id: "x1",
          title: "明日の 10 時に電話する",
          note: "予定なのでタスクにしました",
          acts: [{ label: "拾い直す", variant: "ghost" }],
        },
        {
          id: "x2",
          title: "京蟻の山田さんが休暇中",
          note: "来週には変わる話",
          acts: [{ label: "拾い直す", variant: "ghost" }],
        },
      ],
    },
    {
      key: "upper",
      title: "上のグループで変わったこと",
      items: [
        {
          id: "u1",
          title: "会社全体：値引きはマネージャーの承認が要る（決まり）",
          note: "あなたの記憶「初回は紹介でも値引きしない」とはぶつかりません。決まりは上のグループほど強く、あなたの記憶より優先されます",
          acts: [{ label: "見る", variant: "ghost", href: "/ai/talk" }],
        },
      ],
    },
  ],
};
