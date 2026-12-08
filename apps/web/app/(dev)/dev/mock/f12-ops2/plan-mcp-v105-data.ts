// v1.0.5 T9 の下絵の値（段 13 の下絵 f12-ops2 の oq-plan-mcp-* に足す）（運営：プランごとに Claude から使える Kaname の道具のできる・できないを変える）。
//   値は仮。道具の並びは 12 のまとまり（answer=ce184b1a0f0d・mcp-tools.md）。既定は全プランで全部できる（answer=f2c71ff2f154）
//   値は口の形にそろえる（決め P29＝口が返す物だけを出す・P18 と同じ類）：まとまりの鍵と説明は K-1517 の MCP_GROUPS・MCP_GROUP_INFO・列は McpPlanRow（active_places）
import type { FeedItem } from "@/features/F12/ops/ops-parts";

export type ToolKey =
  | "view"
  | "create"
  | "update"
  | "talk"
  | "record"
  | "handover"
  | "run"
  | "knowledge"
  | "conversation"
  | "self"
  | "settings_read"
  | "settings_write";
export type PlanKey = "free" | "team" | "business";

export interface McpTool {
  key: ToolKey;
  name: string;
  /** 読む＝中身を変えない・書く＝チケットや記録が変わる */
  kind: "読む" | "書く";
  desc: string;
}
export const TOOLS: readonly McpTool[] = [
  {
    key: "view",
    name: "見る",
    kind: "読む",
    desc: "チケットの一覧・1 本・全体・探す・つながり・決定・確認項目・成果物・依頼・人の一覧を読む",
  },
  {
    key: "create",
    name: "作る",
    kind: "書く",
    desc: "チケット・下書き・決定・確認項目を作る・依頼を受けてチケットにする",
  },
  {
    key: "update",
    name: "更新",
    kind: "書く",
    desc: "チケットの項目・本文・完了・消す・戻す・つながり・成果物・依頼の振り分けと断り",
  },
  { key: "talk", name: "話す", kind: "書く", desc: "スレッドに書く・直す・消す・星・依頼への返事" },
  { key: "record", name: "記録", kind: "読む", desc: "操作の記録・本文の版・項目の変わり・実行の記録を読む" },
  { key: "handover", name: "渡す", kind: "書く", desc: "渡す・受ける・断る・引き取る・促す・取り下げ・ゲストに見せる" },
  { key: "run", name: "実行", kind: "書く", desc: "Claude がチケットの仕事をする（始める・進み・結果・止める）" },
  { key: "knowledge", name: "知識", kind: "書く", desc: "ナレッジの読み書き・公開・共有・上げる頼み" },
  { key: "conversation", name: "会話", kind: "書く", desc: "自分の AI との会話を読む・題名を直す・消す" },
  { key: "self", name: "自分", kind: "書く", desc: "知らせ・お知らせ・保存した見方・問い合わせ・自分の設定" },
  {
    key: "settings_read",
    name: "設定の読み",
    kind: "読む",
    desc: "グループ・層・ゲスト・種別・段・優先・節目・項目・会社の設定・人の詳細を読む",
  },
  {
    key: "settings_write",
    name: "設定の変更",
    kind: "書く",
    desc: "上の設定を作る・直す・消す・並べ替え・人を招く（管理者の束）",
  },
];

export interface McpPlan {
  key: PlanKey;
  name: string;
  /** そのプランのワークスペースの数 */
  places: number;
  /** そのうち Claude につないでいる数（口の McpPlanRow.active_places） */
  active_places: number;
}
export const PLANS: readonly McpPlan[] = [
  { key: "free", name: "無料", places: 21, active_places: 4 },
  { key: "team", name: "チーム", places: 19, active_places: 7 },
  { key: "business", name: "ビジネス", places: 8, active_places: 5 },
];
export const PLANS_NONE: readonly McpPlan[] = PLANS.map((p) => ({ ...p, active_places: 0 }));

/** 1 つのマス（プラン × 道具）。on＝できる。was があれば保存前の値（変えている途中） */
export interface McpCell {
  on: boolean;
  was?: boolean;
}
export type McpGrid = Record<PlanKey, Record<ToolKey, McpCell>>;

const all = (on: boolean): Record<ToolKey, McpCell> =>
  Object.fromEntries(TOOLS.map((t) => [t.key, { on }])) as Record<ToolKey, McpCell>;

/** 既定：全プランで全部できる */
export const GRID_DEFAULT: McpGrid = { free: all(true), team: all(true), business: all(true) };

/** 変えている途中：無料の「渡す」「実行」とチームの「実行」を外した */
export const GRID_DIRTY: McpGrid = {
  free: { ...all(true), handover: { on: false, was: true }, run: { on: false, was: true } },
  team: { ...all(true), run: { on: false, was: true } },
  business: all(true),
};

/** 変えた直後：チームの「実行」を 1 つだけ押した（その場で「できない」に替わり、帯が出る） */
export const GRID_TOGGLED: McpGrid = {
  free: all(true),
  team: { ...all(true), run: { on: false, was: true } },
  business: all(true),
};

/** 保存した後：上の 3 つが「できない」になった */
export const GRID_SAVED: McpGrid = {
  free: { ...all(true), handover: { on: false }, run: { on: false } },
  team: { ...all(true), run: { on: false } },
  business: all(true),
};

export interface McpChange {
  plan: string;
  tool: string;
  from: string;
  to: string;
}
export const CHANGES: readonly McpChange[] = [
  { plan: "無料", tool: "渡す", from: "できる", to: "できない" },
  { plan: "無料", tool: "実行", from: "できる", to: "できない" },
  { plan: "チーム", tool: "実行", from: "できる", to: "できない" },
];

/** 閉じる道具をこの 30 日に使った会社（影響の表） */
export interface McpImpactRow {
  ws: string;
  plan: string;
  tools: string;
  uses: string;
}
export const IMPACT_ROWS: readonly McpImpactRow[] = [
  { ws: "ミナト企画", plan: "チーム", tools: "実行", uses: "61 回" },
  { ws: "ENGINE BASE", plan: "チーム", tools: "実行", uses: "44 回" },
  { ws: "北村デザイン", plan: "チーム", tools: "実行", uses: "19 回" },
  { ws: "そら工房", plan: "無料", tools: "渡す・実行", uses: "12 回" },
];
export const IMPACT_REST = "ほか 4 か所（すべて見る）";
export const IMPACT_STATS = [
  { label: "閉じる道具を使っている会社", value: "8 か所", sub: "この 30 日に使った（無料 3・チーム 5）" },
  { label: "その会社の人", value: "23 人", sub: "閉じる道具をこの 30 日に使った人" },
  { label: "この 30 日に使った回数", value: "158 回", sub: "閉じる道具だけ" },
] as const;

/** 会社の管理者への知らせ（鈴）の文＝鈴に実際に出る決まった字 MCP_PLAN_CLOSED_TEXT（K-1518 の鈴の文・決め P29） */
export const NOTICE_TEXT =
  "いまのプランでは、Claude から使える Kaname の操作の一部が使えなくなりました。プランを変えると使えます";

export const REASON_TEXT = "実行は Claude の使う量が大きいため、ビジネスだけに分ける（値段を決めるまでの仮）";

/** プランの記録（6 行：1 行目は今の可否の行・2〜6 行目は K-991 の値段の記録 5 行＝views-plans.tsx の LOG_MOCK と同じ字。口の記録に無い行は出さない・決め P29） */
export const LOG_ITEMS: readonly FeedItem[] = [
  {
    at: "12/06 10:12",
    who: "高本",
    text: "が Claude から使える物を変えた",
    detail: "無料：渡す・実行 できる → できない ／ チーム：実行 できる → できない ・ 理由：" + REASON_TEXT,
  },
  {
    at: "11/04 16:40",
    who: "佐野",
    text: "が チーム v2 の案を直して、決める人に回した",
    detail: "値段 ¥20,000 → ¥18,000 ・ 人数 10 → 12 人",
  },
  {
    at: "11/04 15:10",
    who: "高本",
    text: "が チーム v2 の案を差し戻した",
    detail: "理由：上げ幅が大きい。人数の上限を広げるなら考える",
  },
  {
    at: "11/04 11:20",
    who: "佐野",
    text: "が チーム v2 の案を作った",
    detail: "値段 ¥15,000 → ¥20,000",
  },
  { at: "10/14 09:30", who: "高本", text: "が ビジネス v1 を決めた" },
  { at: "04/01 10:00", who: "高本", text: "が 無料・チーム・ビジネス v1 を決めた" },
];

/** 記録をプランで絞る札（前の下絵 PlanLogPage の LOG_PLANS と同じ字） */
export const LOG_PLANS: readonly string[] = ["すべて", "無料", "チーム", "ビジネス"];
