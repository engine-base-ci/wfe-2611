// K-1539「MCP の道具（M14a・12 個）：チケットの設定 1（種別・ひな形・項目）」の試験の土台（K-1539 が持ち込む・試験 2 本が読むだけ）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（11_tickets/K-1539.md の「前提と制約」・道具の型と答えの写しは K-1516 の md のまま）：
//   - apps/api/src/mcp/tools/ticket_settings_kinds.ts が `tools`（12 個の道具の配列・NAMES の並び）を出す。道具の型は K-1516 の apps/api/src/mcp/types.ts の McpTool
//     （name・title・description・operationIds・readOnly・destructive・group・card・inputSchema・run(input, api, ctx)）。
//   - 道具は口を中で呼ぶだけ（K-1516 の CallApi＝ (operationId, { params, query, body }) => { status, body }）。判定（役割・権限・値の決まり）は口が持つ。
//     答えは K-1516 の toResult（2xx は structuredContent＝口の体／ほかは isError・structuredContent { status, code }・本文は toResult の文）。
//   試験では CallApi を 2 つの形で渡す：apiAs（契約の ENDPOINTS から道を引き、その人の偽のログインで本物の口を叩く）と
//   record（呼ばれた物を控え、決めた答えを返す。ひな形の新しい版の 2 つ・429 の形だけに使う）。どちらも道具の operationIds の外を呼べば投げる（K-1516 の McpToolBug と同じ止め）。
//   入力の確かめは K-1516 の口（checkInput）が inputSchema で行うので、試験は run に入力をそのまま渡す。
//   道具のファイルは最初の試験の中で読む（準備で読まない：切る段の smoke でまだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
//   土台の土台は settings.harness.ts（K-704 が運ぶ）を読むだけで、変えない。
import { expect } from "vitest";
import { ENDPOINTS } from "@kaname/contracts";
import type { Person } from "../features/fixture.js";
import { startSettings, type Settings, type World } from "../features/F9/settings.harness.js";

export interface ApiArgs {
  params?: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
}
export interface ApiReply {
  status: number;
  body: unknown;
}
export type CallApi = (operationId: string, a?: ApiArgs) => Promise<ApiReply>;
export interface Result {
  content: { type: string; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}
export interface JsonProp {
  type: string;
  description?: string;
  enum?: readonly unknown[];
  items?: JsonProp;
}
export interface Tool {
  name: string;
  title: string;
  description: string;
  operationIds: readonly string[];
  readOnly: boolean;
  destructive: boolean;
  group: string;
  card: string | null;
  inputSchema: {
    type: string;
    properties: Record<string, JsonProp>;
    required?: readonly string[];
    additionalProperties?: boolean;
  };
  run: (input: Record<string, unknown>, api: CallApi, ctx: ToolCtx) => Promise<Result>;
}
export interface ToolCtx {
  tenantId: string;
  memberId: string;
  clientName: string;
  openLink: (path: string) => string;
}

export const NAMES = [
  "list_ticket_kinds",
  "create_ticket_kind",
  "update_ticket_kind",
  "delete_ticket_kind",
  "reorder_ticket_kinds",
  "list_kind_template_updates",
  "apply_kind_template_update",
  "list_ticket_fields",
  "create_ticket_field",
  "update_ticket_field",
  "delete_ticket_field",
  "reorder_ticket_fields",
] as const;
export type Name = (typeof NAMES)[number];
/** K-1516 の toResult の文（K-1516 の md の「口の答え → 道具の答え」） */
export const MSG = {
  notFound: "見つかりません（消されたか、見る権限がありません）",
  forbidden: "この操作をする権限がありません",
  unauthorized: "Kaname へのつなぎが切れました。Claude の設定から Kaname をつなぎ直してください",
  busy: "混み合っています。1 分ほど待ってからもう一度お試しください",
  down: "Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）",
} as const;
export const WEB = "https://kaname.test";

let current: Settings | null = null;
const cur = (): Settings => {
  if (!current) throw new Error("startMcpSettings を先に呼ぶ");
  return current;
};
/** 口の hooks を読む土台と、2 つの会社（A・B：管理者は設定の edit を持ち、メンバーは持たない）を作る */
export async function startMcpSettings(): Promise<{ s: Settings; A: World; B: World }> {
  current = await startSettings([
    "ticket-kinds-write",
    "ticket-fields-read",
    "ticket-fields-write",
    "ticket-fields-edit",
    "kind-template-updates",
  ]);
  return { s: current, A: await current.world("MCP 設定 A"), B: await current.world("MCP 設定 B") };
}

let loaded: Tool[] | null = null;
export const tools = async (): Promise<Tool[]> =>
  (loaded ??= ((await import("../../src/mcp/tools/ticket_settings_kinds.js")) as unknown as { tools: Tool[] }).tools);
export const tool = async (name: Name): Promise<Tool> => {
  const t = (await tools()).find((x) => x.name === name);
  expect(t, name).toBeDefined();
  return t!;
};

/** 呼ばれた operationId の控え（apiAs も record も残す） */
export interface Called {
  op: string;
  a: ApiArgs;
}
/** 契約の ENDPOINTS から道を引き、その人（null はログインなし）で本物の口を叩く */
export const apiAs = (who: Person | null, calls: Called[] = []): CallApi => {
  return async (op, a = {}) => {
    calls.push({ op, a });
    const e = ENDPOINTS.find((x) => x.operationId === op);
    if (!e) throw new Error(`契約に無い operationId：${op}`);
    const path = e.path
      .replace(/^\/api\/v1/, "")
      .replace(/:(\w+)/g, (_m, k: string) => encodeURIComponent(a.params?.[k] ?? ""));
    const q = new URLSearchParams(a.query ?? {}).toString();
    const r = await cur().call(who, e.method, q ? `${path}?${q}` : path, a.body);
    const text = await r.text();
    return { status: r.status, body: text ? (JSON.parse(text) as unknown) : null };
  };
};
/** 呼ばれた物を控え、決めた答え（毎回同じ）を返す */
export const record = (status: number, body: unknown): { calls: Called[]; api: CallApi } => {
  const calls: Called[] = [];
  return {
    calls,
    api: async (op, a = {}) => {
      calls.push({ op, a });
      return { status, body };
    },
  };
};
/** 道具を呼ぶ（入力はそのまま・operationIds の外の口を呼べば投げる） */
export const call = async (name: Name, input: Record<string, unknown>, api: CallApi, who?: Person): Promise<Result> => {
  const t = await tool(name);
  const guarded: CallApi = (op, a) => {
    if (!t.operationIds.includes(op)) throw new Error(`${name} が operationIds の外の口 ${op} を呼んだ`);
    return api(op, a);
  };
  const ctx: ToolCtx = {
    tenantId: who?.tenantId ?? "",
    memberId: who?.id ?? "",
    clientName: "Claude",
    openLink: (path) => `${WEB}/${path.replace(/^\/+/, "")}`,
  };
  return t.run(input, guarded, ctx);
};
export const ok = (r: Result): unknown => {
  expect(r.isError ?? false, r.content[0]?.text).toBe(false);
  return r.structuredContent?.["data"];
};
export const failed = (r: Result, status: number, code?: string): string => {
  expect(r.isError, JSON.stringify(r)).toBe(true);
  expect(r.structuredContent?.["status"]).toBe(status);
  if (code !== undefined) expect(r.structuredContent?.["code"]).toBe(code);
  return r.content[0]?.text ?? "";
};
export const direct = async (who: Person, path: string): Promise<unknown> => {
  const r = await cur().call(who, "GET", path);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await cur().json(r)).data;
};
export const queryOf = (c: Called): Record<string, string> => ({ ...(c.a.query ?? {}) });
export const liveKinds = async (w: World): Promise<{ id: string; name: string; color_key: string | null }[]> =>
  (
    await cur().f.admin.query(
      "select id, name, color_key from ticket_kinds where tenant_id = $1 and deleted_at is null order by position, id",
      [w.tenantId],
    )
  ).rows;
export const liveFields = async (w: World): Promise<{ id: string; name: string; field_type: string }[]> =>
  (
    await cur().f.admin.query(
      "select id, name, field_type from custom_fields where tenant_id = $1 and deleted_at is null order by position, id",
      [w.tenantId],
    )
  ).rows;
export const fresh = (label: string): Promise<World> => cur().world(`MCP 設定 ${label}`);
export const ids = (rows: unknown): string[] => (rows as { id: string }[]).map((x) => x.id);
