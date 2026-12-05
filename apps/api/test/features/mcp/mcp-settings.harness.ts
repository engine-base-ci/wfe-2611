// K-1539「MCP の道具（M14a・12 個）：チケットの設定 1（種別・ひな形・項目）」の試験の土台（K-1539 が持ち込む・試験 2 本が読むだけ）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（11_tickets/K-1539.md の「前提と制約」）：
//   - apps/api/src/mcp/tools/ticket_settings_kinds.ts が `tools`（12 個の道具の配列・NAMES の並び）を出す。道具の型は K-1516 の apps/api/src/mcp/types.ts の McpTool
//     （name・title・description・input（zod）・annotations・group・ops・card・run(args, api)）。
//   - 道具は口を中で呼ぶだけ（K-1516 の ApiCall＝ (operationId, { params, query, body }) => Response）。判定（役割・権限・値の決まり）は口が持つ。
//   - 答え：口が 2xx なら isError なし・structuredContent.data に口の data。2xx でなければ isError: true・content[0].text に口の message・
//     structuredContent に status と code（K-1516 の fromApi）。
//   試験では ApiCall を 2 つの形で渡す：apiAs（契約の ENDPOINTS から道を引き、その人の偽のログインで本物の口を叩く）と
//   record（呼ばれた物を控え、決めた答えを返す。ひな形の新しい版の 2 つ・429 の形だけに使う）。
//   道具のファイルは最初の試験の中で読む（準備で読まない：切る段の smoke でまだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
//   土台の土台は settings.harness.ts（K-704 が運ぶ）を読むだけで、変えない。
import { expect } from "vitest";
import { ENDPOINTS } from "@kaname/contracts";
import type { Person } from "../fixture.js";
import { startSettings, type Settings, type World } from "../F9/settings.harness.js";

export type ApiArgs = { params?: Record<string, string>; query?: Record<string, unknown>; body?: unknown };
export type ApiCall = (operationId: string, a?: ApiArgs) => Promise<Response>;
export interface Result {
  content: { type: string; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}
export interface Tool {
  name: string;
  title: string;
  description: string;
  input: { safeParse: (v: unknown) => { success: boolean; data?: unknown } };
  annotations: { readOnlyHint: boolean; destructiveHint: boolean };
  group: string;
  ops: readonly string[];
  card: string | null;
  run: (args: unknown, api: ApiCall) => Promise<Result>;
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
  (loaded ??= ((await import("../../../src/mcp/tools/ticket_settings_kinds.js")) as { tools: Tool[] }).tools);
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
export const apiAs = (who: Person | null, calls: Called[] = []): ApiCall => {
  return async (op, a = {}) => {
    calls.push({ op, a });
    const e = ENDPOINTS.find((x) => x.operationId === op);
    if (!e) throw new Error(`契約に無い operationId：${op}`);
    const path = e.path
      .replace(/^\/api\/v1/, "")
      .replace(/:(\w+)/g, (_m, k: string) => encodeURIComponent(String(a.params?.[k] ?? "")));
    const q = new URLSearchParams(
      Object.entries(a.query ?? {})
        .filter(([, v]) => v !== undefined && v !== null)
        .map(([k, v]) => [k, String(v)]),
    ).toString();
    return cur().call(who, e.method, q ? `${path}?${q}` : path, a.body);
  };
};
export const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
/** 呼ばれた物を控え、決めた答え（毎回同じ）を返す */
export const record = (r: Response): { calls: Called[]; api: ApiCall } => {
  const calls: Called[] = [];
  return {
    calls,
    api: async (op, a = {}) => {
      calls.push({ op, a });
      return r.clone();
    },
  };
};
/** 入力を道具の形で確かめてから呼ぶ（K-1516 の口と同じ順） */
export const call = async (name: Name, args: unknown, api: ApiCall): Promise<Result> => {
  const t = await tool(name);
  const p = t.input.safeParse(args);
  expect(p.success, `${name} の入力 ${JSON.stringify(args)}`).toBe(true);
  return t.run(p.data, api);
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
export const queryOf = (c: Called): Record<string, string> =>
  Object.fromEntries(
    Object.entries(c.a.query ?? {})
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => [k, String(v)]),
  );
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
