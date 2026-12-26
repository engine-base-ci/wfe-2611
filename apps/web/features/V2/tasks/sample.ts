// タスク /tasks の仮の値（K-2001）。顧客は ENGINE BASE・見ている人は 高本 聖斗（営業）・今日は 9月9日（水）。
//   今日 /today も同じ行を使う（数のつじつま：今日のタスク 3 件＝30分＋45分＋20分＝1h35・受注は 高本 3/7・営業 4/10）
import type {
  ActData,
  BlockedRowData,
  GanttRowData,
  KColumnData,
  MemberTaskData,
  TaskAddData,
  TaskDetailData,
  TaskGroupData,
  TaskHandoverData,
  TaskRowData,
  TasksBlockedViewProps,
  TasksMemberViewProps,
  TasksNavData,
  TasksQueueViewProps,
  TasksViewProps,
} from "./views";

export const AI_NAME = "高本AI";
export const REPAIR_HREF = "/automations/hnavi-check/repair";

/** 今日のタスク（親 2 件とその子・分けていない 1 件） */
export const TODAY_ROWS: readonly TaskRowData[] = [
  {
    id: "t1",
    title: "セイコー様へ提案の一次返信を取りに行く",
    level: "parent",
    progress: "0/3",
    due: "今日",
    time: "30分",
    selected: true,
  },
  { id: "t1a", title: "山田様に電話（11:00 の商談前）", level: "child", due: "今日", time: "10分" },
  { id: "t1b", title: "出なければ追いメールを承認する", level: "child", due: "今日", time: "5分" },
  { id: "t1c", title: "返事を台帳の案件に書く", level: "child", due: "今日", time: "5分" },
  { id: "t2", title: "京蟻 契約書案を送る", level: "parent", progress: "1/4", due: "明日", time: "45分" },
  { id: "t2a", title: "ひな形に押印欄を足す", level: "child", due: "明日", time: "20分" },
  {
    id: "t2b",
    title: "送付文を書く",
    level: "child",
    owner: "AI事務社員",
    tag: { label: "下書き中", tone: "ai" },
  },
  { id: "t2c", title: "送る", level: "child", due: "明日", time: "5分" },
  { id: "t2d", title: "契約条件を台帳に転記", level: "child", done: true, time: "実 10分" },
  {
    id: "t3",
    title: "ScoliVio 会津データ受領の段取り確認",
    level: "single",
    tag: { label: "高本AIが下書き", tone: "ai" },
    due: "9/11",
    time: "20分",
  },
];

export const AI_ROWS: readonly TaskRowData[] = [
  {
    id: "a1",
    title: "発注ナビ 新着の確認（今日分）",
    level: "single",
    owner: "AI営業社員",
    tag: { label: "実行中", tone: "progress" },
  },
  {
    id: "a2",
    title: "セイコー 着手金の請求書",
    level: "single",
    owner: "AI経理社員",
    tag: { label: "承認待ち", tone: "warning" },
  },
];

export const DONE_ROWS: readonly TaskRowData[] = [
  { id: "d1", title: "週次の売上を台帳から締める", level: "single", done: true, time: "実 11分" },
];

export const G_AI: TaskGroupData = {
  key: "ai",
  title: "AI社員が進めている",
  count: 2,
  rows: AI_ROWS,
  link: { label: "動きを見る", href: "/ai" },
};

export const GROUPS: readonly TaskGroupData[] = [
  { key: "today", title: "今日のタスク", count: 3, rows: TODAY_ROWS },
  G_AI,
  { key: "done", title: "完了", count: 1, rows: DONE_ROWS },
];

/** 1 件目を終わりにした直後（今日の分が全部終わった形） */
const GROUPS_FINISHED: readonly TaskGroupData[] = [
  { key: "today", title: "今日のタスク", count: 0, rows: [] },
  G_AI,
  {
    key: "done",
    title: "完了",
    count: 4,
    rows: [
      { id: "t1", title: "セイコー様へ提案の一次返信を取りに行く", level: "single", done: true, time: "実 12分" },
      { id: "t2", title: "京蟻 契約書案を送る", level: "single", done: true, time: "実 40分" },
      { id: "t3", title: "ScoliVio 会津データ受領の段取り確認", level: "single", done: true, time: "実 15分" },
      ...DONE_ROWS,
    ],
  },
];

const GROUPS_STOPPED: readonly TaskGroupData[] = [
  { key: "today", title: "今日のタスク", count: 3, rows: TODAY_ROWS },
  {
    ...G_AI,
    rows: AI_ROWS.map((r) => ({ ...r, tag: { label: "止まっている", tone: "danger" as const } })),
    link: { label: "止まっているものを直す", href: REPAIR_HREF },
  },
  { key: "done", title: "完了", count: 1, rows: DONE_ROWS },
];

const TASK_ACTS: readonly ActData[] = [
  { label: "終わりにする", variant: "primary" },
  { label: "引き継いでもらう", variant: "outlined" },
  { label: "明日へ", variant: "ghost" },
  { label: "高本AIに頼む", variant: "ghost" },
];

/** 選んだ 1 件（セイコー様へ提案の一次返信）。今日の画面は押す物だけ差し替えて使う */
export const DETAIL_TASK: TaskDetailData = {
  kicker: "タスク · 今日",
  tags: [
    { label: "タスク", tone: "neutral" },
    { label: "作業中", tone: "progress" },
    { label: "期限 今日", tone: "progress" },
  ],
  title: "セイコー様へ提案の一次返信を取りに行く",
  ask: "次の一手：山田様に電話（11:00 の商談前）。出なければ追いメールの承認へ。",
  factsTitle: "目標と担当",
  sub: {
    title: "子タスク 0/3",
    acts: [
      { label: "足す", variant: "ghost" },
      { label: "高本AIに分けてもらう", variant: "ghost" },
    ],
    rows: [
      { id: "s1", title: "山田様に電話（11:00 の商談前）", level: "single", due: "今日", time: "10分" },
      { id: "s2", title: "出なければ追いメールを承認する", level: "single", due: "今日", time: "5分" },
      { id: "s3", title: "返事を台帳の案件に書く", level: "single", due: "今日", time: "5分" },
    ],
  },
  facts: [
    { k: "状態", v: "作業中（今日のタスク）" },
    { k: "つながる目標", v: "あなたの受注 7件（いま 3件・残り 4件）。終えると案件の段階「提案」が動く" },
    { k: "担当", v: "高本" },
    { k: "見込み・実時間", v: "30分（実 12分）" },
    { k: "期限", v: "今日" },
  ],
  acts: TASK_ACTS,
  now: "あなた · 山田様に電話",
  log: [
    { at: "07:30", who: "高本AI", what: "今日の候補に入れた" },
    { at: "07:42", who: "あなた", what: "今日を確定" },
    { at: "11:00 まで", who: "あなた", what: "山田様に電話", mark: "now" },
    { at: "この後", who: "高本AI", what: "返事を台帳へ", mark: "wait" },
  ],
};

const NAV: TasksNavData = { current: "all", blocked: 4, pool: 3, orphan: 3 };

const BOARD: readonly KColumnData[] = [
  {
    key: "todo",
    title: "未着手",
    cards: [
      { id: "b1", title: "ScoliVio 会津データ受領の段取り確認", meta: "高本 · 20分 · 9/11" },
      { id: "b2", title: "SOICO 概算見積を出す", meta: "高本 · 1h30 · 9/11" },
      {
        id: "b3",
        title: "X 週次の実績投稿",
        meta: "AI営業社員 · 9/11",
        kind: "ai",
        tag: { label: "承認待ち", tone: "warning" },
      },
    ],
  },
  {
    key: "doing",
    title: "作業中",
    cards: [
      { id: "b4", title: "セイコー様へ提案の一次返信", meta: "高本 · 30分 · 今日" },
      { id: "b5", title: "京蟻 契約書案を送る", meta: "高本 · 45分 · 明日" },
      {
        id: "b6",
        title: "発注ナビ 新着の確認",
        meta: "AI営業社員",
        kind: "ai",
        tag: { label: "実行中", tone: "progress" },
      },
      {
        id: "b7",
        title: "セイコー 着手金の請求書",
        meta: "AI経理社員 · 990,000円",
        kind: "ai",
        tag: { label: "承認待ち", tone: "warning" },
      },
    ],
  },
  {
    key: "hold",
    title: "保留",
    cards: [
      { id: "b8", title: "◯◯商事 見積の再提出", meta: "佐藤 · 返事待ち 12日" },
      { id: "b9", title: "経費の領収書を読み込む", meta: "AI事務社員 · PC が閉じている", kind: "ai" },
    ],
  },
  {
    key: "done",
    title: "完了",
    cards: [
      { id: "b10", title: "週次の売上を台帳から締める", meta: "高本 · 実 11分 · 今日", kind: "done" },
      { id: "b11", title: "問い合わせ 2 件に一次返信", meta: "AIサポート社員 · 7:02", kind: "done" },
    ],
  },
];

const DAYS: readonly KColumnData[] = [
  {
    key: "mon",
    title: "月 9/7",
    cards: [{ id: "c1", title: "発注ナビ 新着の確認", meta: "6:00 · AI営業社員", kind: "ai" }],
  },
  {
    key: "tue",
    title: "火 9/8",
    cards: [
      { id: "c2", title: "発注ナビ 新着の確認", meta: "6:00 · AI営業社員", kind: "ai" },
      { id: "c3", title: "契約条件を台帳に転記", meta: "16:00 · 完了", kind: "done" },
    ],
  },
  {
    key: "wed",
    title: "水 9/9（今日）",
    cards: [
      { id: "c4", title: "発注ナビ 新着の確認", meta: "6:00 · AI営業社員", kind: "ai" },
      { id: "c5", title: "週次の売上を締める", meta: "8:00 · 完了", kind: "done" },
      { id: "c6", title: "セイコー様へ電話", meta: "10:30 · 30分" },
      { id: "c7", title: "SOICO 様 Zoom 商談", meta: "11:00〜12:00 · 予定", kind: "meeting" },
      {
        id: "c8",
        title: "空き 2h",
        meta: "13:00〜15:00",
        kind: "free",
        link: { label: "引き継げる仕事へ", href: "/tasks?show=pool" },
      },
      { id: "c9", title: "ScoliVio 定例", meta: "15:00〜16:00 · 予定", kind: "meeting" },
      { id: "c10", title: "京蟻 契約書案", meta: "16:00 · 45分" },
      { id: "c11", title: "ScoliVio 段取り確認", meta: "17:00 · 20分" },
    ],
  },
  {
    key: "thu",
    title: "木 9/10",
    cards: [
      { id: "c12", title: "SOICO 概算見積", meta: "10:00 · 1h30" },
      { id: "c13", title: "X 週次の実績投稿", meta: "AI営業社員 → 承認", kind: "ai" },
    ],
  },
  {
    key: "fri",
    title: "金 9/11",
    cards: [
      { id: "c14", title: "ScoliVio 議事録", meta: "AI事務社員が下書き", kind: "ai" },
      { id: "c15", title: "△△社 提案書（引き継ぎ候補）", meta: "田中 · 2h" },
    ],
  },
];

const GANTT_ROWS: readonly GanttRowData[] = [
  {
    id: "g1",
    title: "セイコー様へ提案の一次返信",
    meta: "高本 · 30分",
    level: "parent",
    from: 3,
    len: 1,
    bar: "今日",
  },
  { id: "g1a", title: "山田様に電話", meta: "10分", level: "child", from: 3, len: 1, bar: "今日" },
  { id: "g1b", title: "追いメールを承認", meta: "5分 · 承認待ち", level: "child", from: 3, len: 1, bar: "今日" },
  { id: "g2", title: "京蟻 契約書案を送る", meta: "高本 · 45分", level: "parent", from: 3, len: 2, bar: "明日まで" },
  { id: "g2a", title: "押印欄を足す", meta: "20分", level: "child", from: 3, len: 1, bar: "今日" },
  {
    id: "g2b",
    title: "送付文を書く",
    meta: "AI事務社員 · 下書き中",
    level: "child",
    from: 3,
    len: 1,
    bar: "下書き中",
    kind: "ai",
  },
  { id: "g2c", title: "送る", meta: "5分", level: "child", from: 4, len: 1, bar: "明日" },
  {
    id: "g3",
    title: "ScoliVio 会津データ受領の段取り確認",
    meta: "高本 · 20分",
    level: "single",
    from: 3,
    len: 3,
    bar: "9/11 まで",
  },
  { id: "g4", title: "SOICO 概算見積を出す", meta: "高本 · 1h30", level: "single", from: 4, len: 2, bar: "9/11 まで" },
  { id: "g5", title: "△△社 提案書の一次案", meta: "田中 · 2h00", level: "single", from: 3, len: 2, bar: "明日まで" },
  {
    id: "g6",
    title: "発注ナビ 新着の確認",
    meta: "AI営業社員 · 毎朝",
    level: "single",
    from: 1,
    len: 7,
    bar: "繰り返し",
    kind: "ai",
  },
  {
    id: "g7",
    title: "SOICO 様 Zoom 商談",
    meta: "予定 · 11:00",
    level: "single",
    from: 3,
    len: 1,
    bar: "予定",
    kind: "meeting",
  },
];

/** いつもの形（リスト・1 件目を開いている） */
export const TASKS: TasksViewProps = {
  aiName: AI_NAME,
  nav: NAV,
  view: "list",
  groups: GROUPS,
  detail: DETAIL_TASK,
  board: {
    columns: BOARD,
    note: "主の見え方はリストで、カンバンは見え方の 1 つです。列は作業の段（会社の設定で名前を変え、段を足せます）か担当です。札を列に動かすと状態が変わり、担当の列に動かすと引き継ぎになります。",
  },
  calendar: {
    stats: [
      { label: "見込み", value: "1h35" },
      { label: "使える時間", value: "4h00" },
      { label: "残り", value: "2h25" },
      { label: "会議", value: "2h00" },
    ],
    days: DAYS,
    note: "タスクは見込み時間の分だけ置きます。動かすと、今日のタスクかどうかが変わります。会議は予定として出ます（カレンダーの連携は後の版）。",
  },
  gantt: {
    days: [
      { label: "9/7 月" },
      { label: "9/8 火" },
      { label: "9/9 水", today: true },
      { label: "9/10 木" },
      { label: "9/11 金" },
      { label: "9/14 月" },
      { label: "9/15 火" },
    ],
    rows: GANTT_ROWS,
    note: "親の下に子が並びます。棒を横に伸ばすと期限が動き（理由を書きます）、子の棒は親の中に収まります。会議は予定の印です。",
  },
};

export const TASKS_FINISHED: TasksViewProps = {
  ...TASKS,
  groups: GROUPS_FINISHED,
  detail: {
    ...DETAIL_TASK,
    kicker: "タスク · 完了",
    tags: [
      { label: "タスク", tone: "neutral" },
      { label: "完了", tone: "success" },
    ],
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
  groups: GROUPS_STOPPED,
  stopped: {
    text: "人が見る・押す物はそのままです。AI が拾う・配る・一次確認する部分だけが止まっています。",
    link: { label: "止まっているものを直す", href: REPAIR_HREF },
  },
};

const ADD: TaskAddData = {
  title: "SOICO 概算見積を出す",
  nextMove: "先方の工数表を読み、金額の幅を出す",
  goal: "order",
  goals: [
    { value: "order", label: "あなたの受注 7件（営業 › 高本）", hint: "高本AIの候補" },
    { value: "sales", label: "今期の売上 12,000,000円（会社）" },
    { value: "own", label: "自主目標にする", hint: "上と関係なく自分で決める" },
    { value: "none", label: "まだ決めない", hint: "行き先のないタスクとして赤で残ります" },
  ],
  owner: "takamoto",
  owners: [
    { value: "takamoto", label: "高本 聖斗" },
    { value: "tanaka", label: "田中 美咲" },
    { value: "ai-sales", label: "AI営業社員" },
  ],
  estimate: "1h30",
  due: "2026-09-11",
  ai: "SOICO は発注ナビ経由の案件なので「あなたの受注 7件」に紐づけるのが自然です。見積の段階なので受注の実績には積まず、案件の段階が「提案」に動きます。",
};

const HANDOVER: TaskHandoverData = {
  target: "京蟻 契約書案を送る · あなたの受注 7件 · 期限 明日 · 見込み 45分 · 今の担当：高本",
  to: "tanaka",
  people: [
    { value: "tanaka", label: "田中 美咲（営業）", load: "4 件 · 9h", free: "明日の午後", how: "合意を取る" },
    { value: "sato", label: "佐藤 花子（受託開発）", load: "6 件 · 14h", free: "来週", how: "合意を取る" },
    { value: "ai-keiri", label: "AI経理社員", load: "なし", free: "今すぐ", how: "そのまま渡る" },
  ],
  word: "押印欄を足して送るところまでお願いします。",
  note: "引き継いでもらうと、田中さんに合意待ちが届きます。受けたらタスクは田中さんの今日のタスクに並び、終えた時の実績はあなたの受注 7件に積まれます。",
};

export const TASKS_ADD: TasksViewProps = { ...TASKS, add: ADD };
export const TASKS_HANDOVER: TasksViewProps = { ...TASKS, handover: HANDOVER };

const BLOCKED_ROWS: readonly BlockedRowData[] = [
  {
    id: "k1",
    title: "◯◯商事 見積の再提出",
    owner: "佐藤",
    reason: { label: "保留：返事待ち", tone: "warning" },
    detail: "先方の担当者が異動。新しい担当が決まったら再開",
    since: "12日",
    acts: [
      { label: "催促のメールを下書きさせる", variant: "outlined" },
      { label: "来期に回す", variant: "ghost" },
    ],
  },
  {
    id: "k2",
    title: "セイコー 着手金の請求書",
    owner: "AI経理社員",
    reason: { label: "承認待ち", tone: "warning" },
    detail: "あなたの承認で止まっている",
    since: "14時間",
    acts: [{ label: "承認待ちを開く", variant: "primary", href: "/approvals" }],
  },
  {
    id: "k3",
    title: "発注ナビ 新着の確認",
    owner: "AI営業社員",
    reason: { label: "AI社員が止まった", tone: "danger" },
    detail: "画面が変わり、覚えた操作が途中で止まった",
    since: "2時間",
    acts: [{ label: "覚え直させる", variant: "outlined", href: REPAIR_HREF }],
  },
  {
    id: "k4",
    title: "経費の領収書を読み込む",
    owner: "AI事務社員",
    reason: { label: "PC が閉じている", tone: "neutral" },
    detail: "あなたの PC が起きたら続きから",
    since: "昨夜",
    acts: [{ label: "起きたら続き（そのまま）", variant: "ghost" }],
  },
];

export const TASKS_BLOCKED: TasksBlockedViewProps = {
  aiName: AI_NAME,
  nav: { ...NAV, current: "blocked" },
  rows: BLOCKED_ROWS,
  ai: {
    text: "4 件のうち、あなたが動けば解けるのは承認待ちの 1 件だけです。◯◯商事は催促の下書きを作っておきます。",
    acts: [],
  },
};

const TAKE: readonly ActData[] = [{ label: "引き継ぐ", variant: "outlined" }];

export const TASKS_POOL: TasksQueueViewProps = {
  aiName: AI_NAME,
  nav: { ...NAV, current: "pool" },
  title: "引き継げる仕事",
  sub: "同じグループ（営業）で残っている仕事です。あなたの今日の分は終わっています",
  rows: [
    {
      id: "p1",
      title: "△△社 提案書の一次案を作る",
      level: "single",
      note: "次の一手：要件の 3 点を先方に確認してから · 田中の受注 3件（終わると残り 2・実績は田中さんの目標に積む）",
      owner: "田中",
      due: "明日",
      time: "2h00",
      acts: TAKE,
    },
    {
      id: "p2",
      title: "◎◎社 見積の再提出",
      level: "single",
      note: "次の一手が空です。高本AIが下書きします · 田中の受注 3件",
      owner: "田中",
      due: "9/11",
      time: "40分",
      acts: TAKE,
    },
    {
      id: "p3",
      title: "発注ナビ 新着の確認（今日分）",
      level: "single",
      note: "新規リード 60件／月",
      owner: "AI営業社員",
      tag: { label: "実行中", tone: "progress" },
      due: "今日",
    },
  ],
  note: "引き継ぐと、田中さん（かマネージャー）に合意を取ります。成立したらあなたのタスクになり、実績は田中さんの目標に積みます（誰の目標かは変わりません）。",
  ai: {
    text: "あなたの今日の分は終わりました。田中さんの △△社 提案書は明日期限で、田中さんは今日 SOICO の商談で手が塞がっています。あなたが引き継ぐなら、私が一次案を作っておきます。",
    acts: [
      { label: "引き継いで一次案を作らせる", variant: "primary" },
      { label: "今日はここまで", variant: "ghost" },
    ],
  },
};

const PICK: readonly ActData[] = [{ label: "目標を選ぶ", variant: "outlined" }];

export const TASKS_ORPHAN: TasksQueueViewProps = {
  aiName: AI_NAME,
  nav: { ...NAV, current: "orphan" },
  title: "行き先のないタスク",
  sub: "どの目標にも紐づいていないタスクです。目標を選ぶまで赤で残ります",
  rows: [
    {
      id: "o1",
      title: "◇◇様 前回提案の再打診",
      level: "single",
      note: "目標「Q2 新規開拓」が終了した · 担当 高本",
      tag: { label: "行き先がない", tone: "danger" },
      due: "9/4",
      time: "20分",
      tone: "danger",
      acts: PICK,
    },
    {
      id: "o2",
      title: "名刺のデータ化（8月分）",
      level: "single",
      note: "足した時に目標を決めなかった",
      owner: "AI事務社員",
      tag: { label: "行き先がない", tone: "danger" },
      due: "8/31",
      tone: "danger",
      acts: PICK,
    },
    {
      id: "o3",
      title: "SOICO 提案書のたたき台",
      level: "single",
      note: "足した時に目標を決めなかった",
      owner: "AI営業社員",
      tag: { label: "行き先がない", tone: "danger" },
      due: "9/11",
      tone: "danger",
      acts: PICK,
    },
  ],
  note: "3 件。目標の「未配分」と同じで、赤で出して、目標を選ぶまで残します。「目標を選ぶ」は行の中で終わります。",
  ai: {
    text: "3 件の振り分け案です。◇◇様は あなたの受注 7件 へ、SOICO も同じく受注へ、名刺は自主目標に。まとめて反映しますか？",
    acts: [
      { label: "まとめて反映", variant: "primary" },
      { label: "1 件ずつ", variant: "ghost" },
    ],
  },
};

const MEMBER_ROWS: readonly MemberTaskData[] = [
  { id: "m1", title: "京蟻 ガチャ演出の実装", nextMove: "演出 3 パターンのうち 2 つ目", due: "今日", estimate: "3h" },
  {
    id: "m2",
    title: "セイコー 提案書の図を直す",
    nextMove: "佐藤AIが下書き → あなたが直す",
    due: "9/17",
    estimate: "1h",
  },
  { id: "m3", title: "京蟻 β の不具合 2 件", nextMove: "完了", due: "済み", estimate: "2h", done: true },
];

export const TASKS_MEMBER: TasksMemberViewProps = {
  aiName: "佐藤AI",
  who: "佐藤 花子 · 受託開発 · 会社の数字は出ません",
  rows: MEMBER_ROWS,
  note: "配られたタスクの「目標への寄与」は、あなたに見える目標（納期遵守 95%）だけに出ます。",
  ai: {
    text: "演出の 2 つ目は前回の型（フェード → 拡大）で下書きできます。作っておきますか？",
    acts: [
      { label: "作っておいて", variant: "outlined" },
      { label: "自分でやる", variant: "ghost" },
    ],
  },
};

export const TASKS_EMPTY_BODY =
  "最初の 1 件を足すと、ここに並びます。人の分も AI社員の分も同じ一覧に出て、どのタスクも目標か自主目標に紐づきます。";
