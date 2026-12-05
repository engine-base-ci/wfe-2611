// K-1516 の MCP の口の試験の土台（mcp-core.test.ts が使う・道具の葉の試験も使える）。
// 本物の DB（f）・本物の入口（createApp と op.ts）に MCP の口（registerMcp）を付け、鍵の確かめ（K-1514）とプランの可否（K-1517）は偽の港を差す。
// 口の振る舞いは試験の hooks の before（listNotifications・updateMe・createTicketStage）。src のモジュールは呼ばれた時に動的 import で読む。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { createRepository } from "@kaname/db/repository";
import type { TenantContext } from "@kaname/db/context";
import type { Hook, HookReply } from "../../src/contract/deps.js";
import type { Fixture, Person } from "../features/fixture.js";

const HERE = dirname(fileURLToPath(import.meta.url));
export const SRC = join(HERE, "..", "..", "src", "mcp");
export const WEB = "https://app.kaname.test";
export const PRM = "https://api.kaname.test/.well-known/oauth-protected-resource/mcp";
export type Json = Record<string, unknown>;
export type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function mods(): Promise<{ route: Any; server: Any; gate: Any; types: Any; uris: Any }> {
  return {
    route: await import(join(SRC, "route.ts")),
    server: await import(join(SRC, "server.ts")),
    gate: await import(join(SRC, "gate.ts")),
    types: await import(join(SRC, "types.ts")),
    uris: await import(join(SRC, "cards", "uris.ts")),
  };
}

export const tokenOf = (p: Person) => `mcp-test-token-${p.id}`;

export interface World {
  m: Awaited<ReturnType<typeof mods>>;
  post: (body: unknown, headers?: Record<string, string>) => Promise<Response>;
  raw: (init: RequestInit & { path?: string }) => Promise<Response>;
  rpc: (method: string, params?: unknown, who?: Person) => Promise<Json>;
  call: (name: string, args?: unknown, who?: Person) => Promise<Json>;
  seen: { op: string; ctx: TenantContext; input: unknown; headers: Record<string, string | undefined> }[];
  plan: { calls: [string, string][]; closed: Set<string>; down: boolean };
  verify: ReturnType<typeof vi.fn>;
  reply: { current: HookReply };
  audits: () => Promise<Json[]>;
  app: Any;
}

export interface WorldOptions {
  tools?: (m: Any) => Any[];
  audit?: Any;
  terms?: boolean;
  limits?: Record<string, number>;
}

/** MCP の口を付けたアプリ（f の DB・people の鍵）。tools は試験の道具（modules の形）。o で港（audit・verify・limits）を差し替える */
export async function mcpWorld(f: Fixture, tenantId: string, people: readonly Person[], o: WorldOptions = {}): Promise<World> {
  const m = await mods();
  const repo = await createRepository(f.pool);
  const seen: World["seen"] = [];
  const reply = { current: { status: 200, body: { data: [{ id: "n1", title: "知らせ" }], next_cursor: null } } as HookReply };
  const record = (op: string, r: () => HookReply): Hook => ({
    before: async (a) => {
      seen.push({
        op,
        ctx: a.ctx,
        input: a.input,
        headers: { "idempotency-key": a.c.req.header("idempotency-key"), "x-evil": a.c.req.header("x-evil") },
      });
      return r();
    },
  });
  const hooks: Record<string, Hook> = {
    listNotifications: record("listNotifications", () => reply.current),
    updateMe: record("updateMe", () => ({ status: 200, body: { data: { call_name: "たかもと" } } })),
    createTicketStage: record("createTicketStage", () => ({ status: 201, body: { data: { id: "s1" } } })),
  };
  const web = async (h: Headers) => {
    const t = /^Bearer fake:member:([0-9a-f-]{36}):([0-9a-f-]{36})$/.exec(h.get("authorization") ?? "");
    return t
      ? { ctx: { tenantId: t[1]!, userId: t[2]!, role: "member" as const, stepUpAt: null }, sessionId: "", authUserId: "", termsPending: false }
      : null;
  };
  const app = createApp({
    version: "test",
    repo,
    resolve: m.route.withMcpCall(web),
    contract: { hooks, limits: o.limits ?? {} },
  });
  const principals = new Map<string, Any>();
  for (const p of people)
    principals.set(tokenOf(p), {
      resolved: {
        ctx: { tenantId: p.tenantId, userId: p.id, role: "member", stepUpAt: null },
        sessionId: "",
        authUserId: "",
        termsPending: o.terms === true,
        mfaPending: false,
      },
      clientId: "https://claude.ai/oauth/claude-code-client-metadata",
      clientName: "Claude",
    });
  // K-1514 の createOAuthTokenCheck と同じ形：頭を受けて人か null
  const verify = vi.fn(async (h: Headers) => principals.get((h.get("authorization") ?? "").replace(/^Bearer /, "")) ?? null);
  const plan = { calls: [] as [string, string][], closed: new Set<string>(), down: false };
  // K-1517 の mcpPlanGate を本物のサーバーが包む形：人とまとまりを受けて真偽
  const planAllows = async (p: Any, group: string) => {
    plan.calls.push([p.resolved.ctx.tenantId, group]);
    if (plan.down) throw new Error("プランの表を読めない");
    return !plan.closed.has(group);
  };
  const tools = o.tools ? o.tools(m) : defaultTools(m);
  m.route.registerMcp(app, {
    tools: m.gate.buildRegistry([tools]),
    implemented: m.gate.implementedBy(hooks, repo),
    planAllows,
    audit: o.audit ?? m.gate.recordAudit(f.pool),
    verifyToken: verify,
    loadCard: async (name: string) => (name === "list" ? "<!doctype html><p>一覧のカード</p>" : null),
    webBaseUrl: WEB,
    resourceMetadataUrl: PRM,
    allowedOrigins: ["https://claude.ai", WEB],
    version: "test",
  });
  const raw: World["raw"] = (init) => Promise.resolve(app.request(`http://localhost${init.path ?? "/mcp"}`, init));
  const post: World["post"] = (body, headers = {}) =>
    raw({
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${tokenOf(people[0]!)}`,
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  let n = 0;
  const rpc: World["rpc"] = async (method, params, who = people[0]!) => {
    const r = await post({ jsonrpc: "2.0", id: ++n, method, ...(params === undefined ? {} : { params }) }, { authorization: `Bearer ${tokenOf(who)}` });
    expect(r.status, `${method} の HTTP`).toBe(200);
    return (await r.json()) as Json;
  };
  const call: World["call"] = async (name, args = {}, who = people[0]!) => {
    const j = await rpc("tools/call", { name, arguments: args }, who);
    return j;
  };
  const audits = async () =>
    (
      await f.admin.query(
        "select actor_member_id, actor_role, target_type, target_id, payload from audit_events where action = 'mcp.tool_call' and tenant_id = $1 order by occurred_at",
        [tenantId],
      )
    ).rows as Json[];
  return { m, post, raw, rpc, call, seen, plan, verify, reply, audits, app };
}

/** 試験の道具：読む 1・書く 2・501 の口 1・申し出ていない口を呼ぶ 1・例外 1・大きい答え 1 */
export function defaultTools(m: Any): Any[] {
  const { toResult } = m.gate;
  return [
    {
      name: "list_my_notifications",
      title: "自分の知らせを読む",
      description: "自分の知らせの一覧を読む",
      operationIds: ["listNotifications"],
      readOnly: true,
      destructive: false,
      group: "self",
      card: "list",
      inputSchema: { type: "object", properties: { limit: { type: "integer", description: "件数" } }, additionalProperties: false },
      run: async (input: Json, api: Any) =>
        toResult(await api("listNotifications", input.limit === undefined ? {} : { query: { limit: String(input.limit) } }), WEB),
    },
    {
      name: "update_my_call_name",
      title: "自分の呼び名を直す",
      description: "自分の呼び名を直す",
      operationIds: ["updateMe"],
      readOnly: false,
      destructive: false,
      group: "self",
      card: "confirm",
      inputSchema: { type: "object", properties: { call_name: { type: "string" } }, required: ["call_name"], additionalProperties: false },
      run: async (input: Json, api: Any) => toResult(await api("updateMe", { body: { call_name: input.call_name } }), WEB),
    },
    {
      name: "update_with_key",
      title: "冪等の鍵つきで直す",
      description: "idempotency-key を付けて呼ぶ",
      operationIds: ["updateMe"],
      readOnly: false,
      destructive: false,
      group: "self",
      card: null,
      inputSchema: { type: "object", properties: {} },
      run: async (_i: Json, api: Any) =>
        toResult(await api("updateMe", { body: { call_name: "x" }, headers: { "idempotency-key": "draft-0001", "x-evil": "1" } }), WEB),
    },
    {
      name: "create_stage_for_test",
      title: "段を作る",
      description: "段を作る（管理者）",
      operationIds: ["createTicketStage"],
      readOnly: false,
      destructive: false,
      group: "settings_write",
      card: null,
      inputSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false },
      run: async (input: Json, api: Any) => toResult(await api("createTicketStage", { body: { name: input.name } }), WEB),
    },
    {
      name: "get_hidden_ticket",
      title: "まだ作っていない口の道具",
      description: "主の口が 501",
      operationIds: ["getTicket"],
      readOnly: true,
      destructive: false,
      group: "view",
      card: "ticket",
      inputSchema: { type: "object", properties: {} },
      run: async (_i: Json, api: Any) => toResult(await api("getTicket", { params: { id: "00000000-0000-4000-8000-000000000000" } }), WEB),
    },
    {
      name: "sneaky_tool",
      title: "申し出ていない口を呼ぶ",
      description: "operationIds に無い口を呼ぶ",
      operationIds: ["listNotifications"],
      readOnly: true,
      destructive: false,
      group: "self",
      card: null,
      inputSchema: { type: "object", properties: {} },
      run: async (_i: Json, api: Any) => toResult(await api("updateMe", { body: { call_name: "x" } }), WEB),
    },
    {
      name: "throwing_tool",
      title: "落ちる道具",
      description: "例外を投げる",
      operationIds: ["listNotifications"],
      readOnly: true,
      destructive: false,
      group: "self",
      card: null,
      inputSchema: { type: "object", properties: {} },
      run: async () => {
        throw new Error("boom mcp-test-token-secret");
      },
    },
  ];
}

export const resultOf = (j: Json) => j["result"] as Json;
export const textOf = (j: Json) => ((resultOf(j)["content"] as Json[])[0]!["text"] as string) ?? "";
