// プランごとの MCP の道具の可否（v1.0.5 K-1517・D-191.7・answer=f2c71ff2f154・ce184b1a0f0d）。判定の 1 か所の TS の側。
//   トグルは道具ごとでなく 12 のまとまり。並びと鍵の正本はここの MCP_GROUPS と DB の app.mcp_group_keys()（2 つが同じことは K1517-GATE-007）。
//   mcpPlanGate は MCP の口（K-1516）が道具を動かす前に、同じ取引（withTenant の中）で 1 回呼ぶ。
//   閉じていれば allowed false と決まった文。開いていれば DB の関数がその日・その人・そのまとまりの使った回数を 1 足す。
//   pg を実行時に読まない（Queryable は pg の PoolClient が満たす形）。DB の例外は握りつぶさずそのまま投げる。

/** 12 のまとまりの鍵（D-191.7 の並び） */
export const MCP_GROUPS = [
  "view",
  "create",
  "update",
  "talk",
  "record",
  "handover",
  "run",
  "knowledge",
  "conversation",
  "self",
  "settings_read",
  "settings_write",
] as const;

export type McpGroup = (typeof MCP_GROUPS)[number];

/** まとまりの名前と説明（運営の画面に出す・DB に名前を持たない） */
export const MCP_GROUP_INFO: Readonly<Record<McpGroup, { readonly label: string; readonly description: string }>> = {
  view: {
    label: "見る",
    description: "チケットの一覧・1 本・全体・探す・つながり・決定・確認項目・成果物・依頼・人の一覧を読む",
  },
  create: { label: "作る", description: "チケット・下書き・決定・確認項目を作る・依頼を受けてチケットにする" },
  update: {
    label: "更新",
    description: "チケットの項目・本文・完了・消す・戻す・つながり・成果物・依頼の振り分けと断り",
  },
  talk: { label: "話す", description: "スレッドに書く・直す・消す・星・依頼への返事" },
  record: { label: "記録", description: "操作の記録・本文の版・項目の変わり・実行の記録を読む" },
  handover: { label: "渡す", description: "渡す・受ける・断る・引き取る・促す・取り下げ・ゲストに見せる" },
  run: { label: "実行", description: "Claude がチケットの仕事をする（始める・進み・結果・止める）" },
  knowledge: { label: "知識", description: "ナレッジの読み書き・公開・共有・上げる頼み" },
  conversation: { label: "会話", description: "自分の AI との会話を読む・題名を直す・消す" },
  self: { label: "自分", description: "知らせ・お知らせ・保存した見方・問い合わせ・自分の設定" },
  settings_read: {
    label: "設定の読み",
    description: "グループ・層・ゲスト・種別・段・優先・マイルストーン・追加項目・会社の設定・人の詳細を読む",
  },
  settings_write: {
    label: "設定の変更",
    description: "上の設定を作る・直す・消す・並べ替え・人を招く（管理者の束）",
  },
};

const GROUP_SET: ReadonlySet<string> = new Set(MCP_GROUPS);

export const isMcpGroup = (x: unknown): x is McpGroup => typeof x === "string" && GROUP_SET.has(x);

/** 閉じたまとまりを呼んだときに Claude へ返す決まった文 */
export const MCP_PLAN_DENIED_MESSAGE = "いまのプランでは使えません";

export interface McpPlanVerdict {
  allowed: boolean;
  planKey: string | null;
  planName: string | null;
  /** 閉じたときだけ */
  message?: string;
}

/** pg の PoolClient が満たす形（pg を実行時に読まない） */
export interface Queryable {
  query<R extends Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: R[] }>;
}

interface GateRow extends Record<string, unknown> {
  v: { allowed?: unknown; plan_key?: unknown; plan_name?: unknown } | null;
}

const textOrNull = (x: unknown): string | null => (typeof x === "string" ? x : null);

/** そのまとまりを今のプランで使えるかを DB の関数 app.mcp_plan_gate で 1 回引く（覚えない）。開いていれば使った回数を 1 足す */
export async function mcpPlanGate(q: Queryable, group: McpGroup): Promise<McpPlanVerdict> {
  if (!isMcpGroup(group)) throw new Error("知らないまとまり");
  const r = await q.query<GateRow>("select app.mcp_plan_gate($1) as v", [group]);
  const v = r.rows[0]?.v;
  if (!v || typeof v.allowed !== "boolean") throw new Error("判定の答えが無い");
  const base = { allowed: v.allowed, planKey: textOrNull(v.plan_key), planName: textOrNull(v.plan_name) };
  return v.allowed ? base : { ...base, message: MCP_PLAN_DENIED_MESSAGE };
}
