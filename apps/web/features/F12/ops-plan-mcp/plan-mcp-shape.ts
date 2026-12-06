// 配るもの › プラン › Claude から使う（K-1518）：口の答え（K-1517 の OpsMcpPlanCaps・OpsMcpPlanCapsImpact・409 の detail）→ 部品の値。
//   画面の外の純粋な関数（@/ を読まない・元の値を変えない）。字は下絵 oq-plan-mcp-*（f12-ops2）が正
import { familyName, historyItem, jstStamp, type HistoryItemView, type PlanHistoryRow } from "../ops2/plans-shape";

/** 12 のまとまりの 1 つ（口が MCP_GROUPS・MCP_GROUP_INFO から作る） */
export interface McpGroup {
  key: string;
  label: string;
  description: string;
}
/** プランの 1 列（closed は閉じたまとまりの鍵） */
export interface McpPlanRow {
  plan_key: string;
  name: string;
  places: number;
  active_places: number;
  closed: readonly string[];
}
/** 1 つの変え（from・to は "open" か "closed"） */
export interface McpChange {
  plan_key: string;
  plan_name: string;
  group: string;
  from: string;
  to: string;
}
export interface McpHistoryRow {
  id: string;
  at: string;
  actor_name: string;
  reason: string | null;
  changes: readonly McpChange[];
}
/** getOpsMcpPlanCaps の答え（7 欄） */
export interface McpCaps {
  groups: readonly McpGroup[];
  plans: readonly McpPlanRow[];
  version: number;
  can_edit: boolean;
  updated_at: string | null;
  updated_by_name: string | null;
  history: readonly McpHistoryRow[];
}
export interface McpImpactRow {
  tenant_id: string;
  name: string;
  plan_key: string;
  plan_name: string;
  groups: readonly string[];
  uses: number;
}
/** previewOpsMcpPlanCaps の答え（6 欄） */
export interface McpImpact {
  changes: readonly McpChange[];
  places: number;
  people: number;
  uses: number;
  by_plan: Readonly<Record<string, number>>;
  rows: readonly McpImpactRow[];
}
/** 1 つのマス。on＝できる。was があれば保存前の値（変えている途中） */
export interface McpCell {
  on: boolean;
  was?: boolean;
}
export type McpGrid = Readonly<Record<string, Readonly<Record<string, McpCell>>>>;
export type Closed = Record<string, string[]>;

const isObj = (d: unknown): d is Record<string, unknown> => d !== null && typeof d === "object" && !Array.isArray(d);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** 読む口・保存の口の data の形（7 欄） */
export function isCaps(d: unknown): d is McpCaps {
  return (
    isObj(d) &&
    Array.isArray(d["groups"]) &&
    Array.isArray(d["plans"]) &&
    Array.isArray(d["history"]) &&
    isNum(d["version"]) &&
    typeof d["can_edit"] === "boolean"
  );
}
/** 影響の口の data の形（6 欄） */
export function isImpact(d: unknown): d is McpImpact {
  return (
    isObj(d) &&
    Array.isArray(d["changes"]) &&
    Array.isArray(d["rows"]) &&
    isNum(d["places"]) &&
    isNum(d["people"]) &&
    isNum(d["uses"]) &&
    isObj(d["by_plan"])
  );
}

// ---- 表 ----

/** 口の値 → 表（プランごと・まとまりごと。閉じた物だけ「できない」） */
export function gridOf(caps: Pick<McpCaps, "groups" | "plans">): McpGrid {
  return Object.fromEntries(
    caps.plans.map((p) => [
      p.plan_key,
      Object.fromEntries(caps.groups.map((g) => [g.key, { on: !p.closed.includes(g.key) }])),
    ]),
  );
}
/** 1 マスを押した後の表（元の表は変えず、新しい表を返す）。保存前の値は was に残す */
export function toggleCell(g: McpGrid, plan: string, group: string): McpGrid {
  const row = g[plan];
  const c = row?.[group];
  if (!row || !c) return g;
  return { ...g, [plan]: { ...row, [group]: { on: !c.on, was: c.was ?? c.on } } };
}
/** 元に戻す：全部のマスを保存前の値に */
export function revertGrid(g: McpGrid): McpGrid {
  return Object.fromEntries(
    Object.entries(g).map(([plan, row]) => [
      plan,
      Object.fromEntries(Object.entries(row).map(([k, c]) => [k, { on: c.was ?? c.on }])),
    ]),
  );
}
export const isChanged = (c: McpCell): boolean => c.was !== undefined && c.was !== c.on;
/** 変えたマスの数 */
export const countChanged = (g: McpGrid): number =>
  Object.values(g).reduce((n, row) => n + Object.values(row).filter(isChanged).length, 0);
/** 送る値：閉じたまとまりが 1 つ以上あるプランだけ（鍵は groups の並び） */
export function closedOf(g: McpGrid, groups: readonly Pick<McpGroup, "key">[]): Closed {
  const out: Closed = {};
  for (const [plan, row] of Object.entries(g)) {
    const keys = groups.filter((x) => row[x.key]?.on === false).map((x) => x.key);
    if (keys.length > 0) out[plan] = keys;
  }
  return out;
}

const READ_GROUPS = new Set(["view", "record", "settings_read"]);
/** 読む＝中身を変えない・書く＝チケットや記録が変わる */
export const groupKind = (key: string): "読む" | "書く" => (READ_GROUPS.has(key) ? "読む" : "書く");
/** 列の見出しの下の字 */
export const planHead = (p: Pick<McpPlanRow, "places" | "active_places">): string =>
  `${p.places} か所 ・ Claude ${p.active_places}`;

// ---- 確かめの小窓 ----

const CAN = (s: string): string => (s === "open" ? "できる" : "できない");
const labelOf = (groups: readonly McpGroup[], key: string): string => groups.find((g) => g.key === key)?.label ?? key;

export interface ChangeRowView {
  key: string;
  label: string;
  from: string;
  to: string;
}
/** 変わること（口の並びのまま） */
export function changeRows(changes: readonly McpChange[], groups: readonly McpGroup[]): ChangeRowView[] {
  return changes.map((c) => ({
    key: c.plan_key + c.group,
    label: `${c.plan_name} ・ ${labelOf(groups, c.group)}`,
    from: CAN(c.from),
    to: CAN(c.to),
  }));
}

export interface McpStatView {
  label: string;
  value: string;
  sub: string;
}
export interface McpImpactRowView {
  key: string;
  ws: string;
  plan: string;
  tools: string;
  uses: string;
}
export interface McpImpactView {
  stats: McpStatView[];
  rows: McpImpactRowView[];
  rest: string | null;
}
const FIRST = 4;
/** 影響：数 3 つ・先の 4 行・ほかの数（字だけ） */
export function impactView(
  i: McpImpact,
  groups: readonly McpGroup[],
  plans: readonly Pick<McpPlanRow, "plan_key" | "name">[],
): McpImpactView {
  const per = plans
    .map((p) => [p.name, i.by_plan[p.plan_key] ?? 0] as const)
    .filter(([, n]) => n > 0)
    .map(([name, n]) => `${name} ${n}`);
  const used = per.length > 0 ? `この 30 日に使った（${per.join("・")}）` : "この 30 日に使った";
  return {
    stats: [
      { label: "閉じる道具を使っている会社", value: `${i.places} か所`, sub: used },
      { label: "その会社の人", value: `${i.people} 人`, sub: "閉じる道具をこの 30 日に使った人" },
      { label: "この 30 日に使った回数", value: `${i.uses} 回`, sub: "閉じる道具だけ" },
    ],
    rows: i.rows.slice(0, FIRST).map((r) => ({
      key: r.tenant_id,
      ws: r.name,
      plan: r.plan_name,
      tools: r.groups.map((k) => labelOf(groups, k)).join("・"),
      uses: `${r.uses} 回`,
    })),
    rest: i.places > FIRST ? `ほか ${i.places - FIRST} か所（すべて見る）` : null,
  };
}

/** 保存すると起きること（5 行） */
export function happenings(places: number): string[] {
  return [
    "その会社の Claude は、次に閉じた道具を使おうとした時から「いまのプランでは使えません」と返す",
    "Claude の中の Kaname の画面でも、閉じた操作は押せない形（理由つき）になる",
    "動いている途中の「実行」は最後まで走る（新しく始められないだけ）",
    places > 0 ? `使っていた ${places} か所の管理者に鈴で知らせる（文は下）` : "知らせる会社はありません",
    "誰が・いつ・前後・理由が「記録」に残る（消せない）",
  ];
}

// ---- 保存の後・取り合い ----

/** 保存した帯の字 */
export function savedText(
  changes: readonly McpChange[],
  meta: { notified_places: number; notified_people: number },
): { title: string; sub: string } {
  const closed = changes.filter((c) => c.to === "closed").length;
  const opened = changes.filter((c) => c.to === "open").length;
  const what =
    closed > 0 && opened > 0
      ? `${closed} つを「できない」、${opened} つを「できる」にしました`
      : closed > 0
        ? `${closed} つを「できない」にしました`
        : `${opened} つを「できる」にしました`;
  const told = meta.notified_places > 0 ? `使っていた ${meta.notified_places} か所の管理者に知らせました ・ ` : "";
  return { title: "保存しました。いまから効いています", sub: `${what}。${told}記録に残しました` };
}

/** 取り合い（409 E-OPS-027）の字。時刻は日本時間の HH:mm */
export function conflictText(detail: { by_name: string | null; at: string }): string {
  const who = detail.by_name ? `ほかの運営の人（${familyName(detail.by_name)}）` : "ほかの運営の人";
  const hm = jstStamp(detail.at).split(" ")[1] ?? "";
  return `${who}が ${hm} に先に変えました。読み直すと、あなたの変えは消えます。読み直してから、もう一度変えてください`;
}

// ---- 記録 ----

/** 可否の記録の 1 行（同じプラン・同じ向きが続く物をまとめる） */
export function mcpHistoryItem(h: McpHistoryRow, groups: readonly McpGroup[]): HistoryItemView {
  const runs: { plan: string; from: string; to: string; labels: string[] }[] = [];
  for (const c of h.changes) {
    const last = runs[runs.length - 1];
    if (last && last.plan === c.plan_name && last.from === c.from && last.to === c.to) {
      last.labels.push(labelOf(groups, c.group));
    } else {
      runs.push({ plan: c.plan_name, from: c.from, to: c.to, labels: [labelOf(groups, c.group)] });
    }
  }
  const body = runs.map((r) => `${r.plan}：${r.labels.join("・")} ${CAN(r.from)} → ${CAN(r.to)}`).join(" ／ ");
  return {
    at: jstStamp(h.at),
    who: familyName(h.actor_name),
    text: "が Claude から使える物を変えた",
    detail: h.reason ? `${body} ・ 理由：${h.reason}` : body,
  };
}

export type LogKind = "price" | "mcp";
/** 値段の記録と可否の記録を 1 つの並び（時刻の新しい順）に。種類とプランで絞る */
export function planLogItems(a: {
  plan: readonly PlanHistoryRow[];
  mcp: readonly McpHistoryRow[];
  groups: readonly McpGroup[];
  kind: LogKind | null;
  planKey: string | null;
}): HistoryItemView[] {
  const price = a.kind === "mcp" ? [] : a.plan.map((r) => ({ at: r.at, item: historyItem(r) }));
  const mcp =
    a.kind === "price"
      ? []
      : a.mcp
          .filter((h) => a.planKey === null || h.changes.some((c) => c.plan_key === a.planKey))
          .map((h) => ({ at: h.at, item: mcpHistoryItem(h, a.groups) }));
  const time = (iso: string) => {
    const t = Date.parse(iso);
    return Number.isNaN(t) ? 0 : t;
  };
  return [...mcp, ...price].sort((x, y) => time(y.at) - time(x.at)).map((x) => x.item);
}
