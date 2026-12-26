// 目標 /goals の仮の値（K-2002）。顧客は ENGINE BASE・2026 年 7〜9月の期・9/10 時点。
//   木と数は共通の tree-sample.ts（4 画面で同じ 1 本の木）。層は 会社 › グループ › 個人 › AI社員（グループは 営業・受託開発・経理）。
//   数は木・配分と実績の図・グラフ・右の面でつじつまを合わせる（受注 10 件＝高本 7 ＋ 田中 3・実績 4 件＝3 ＋ 1・月：7月 2/3・8月 1/3・9月 1/4）。
import { GANTT_RANGE, GANTT_ROWS, GANTT_TODAY, HYPOTHESES } from "@/features/V2/hypotheses/sample";
import type { FlowCell } from "./flow";
import type { NodeDetail, NodeOwner, TreeNode } from "./tree";
import { AI_NAME, DETAILS, PERIOD, TREE } from "./tree-sample";
import type { GoalsAi, GoalsFlow, GoalsMore, GoalsTree, GoalsViewProps } from "./views";

export { AI_NAME };
export const SUB = "会社から自分まで、目標値と実績を同じ画面で見て、届くかを判断します。";
export const REPAIR_HREF = "/automations/sales-intake/repair";
const ALLOC = "/goals/eg-orders/allocation";
const EDIT = "/goals/eg-orders/edit";

const CO: NodeOwner = { id: "co", name: "ENGINE BASE" };
const EG: NodeOwner = { id: "eg", name: "営業" };
const JD: NodeOwner = { id: "jd", name: "受託開発" };
const KR: NodeOwner = { id: "kr", name: "経理" };
const TAKA: NodeOwner = { id: "taka", name: "高本 聖斗" };
const TANAKA: NodeOwner = { id: "tanaka", name: "田中 美咲" };
const SATO: NodeOwner = { id: "sato", name: "佐藤 花子" };
const SUZUKI: NodeOwner = { id: "suzuki", name: "鈴木 一郎" };
const AI_SALES: NodeOwner = { id: "ai-sales", name: "AI営業社員", ai: true };

const FULL_TREE: GoalsTree = {
  title: "会社から自分まで",
  sub: PERIOD,
  layers: ["会社", "グループ", "個人", "AI社員"],
  layerNote: "層の数と名前は会社ごとに決められます。この会社は 会社 › グループ › 個人 › AI社員 の 4 層です。",
  groups: ["営業", "受託開発", "経理"],
  nodes: TREE,
  details: DETAILS,
  selectedId: "me-orders",
  closedIds: ["me-09", "need-repeat", "jd-delivery", "kr-invoice"],
  foot: "単位は目標ごとに違います。親子で単位が変わるところは「変換して足す」か「足さない（仮説でつなぐ）」でつないでいます。行を押すと右に中身が出ます。",
};

// ---- 配分と実績 ----

const ME_CELL: FlowCell = {
  id: "me-orders",
  col: 2,
  span: 1,
  owner: TAKA,
  me: true,
  goal: "受注",
  target: "7 件",
  actual: "3 件",
  pct: 43,
  tone: "danger",
  link: "そのまま足す",
  allocated: "自分の AI社員へ：新規リード 60 件／月",
  href: "/my-progress",
};
const AI_CELL: FlowCell = {
  id: "ai-leads",
  col: 3,
  span: 1,
  owner: AI_SALES,
  goal: "新規リード／月",
  target: "60 件",
  actual: "41 件",
  pct: 68,
  tone: "warning",
  link: "足さない（成約率 2.6% の仮説でつなぐ）",
};
const SALES_CELL: FlowCell = {
  id: "co-sales",
  col: 0,
  span: 1,
  owner: CO,
  goal: "売上（7〜9月）",
  target: "1,200 万円",
  actual: "833 万円",
  pct: 69,
  tone: "warning",
  allocated: "受注 × 平均単価 120 万円 ＋ 既存の追加受注で積み上げる",
};
const DELIVERY_CELLS: readonly FlowCell[] = [
  {
    id: "co-delivery",
    col: 0,
    span: 2,
    owner: CO,
    goal: "納期遵守",
    target: "95%",
    actual: "97%",
    pct: 102,
    tone: "success",
    allocated: "受託開発に 95% のまま配った",
  },
  {
    id: "jd-delivery",
    col: 1,
    span: 2,
    owner: JD,
    goal: "納期遵守",
    target: "95%",
    actual: "97%",
    pct: 102,
    tone: "success",
    link: "そのまま（同じ単位）",
    allocated: "2 人の平均で積み上げる",
  },
  {
    id: "sato-delivery",
    col: 2,
    span: 1,
    owner: SATO,
    goal: "納期遵守",
    target: "100%",
    actual: "100%",
    pct: 100,
    tone: "success",
    link: "平均する",
  },
  {
    id: "suzuki-delivery",
    col: 2,
    span: 1,
    owner: SUZUKI,
    goal: "納期遵守",
    target: "95%",
    actual: "94%",
    pct: 99,
    tone: "warning",
    link: "平均する",
  },
  {
    id: "kr-invoice",
    col: 1,
    span: 1,
    owner: KR,
    goal: "請求の当日発行",
    target: "100%",
    actual: "100%",
    pct: 100,
    tone: "success",
    root: true,
    allocated: "会社の目標にはつないでいない · AI経理社員が受け持つ",
  },
];

const FLOW_CELLS: readonly FlowCell[] = [
  {
    id: "co-orders",
    col: 0,
    span: 2,
    owner: CO,
    goal: "受注（7〜9月）",
    target: "10 件",
    actual: "4 件",
    pct: 40,
    tone: "danger",
    allocated: "配った 10 ／ 10 件（未配分 0）",
  },
  {
    id: "eg-orders",
    col: 1,
    span: 2,
    owner: EG,
    goal: "受注",
    target: "10 件",
    actual: "4 件",
    pct: 40,
    tone: "danger",
    link: "そのまま足す",
    allocated: "配った 10 ／ 10 件（高本 7 ＋ 田中 3）",
    href: ALLOC,
  },
  ME_CELL,
  AI_CELL,
  {
    id: "tanaka-orders",
    col: 2,
    span: 1,
    owner: TANAKA,
    goal: "受注",
    target: "3 件",
    actual: "1 件",
    pct: 33,
    tone: "danger",
    link: "そのまま足す",
  },
  SALES_CELL,
  ...DELIVERY_CELLS,
];

/** 9月だけ（月のゴール）：受注 4 件＝高本 3 ＋ 田中 1・実績 1 件＝田中 */
const FLOW_CELLS_MONTH: readonly FlowCell[] = [
  {
    id: "co-orders",
    col: 0,
    span: 2,
    owner: CO,
    goal: "受注（9月）",
    target: "4 件",
    actual: "1 件",
    pct: 25,
    tone: "danger",
    allocated: "配った 4 ／ 4 件 · 7〜8月の未達 3 件が上乗せで要る",
  },
  {
    id: "eg-orders",
    col: 1,
    span: 2,
    owner: EG,
    goal: "受注（9月）",
    target: "4 件",
    actual: "1 件",
    pct: 25,
    tone: "danger",
    link: "そのまま足す",
    allocated: "配った 4 ／ 4 件（高本 3 ＋ 田中 1）",
    href: ALLOC,
  },
  { ...ME_CELL, goal: "受注（9月）", target: "3 件", actual: "0 件", pct: 0 },
  AI_CELL,
  {
    id: "tanaka-orders",
    col: 2,
    span: 1,
    owner: TANAKA,
    goal: "受注（9月）",
    target: "1 件",
    actual: "1 件",
    pct: 100,
    tone: "success",
    link: "そのまま足す",
  },
];

const FLOW: GoalsFlow = {
  title: "目標値の配り方と、実績の積み上がり方",
  sub: `${PERIOD} · 左の箱の目標値を右の箱に配り、右の箱の実績が左の箱に積み上がります`,
  board: {
    layers: ["会社", "グループ", "個人", "AI社員"],
    cells: FLOW_CELLS,
    note: "箱の頭の字は親とのつなぎ方です。単位が同じ親子は「そのまま足す」、単位が変わる親子は「変換して足す」か「足さない（仮説でつなぐ）」。未配分があれば点線の箱で出ます。",
    allocHref: ALLOC,
  },
  picks: ["受注", "売上", "納期遵守"],
  pick: "受注",
  trend: {
    title: "受注（件）",
    unit: "件",
    max: 10,
    target: 10,
    actual: [0, 0, 1, 1, 2, 2, 2, 3, 3, 3, 4],
    steps: 14,
    landing: 8,
    months: ["7月", "8月", "9月"],
  },
  bars: {
    title: "受注（件）",
    unit: "件",
    max: 4,
    bars: [
      { label: "7月", target: 3, actual: 2, text: "2 ／ 3 件", tone: "danger" },
      { label: "8月", target: 3, actual: 1, text: "1 ／ 3 件", tone: "danger" },
      { label: "9月（途中）", target: 4, actual: 1, text: "1 ／ 4 件" },
    ],
  },
  reading:
    "実績の線が目標のペース（破線）の下にあります。このままの着地は 8 件で、あと 2 件足りません。7月・8月の未達 3 件が 9月に上乗せされています。",
};

const FLOW_MONTH: GoalsFlow = {
  ...FLOW,
  title: "9月の目標値の配り方と、実績の積み上がり方",
  sub: "9月（9/10 時点）· 月のゴールだけを出しています",
  board: { ...FLOW.board, cells: FLOW_CELLS_MONTH },
};

// ---- 目標につながっていないもの・投資と成果 ----

const LOOSE_TASKS: GoalsMore["loose"]["tasks"] = [
  { key: "retry", title: "前回の提案先への再打診", why: "目標「4〜6月の新規開拓」が終わった", owner: "高本 聖斗" },
  { key: "cards", title: "名刺のデータ化（8月分）", why: "足したときに目標を決めなかった", owner: "AI事務社員" },
  { key: "draft", title: "提案書のたたき台", why: "足したときに目標を決めなかった", owner: "AI営業社員" },
];

const MORE: GoalsMore = {
  flow: FLOW,
  timeline: {
    label: "目標と施策のタイムライン",
    rows: GANTT_ROWS,
    range: GANTT_RANGE,
    today: GANTT_TODAY,
    nodes: HYPOTHESES.nodes,
    details: HYPOTHESES.details,
    selectedId: "co-orders",
    note: "目標（親）→ 仮説（子）→ 施策・タスク・検証（孫）を、今のチケットと同じガントでたどります。棒か行を押すと、中身が横に出ます。",
  },
  loose: {
    numbers: [],
    numbersNone:
      "ありません。親の目標値は子に配り切られています。単位が違う親子は「変換」か「仮説」でつながっています。",
    allocHref: ALLOC,
    tasks: LOOSE_TASKS,
    note: "3 件。目標につながるか、やめるまで、ここに赤で残します。",
  },
  spent: {
    title: "投資（コスト）と成果（リターン）：営業 › 受注 10 件 · 今期",
    stats: [
      {
        label: "投資（実コスト）",
        value: "384,000 円",
        note: "予算 600,000 円に対して 64% · 交通 128,000 ／ 宿泊 96,000 ／ 広告 110,000 ／ 外注 50,000",
        meter: { value: 64 },
      },
      { label: "時間", value: "62 時間", note: "高本 聖斗 41 ／ 田中 美咲 21 · 訪問 9 件・提案 6 件・面談 4 件" },
      {
        label: "成果",
        value: "4 件",
        note: "受注 · 1 件あたり 96,000 円 · 目標値 10 件なら予算内で届く計算",
        meter: { value: 40, tone: "warning" },
      },
    ],
    rows: [
      {
        key: "mail",
        measure: "紹介元への近況メール（AIサポート社員）",
        budget: "0",
        cost: "0",
        hours: "2 時間",
        out: "紹介 2 件",
        verdict: "効いている",
        tone: "success",
      },
      {
        key: "navi",
        measure: "発注ナビ 41 件アプローチ",
        budget: "120,000",
        cost: "110,000",
        hours: "18 時間",
        out: "受注 1 件",
        verdict: "検証中",
        tone: "warning",
      },
      {
        key: "visit",
        measure: "東京 訪問 2 回（交通・宿泊）",
        budget: "200,000",
        cost: "224,000",
        hours: "22 時間",
        out: "受注 1 件",
        verdict: "効いている",
        tone: "success",
      },
      {
        key: "outsource",
        measure: "提案書の外注",
        budget: "50,000",
        cost: "50,000",
        hours: "—",
        out: "提案 1 件",
        verdict: "検証中",
        tone: "warning",
      },
    ],
    note: "経費の台帳の記録とタスクにかかった時間を、目標・施策につないで集めています。つなぐ候補は高本AIが出します（「この出張はこの案件ですね」）。",
  },
};

const LANDING: GoalsAi = {
  name: AI_NAME,
  text: "このままの進みだと受注は 8 件で着地します（残り 3 週・提案中 2 件の確度から）。あなたの 7 件は残り 4 件。田中 美咲さんの 3 件は残り 2 件で、田中さんの手が空きそうなので、あなたの提案中の 1 件を田中さんに引き継いでもらう案があります。",
  acts: [{ label: "仮説を見る", href: "/hypotheses" }, { label: "田中さんに聞く" }],
};

/** 管理者（層がある会社） */
export const GOALS: GoalsViewProps = {
  tab: "tree",
  sub: SUB,
  primary: { label: "配分を見直す", href: ALLOC },
  secondary: [
    { label: "グループを足す", href: "/workspace/members/groups" },
    { label: "改訂する", href: EDIT },
  ],
  tree: FULL_TREE,
  more: MORE,
  ai: LANDING,
};

/** 配分と実績を 9月だけで見る */
export const GOALS_MONTH: GoalsViewProps = { ...GOALS, tab: "flow", more: { ...MORE, flow: FLOW_MONTH } };

// ---- 未配分がある（親 − 子 が残っている）：営業に 8 件しか配っていない・売上 240 万円がまだ ----

const over =
  (id: string, patch: Partial<TreeNode>): ((n: TreeNode) => TreeNode) =>
  (n) =>
    n.id === id ? { ...n, ...patch } : n;

const UNALLOCATED_NODES: readonly TreeNode[] = TREE.filter((n) =>
  ["co-orders", "eg-orders", "me-orders", "tanaka-orders", "co-sales"].includes(n.id),
)
  .map(over("co-orders", { unallocated: "2 件" }))
  .map(over("eg-orders", { title: "営業：受注 8 件", target: "8 件", pct: 50 }))
  .map(
    over("tanaka-orders", {
      title: "受注 1 件",
      target: "1 件",
      pct: 100,
      tone: "success",
      status: { label: "達成", tone: "success" },
    }),
  )
  .map(over("co-sales", { unallocated: "240 万円" }));

const UNALLOCATED_DETAILS: Readonly<Record<string, NodeDetail>> = {
  ...DETAILS,
  "co-orders": {
    ...DETAILS["co-orders"],
    facts: [
      { k: "残り", v: "6 件" },
      { k: "積み上げ方", v: "そのまま足す" },
      { k: "見せる相手", v: "経営層だけ" },
      { k: "未配分", v: "2 件（営業に 8 件しか配っていません）" },
      { k: "紐づくもの", v: "施策 2 · タスク 9 · AI社員 0" },
    ],
    acts: [
      { label: "配る", href: ALLOC, variant: "primary" },
      { label: "直す", href: EDIT },
      { label: "自分のAIに聞く", href: "/ai/talk", variant: "ghost" },
    ],
  },
};

const UNALLOCATED_CELLS: readonly FlowCell[] = [
  {
    id: "co-orders",
    col: 0,
    span: 3,
    owner: CO,
    goal: "受注（7〜9月）",
    target: "10 件",
    actual: "4 件",
    pct: 40,
    tone: "danger",
    allocated: "配った 8 ／ 10 件（未配分 2 件）",
  },
  {
    id: "eg-orders",
    col: 1,
    span: 2,
    owner: EG,
    goal: "受注",
    target: "8 件",
    actual: "4 件",
    pct: 50,
    tone: "danger",
    link: "そのまま足す",
    allocated: "配った 8 ／ 8 件（高本 7 ＋ 田中 1）",
    href: ALLOC,
  },
  { ...ME_CELL, allocated: "自分の AI社員へはまだ配っていない" },
  {
    id: "tanaka-orders",
    col: 2,
    span: 1,
    owner: TANAKA,
    goal: "受注",
    target: "1 件",
    actual: "1 件",
    pct: 100,
    tone: "success",
    link: "そのまま足す",
  },
  {
    id: "ghost-orders",
    col: 1,
    span: 1,
    owner: CO,
    goal: "受注",
    target: "2 件",
    actual: "",
    pct: 0,
    tone: "danger",
    ghost: true,
  },
  { ...SALES_CELL, allocated: "配った 960 ／ 1,200 万円（未配分 240 万円）" },
  {
    id: "ghost-sales",
    col: 1,
    span: 1,
    owner: CO,
    goal: "売上",
    target: "240 万円",
    actual: "",
    pct: 0,
    tone: "danger",
    ghost: true,
  },
];

export const GOALS_UNALLOCATED: GoalsViewProps = {
  tab: "tree",
  sub: SUB,
  primary: { label: "配分する", href: ALLOC },
  secondary: [],
  tree: {
    title: "会社から自分まで",
    sub: "未配分があります",
    layers: ["会社", "グループ", "個人"],
    groups: [],
    nodes: UNALLOCATED_NODES,
    details: UNALLOCATED_DETAILS,
    selectedId: "co-orders",
    closedIds: ["me-orders"],
  },
  more: {
    ...MORE,
    flow: {
      ...FLOW,
      board: { ...FLOW.board, layers: ["会社", "グループ", "個人"], cells: UNALLOCATED_CELLS },
    },
    loose: {
      ...MORE.loose,
      numbers: [
        { key: "orders", goal: "会社 › 受注（7〜9月）", target: "10 件", allocated: "8 件", rest: "2 件" },
        { key: "sales", goal: "会社 › 売上（7〜9月）", target: "1,200 万円", allocated: "960 万円", rest: "240 万円" },
      ],
    },
  },
  unallocatedAlert: "受注 2 件・売上 240 万円が誰にも配られていません。未配分は赤で出し、配り終わるまで消えません。",
  ai: {
    name: AI_NAME,
    text: "受注 2 件は田中 美咲さんに（今の 1 件 → 3 件）、売上 240 万円は既存客の追加受注として受託開発に配るのが自然です。配りますか？",
    acts: [{ label: "そうする" }, { label: "別の考え" }],
  },
};

/** 未配分がある時の「目標につながっていないもの」 */
export const GOALS_UNALLOCATED_LOOSE: GoalsViewProps = { ...GOALS_UNALLOCATED, tab: "loose" };
/** 未配分がある時の「配分と実績」（点線の箱） */
export const GOALS_UNALLOCATED_FLOW: GoalsViewProps = { ...GOALS_UNALLOCATED, tab: "flow" };

// ---- 一人社長（会社＝あなた・層は 1 段） ----

const SOLO_NODES: readonly TreeNode[] = TREE.filter((n) => ["co-orders", "co-sales", "ai-leads"].includes(n.id))
  .map(over("co-orders", { owner: TAKA, mine: true }))
  .map(over("co-sales", { owner: TAKA, mine: true }))
  .map(over("ai-leads", { parentId: "co-orders" }));

const soloFacts = (id: string): NodeDetail => ({
  ...DETAILS[id],
  facts: (DETAILS[id]?.facts ?? []).map((f) => (f.k === "見せる相手" ? { k: f.k, v: "あなただけ" } : f)),
});

export const GOALS_SOLO: GoalsViewProps = {
  tab: "tree",
  sub: SUB,
  primary: { label: "自分のAI社員に配る", href: ALLOC },
  secondary: [{ label: "改訂する", href: EDIT }],
  tree: {
    title: "会社＝あなた",
    sub: `${PERIOD} · 層は 1 段（グループが無い）`,
    layers: ["会社", "AI社員"],
    groups: [],
    nodes: SOLO_NODES,
    details: {
      ...DETAILS,
      "co-orders": soloFacts("co-orders"),
      "co-sales": soloFacts("co-sales"),
      "ai-leads": soloFacts("ai-leads"),
    },
    selectedId: "co-orders",
    closedIds: [],
    foot: "人を招いてグループを足せば、同じ木が伸びます。",
  },
};

// ---- 担当者（会社の目標は見えない・自分のグループと自分の分だけ） ----

const MEMBER_NODES: readonly TreeNode[] = TREE.filter((n) => ["jd-delivery", "sato-delivery"].includes(n.id))
  .map(over("jd-delivery", { parentId: null }))
  .map(over("sato-delivery", { mine: true }));

export const GOALS_MEMBER: GoalsViewProps = {
  tab: "tree",
  sub: SUB,
  primary: { label: "自主目標を足す", href: "/my-progress" },
  secondary: [],
  notice: "会社の目標は「見せない」設定なので出ません。グループに配られた目標と、自分の分だけが見えます。",
  tree: {
    title: "あなたの層",
    sub: "受託開発 › 佐藤 花子",
    layers: ["グループ", "個人"],
    groups: [],
    nodes: MEMBER_NODES,
    details: {
      ...DETAILS,
      "jd-delivery": {
        ...DETAILS["jd-delivery"],
        facts: [
          { k: "残り", v: "0%（届いています）" },
          { k: "積み上げ方", v: "平均する（グループの全員）" },
          { k: "見せる相手", v: "グループの全員" },
          { k: "未配分", v: "なし" },
          { k: "紐づくもの", v: "施策 1 · タスク 6 · AI社員 0" },
        ],
      },
      "sato-delivery": {
        progress: { label: "100% ／ 100%", value: 100, text: "100%", tone: "success" },
        facts: [
          { k: "残り", v: "0%" },
          { k: "見せる相手", v: "本人とグループの長" },
        ],
        memo: "ここはあなたの分です。進みは「自分の目標」で見られます。",
        acts: [{ label: "自分の目標へ", href: "/my-progress" }],
      },
    },
    selectedId: "jd-delivery",
    closedIds: [],
    foot: "自主目標は「自分の目標」で自由に足せます。",
  },
};
