// v1.0.5 の下絵の値（段 13 の下絵 f12-ops2 の oq-plan-mcp-* に足す・K-1518）（運営：プランごとに Claude から使える Kaname の 12 のまとまりのできる・できないを変える）。
//   値は仮。値は口の形にそろえる（決め P29＝口が返す物だけを出す・P18 と同じ類）：まとまりの鍵と説明は K-1517 の MCP_GROUPS・MCP_GROUP_INFO・列は McpPlanRow・表は gridOf／toggleCell
import type { FeedItem } from "@/features/F12/ops/ops-parts";
import {
  gridOf,
  toggleCell,
  type McpChange,
  type McpGrid,
  type McpGroup,
  type McpImpact,
  type McpPlanRow,
} from "@/features/F12/ops-plan-mcp/plan-mcp-shape";

/** 12 のまとまり（K-1517 の MCP_GROUPS の並び・MCP_GROUP_INFO の字） */
export const GROUPS: readonly McpGroup[] = [
  {
    key: "view",
    label: "見る",
    description: "チケットの一覧・1 本・全体・探す・つながり・決定・確認項目・成果物・依頼・人の一覧を読む",
  },
  { key: "create", label: "作る", description: "チケット・下書き・決定・確認項目を作る・依頼を受けてチケットにする" },
  {
    key: "update",
    label: "更新",
    description: "チケットの項目・本文・完了・消す・戻す・つながり・成果物・依頼の振り分けと断り",
  },
  { key: "talk", label: "話す", description: "スレッドに書く・直す・消す・星・依頼への返事" },
  { key: "record", label: "記録", description: "操作の記録・本文の版・項目の変わり・実行の記録を読む" },
  { key: "handover", label: "渡す", description: "渡す・受ける・断る・引き取る・促す・取り下げ・ゲストに見せる" },
  { key: "run", label: "実行", description: "Claude がチケットの仕事をする（始める・進み・結果・止める）" },
  { key: "knowledge", label: "知識", description: "ナレッジの読み書き・公開・共有・上げる頼み" },
  { key: "conversation", label: "会話", description: "自分の AI との会話を読む・題名を直す・消す" },
  { key: "self", label: "自分", description: "知らせ・お知らせ・保存した見方・問い合わせ・自分の設定" },
  {
    key: "settings_read",
    label: "設定の読み",
    description: "グループ・層・ゲスト・種別・段・優先・マイルストーン・追加項目・会社の設定・人の詳細を読む",
  },
  {
    key: "settings_write",
    label: "設定の変更",
    description: "上の設定を作る・直す・消す・並べ替え・人を招く（管理者の束）",
  },
];

const plan = (
  plan_key: string,
  name: string,
  places: number,
  active_places: number,
  closed: string[] = [],
): McpPlanRow => ({
  plan_key,
  name,
  places,
  active_places,
  closed,
});
/** 3 つの列（既定は全部できる） */
export const PLANS: readonly McpPlanRow[] = [
  plan("free", "無料", 21, 4),
  plan("team", "チーム", 19, 7),
  plan("business", "ビジネス", 8, 5),
];
/** まだどの会社も Claude につないでいない */
export const PLANS_NONE: readonly McpPlanRow[] = PLANS.map((p) => ({ ...p, active_places: 0 }));
/** 保存した後：無料の渡す・実行とチームの実行が閉じた */
export const PLANS_SAVED: readonly McpPlanRow[] = [
  plan("free", "無料", 21, 4, ["handover", "run"]),
  plan("team", "チーム", 19, 7, ["run"]),
  plan("business", "ビジネス", 8, 5),
];

/** 既定：全プランで全部できる */
export const GRID_DEFAULT: McpGrid = gridOf({ groups: GROUPS, plans: PLANS });
/** 変えた直後：チームの実行を 1 つだけ押した */
export const GRID_TOGGLED: McpGrid = toggleCell(GRID_DEFAULT, "team", "run");
/** 変えている途中：無料の渡す・実行とチームの実行を外した */
export const GRID_DIRTY: McpGrid = toggleCell(toggleCell(GRID_TOGGLED, "free", "handover"), "free", "run");
/** 保存した後 */
export const GRID_SAVED: McpGrid = gridOf({ groups: GROUPS, plans: PLANS_SAVED });

const change = (plan_key: string, plan_name: string, group: string): McpChange => ({
  plan_key,
  plan_name,
  group,
  from: "open",
  to: "closed",
});
/** 3 つの変え（影響の口の changes の並び） */
export const CHANGES: readonly McpChange[] = [
  change("free", "無料", "handover"),
  change("free", "無料", "run"),
  change("team", "チーム", "run"),
];

const row = (n: number, name: string, plan_key: string, plan_name: string, groups: string[], uses: number) => ({
  tenant_id: `mock-tenant-${n}`,
  name,
  plan_key,
  plan_name,
  groups,
  uses,
});
/** 閉じる道具をこの 30 日に使った会社（影響の口の答え・表は先の 4 行・ほか 4 か所） */
export const IMPACT: McpImpact = {
  changes: CHANGES,
  places: 8,
  people: 23,
  uses: 158,
  by_plan: { free: 3, team: 5, business: 0 },
  rows: [
    row(1, "ミナト企画", "team", "チーム", ["run"], 61),
    row(2, "ENGINE BASE", "team", "チーム", ["run"], 44),
    row(3, "北村デザイン", "team", "チーム", ["run"], 19),
    row(4, "そら工房", "free", "無料", ["handover", "run"], 12),
  ],
};
/** 保存の答えの meta */
export const SAVED_META = { notified_places: 8, notified_people: 11 };
/** 取り合い（409 E-OPS-027）の detail */
export const CONFLICT_DETAIL = { by_name: "佐野 美穂", at: "2026-12-06T01:08:00Z" };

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
