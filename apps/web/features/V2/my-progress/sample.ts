// 自分の目標 /my-progress の仮の値（K-2001）。顧客は ENGINE BASE。
//   木・右の面の中身・数は共通の仮の値（features/V2/goals/tree-sample）が正。ここでは行を選ぶ・絞る・担当者の見え方の行を足すだけ（同じ数を書き直さない）
import type { NodeAct, NodeDetail, NodeOwner, TreeNode } from "@/features/V2/goals/tree";
import { DETAILS, PERIOD, TREE, keepWithParents } from "@/features/V2/goals/tree-sample";
import type { AiShareData, MyProgressViewProps, SharedDealData, SummaryStatData } from "./views";

const nodeOf = (nodes: readonly TreeNode[], id: string): TreeNode | undefined => nodes.find((n) => n.id === id);
/** 「実績 ／ 目標値」の字（木の行の数から作る） */
const ratioOf = (nodes: readonly TreeNode[], id: string): string => {
  const n = nodeOf(nodes, id);
  return n ? `${n.actual ?? "—"} ／ ${n.target ?? "—"}` : "—";
};
const pctOf = (nodes: readonly TreeNode[], id: string): string => {
  const n = nodeOf(nodes, id);
  return n?.pct !== undefined ? `${n.pct}%` : "—";
};
/** 自分のタスクのうち、期限が今日の物 */
const todayTasks = (nodes: readonly TreeNode[]): readonly TreeNode[] =>
  nodes.filter((n) => n.kind === "task" && n.mine === true && n.due === "今日");

const ROW_MENU = ["目標の画面で開く", "自分のAIに聞く"] as const;

// ---- 高本 聖斗（営業のマネージャー）の見え方 ----
const MINE_IDS = TREE.filter((n) => n.mine === true).map((n) => n.id);
/** 最初から閉じておく親：自分の今月に関係の薄い所（開けば見える） */
const CLOSED = ["me-07", "co-sales", "co-delivery", "kr-invoice"] as const;

const SUMMARY: readonly SummaryStatData[] = [
  {
    id: "orders",
    label: "今期の受注（実績 ／ 目標値）",
    value: ratioOf(TREE, "me-orders"),
    note: "個人 高本 · 9/30 まで",
  },
  { id: "rate", label: "達成率", value: pctOf(TREE, "me-orders"), note: "このペースの着地 4 件", tone: "danger" },
  { id: "month", label: "9月のゴール", value: ratioOf(TREE, "me-09"), note: "繰り越し 1 件を含む · 残り 20 日" },
  {
    id: "today",
    label: "今日やるタスク",
    value: `${todayTasks(TREE).length} 件`,
    note: todayTasks(TREE)[0]?.title ?? "今日が期限のタスクはありません",
  },
];

/** 右の面に足す：個人の行を選んだ時の、自分の AI社員への配分（数は木の AI社員の行から） */
const AI_SHARES: Readonly<Record<string, AiShareData>> = {
  "me-orders": {
    rows: TREE.filter((n) => n.parentId === "me-orders" && n.owner.ai === true).map((n) => ({
      id: n.id,
      name: n.owner.name,
      goal: n.title,
      target: n.target ?? "—",
      actual: n.actual ?? "—",
    })),
    href: "/goals/me-orders/allocation",
    empty: "",
  },
};

export const MY_PROGRESS: MyProgressViewProps = {
  lead: "会社の目標から自分のタスクまでを 1 本の木で出しています。「あなた」の札の行があなたの分で、本人が直接直せます（すぐ反映・承認なし）。ほかの人の分は薄く出ます。",
  period: PERIOD,
  scope: "all",
  summary: SUMMARY,
  nodes: TREE,
  details: DETAILS,
  selectedId: "me-orders",
  closedIds: CLOSED,
  rowMenu: ROW_MENU,
  aiShares: AI_SHARES,
};

/** 自分の分だけ：自分の行と、その親だけを残した木 */
export const MY_PROGRESS_MINE: MyProgressViewProps = {
  ...MY_PROGRESS,
  lead: "あなたの分と、その親の目標だけを出しています。「全員」を押すと、ほかの人の分も薄く出ます。",
  scope: "mine",
  nodes: keepWithParents(TREE, MINE_IDS),
  closedIds: ["me-07"],
};

/** 木でタスクの行を選んだ形 */
export const MY_PROGRESS_TASK: MyProgressViewProps = { ...MY_PROGRESS, selectedId: "task-seiko" };

export const MY_PROGRESS_STOPPED: MyProgressViewProps = {
  ...MY_PROGRESS,
  stopped: {
    text: "人が見る・押す物はそのままです。AI社員の実績の積み上げだけが止まっています。",
    link: { label: "止まっているものを直す", href: "/automations/hnavi-check/repair" },
  },
};

// ---- 佐藤 花子（受託開発の担当者）の見え方：自分の分と、見せると決めた上位だけ。会社の数字は出ない ----
const SATO: NodeOwner = { id: "sato", name: "佐藤 花子" };
const SATO_GOAL = "sato-delivery";
const SATO_TASK = { parentId: SATO_GOAL, kind: "task", layer: "タスク", owner: SATO, mine: true } as const;

const MEMBER_TREE: readonly TreeNode[] = [
  ...keepWithParents(TREE, [SATO_GOAL])
    .filter((n) => n.layer !== "会社")
    .map((n): TreeNode => {
      if (n.id === SATO_GOAL) return { ...n, mine: true };
      // 会社の行は見えないので、グループの行がいちばん上になる
      return n.parentId === "co-delivery" ? { ...n, parentId: null } : n;
    }),
  { ...SATO_TASK, id: "sato-task-gacha", title: "京蟻 ガチャ演出の実装", due: "今日" },
  { ...SATO_TASK, id: "sato-task-figure", title: "セイコー 提案書の図を直す", due: "9/17" },
  {
    id: "sato-own",
    parentId: null,
    kind: "goal",
    layer: "自主目標",
    title: "レビュー指摘を減らす",
    owner: SATO,
    mine: true,
    count: "いま 2 件",
  },
];

const ASK_AI: readonly NodeAct[] = [{ label: "自分のAIに聞く", href: "/ai/talk", variant: "ghost" }];
const TASK_ACTS: readonly NodeAct[] = [{ label: "タスクで開く", href: "/tasks" }];

const MEMBER_DETAILS: Readonly<Record<string, NodeDetail>> = {
  "jd-delivery": {
    progress: { label: ratioOf(TREE, "jd-delivery"), value: 102, text: pctOf(TREE, "jd-delivery"), tone: "success" },
    facts: [
      { k: "残り", v: "0%（届いています）" },
      { k: "積み上げ方", v: "平均する" },
      { k: "見せる相手", v: "グループの全員" },
      { k: "紐づくもの", v: "施策 2 · タスク 11 · AI社員 1" },
    ],
    locked: "見るだけです（配った人が直します）。",
    acts: ASK_AI,
  },
  [SATO_GOAL]: {
    why: "受託開発の納期遵守のうち、あなたの分です。",
    progress: { label: ratioOf(TREE, SATO_GOAL), value: 100, text: pctOf(TREE, SATO_GOAL), tone: "success" },
    facts: [
      { k: "残り", v: "0%（届いています）" },
      { k: "積み上げ方", v: "平均する（グループの納期遵守へ）" },
      { k: "見せる相手", v: "本人と上のグループ" },
      { k: "紐づくもの", v: "タスク 2 · AI社員 0" },
    ],
    todosTitle: "今月やること",
    todos: [
      { id: "t1", title: "京蟻 ガチャ演出の実装", done: false, note: "今日" },
      { id: "t2", title: "セイコー 提案書の図を直す", done: false, note: "9/17" },
    ],
    acts: [{ label: "直す" }, ...ASK_AI],
  },
  "sato-task-gacha": {
    facts: [
      { k: "担当", v: "あなた" },
      { k: "期限", v: "今日" },
    ],
    acts: TASK_ACTS,
  },
  "sato-task-figure": {
    facts: [
      { k: "担当", v: "あなた" },
      { k: "期限", v: "9/17" },
    ],
    acts: TASK_ACTS,
  },
  "sato-own": {
    why: "上の目標とは関係なく、自分で決めた目標です。本人だけが直せます。",
    facts: [
      { k: "いま", v: "2 件" },
      { k: "単位", v: "件（レビューの指摘）" },
      { k: "見せる相手", v: "本人だけ" },
    ],
    acts: [{ label: "直す" }, { label: "やめる", variant: "ghost" }],
  },
};

export const MY_PROGRESS_MEMBER: MyProgressViewProps = {
  lead: "佐藤さん（担当者）の分と、見せると決めた上の目標だけが出ます。会社の数字は見えません。",
  period: PERIOD,
  scope: "all",
  summary: [
    {
      id: "delivery",
      label: "納期遵守（実績 ／ 目標値）",
      value: ratioOf(MEMBER_TREE, SATO_GOAL),
      note: "個人 佐藤 · 9/30 まで",
    },
    { id: "rate", label: "達成率", value: pctOf(MEMBER_TREE, SATO_GOAL), note: "届いています", tone: "success" },
    {
      id: "today",
      label: "今日やるタスク",
      value: `${todayTasks(MEMBER_TREE).length} 件`,
      note: todayTasks(MEMBER_TREE)[0]?.title ?? "今日が期限のタスクはありません",
    },
  ],
  nodes: MEMBER_TREE,
  details: MEMBER_DETAILS,
  selectedId: SATO_GOAL,
  closedIds: [],
  rowMenu: ROW_MENU,
  aiShares: {
    [SATO_GOAL]: {
      rows: [],
      href: `/goals/${SATO_GOAL}/allocation`,
      empty: "マネージャーに頼むか、託された AI社員を使えます。",
    },
  },
};

export const SHARED_DEALS: readonly SharedDealData[] = [
  { id: "d1", deal: "セイコー 食品パッケージ画像編集SaaS", stage: "提案", next: "一次返信の確認 · 今週" },
  { id: "d2", deal: "京蟻 オンラインガチャ", stage: "受注", next: "契約書の締結 · 9/11" },
];
export const SHARED_NOTE = "閲覧のみです。目標・タスク・金額は見えません。";

export const MY_PROGRESS_EMPTY_BODY =
  "目標が配られるか、自主目標を足すと、ここに並びます。配られた分の進み・自主目標・自分の AI社員への配分を、本人がここで管理します。";
