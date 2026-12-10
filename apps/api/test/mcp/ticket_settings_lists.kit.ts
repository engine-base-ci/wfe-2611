// v1.0.5 K-1540 の試験（ticket_settings_lists.test.ts・ticket_settings_lists-guard.test.ts）が共にする手助け（K-1540 が持ち込む）。
//   DB と人は段 10 の手助け startSettings（hooks 3 枚：ticket-stages-write・ticket-priorities・ticket-milestones）。
//   MCP の口は K-1516 の土台（apps/api/src/mcp/ の route.ts・gate.ts）で、試験の中に 2 つ目のアプリを作って付ける（K-1516 の mcp-core.test.ts と同じ組み方）：
//     createApp（同じ pool・同じ hooks 3 枚・resolve は route.withMcpCall）＋ registerMcp（道具はこの葉の tools だけ・鍵の確かめとプランの可否は偽を差す・記録は gate.recordAudit）。
//   鍵は「k1540.<会社>.<人>」の字（形 ^[A-Za-z0-9._~+/=-]{16,512}$ に合う）。確かめの偽がそのまま本人（role member）にする。
//   偽の港の形は K-1516 のまま：verifyToken は頭（Headers）を受けて人か null・planAllows は人（McpPrincipal）とまとまりを受けて真偽（mcp.harness.ts と同じ）。
//   src のモジュールと hooks のファイルは試験の本体で動的 import で読む（準備で読まない・F3/leaf-hooks.ts と同じ訳：実装の前の smoke で準備ごと落とさない）。
//   s・A・B は useKit の準備が入れる（ES のモジュールの生きた束ね。vitest はファイルごとにモジュールを分ける）
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll } from "vitest";
import { createApp } from "../../src/app.js";
import { createRepository } from "@kaname/db/repository";
import type { Hook } from "../../src/contract/deps.js";
import type { HookModule } from "../../src/hooks/registry.js";
import type { Person } from "../features/fixture.js";
import { startSettings, type Settings, type World } from "../features/F9/settings.harness.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..", "..", "src");
export const TOOLS_FILE = join(SRC, "mcp", "tools", "ticket_settings_lists.ts");
export const WEB = "https://app.kaname.test";
const HOOK_FILES = ["ticket-stages-write", "ticket-priorities", "ticket-milestones"];

type Json = Record<string, unknown>;
/** 道具の答えを読みやすくした物（sc は structuredContent・data は sc.data・status と code は 2xx でない時の sc の値） */
export interface McpReply {
  isError: boolean;
  text: string;
  sc: Json;
  data: unknown;
  status: number | null;
  code: string | null;
  meta: Json | undefined;
}
export interface ToolInfo {
  name: string;
  title: string;
  description: string;
  inputSchema: Json & { properties: Record<string, Json>; required?: string[] };
  annotations: { title: string; readOnlyHint: boolean; destructiveHint: boolean; openWorldHint: boolean };
  _meta?: Json;
}
/** 道具の型（K-1516 の types.ts の McpTool の、試験が見る欄） */
export interface ToolDef extends Omit<ToolInfo, "annotations" | "_meta"> {
  operationIds: readonly string[];
  readOnly: boolean;
  destructive: boolean;
  group: string;
  card: string | null;
  run: (
    input: Json,
    api: (op: string, call?: ApiCall) => Promise<{ status: number; body: unknown }>,
    ctx: { tenantId: string; memberId: string; clientName: string; openLink: (p: string) => string },
  ) => Promise<{ content: { type: string; text: string }[]; structuredContent?: Json; isError?: boolean }>;
}
export interface ApiCall {
  params?: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
}
export interface Row {
  id: string;
  key?: string | null;
  name: string;
  position: number;
  ticket_count?: number | null;
  color_key?: string;
  dir?: string;
  reason_required?: boolean;
  due_on?: string;
  description?: string | null;
  lock?: string | null;
}
interface Kit {
  call: (who: Person, name: string, args?: Json) => Promise<McpReply>;
  list: (who: Person) => Promise<ToolInfo[]>;
  /** 鍵なしで /mcp を叩く（HTTP の答え） */
  noToken: (name: string, args: Json) => Promise<Response>;
  /** その会社のプランのまとまり（鍵 settings_read・settings_write）を閉じる・開ける */
  setGroup: (tenantId: string, group: string, open: boolean) => void;
  /** 道具のアプリの 1 分あたりの上限（operationId → 数） */
  limits: Record<string, number>;
}

export const READS = ["list_ticket_stages", "list_ticket_priorities", "list_ticket_milestones"];
export const DELETES = ["delete_ticket_stage", "delete_ticket_priority", "delete_ticket_milestone"];
export const NAMES: Record<string, string> = {
  list_ticket_stages: "listTicketStages",
  create_ticket_stage: "createTicketStage",
  update_ticket_stage: "updateTicketStage",
  delete_ticket_stage: "deleteTicketStage",
  reorder_ticket_stages: "reorderTicketStages",
  list_ticket_priorities: "listTicketPriorities",
  create_ticket_priority: "createTicketPriority",
  update_ticket_priority: "updateTicketPriority",
  delete_ticket_priority: "deleteTicketPriority",
  reorder_ticket_priorities: "reorderTicketPriorities",
  list_ticket_milestones: "listTicketMilestones",
  create_ticket_milestone: "createTicketMilestone",
  update_ticket_milestone: "updateTicketMilestone",
  delete_ticket_milestone: "deleteTicketMilestone",
  reorder_ticket_milestones: "reorderTicketMilestones",
};
export const WRITES = Object.keys(NAMES).filter((n) => !READS.includes(n));
export const NOWHERE = "00000000-0000-4000-8000-000000000000";

export let s: Settings;
export let A: World;
export let B: World;
let kitP: Promise<Kit> | null = null;
let toolsP: Promise<ToolDef[]> | null = null;

/** 試験のファイルの頭で 1 回呼ぶ（準備と後片付けを登録する） */
export function useKit(): void {
  beforeAll(async () => {
    s = await startSettings(HOOK_FILES);
    A = await s.world("MCP 設定 A");
    B = await s.world("MCP 設定 B");
  }, 60_000);
  afterAll(async () => {
    await s.close();
  });
}

export const toolDefs = (): Promise<ToolDef[]> =>
  (toolsP ??= (async () => [...((await import(TOOLS_FILE)) as { tools: readonly ToolDef[] }).tools])());
export const def = async (name: string): Promise<ToolDef> => (await toolDefs()).find((t) => t.name === name)!;

/** 道具の run を偽の api で直に流し、呼んだ口と要求を返す（口の答えは ok） */
export async function runDirect(
  name: string,
  input: Json,
  ok: { status: number; body: unknown } = { status: 200, body: { data: {} } },
): Promise<{ calls: [string, ApiCall | undefined][]; result: Awaited<ReturnType<ToolDef["run"]>> }> {
  const calls: [string, ApiCall | undefined][] = [];
  const api = async (op: string, c?: ApiCall) => {
    calls.push([op, c]);
    return ok;
  };
  const ctx = { tenantId: NOWHERE, memberId: NOWHERE, clientName: "Claude", openLink: (p: string) => `${WEB}${p}` };
  const result = await (await def(name)).run(input, api, ctx);
  return { calls, result };
}

const tokenOf = (p: Person): string => `k1540.${p.tenantId}.${p.id}`;

async function build(): Promise<Kit> {
  const route = (await import(join(SRC, "mcp", "route.ts"))) as Record<string, (...a: unknown[]) => unknown>;
  const gate = (await import(join(SRC, "mcp", "gate.ts"))) as Record<string, (...a: unknown[]) => unknown>;
  const hooks: Record<string, Hook> = {};
  for (const file of HOOK_FILES) {
    const m = (await import(join(SRC, "hooks", `${file}.ts`))) as { register: HookModule };
    Object.assign(hooks, m.register.make({ appPool: s.f.pool } as never));
  }
  const repo = await createRepository(s.f.pool);
  const limits: Record<string, number> = {};
  const app = createApp({
    version: "test",
    repo,
    resolve: route["withMcpCall"]!(async () => null) as never,
    contract: { hooks, limits },
  });
  const closed = new Set<string>();
  // K-1516 の港 McpTokenVerifier＝(headers: Headers) => Promise<McpPrincipal | null>（mcp.harness.ts の verify と同じ形）
  const verifyToken = async (h: Headers) => {
    const token = (h.get("authorization") ?? "").replace(/^Bearer /, "");
    const m = /^k1540\.([0-9a-f-]{36})\.([0-9a-f-]{36})$/.exec(token);
    if (!m) return null;
    return {
      resolved: {
        ctx: { tenantId: m[1]!, userId: m[2]!, role: "member", stepUpAt: null },
        sessionId: "",
        authUserId: "",
        termsPending: false,
        mfaPending: false,
      },
      clientId: "https://claude.ai/oauth/claude-code-client-metadata",
      clientName: "Claude",
    };
  };
  route["registerMcp"]!(app, {
    tools: gate["buildRegistry"]!([(await toolDefs()) as unknown]),
    implemented: gate["implementedBy"]!(hooks, repo),
    // K-1516 の港 McpPlanCheck＝(p: McpPrincipal, group) => Promise<boolean>（人の会社とまとまりで閉じた印を見る）
    planAllows: async (p: { resolved: { ctx: { tenantId: string } } }, group: string) =>
      !closed.has(`${p.resolved.ctx.tenantId}|${group}`),
    audit: gate["recordAudit"]!(s.f.pool),
    verifyToken,
    loadCard: async () => null,
    webBaseUrl: WEB,
    // K-1516 の McpRouteOptions は apiBaseUrl と sendOut を必須にする（toolContext が要求ごとに読む・mcp.harness.ts と同じ）
    apiBaseUrl: "https://api.kaname.test",
    sendOut: async () => ({ status: 200, body: null }),
    resourceMetadataUrl: "https://api.kaname.test/.well-known/oauth-protected-resource/mcp",
    allowedOrigins: ["https://claude.ai", WEB],
    version: "test",
  });
  let n = 0;
  const post = (body: unknown, auth: string | null): Promise<Response> =>
    Promise.resolve(
      app.request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...(auth ? { authorization: auth } : {}),
        },
        body: JSON.stringify(body),
      }),
    );
  const rpc = async (who: Person, method: string, params: Json): Promise<Json> => {
    const r = await post({ jsonrpc: "2.0", id: ++n, method, params }, `Bearer ${tokenOf(who)}`);
    if (r.status !== 200) throw new Error(`/mcp の HTTP が ${r.status}`);
    return (await r.json()) as Json;
  };
  const call: Kit["call"] = async (who, name, args = {}) => {
    const j = await rpc(who, "tools/call", { name, arguments: args });
    const res = (j["result"] ?? {}) as Json;
    const sc = (res["structuredContent"] ?? {}) as Json;
    const isError = res["isError"] === true;
    return {
      isError,
      text: ((res["content"] as Json[] | undefined)?.[0]?.["text"] as string | undefined) ?? "",
      sc,
      data: sc["data"],
      status: isError ? ((sc["status"] as number | undefined) ?? null) : null,
      code: isError ? ((sc["code"] as string | undefined) ?? null) : null,
      meta: res["_meta"] as Json | undefined,
    };
  };
  const list: Kit["list"] = async (who) =>
    (((await rpc(who, "tools/list", {}))["result"] as Json)["tools"] ?? []) as ToolInfo[];
  const noToken: Kit["noToken"] = (name, args) =>
    post({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name, arguments: args } }, null);
  const setGroup: Kit["setGroup"] = (tenantId, group, open) => {
    if (open) closed.delete(`${tenantId}|${group}`);
    else closed.add(`${tenantId}|${group}`);
  };
  return { call, list, noToken, setGroup, limits };
}
/** MCP の口を付けたアプリ（最初に使う試験の本体で 1 回だけ作る） */
export const kit = (): Promise<Kit> => (kitP ??= build());
export const call = async (who: Person, name: string, args: Json = {}): Promise<McpReply> =>
  (await kit()).call(who, name, args);

export const fresh = (): Promise<World> => s.world("MCP 設定 一時");
export const apiList = async (w: World, path: string, who: Person = w.admin): Promise<Row[]> =>
  ((await s.json(await s.call(who, "GET", path))).data ?? []) as Row[];
export const stages = (w: World): Promise<Row[]> => apiList(w, "/ticket_stages");
export const prios = (w: World): Promise<Row[]> => apiList(w, "/ticket_priorities");
export const miles = (w: World): Promise<Row[]> => apiList(w, "/ticket_milestones");
export const idOf = (rows: Row[], key: string): string => rows.find((r) => r.key === key)!.id;
export const auditCount = (w: World): Promise<number> =>
  s.n("select count(*) n from audit_events where tenant_id = $1", [w.tenantId]);
/** 口が書いた証跡（action・操作した人） */
export const auditsOf = async (w: World, targetType: string): Promise<{ action: string; actor_member_id: string }[]> =>
  (
    await s.f.admin.query<{ action: string; actor_member_id: string }>(
      "select action, actor_member_id from audit_events where tenant_id = $1 and target_type = $2 order by occurred_at, id",
      [w.tenantId, targetType],
    )
  ).rows;
/** 道具の記録（K-1516 の mcp.tool_call・本人（Claude から）） */
export const toolCalls = async (w: World): Promise<{ actor_member_id: string; target_id: string; payload: Json }[]> =>
  (
    await s.f.admin.query<{ actor_member_id: string; target_id: string; payload: Json }>(
      "select actor_member_id, target_id::text as target_id, payload from audit_events where tenant_id = $1 and action = 'mcp.tool_call' order by occurred_at, id",
      [w.tenantId],
    )
  ).rows;
export const ticketWith = (
  w: World,
  o: { stage?: string; priority?: string; milestone?: string | null },
): Promise<string> =>
  s.one(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, created_by, updated_by, priority, priority_reason, milestone_id)
     values ($1, $2, '', (select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null limit 1),
             coalesce($4::uuid, (select id from ticket_stages where tenant_id = $1 and key = 'todo' and deleted_at is null)),
             '請求書を送る', $3, $3, $3, coalesce($5, 'mid'), $7, $6) returning id`,
    // 理由を必須にする段（高など）でも入るよう、段を指した時は理由も入れる（ticket_priorities の trigger・K-1422）
    [
      w.tenantId,
      w.rootScope,
      w.member.id,
      o.stage ?? null,
      o.priority ?? null,
      o.milestone ?? null,
      o.priority ? "急ぎの依頼" : null,
    ],
  );
export const addMile = async (w: World, name: string): Promise<string> =>
  ((await s.json(await s.call(w.admin, "POST", "/ticket_milestones", { name, due_on: "2026-12-25" }))).data as Row).id;
