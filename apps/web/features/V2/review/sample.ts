// ふりかえり /review の仮の値（K-2002）。顧客は ENGINE BASE・見ている人は 高本 聖斗（管理者）。今期 2026 年 7〜9月・9/10 時点。
//   木の行・id・人は共通の仮の値（features/V2/goals/tree-sample.ts の TREE）から取り、札と数だけをその期間の結果に替える。
//   数のつじつま：8月＝会社 1/3 件・高本 1/2 件・田中 0/1 件・売上 341 万円／400 万円・追加受注 106 万円・新規リード 52/60 件。
//     4〜6月＝売上 984 万円／1,000 万円（98%）・成約 9 件／8 件（113%）。
//     繰り越し＝受注は 7月の未達 1 ＋ 8月の未達 2 を 9月の 4 件に上乗せして 7 件（9/10 時点の実績 1 件）。新規リードは 8月の未達 8 を上乗せして 68 件（実績 41 件）。
import type { NodeAct, NodeDetail, NodeOwner, TreeNode } from "@/features/V2/goals/tree";
import { AI_NAME, DETAILS, TREE, keepWithParents } from "@/features/V2/goals/tree-sample";
import type {
  CarryRow,
  DiffTone,
  Factor,
  PeriodReview,
  ReviewViewProps,
  RowReview,
  ShareSettings,
  Tally,
} from "./views";

export { AI_NAME };

const BY_ID = new Map(TREE.map((n) => [n.id, n] as const));

function base(id: string): TreeNode {
  const n = BY_ID.get(id);
  if (!n) throw new Error(`共通の木に無い行です：${id}`);
  return n;
}
function ownerOf(id: string): NodeOwner {
  return base(id).owner;
}

type Over = Partial<Omit<TreeNode, "id" | "parentId">>;

/** 共通の木の行（id・段・題名・持ち主）を、その期間の親・札・数で出す */
function at(id: string, parentId: string | null, over: Over): TreeNode {
  const b = base(id);
  return {
    id: b.id,
    parentId,
    kind: b.kind,
    layer: b.layer,
    title: b.title,
    owner: b.owner,
    ...(b.mine ? { mine: true } : {}),
    ...over,
  };
}

/** 1 行の結果（目標値・実績・差・達成率）。札・数・右の面の「数の差」が同じ値を使う */
interface Res {
  target: string;
  actual: string;
  diff: string;
  pct: number;
}
const toneOf = (r: Res): DiffTone => (r.pct >= 100 ? "success" : "danger");
function shown(r: Res): Over {
  const tone = toneOf(r);
  return {
    status: { label: `${tone === "success" ? "達成" : "未達"} ${r.diff}`, tone },
    target: r.target,
    actual: r.actual,
    pct: r.pct,
    tone,
  };
}

const SEE_HYPOTHESES: readonly NodeAct[] = [{ label: "仮説を見る", href: "/hypotheses" }];

/** 行ごとの中身（結果・読み・要因）から、右の面の中身を組む */
interface Spec {
  id: string;
  /** 進みの棒の名前の頭（「8月」） */
  when: string;
  res?: Res;
  reading?: string;
  /** 読みの題（無ければ結果から決める） */
  readingTitle?: string;
  factors?: readonly Factor[];
  acts?: readonly NodeAct[];
}
function detailOf(s: Spec): NodeDetail {
  return {
    ...(s.res
      ? {
          progress: {
            label: `${s.when}：${s.res.actual} ／ ${s.res.target}`,
            value: s.res.pct,
            text: `${s.res.pct}%`,
            tone: toneOf(s.res),
          },
        }
      : {}),
    acts: s.acts ?? SEE_HYPOTHESES,
  };
}
function readingTitleOf(s: Spec): string {
  if (s.readingTitle) return s.readingTitle;
  if (!s.res) return `${AI_NAME}の読み`;
  return toneOf(s.res) === "success" ? `なぜ届いたか（${AI_NAME}の読み）` : `なぜ届かなかったか（${AI_NAME}の読み）`;
}
function rowOf(s: Spec): RowReview {
  return {
    ...(s.res ? { diff: { target: s.res.target, actual: s.res.actual, diff: s.res.diff, tone: toneOf(s.res) } } : {}),
    ...(s.reading ? { reading: { title: readingTitleOf(s), text: s.reading } } : {}),
    ...(s.factors ? { factors: s.factors } : {}),
  };
}
const detailsOf = (specs: readonly Spec[]) =>
  Object.fromEntries(specs.map((s): [string, NodeDetail] => [s.id, detailOf(s)]));
const rowsOf = (specs: readonly Spec[]) => Object.fromEntries(specs.map((s): [string, RowReview] => [s.id, rowOf(s)]));

/** 達成・未達の数（目標の行だけを数える） */
function tallyOf(nodes: readonly TreeNode[]): Tally[] {
  const goals = nodes.filter((n) => n.kind === "goal" && n.pct !== undefined);
  return [
    { key: "met", label: "達成", value: goals.filter((n) => n.tone === "success").length, tone: "success" },
    { key: "missed", label: "未達", value: goals.filter((n) => n.tone === "danger").length, tone: "danger" },
  ];
}

// ---- 月次（8月） ----
const AUG = "8月";
const R_SALES: Res = { target: "400 万円", actual: "341 万円", diff: "−59 万円", pct: 85 };
const R_REPEAT: Res = { target: "80 万円", actual: "106 万円", diff: "+26 万円", pct: 133 };
const R_CO_ORDERS: Res = { target: "3 件", actual: "1 件", diff: "−2 件", pct: 33 };
const R_APPROACH: Res = { target: "38 件", actual: "41 件", diff: "+3 件", pct: 108 };
const R_ME: Res = { target: "2 件", actual: "1 件", diff: "−1 件", pct: 50 };
const R_TANAKA: Res = { target: "1 件", actual: "0 件", diff: "−1 件", pct: 0 };
const R_LEADS: Res = { target: "60 件", actual: "52 件", diff: "−8 件", pct: 87 };
const R_DELIVERY: Res = { target: "95%", actual: "100%", diff: "+5%", pct: 105 };
const R_INVOICE: Res = { target: "100%", actual: "100%", diff: "±0", pct: 100 };

const F_VOLUME: Factor = {
  key: "volume",
  verdict: "効かなかった",
  tone: "danger",
  title: "発注ナビのアプローチ数を増やす",
  note: "41 件 → 成約 0。成約率の仮説 2.6% が発注ナビには当てはまらない",
};
const F_MAIL: Factor = {
  key: "mail",
  verdict: "効いた",
  tone: "success",
  title: "納品先への近況メール",
  note: "2 件送って 1 件が追加受注（106 万円）",
};
const F_PROPOSAL: Factor = {
  key: "proposal",
  verdict: "分からない",
  tone: "warning",
  title: "提案書の構成を変えた",
  note: "8月から。判断には母数が足りない",
};

const MONTHLY_NODES: readonly TreeNode[] = [
  at("co-orders", null, { title: "成約（月）3 件", due: AUG, ...shown(R_CO_ORDERS) }),
  {
    id: "rev-approach",
    parentId: "co-orders",
    kind: "goal",
    layer: "指標",
    title: "アプローチ（月）38 件",
    owner: ownerOf("ai-leads"),
    mine: true,
    ...shown(R_APPROACH),
  },
  {
    id: "rev-hyp-volume",
    parentId: "rev-approach",
    kind: "hypothesis",
    layer: "仮説",
    title: F_VOLUME.title,
    owner: ownerOf("me-orders"),
    mine: true,
    status: { label: F_VOLUME.verdict, tone: F_VOLUME.tone },
    count: "41 件 → 成約 0",
  },
  at("eg-orders", "co-orders", { title: "営業：受注 3 件", ...shown(R_CO_ORDERS) }),
  at("me-orders", "eg-orders", { title: "受注 2 件", ...shown(R_ME) }),
  at("hyp-proposal", "me-orders", {
    status: { label: F_PROPOSAL.verdict, tone: F_PROPOSAL.tone },
    count: "8月から · 母数 3",
  }),
  at("ai-leads", "me-orders", shown(R_LEADS)),
  at("tanaka-orders", "eg-orders", { title: "受注 1 件", ...shown(R_TANAKA) }),
  at("co-sales", null, { title: "売上（月）400 万円", due: AUG, ...shown(R_SALES) }),
  {
    id: "rev-repeat",
    parentId: "co-sales",
    kind: "goal",
    layer: "指標",
    title: "既存客の追加受注 80 万円",
    owner: ownerOf("me-orders"),
    mine: true,
    ...shown(R_REPEAT),
  },
  {
    id: "rev-hyp-mail",
    parentId: "rev-repeat",
    kind: "hypothesis",
    layer: "仮説",
    title: F_MAIL.title,
    owner: ownerOf("me-orders"),
    mine: true,
    status: { label: F_MAIL.verdict, tone: F_MAIL.tone },
    count: "2 件 → 追加受注 1 件",
  },
  at("co-delivery", null, { due: AUG, ...shown(R_DELIVERY) }),
  at("jd-delivery", "co-delivery", shown(R_DELIVERY)),
  at("kr-invoice", null, { due: AUG, ...shown(R_INVOICE) }),
];

const MONTHLY_READING =
  "アプローチは目標を超えたのに成約が 1 件。数ではなく質の問題です。8月の提案 6 件のうち 4 件は発注ナビ経由で、成約率は 0%。紹介経由 2 件は 1 件成約。「アプローチ数を増やせば成約が増える」という仮説は、発注ナビでは効いていません。";

const MONTHLY_SPECS: readonly Spec[] = [
  { id: "co-orders", when: AUG, res: R_CO_ORDERS, reading: MONTHLY_READING, factors: [F_VOLUME, F_MAIL, F_PROPOSAL] },
  {
    id: "rev-approach",
    when: AUG,
    res: R_APPROACH,
    reading: "アプローチは 41 件で目標を超えました。ただし発注ナビ経由は成約につながっていません。",
    factors: [F_VOLUME],
  },
  { id: "rev-hyp-volume", when: AUG, reading: F_VOLUME.note, factors: [F_VOLUME] },
  {
    id: "eg-orders",
    when: AUG,
    res: R_CO_ORDERS,
    reading: "営業の 8月は 1 件（高本 1・田中 0）。発注ナビ経由の提案 4 件が成約 0 でした。",
  },
  {
    id: "me-orders",
    when: AUG,
    res: R_ME,
    reading: "あなたの 8月は 1 件（目標 2 件）。未達の 1 件は 9月に上乗せしています。",
    factors: [F_PROPOSAL],
  },
  { id: "hyp-proposal", when: AUG, reading: F_PROPOSAL.note, factors: [F_PROPOSAL] },
  {
    id: "ai-leads",
    when: AUG,
    res: R_LEADS,
    reading: "8月の新規リードは 52 件（目標 60 件）。未達の 8 件は 9月に上乗せしています。",
  },
  { id: "tanaka-orders", when: AUG, res: R_TANAKA, reading: "田中さんの 8月は 0 件（目標 1 件）でした。" },
  {
    id: "co-sales",
    when: AUG,
    res: R_SALES,
    reading:
      "成約が 1 件にとどまり、売上は 59 万円足りませんでした。既存客の追加受注（106 万円）は目標を超えています。",
    factors: [F_MAIL],
  },
  {
    id: "rev-repeat",
    when: AUG,
    res: R_REPEAT,
    reading: "納品先 2 件に近況メールを送り、1 件が追加受注（106 万円）になりました。",
    factors: [F_MAIL],
  },
  { id: "rev-hyp-mail", when: AUG, reading: F_MAIL.note, factors: [F_MAIL] },
  { id: "co-delivery", when: AUG, res: R_DELIVERY, reading: "8月の納期遵守は 100% でした。" },
  { id: "jd-delivery", when: AUG, res: R_DELIVERY, reading: "受託開発の 8月の納期遵守は 100% でした。" },
  { id: "kr-invoice", when: AUG, res: R_INVOICE, reading: "8月の請求はすべて当日に発行できました。" },
];

const MONTHLY: PeriodReview = {
  tab: "monthly",
  tabLabel: "月次",
  title: "8月のふりかえり",
  writtenBy: `${AI_NAME}が書きました · 9/1`,
  tally: tallyOf(MONTHLY_NODES),
  summary: "アプローチは目標を超えたのに成約が 1 件。数ではなく質の問題です。",
  nodes: MONTHLY_NODES,
  details: detailsOf(MONTHLY_SPECS),
  rows: rowsOf(MONTHLY_SPECS),
  selectedId: "co-orders",
  numbersLabel: "8月の実績 ／ 目標値 · 達成率",
};

// ---- 四半期（4〜6月） ----
const Q1 = "4〜6月";
const R_Q_SALES: Res = { target: "1,000 万円", actual: "984 万円", diff: "−16 万円", pct: 98 };
const R_Q_ORDERS: Res = { target: "8 件", actual: "9 件", diff: "+1 件", pct: 113 };
const F_REPEAT: Factor = {
  key: "repeat",
  verdict: "効いた",
  tone: "success",
  title: base("hyp-repeat").title,
  note: "紹介からの受注：1 件 → 2 件（確度 高・3 か月）",
};

const QUARTERLY_NODES: readonly TreeNode[] = [
  at("co-sales", null, { title: "売上 1,000 万円（4〜6月）", due: Q1, ...shown(R_Q_SALES) }),
  at("hyp-repeat", "co-sales", {
    status: { label: F_REPEAT.verdict, tone: F_REPEAT.tone },
    due: "判定済 6/30",
    count: "1 件 → 2 件",
  }),
  at("co-orders", null, { title: "成約 8 件（4〜6月）", due: Q1, ...shown(R_Q_ORDERS) }),
];

const QUARTERLY_SPECS: readonly Spec[] = [
  {
    id: "co-sales",
    when: Q1,
    res: R_Q_SALES,
    readingTitle: AI_NAME,
    reading:
      "4〜6月はほぼ届きました（売上 98%・成約 113%）。効いたのは既存客のリピート（3 件）。7〜9月は新規の比率が上がっているので、同じやり方では届きません。",
    factors: [F_REPEAT],
  },
  { id: "hyp-repeat", when: Q1, reading: "効いたのは既存客のリピート（3 件）です。", factors: [F_REPEAT] },
  {
    id: "co-orders",
    when: Q1,
    res: R_Q_ORDERS,
    reading: "成約は 9 件で、目標の 8 件を超えました。効いたのは既存客のリピート（3 件）です。",
  },
];

const QUARTERLY: PeriodReview = {
  tab: "quarterly",
  tabLabel: "四半期",
  title: "4〜6月のふりかえり",
  writtenBy: `${AI_NAME}が書きました · 7/1`,
  tally: tallyOf(QUARTERLY_NODES),
  summary: "4〜6月はほぼ届きました（売上 98%・成約 113%）。",
  nodes: QUARTERLY_NODES,
  details: detailsOf(QUARTERLY_SPECS),
  rows: rowsOf(QUARTERLY_SPECS),
  selectedId: "co-sales",
  numbersLabel: "4〜6月の実績 ／ 目標値 · 達成率",
};

// ---- 繰り越し（8月の未達 → 9月に上乗せ） ----
const GOAL_EDIT_HREF = "/goals/eg-orders/edit";
const CARRY_ROWS: readonly CarryRow[] = [
  {
    key: "eg-orders",
    goal: "受注（営業 10 件／四半期）",
    prev: "1 件（目標 3）",
    short: "2",
    next: "4 + 3 = 7 → 実績 1（9/10 時点）",
    rest: "—",
    outlook: "厳しい",
    tone: "warning",
  },
  {
    key: "ai-leads",
    goal: "新規リード 60 件／月（AI営業社員）",
    prev: "52 件",
    short: "8",
    next: "60 + 8 = 68 → 41（9/10 時点）",
    rest: "60 + 27 = 87",
    outlook: "届かない",
    tone: "danger",
  },
  {
    key: "jd-delivery",
    goal: "納期遵守 95%（受託開発）",
    prev: "100%",
    short: "—",
    next: "97%",
    rest: "—",
    outlook: "届く",
    tone: "success",
  },
];
const CARRY_DUE = "9月（上乗せ後）";
const CARRY_OVER: Readonly<Record<string, Over>> = {
  "eg-orders": {
    status: { label: "厳しい", tone: "warning" },
    due: CARRY_DUE,
    target: "7 件",
    actual: "1 件",
    pct: 14,
    tone: "warning",
  },
  "ai-leads": {
    status: { label: "届かない", tone: "danger" },
    due: CARRY_DUE,
    target: "68 件",
    actual: "41 件",
    pct: 60,
    tone: "danger",
  },
  "jd-delivery": { status: { label: "届く", tone: "success" }, due: CARRY_DUE },
};
const CARRY_NODES: readonly TreeNode[] = keepWithParents(
  TREE,
  CARRY_ROWS.map((r) => r.key),
).map((n) => ({ ...n, ...(CARRY_OVER[n.id] ?? {}) }));

const CARRY_READING: Readonly<Record<string, string>> = {
  "eg-orders": "9月は 4 件に、7月と 8月の未達 3 件を上乗せして 7 件。9/10 時点の実績は 1 件です。",
  "ai-leads":
    "新規リードは 10 月に 87 件が要り、発注ナビの条件を絞った今の見込み（月 45 件）では届きません。会社の目標「受注 10 件」を 8 件に見直すか、リードの経路を 1 つ足すか。改訂の提案を出せます。",
  "jd-delivery": "納期遵守は届いています。繰り越しはありません。",
};
const CARRY_ACTS: readonly NodeAct[] = [
  { label: "目標の改訂を見る", href: GOAL_EDIT_HREF },
  { label: "経路を足す案", href: "/hypotheses", variant: "ghost" },
];

/** 繰り越しの行でない親の行は、今期のいまの値（共通の仮の値）をそのまま出す */
function nowOf(id: string): NodeDetail {
  const d = DETAILS[id];
  return {
    ...(d?.progress ? { progress: d.progress } : {}),
    ...(d?.memo ? { memo: d.memo } : {}),
  };
}
const CARRY_DETAILS: Readonly<Record<string, NodeDetail>> = Object.fromEntries(
  CARRY_NODES.map((n): [string, NodeDetail] => {
    const row = CARRY_ROWS.find((r) => r.key === n.id);
    if (!row) return [n.id, nowOf(n.id)];
    return [n.id, row.tone === "success" ? {} : { acts: CARRY_ACTS }];
  }),
);
const CARRY_ROW_REVIEWS: Readonly<Record<string, RowReview>> = Object.fromEntries(
  CARRY_ROWS.map((row): [string, RowReview] => {
    const text = CARRY_READING[row.key];
    return [row.key, { carry: row, ...(text ? { reading: { title: AI_NAME, text } } : {}) }];
  }),
);

const CARRY: PeriodReview = {
  tab: "carry",
  tabLabel: "繰り越し",
  title: "未達の繰り越し",
  writtenBy: `${AI_NAME}が書きました · 9/10`,
  tally: [
    { key: "ok", label: "届く", value: CARRY_ROWS.filter((r) => r.tone === "success").length, tone: "success" },
    { key: "hard", label: "厳しい", value: CARRY_ROWS.filter((r) => r.tone === "warning").length, tone: "warning" },
    { key: "ng", label: "届かない", value: CARRY_ROWS.filter((r) => r.tone === "danger").length, tone: "danger" },
  ],
  summary: "月の未達は翌月に上乗せして四半期を守ります。守れないなら見直しを提案します。",
  nodes: CARRY_NODES,
  details: CARRY_DETAILS,
  rows: CARRY_ROW_REVIEWS,
  selectedId: "ai-leads",
  numbersLabel: "実績 ／ 目標値 · 達成率",
  carryTable: {
    note: "月の未達は翌月に上乗せして四半期を守ります。守れないなら見直しを提案します。",
    rows: CARRY_ROWS,
  },
};

// ---- 「見せる相手」（仮の案：まだ決まっていない） ----
const ALL = { on: true, scope: "全部", locked: true } as const;
const OWN_GROUP = { on: true, scope: "自分のグループ", locked: false } as const;
const OWN_ONLY = { on: true, scope: "自分の分だけ", locked: false } as const;
const HIDDEN = { on: false, scope: "見せない", locked: false } as const;

export const SHARE: ShareSettings = {
  draftTitle: "仮の案：まだ決まっていません",
  draftNote:
    "ふりかえりを誰に見せるか・期間ごとに分けるか・この設定をどこに置くかは、まだ決まっていません。下の形は確かめるための仮の案です。",
  roles: ["管理者", "グループの長", "担当者", "閲覧のみ"],
  rows: [
    { key: "monthly", label: "月次", cells: [ALL, OWN_GROUP, OWN_ONLY, HIDDEN] },
    { key: "quarterly", label: "四半期", cells: [ALL, OWN_GROUP, HIDDEN, HIDDEN] },
    { key: "carry", label: "繰り越し", cells: [ALL, OWN_GROUP, HIDDEN, HIDDEN] },
  ],
  notes: [
    "担当者には、会社とグループの数字は出しません。",
    "目標 1 本ごとの「見せる相手」より広くは見せません（狭い方が勝ちます）。",
    "この設定を開けるのは会社の管理者だけです。",
  ],
};

export const REVIEW: ReviewViewProps = {
  tab: "monthly",
  aiName: AI_NAME,
  periods: [MONTHLY, QUARTERLY, CARRY],
  share: SHARE,
};

// ---- 担当者（田中 美咲）に月次だけ見せた時の見え方（仮の案） ----
const MEMBER_AI = "田中AI";
const MEMBER_NODES: readonly TreeNode[] = [
  at("tanaka-orders", null, { title: "受注 1 件", mine: true, due: AUG, ...shown(R_TANAKA) }),
];
const MEMBER_MONTHLY: PeriodReview = {
  tab: "monthly",
  tabLabel: "月次",
  title: "8月のふりかえり",
  writtenBy: `${MEMBER_AI}が書きました · 9/1`,
  tally: tallyOf(MEMBER_NODES),
  summary: "8月の受注は 0 件でした（目標 1 件）。",
  nodes: MEMBER_NODES,
  details: { "tanaka-orders": detailOf({ id: "tanaka-orders", when: AUG, res: R_TANAKA }) },
  rows: {
    "tanaka-orders": {
      diff: { target: R_TANAKA.target, actual: R_TANAKA.actual, diff: R_TANAKA.diff, tone: toneOf(R_TANAKA) },
      reading: {
        title: `なぜ届かなかったか（${MEMBER_AI}の読み）`,
        text: "8月は提案まで進んだ案件がなく、受注は 0 件でした。未達の 1 件は 9月に上乗せしています。",
      },
    },
  },
  selectedId: "tanaka-orders",
  numbersLabel: "8月の実績 ／ 目標値 · 達成率",
};

export const MEMBER_REVIEW: ReviewViewProps = {
  tab: "monthly",
  aiName: MEMBER_AI,
  periods: [MEMBER_MONTHLY],
  draft: {
    title: "仮の案：担当者に月次だけを見せた時の見え方",
    text: "担当者にふりかえりを見せるかは、まだ決まっていません。見せる場合は自分の分の月次だけを出し、会社とグループの数字・四半期・繰り越しは出しません。",
  },
};

export const REPAIR_HREF = "/automations/sales-intake/repair";
