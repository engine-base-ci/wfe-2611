// タスク /tasks の仮の値（K-2001）。顧客は ENGINE BASE・見ている人は 高本 聖斗（営業）・今日は 2026年9月9日（水）。
//   数のつじつま：今日のタスク 3 件＝30分＋45分＋20分＝1h35・受注は 高本 3/7・営業 4/10。一覧・カンバン・ガントは同じチケット（同じ番号）を出す。
//   一日の流れ（申し送り・承認待ち・朝・夕方・別の日）と、TasksView に渡す組は sample-day.ts
import type { ColorKey } from "@/components/k";
import type { GanttRow, LegendStage } from "@/features/F7/gantt/views";
import type { KanbanCardData, KanbanLaneData } from "@/features/V2/kanban";
import type { TasksNavData } from "./nav";
import type { ActData, TaskColData, TaskDetailData } from "./rows";
import type { TaskGroupData, TaskRowData } from "./rows";
import type { TasksBoardData, TasksGanttData } from "./views";

export const AI_NAME = "高本AI";
export const REPAIR_HREF = "/automations/hnavi-check/repair";

// ---- 状態の一覧（会社の設定の並び）。仕組みの段（実行中・確認中・承認待ち）は製品が持ち、作業の段は会社が名前を変えたり足したりできる ----
const TODO: KanbanLaneData = { id: "todo", name: "未着手", color: "gray" };
const DOING: KanbanLaneData = { id: "doing", name: "作業中", color: "indigo" };
const RUNNING: KanbanLaneData = { id: "running", name: "実行中", color: "blue" };
const CHECKING: KanbanLaneData = { id: "checking", name: "確認中", color: "violet" };
const WAITING: KanbanLaneData = { id: "waiting", name: "承認待ち", color: "orange" };
/** 会社が足した段の例 */
const REPLY: KanbanLaneData = { id: "reply", name: "先方の返事待ち", color: "amber" };
const HOLD: KanbanLaneData = { id: "hold", name: "保留", color: "brown" };
const DONE: KanbanLaneData = { id: "done", name: "完了", color: "green", done: true };
export const LANE_TODO = TODO;
export const LANE_DOING = DOING;
export const LANE_DONE = DONE;
export const LANES: readonly KanbanLaneData[] = [TODO, DOING, RUNNING, CHECKING, WAITING, REPLY, HOLD, DONE];

// ---- 一覧の列（群ごと）。自分の分は担当を出さない・AI社員の分は担当を出す ----
const AI_COLS: readonly TaskColData[] = [
  { key: "number", label: "番号" },
  { key: "title", label: "題名" },
  { key: "stage", label: "状態" },
  { key: "owner", label: "担当者" },
];
const DONE_COLS: readonly TaskColData[] = [
  { key: "number", label: "番号" },
  { key: "title", label: "題名" },
  { key: "stage", label: "状態" },
  { key: "time", label: "実績" },
];
const SUB_COLS: readonly TaskColData[] = [
  { key: "number", label: "番号" },
  { key: "title", label: "題名" },
  { key: "stage", label: "状態" },
  { key: "time", label: "見込み" },
];

/** 今日のタスク（親 2 件とその子・分けていない 1 件） */
export const TODAY_ROWS: readonly TaskRowData[] = [
  {
    id: "t1",
    number: "EG-131",
    title: "セイコー様へ提案の一次返信を取りに行く",
    level: "parent",
    progress: "0/3",
    stage: DOING,
    due: "今日",
    time: "30分",
    selected: true,
  },
  {
    id: "t1a",
    number: "EG-132",
    title: "山田様に電話（11:00 の商談前）",
    level: "child",
    stage: TODO,
    due: "今日",
    time: "10分",
  },
  {
    id: "t1b",
    number: "EG-133",
    title: "出なければ追いメールを承認する",
    level: "child",
    stage: TODO,
    due: "今日",
    time: "5分",
  },
  {
    id: "t1c",
    number: "EG-134",
    title: "返事を台帳の案件に書く",
    level: "child",
    stage: TODO,
    due: "今日",
    time: "5分",
  },
  {
    id: "t2",
    number: "EG-127",
    title: "京蟻 契約書案を送る",
    level: "parent",
    progress: "1/4",
    stage: DOING,
    due: "明日",
    time: "45分",
  },
  {
    id: "t2a",
    number: "EG-128",
    title: "ひな形に押印欄を足す",
    level: "child",
    stage: TODO,
    due: "明日",
    time: "20分",
  },
  {
    id: "t2b",
    number: "EG-129",
    title: "送付文を書く",
    level: "child",
    stage: RUNNING,
    ai: true,
    tag: { label: "AI事務社員が下書き中", tone: "ai" },
    due: "明日",
  },
  { id: "t2c", number: "EG-130", title: "送る", level: "child", stage: TODO, due: "明日", time: "5分" },
  {
    id: "t2d",
    number: "EG-126",
    title: "契約条件を台帳に転記",
    level: "child",
    stage: DONE,
    done: true,
    time: "実 10分",
  },
  {
    id: "t3",
    number: "EG-135",
    title: "ScoliVio 会津データ受領の段取り確認",
    level: "single",
    stage: TODO,
    tag: { label: "高本AIが下書き", tone: "ai" },
    due: "9/11",
    time: "20分",
  },
];

export const AI_ROWS: readonly TaskRowData[] = [
  {
    id: "a1",
    number: "EG-140",
    title: "発注ナビ 新着の確認（今日分）",
    level: "single",
    stage: RUNNING,
    owner: "AI営業社員",
    ai: true,
  },
  {
    id: "a2",
    number: "EG-141",
    title: "セイコー 着手金の請求書",
    level: "single",
    stage: WAITING,
    owner: "AI経理社員",
    ai: true,
  },
];

export const DONE_ROWS: readonly TaskRowData[] = [
  {
    id: "d1",
    number: "EG-120",
    title: "週次の売上を台帳から締める",
    level: "single",
    stage: DONE,
    done: true,
    time: "実 11分",
  },
];

export const G_TODAY: TaskGroupData = { key: "today", title: "今日のタスク", count: 3, rows: TODAY_ROWS };
export const G_AI: TaskGroupData = {
  key: "ai",
  title: "AI社員が進めている",
  count: 2,
  rows: AI_ROWS,
  cols: AI_COLS,
  link: { label: "動きを見る", href: "/ai" },
};
export const G_DONE: TaskGroupData = { key: "done", title: "完了", count: 1, rows: DONE_ROWS, cols: DONE_COLS };

/** 1 件目を終わりにした直後（今日の分が全部終わった形） */
export const GROUPS_FINISHED: readonly TaskGroupData[] = [
  { ...G_TODAY, count: 0, rows: [] },
  G_AI,
  {
    ...G_DONE,
    count: 4,
    rows: [
      {
        id: "t1",
        number: "EG-131",
        title: "セイコー様へ提案の一次返信を取りに行く",
        level: "single",
        stage: DONE,
        done: true,
        time: "実 12分",
      },
      {
        id: "t2",
        number: "EG-127",
        title: "京蟻 契約書案を送る",
        level: "single",
        stage: DONE,
        done: true,
        time: "実 40分",
      },
      {
        id: "t3",
        number: "EG-135",
        title: "ScoliVio 会津データ受領の段取り確認",
        level: "single",
        stage: DONE,
        done: true,
        time: "実 15分",
      },
      ...DONE_ROWS,
    ],
  },
];

/** AI が止まっている時の、AI社員の群 */
export const G_AI_STOPPED: TaskGroupData = {
  ...G_AI,
  rows: AI_ROWS.map((r) => ({ ...r, tag: { label: "止まっている", tone: "danger" as const } })),
  link: { label: "止まっているものを直す", href: REPAIR_HREF },
};

/** 選んだ 1 件の下の押す物。右の箱の幅（幅 1280 で約 430）に 1 段で収まる数にする（高本AIに頼むのは、子タスクの「高本AIに分けてもらう」から） */
export const TASK_ACTS: readonly ActData[] = [
  { label: "終わりにする", variant: "primary" },
  { label: "引き継いでもらう", variant: "outlined" },
  { label: "明日へ", variant: "ghost" },
];

/** 今日のタスクに入っていない 1 件（9/11 が期限） */
export const SOICO_ROW: TaskRowData = {
  id: "n1",
  number: "EG-136",
  title: "SOICO 概算見積を出す",
  level: "single",
  stage: TODO,
  due: "9/11",
  time: "1h30",
};

/** 選んだ 1 件の子タスク */
export const TASK_SUB: NonNullable<TaskDetailData["sub"]> = {
  title: "子タスク 0/3",
  cols: SUB_COLS,
  acts: [
    { label: "足す", variant: "ghost" },
    { label: "高本AIに分けてもらう", variant: "ghost" },
  ],
  rows: [
    { id: "s1", number: "EG-132", title: "山田様に電話（11:00 の商談前）", level: "single", stage: TODO, time: "10分" },
    { id: "s2", number: "EG-133", title: "出なければ追いメールを承認する", level: "single", stage: TODO, time: "5分" },
    { id: "s3", number: "EG-134", title: "返事を台帳の案件に書く", level: "single", stage: TODO, time: "5分" },
  ],
};

/** 選んだ 1 件（セイコー様へ提案の一次返信）。朝・夕方は札と押す物だけ差し替えて使う */
export const DETAIL_TASK: TaskDetailData = {
  number: "EG-131",
  tags: [
    { label: "タスク", tone: "neutral" },
    { label: "今日のタスク", tone: "progress" },
  ],
  title: "セイコー様へ提案の一次返信を取りに行く",
  ask: "次の一手：山田様に電話（11:00 の商談前）。出なければ追いメールの承認へ。",
  factsTitle: "状態と担当",
  facts: [
    { k: "状態", v: "作業中", stage: DOING },
    { k: "担当", v: "高本", person: "高本" },
    { k: "期限", v: "今日（9/9）" },
    { k: "子タスク", v: "0/3 が終わり" },
  ],
  goal: {
    title: "あなたの受注 7件",
    value: 3,
    max: 7,
    text: "いま 3件・残り 4件",
    note: "このタスクを終えると、案件の段階「提案」が動きます。",
  },
  time: { value: 12, max: 30, text: "実 12分 / 見込み 30分" },
  sub: TASK_SUB,
  acts: TASK_ACTS,
  now: "あなた · 山田様に電話",
  log: [
    { at: "07:30", who: "高本AI", what: "今日の候補に入れた" },
    { at: "07:42", who: "あなた", what: "今日を確定" },
    { at: "11:00 まで", who: "あなた", what: "山田様に電話", mark: "now" },
    { at: "この後", who: "高本AI", what: "返事を台帳へ", mark: "wait" },
  ],
};

export const NAV: TasksNavData = { current: "all", blocked: 4, pool: 3, orphan: 3 };

// ---- カンバン：列は状態の一覧から描く（一覧と同じチケット） ----
const ME = { id: "taka", name: "高本" } as const;
const ai = (name: string) => ({ id: name, name, ai: true }) as const;

const CARDS: readonly KanbanCardData[] = [
  {
    id: "b1",
    laneId: TODO.id,
    number: "EG-135",
    title: "ScoliVio 会津データ受領の段取り確認",
    due: { label: "9/11" },
    owner: ME,
    estimate: "20分",
    tags: [{ label: "高本AIが下書き", tone: "ai" }],
  },
  {
    id: "b2",
    laneId: TODO.id,
    number: "EG-136",
    title: "SOICO 概算見積を出す",
    due: { label: "9/11" },
    owner: ME,
    estimate: "1h30",
  },
  {
    id: "b3",
    laneId: DOING.id,
    number: "EG-131",
    title: "セイコー様へ提案の一次返信を取りに行く",
    due: { label: "今日", today: true },
    owner: ME,
    progress: { done: 0, total: 3 },
    estimate: "30分",
    selected: true,
  },
  {
    id: "b4",
    laneId: DOING.id,
    number: "EG-127",
    title: "京蟻 契約書案を送る",
    due: { label: "明日" },
    owner: ME,
    progress: { done: 1, total: 4 },
    estimate: "45分",
  },
  {
    id: "b5",
    laneId: RUNNING.id,
    number: "EG-140",
    title: "発注ナビ 新着の確認（今日分）",
    due: { label: "今日", today: true },
    owner: ai("AI営業社員"),
  },
  {
    id: "b6",
    laneId: RUNNING.id,
    number: "EG-129",
    title: "京蟻 送付文を書く",
    due: { label: "明日" },
    owner: ai("AI事務社員"),
    tags: [{ label: "下書き中", tone: "ai" }],
  },
  {
    id: "b7",
    laneId: WAITING.id,
    number: "EG-141",
    title: "セイコー 着手金の請求書（990,000円）",
    owner: ai("AI経理社員"),
    tags: [{ label: "待ち 14 時間", tone: "warning" }],
  },
  {
    id: "b8",
    laneId: WAITING.id,
    number: "EG-142",
    title: "X 週次の実績投稿",
    due: { label: "9/11" },
    owner: ai("AI営業社員"),
    tags: [{ label: "待ち 1 日", tone: "warning" }],
  },
  {
    id: "b9",
    laneId: REPLY.id,
    number: "EG-118",
    title: "東和商事 見積の再提出",
    due: { label: "9/4", late: true },
    owner: { id: "sato", name: "佐藤" },
    estimate: "40分",
    tags: [{ label: "返事待ち 12日", tone: "warning" }],
  },
  {
    id: "b10",
    laneId: HOLD.id,
    number: "EG-119",
    title: "経費の領収書を読み込む",
    owner: ai("AI事務社員"),
    tags: [{ label: "PC が閉じている", tone: "neutral" }],
  },
  {
    id: "b11",
    laneId: DONE.id,
    number: "EG-120",
    title: "週次の売上を台帳から締める",
    owner: ME,
    estimate: "実 11分",
  },
  { id: "b12", laneId: DONE.id, number: "EG-126", title: "契約条件を台帳に転記", owner: ME, estimate: "実 10分" },
  {
    id: "b13",
    laneId: DONE.id,
    number: "EG-121",
    title: "問い合わせ 2 件に一次返信",
    owner: ai("AIサポート社員"),
    estimate: "実 3分",
  },
];

export const BOARD: TasksBoardData = {
  lanes: LANES,
  cards: CARDS,
  note: "列は会社の状態の一覧のとおりに並びます。カードを列に動かすと状態が変わります。",
};

// ---- ガント：チケットのガントと同じ部品に渡す行（一覧と同じチケット。親の下に子） ----
const day = (m: number, d: number): Date => new Date(2026, m - 1, d);
interface BarSeed {
  id: string;
  number: string;
  title: string;
  owner: string;
  lane: KanbanLaneData;
  kind: GanttRow["kind"];
  parentId?: string;
  from: Date;
  to: Date;
  late?: boolean;
}
const bar = (s: BarSeed): GanttRow => ({
  id: s.id,
  number: s.number,
  title: `${s.number} ${s.title}`,
  owner: s.owner,
  stage: s.lane.name,
  color: s.lane.color,
  kind: s.kind,
  start: s.from,
  end: s.to,
  ...(s.lane.done ? { done: true } : {}),
  ...(s.parentId ? { parentId: s.parentId } : {}),
  ...(s.late ? { late: true } : {}),
});
const BAR_SEEDS: readonly BarSeed[] = [
  {
    id: "g1",
    number: "EG-131",
    title: "セイコー様へ提案の一次返信を取りに行く",
    owner: "高本",
    lane: DOING,
    kind: "parent",
    from: day(9, 8),
    to: day(9, 9),
  },
  {
    id: "g1a",
    number: "EG-132",
    title: "山田様に電話",
    owner: "高本",
    lane: TODO,
    kind: "task",
    parentId: "g1",
    from: day(9, 9),
    to: day(9, 9),
  },
  {
    id: "g1b",
    number: "EG-133",
    title: "追いメールを承認する",
    owner: "高本",
    lane: TODO,
    kind: "task",
    parentId: "g1",
    from: day(9, 9),
    to: day(9, 9),
  },
  {
    id: "g1c",
    number: "EG-134",
    title: "返事を台帳の案件に書く",
    owner: "高本",
    lane: TODO,
    kind: "task",
    parentId: "g1",
    from: day(9, 9),
    to: day(9, 9),
  },
  {
    id: "g2",
    number: "EG-127",
    title: "京蟻 契約書案を送る",
    owner: "高本",
    lane: DOING,
    kind: "parent",
    from: day(9, 7),
    to: day(9, 10),
  },
  {
    id: "g2d",
    number: "EG-126",
    title: "契約条件を台帳に転記",
    owner: "高本",
    lane: DONE,
    kind: "task",
    parentId: "g2",
    from: day(9, 7),
    to: day(9, 8),
  },
  {
    id: "g2a",
    number: "EG-128",
    title: "ひな形に押印欄を足す",
    owner: "高本",
    lane: TODO,
    kind: "task",
    parentId: "g2",
    from: day(9, 9),
    to: day(9, 10),
  },
  {
    id: "g2b",
    number: "EG-129",
    title: "送付文を書く",
    owner: "AI事務社員",
    lane: RUNNING,
    kind: "task",
    parentId: "g2",
    from: day(9, 9),
    to: day(9, 9),
  },
  {
    id: "g2c",
    number: "EG-130",
    title: "送る",
    owner: "高本",
    lane: TODO,
    kind: "task",
    parentId: "g2",
    from: day(9, 10),
    to: day(9, 10),
  },
  {
    id: "g3",
    number: "EG-135",
    title: "ScoliVio 会津データ受領の段取り確認",
    owner: "高本",
    lane: TODO,
    kind: "task",
    from: day(9, 9),
    to: day(9, 11),
  },
  {
    id: "g4",
    number: "EG-136",
    title: "SOICO 概算見積を出す",
    owner: "高本",
    lane: TODO,
    kind: "task",
    from: day(9, 10),
    to: day(9, 11),
  },
  {
    id: "g5",
    number: "EG-118",
    title: "東和商事 見積の再提出",
    owner: "佐藤",
    lane: REPLY,
    kind: "task",
    from: day(8, 28),
    to: day(9, 4),
    late: true,
  },
  {
    id: "g6",
    number: "EG-140",
    title: "発注ナビ 新着の確認（今日分）",
    owner: "AI営業社員",
    lane: RUNNING,
    kind: "task",
    from: day(9, 9),
    to: day(9, 9),
  },
];
/** ガントの凡例に並べる状態（状態の一覧と同じ並び・同じ色） */
const stageOf = (l: KanbanLaneData): LegendStage => {
  const color: ColorKey = l.color;
  return { id: l.id, name: l.name, key: l.done ? "done" : null, color_key: color };
};

export const GANTT: TasksGanttData = {
  rows: BAR_SEEDS.map(bar),
  stages: LANES.map(stageOf),
  range: { start: day(8, 24), end: day(9, 27) },
  today: day(9, 9),
  noDateCount: 0,
  summary: "13 件・2026/8/28〜2026/9/11",
};
