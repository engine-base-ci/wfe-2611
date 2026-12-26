// 仮説と施策 /hypotheses の仮の値（K-2002）。顧客は ENGINE BASE・見ている人は 高本 聖斗。2026 年 9/10 時点。
//   木・数・id は共通の仮の値 goals/tree-sample.ts が正。ここでは 仮説を持つ枝だけを選び、木に無い仮説（効かなかった・分からない）と
//   検証の行（判定の日）を足し、仮説 1 件ずつの中身（見る数字・効き目・投資・手順）とタイムラインの行を書く。
import { colorOf } from "@/components/k";
import type { GanttRow } from "@/features/F7/gantt/views";
import type { NodeDetail, NodeOwner, TreeNode } from "@/features/V2/goals/tree";
import { AI_NAME, DETAILS, TREE, keepWithParents, withChildren } from "@/features/V2/goals/tree-sample";
import type { AiSuggest, HypAdopted, HypCount, HypGantt, Hypothesis, HypothesesViewProps } from "./views";

export { AI_NAME };

const TAKA: NodeOwner = { id: "taka", name: "高本 聖斗" };
const SATO: NodeOwner = { id: "sato", name: "佐藤 花子" };
const TALK = "/ai/talk";

// ---- 仮説 1 件ずつの中身（id は木の行の id） ----
const ROWS: readonly Hypothesis[] = [
  {
    id: "hyp-narrow",
    title: "発注ナビは数ではなく絞る",
    source: "高本AIの候補 · 成約 0 の原因分析",
    status: "candidate",
    measure: "AI営業社員の取り込み条件を「100 万円以上・Web／アプリ」にする",
    metric: "発注ナビ経由の成約率",
    now: "0%",
    target: "5%",
    effect: null,
    confidence: "—",
    budget: "0 円",
    cost: "0 円",
    budgetYen: 0,
    costYen: 0,
    due: "10/31",
    judged: false,
    who: "高本AI → あなた",
    goal: "営業 › 受注 10 件",
    stepsIn: "取り込み条件を「100 万円以上・Web／アプリ」にする",
    steps: [
      { title: "条件を変える", note: "AI営業社員の担当業務の変更 → 承認待ち · 今日" },
      { title: "20 件アプローチ", note: "AI営業社員が下書き・あなたが送る · 9月" },
      { title: "成約率を判定", note: "5% を超えるか。母数 20 未満なら延ばす · 10/31" },
    ],
  },
  {
    id: "hyp-mail",
    title: "納品先への近況メールを定期にする",
    source: "高本AIの候補 · 2 件で 1 件追加受注",
    status: "candidate",
    measure: "AIサポート社員に定期の下書きを配る。あなたが承認して送る",
    metric: "既存客の追加受注",
    now: "106 万円",
    target: "240 万円",
    effect: null,
    confidence: "—",
    budget: "2 万円",
    cost: "0 円",
    budgetYen: 20000,
    costYen: 0,
    due: "12/31",
    judged: false,
    who: "高本AI → あなた",
    goal: "会社 › 売上 1,200 万円",
    stepsIn: "納品 3 か月後の全件に近況メールの下書きを配る",
    steps: [
      { title: "納品 3 か月後の全件に下書き", note: "AIサポート社員 · 10月〜" },
      { title: "あなたが承認して送る", note: "1 通 1 承認 · 毎週" },
      { title: "追加受注を判定", note: "240 万円に届くか · 12/31" },
    ],
  },
  {
    id: "hyp-proposal",
    title: "提案書の構成を変える（結論を先に）",
    source: "あなたが試している",
    status: "running",
    measure: "新しいテンプレートで提案 3 件",
    metric: "提案の成約率",
    now: "33%",
    target: "40%",
    effect: 12,
    confidence: "低（母数 3）",
    budget: "5 万円",
    cost: "5 万円",
    budgetYen: 50000,
    costYen: 50000,
    due: "9/30",
    judged: false,
    who: "あなた",
    goal: "営業 › 受注 10 件",
    stepsIn: "新しいテンプレートで提案 3 件",
    steps: [
      { title: "新しいテンプレートで 3 件提案", note: "8/1〜 · 済" },
      { title: "成約率を判定", note: "母数が足りなければ延ばす · 9/30" },
    ],
  },
  {
    id: "hyp-repeat",
    title: "既存客のリピートは近況メールで増える",
    source: "4〜6月のふりかえり",
    status: "worked",
    measure: "紹介元への近況メール（AIサポート社員）",
    metric: "紹介からの受注",
    now: "1 件",
    target: "2 件",
    effect: 64,
    confidence: "高（3 か月）",
    budget: "0 円",
    cost: "0 円",
    budgetYen: 0,
    costYen: 0,
    due: "6/30",
    judged: true,
    who: "あなた",
    goal: "会社 › 売上 1,200 万円",
    steps: [
      { title: "近況メール 12 通", note: "AIサポート社員 · あなたが承認 · 4〜6月" },
      { title: "紹介 2 件 → 受注 1 件", note: "106 万円 · 6月" },
      { title: "効いた → 定期にする", note: "次の仮説「納品先への近況メールを定期にする」へ · 9月" },
    ],
  },
  {
    id: "hyp-volume",
    title: "アプローチ数を増やせば成約が増える（発注ナビ）",
    source: "あなたが試した",
    status: "failed",
    measure: "発注ナビ 41 件アプローチ",
    metric: "成約",
    now: "0 件",
    target: "2 件",
    effect: -70,
    confidence: "高（母数 41）",
    budget: "12 万円",
    cost: "11 万円",
    budgetYen: 120000,
    costYen: 110000,
    due: "8/31",
    judged: true,
    who: "あなた",
    goal: "営業 › 受注 10 件",
    stepsIn: "発注ナビ 41 件アプローチ",
    steps: [
      { title: "41 件アプローチ", note: "AI営業社員が下書き · 8月" },
      { title: "成約 0", note: "成約率の仮説 2.6% が発注ナビには当てはまらない · 8/31" },
      { title: "効かなかった → 絞る", note: "同じことを試さないために残す · 9月" },
    ],
  },
  {
    id: "hyp-friday",
    title: "土曜の作業をやめても納期は守れる",
    source: "佐藤 花子の候補",
    status: "unknown",
    measure: "金曜の午後を作業に固定する",
    metric: "納期遵守",
    now: "97%",
    target: "95%",
    effect: 8,
    confidence: "分からない（1 か月）",
    budget: "0 円",
    cost: "0 円",
    budgetYen: 0,
    costYen: 0,
    due: "10/31",
    judged: false,
    who: "佐藤 花子",
    goal: "受託開発 › 納期遵守 95%",
    stepsIn: "金曜の午後を作業に固定する",
    steps: [
      { title: "金曜の午後の打ち合わせをやめる", note: "覚えていること「金曜の午後は入れない」 · 9月" },
      { title: "納期遵守を判定", note: "95% を下回らないか · 10/31" },
    ],
  },
];

const COUNTS: readonly HypCount[] = [
  { status: "candidate", count: 2 },
  { status: "running", count: 1 },
  { status: "worked", count: 1 },
  { status: "failed", count: 1 },
  { status: "unknown", count: 1 },
];

const SUGGEST: AiSuggest = {
  name: AI_NAME,
  text: "候補 2 つのうち「発注ナビは絞る」は今日から動かせます（AI営業社員の条件を変えるだけ・費用 0）。「近況メール」は 10 月からで、AIサポート社員の下書きをあなたが週 1 で承認する手間が増えます。",
  acts: ["両方採る", "絞るだけ採る"],
};

// ---- 木：共通の木に、木に無い仮説・施策と、検証の行（判定の日）を足す ----
const check = (key: string, title: string, owner: NodeOwner, due: string): TreeNode => ({
  id: `check-${key}`,
  parentId: `hyp-${key}`,
  kind: "task",
  layer: "検証",
  title,
  owner,
  ...(owner.id === TAKA.id ? { mine: true } : {}),
  due,
});

const ADDED: readonly TreeNode[] = [
  {
    id: "hyp-volume",
    parentId: "need-navi",
    kind: "hypothesis",
    layer: "仮説",
    title: "アプローチ数を増やせば成約が増える（発注ナビ）",
    owner: TAKA,
    mine: true,
    status: { label: "効かなかった", tone: "danger" },
    due: "判定済 8/31",
    count: "0 件 → 2 件",
  },
  {
    id: "ms-volume",
    parentId: "hyp-volume",
    kind: "measure",
    layer: "施策",
    title: "発注ナビ 41 件アプローチ",
    owner: TAKA,
    mine: true,
    count: "予算 12 万円",
  },
  {
    id: "hyp-friday",
    parentId: "jd-delivery",
    kind: "hypothesis",
    layer: "仮説",
    title: "土曜の作業をやめても納期は守れる",
    owner: SATO,
    status: { label: "分からない", tone: "warning" },
    due: "判定 10/31",
    count: "97% → 95%",
  },
  {
    id: "ms-friday",
    parentId: "hyp-friday",
    kind: "measure",
    layer: "施策",
    title: "金曜の午後を作業に固定する",
    owner: SATO,
    count: "予算 0 円",
  },
  check("narrow", "発注ナビ経由の成約率 5% を判定する", TAKA, "10/31"),
  check("volume", "成約 2 件に届いたかを判定する", TAKA, "判定済 8/31"),
  check("proposal", "提案の成約率を判定する", TAKA, "9/30"),
  check("mail", "既存客の追加受注 240 万円を判定する", TAKA, "12/31"),
  check("friday", "納期遵守 95% を下回らないかを判定する", SATO, "10/31"),
];

/** 課題の行の「仮説 N」は、足した仮説の分を数え直す */
const ALL: readonly TreeNode[] = [
  ...TREE.map((n): TreeNode => (n.id === "need-navi" ? { ...n, count: "仮説 2" } : n)),
  ...ADDED,
];
const HYP_IDS = ROWS.map((h) => h.id);
/** 仮説を持つ枝だけ：仮説とその下（施策・タスク・検証）と、その上（課題・目標） */
/** 候補（まだ採っていない）の仮説の下は「案」：採ると何が作られるかを先に見せる（採るまで動かない） */
const DRAFT = { label: "案（採ると作られます）", tone: "neutral" } as const;
const CANDIDATE_IDS = ROWS.filter((r) => r.status === "candidate").map((r) => r.id);
const DRAFT_IDS = new Set(
  withChildren(ALL, CANDIDATE_IDS)
    .map((n) => n.id)
    .filter((id) => !CANDIDATE_IDS.includes(id)),
);
const NODES: readonly TreeNode[] = keepWithParents(
  ALL,
  withChildren(ALL, HYP_IDS).map((n) => n.id),
).map((n): TreeNode => (DRAFT_IDS.has(n.id) ? { ...n, status: DRAFT } : n));

// ---- 右の面の中身：共通の値に、この画面の分を重ねる ----
/** 仮説の行は、値の並びを右の面の「仮説の中身」が出すので、共通の値の並び（同じ物）を外す */
const withoutFacts = (d: NodeDetail | undefined): NodeDetail =>
  Object.fromEntries(Object.entries(d ?? {}).filter(([k]) => k !== "facts")) as NodeDetail;
const moreFacts = (id: string, facts: NonNullable<NodeDetail["facts"]>): NonNullable<NodeDetail["facts"]> => [
  ...(DETAILS[id]?.facts ?? []),
  ...facts,
];
const NEED_ACTS: NonNullable<NodeDetail["acts"]> = [
  { label: "仮説を足す" },
  { label: `${AI_NAME}に候補を出してもらう`, href: TALK, variant: "ghost" },
];
const FIX_ACTS: NonNullable<NodeDetail["acts"]> = [{ label: "施策を直す" }, { label: "やめる", variant: "ghost" }];
const JUDGE_ACTS: NonNullable<NodeDetail["acts"]> = [{ label: "判定を記録" }];

const MY_DETAILS: Readonly<Record<string, NodeDetail>> = {
  ...DETAILS,
  "need-navi": {
    ...DETAILS["need-navi"],
    facts: [
      { k: "いま", v: "成約率 0%（41 件 → 0 件）" },
      { k: "つながる目標", v: "9月のゴール：受注 4 件" },
      { k: "仮説", v: "2 件（候補 1 · 効かなかった 1）" },
    ],
    acts: NEED_ACTS,
  },
  "need-proposal": { ...DETAILS["need-proposal"], acts: NEED_ACTS },
  "need-repeat": { ...DETAILS["need-repeat"], acts: NEED_ACTS },
  "hyp-narrow": withoutFacts(DETAILS["hyp-narrow"]),
  "hyp-proposal": withoutFacts(DETAILS["hyp-proposal"]),
  "hyp-mail": withoutFacts(DETAILS["hyp-mail"]),
  "hyp-repeat": withoutFacts(DETAILS["hyp-repeat"]),
  "hyp-volume": {
    why: "数を増やせば成約も増える、というあなたの仮説でした。41 件アプローチして成約は 0 件。同じことをまた試さないために残しています。",
    memo: "学び：絞る方向へ（次の仮説「発注ナビは数ではなく絞る」）。",
    acts: FIX_ACTS,
  },
  "hyp-friday": {
    why: "佐藤さんの候補です。金曜の午後を作業に固定すれば、土曜に作業しなくても納期は守れるのでは、という仮説です。",
    acts: FIX_ACTS,
  },
  "ms-narrow": {
    ...DETAILS["ms-narrow"],
    facts: moreFacts("ms-narrow", [{ k: "投資（コスト）", v: "AI営業社員 12 時間（見込み）" }]),
  },
  "ms-proposal": {
    ...DETAILS["ms-proposal"],
    why: "提案が長くて読まれていない、という仮説を新しいテンプレートで試します。",
    progress: { label: "新しいテンプレートで提案 · 3 件", value: 60, text: "60%" },
    facts: [
      { k: "担当", v: "あなた ＋ 高本AI（下書き）" },
      { k: "予算／実コスト", v: "5 万円 ／ 5 万円" },
      { k: "期間", v: "8/1 〜 9/30" },
      { k: "投資（コスト）", v: "6 時間 · 3 件の提案に使った" },
    ],
  },
  "ms-mail": {
    ...DETAILS["ms-mail"],
    why: "既存のお客さまからの追加受注が取れていない、という仮説を定期の近況メールで試します。",
    progress: { label: "実コスト 0 円 ／ 予算 2 万円", value: 0, text: "まだ始めていない" },
    acts: [{ label: "施策を直す" }],
  },
  "ms-volume": {
    why: "8月に発注ナビで 41 件アプローチしました。効かなかった施策も行として残します（同じ仮説を二度試さない）。",
    facts: [
      { k: "担当", v: "あなた（AI営業社員が下書き）" },
      { k: "予算／実コスト", v: "12 万円 ／ 11 万円" },
      { k: "期間", v: "8/1 〜 8/31" },
      { k: "実績", v: "41 件 → 成約 0" },
      { k: "投資（コスト）", v: "AI営業社員 30 時間 · 実コスト 11 万円" },
      { k: "成果（リターン）", v: "成約 0 件" },
    ],
    todosTitle: "手順",
    todos: [
      { id: "s1", title: "41 件アプローチ", done: true, note: "AI営業社員が下書き · 8月" },
      { id: "s2", title: "成約 0", done: true, note: "成約率の仮説 2.6% が発注ナビには当てはまらない · 8/31" },
      { id: "s3", title: "効かなかった → 絞る", done: true, note: "同じことを試さないために残す · 9月" },
    ],
  },
  "ms-friday": {
    facts: [
      { k: "担当", v: "佐藤 花子" },
      { k: "予算／実コスト", v: "0 円 ／ 0 円" },
      { k: "期間", v: "9/1 〜 10/31" },
    ],
    todosTitle: "手順",
    todos: [
      {
        id: "s1",
        title: "金曜の午後の打ち合わせをやめる",
        done: true,
        note: "覚えていること「金曜の午後は入れない」 · 9月",
      },
      { id: "s2", title: "納期遵守を判定", done: false, note: "95% を下回らないか · 10/31" },
    ],
    locked: "佐藤さんの施策です。見るだけです（直すのは本人です）。",
  },
  "check-narrow": {
    why: "絞った条件でのアプローチが 20 件たまったら、成約率が 5% を超えるかを見ます。",
    facts: [
      { k: "今", v: "0 ／ 20 件（絞ってからの分）" },
      { k: "判定", v: "10/31。母数 20 未満なら延ばす" },
      { k: "効かなかったら", v: "条件を戻し「提案の質」へ" },
    ],
    acts: JUDGE_ACTS,
  },
  "check-volume": {
    facts: [
      { k: "結果", v: "成約 0 件（目標 2 件）· 8/31 判定済" },
      { k: "学び", v: "絞る方向へ（次の施策）" },
      { k: "残す理由", v: "同じ仮説を二度試さない" },
    ],
  },
  "check-proposal": {
    facts: [
      { k: "今", v: "1 ／ 3" },
      { k: "判定", v: "9/30。母数 3 件（足りなければ 10/15 まで延ばす）" },
      { k: "比べる相手", v: "7 月までの成約率 12%" },
      { k: "効いたら", v: "このテンプレートを会社のひな形にする" },
    ],
    acts: JUDGE_ACTS,
  },
  "check-mail": {
    facts: [
      { k: "今", v: "106 万円" },
      { k: "判定", v: "12/31。240 万円に届くか" },
      { k: "母数", v: "納品先 14 社" },
      { k: "効いたら", v: "近況メールを担当業務にする" },
    ],
    acts: JUDGE_ACTS,
  },
  "check-friday": {
    facts: [
      { k: "今", v: "97%" },
      { k: "判定", v: "10/31。95% を下回らないか" },
    ],
    locked: "佐藤さんの検証です。見るだけです。",
  },
};

// ---- タイムライン：今のチケットのガントに渡す行（id は木の行の id）。目標（親）→ 仮説（子）→ 施策・タスク・検証（孫） ----
const day = (m: number, d: number): Date => new Date(2026, m - 1, d);
const LATE = { name: "遅れ", color_key: "red" };
const WATCH = { name: "注意", color_key: "amber" };
const ON_TRACK = { name: "順調", color_key: "green" };
const CANDIDATE = { name: "候補", color_key: "gray" };
const RUNNING = { name: "試している", color_key: "indigo" };
const FAILED = { name: "効かなかった", color_key: "coral" };
const UNKNOWN = { name: "分からない", color_key: "orange" };
const TODO = { name: "これから", color_key: "teal-light" };
const CHECK = { name: "検証", color_key: "violet" };
type Stage = typeof LATE;

const bar = (
  id: string,
  title: string,
  stage: Stage,
  owner: NodeOwner,
  start: Date,
  end: Date,
  o: Partial<GanttRow> = {},
): GanttRow => ({
  id,
  title,
  owner: owner.name,
  ownerId: owner.id,
  stage: stage.name,
  color: colorOf(stage),
  kind: "task",
  start,
  end,
  ...o,
});
const flag = (key: string, title: string, owner: NodeOwner, on: Date): GanttRow => ({
  id: `check-${key}`,
  title,
  owner: owner.name,
  ownerId: owner.id,
  stage: CHECK.name,
  color: colorOf(CHECK),
  kind: "milestone",
  parentId: `hyp-${key}`,
  start: on,
});
const CO: NodeOwner = { id: "co", name: "ENGINE BASE" };
const AI_SALES: NodeOwner = { id: "ai-sales", name: "AI営業社員" };
const AI_SUPPORT: NodeOwner = { id: "ai-support", name: "AIサポート社員" };
const PARENT = { kind: "parent" } as const;

export const GANTT_ROWS: readonly GanttRow[] = [
  bar("co-orders", "受注 10 件（7〜9月）", LATE, CO, day(7, 1), day(9, 30), PARENT),
  bar("hyp-volume", "（効かなかった）アプローチ数を増やせば成約が増える", FAILED, TAKA, day(8, 1), day(8, 31), {
    ...PARENT,
    parentId: "co-orders",
  }),
  bar("ms-volume", "発注ナビ 41 件アプローチ · 予算 12 万円", FAILED, TAKA, day(8, 1), day(8, 31), {
    parentId: "hyp-volume",
  }),
  flag("volume", "検証 · 成約 2 件（8/31 判定済）", TAKA, day(8, 31)),
  bar("hyp-proposal", "提案書の構成を変える（結論を先に）", RUNNING, TAKA, day(8, 1), day(9, 30), {
    ...PARENT,
    parentId: "co-orders",
  }),
  bar("ms-proposal", "新しいテンプレートで提案 3 件 · 予算 5 万円", RUNNING, TAKA, day(8, 1), day(9, 30), {
    parentId: "hyp-proposal",
  }),
  bar("task-seiko", "セイコー様へ提案の一次返信を取りに行く", TODO, TAKA, day(9, 10), day(9, 10), {
    parentId: "hyp-proposal",
  }),
  bar("task-keigi", "京蟻 契約書案を送る", TODO, TAKA, day(9, 11), day(9, 11), { parentId: "hyp-proposal" }),
  flag("proposal", "検証 · 提案の成約率（9/30 判定）", TAKA, day(9, 30)),
  bar("hyp-narrow", "発注ナビは数ではなく絞る", CANDIDATE, TAKA, day(9, 10), day(10, 31), {
    ...PARENT,
    parentId: "co-orders",
  }),
  bar(
    "ms-narrow",
    "取り込み条件を 100 万円以上・Web／アプリ に · 予算 0 円",
    CANDIDATE,
    AI_SALES,
    day(9, 10),
    day(10, 31),
    {
      parentId: "hyp-narrow",
    },
  ),
  bar("task-approach", "絞った条件で 20 件アプローチする", TODO, AI_SALES, day(9, 10), day(9, 30), {
    parentId: "hyp-narrow",
  }),
  flag("narrow", "検証 · 発注ナビ経由の成約率 5%（10/31 判定）", TAKA, day(10, 31)),
  bar("co-sales", "売上 1,200 万円（7〜9月）", WATCH, CO, day(7, 1), day(9, 30), PARENT),
  bar("hyp-mail", "納品先への近況メールを定期にする", CANDIDATE, TAKA, day(10, 1), day(12, 31), {
    ...PARENT,
    parentId: "co-sales",
  }),
  bar(
    "ms-mail",
    "AIサポート社員が下書き → あなたが承認 · 予算 2 万円",
    CANDIDATE,
    AI_SUPPORT,
    day(10, 1),
    day(12, 31),
    {
      parentId: "hyp-mail",
    },
  ),
  flag("mail", "検証 · 既存客の追加受注 240 万円（12/31 判定）", TAKA, day(12, 31)),
  bar("co-delivery", "納期遵守 95%", ON_TRACK, CO, day(7, 1), day(9, 30), PARENT),
  bar("hyp-friday", "土曜の作業をやめても納期は守れる", UNKNOWN, SATO, day(9, 1), day(10, 31), {
    ...PARENT,
    parentId: "co-delivery",
  }),
  bar("ms-friday", "金曜の午後を作業に固定する · 予算 0 円", UNKNOWN, SATO, day(9, 1), day(10, 31), {
    parentId: "hyp-friday",
  }),
  flag("friday", "検証 · 納期遵守 95%（10/31 判定）", SATO, day(10, 31)),
];
export const GANTT_RANGE = { start: day(7, 1), end: day(12, 31) };
export const GANTT_TODAY = day(9, 10);

const GANTT: HypGantt = {
  rows: GANTT_ROWS,
  range: GANTT_RANGE,
  today: GANTT_TODAY,
  selectedId: "hyp-proposal",
  note: "始めた日・期間・検証の時期（旗）。棒か行を押すと、選んだ行の中身が横に出ます。効かなかった施策も行として残します（同じ仮説を二度試さない）。",
};

export const HYPOTHESES: HypothesesViewProps = {
  tab: "tree",
  aiName: AI_NAME,
  counts: COUNTS,
  rows: ROWS,
  nodes: NODES,
  details: MY_DETAILS,
  selectedId: "hyp-narrow",
  suggest: SUGGEST,
  gantt: GANTT,
};

// ---- 採ったあと：仮説「発注ナビは数ではなく絞る」の下に、施策とタスクが足された（同じ課題の枝を出す） ----
const NEW = { label: "新しい", tone: "progress" } as const;
const ADOPTED_FRESH: readonly string[] = ["ms-narrow", "task-approach", "check-narrow"];
const ADOPTED_NODES: readonly TreeNode[] = keepWithParents(
  NODES,
  withChildren(NODES, ["need-navi"]).map((n) => n.id),
).map((n): TreeNode => {
  if (n.id === "hyp-narrow") return { ...n, status: { label: "試している", tone: "progress" } };
  return ADOPTED_FRESH.includes(n.id) ? { ...n, status: NEW } : n;
});

const ADOPTED: HypAdopted = {
  title: "「発注ナビは数ではなく絞る」を採りました",
  items: [
    {
      key: "duty",
      what: "AI営業社員の取り込み条件を「100 万円以上・Web／アプリ」に変える",
      who: "AI営業社員（担当業務の変更 → 承認待ち）",
      when: "今日",
    },
    { key: "goal", what: "月のアプローチ目標を 38 → 20 に改訂（提案）", who: "あなた（目標の改訂）", when: "今週" },
    { key: "task", what: "10月末に成約率を判定するタスク", who: "あなた", when: "10/31" },
  ],
  ai: {
    name: AI_NAME,
    text: "目標「月のアプローチ 38 件」はこの仮説と矛盾するので、改訂の提案を出しました。あなたが承認すれば変わります。",
    acts: [],
  },
  goalEditHref: "/goals/eg-orders/edit",
  nodes: ADOPTED_NODES,
  selectedId: "hyp-narrow",
};

export const HYPOTHESES_ADOPTED: HypothesesViewProps = {
  ...HYPOTHESES,
  rows: ROWS.map((h): Hypothesis =>
    h.id === "hyp-narrow" ? { ...h, status: "running", source: "高本AIの候補を採った · 9/10", who: "あなた" } : h,
  ),
  details: { ...MY_DETAILS, "hyp-narrow": { ...withoutFacts(DETAILS["hyp-narrow"]), acts: FIX_ACTS } },
  adopted: ADOPTED,
};

export const REPAIR_HREF = "/automations/sales-intake/repair";
