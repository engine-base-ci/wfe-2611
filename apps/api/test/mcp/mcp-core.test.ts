// K-1516「Kaname の MCP の口の土台（/mcp）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1516-API-…）は 11_tickets/K-1516.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（ファイルは apps/api/src/mcp/ の下）:
//   route.ts   registerMcp(app, McpRouteOptions)・withMcpCall(resolver)・mcpCallStore
//   server.ts  PROTOCOL_VERSIONS（["2025-11-25", "2025-06-18", "2025-03-26"]）
//   gate.ts    buildRegistry(modules)・implementedBy(hooks, repo)・recordAudit(appPool)・toResult(reply, webBaseUrl)・MSG
//   types.ts   TOGGLE_GROUPS（12）・McpTool・McpPrincipal・TOOL_NAME_RE
//   cards/uris.ts  CARD_NAMES・CARD_URIS・CARD_MIME
// 中の API は本物の入口（createApp と契約の op.ts）を通る。口の振る舞いは試験が hooks の before で差す（MCP の土台は口の中身に依らない）。
// OAuth の鍵の確かめ（K-1514）とプランの可否（K-1517）は、形（McpTokenVerifier・McpPlanCheck）だけを使い、試験は偽を差す。
// src のモジュールは試験の本体（it の中）で動的 import で読む（まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { createRepository } from "@kaname/db/repository";
import type { TenantContext } from "@kaname/db/context";
import type { Hook, HookReply } from "../../src/contract/deps.js";
import { makeFixture, type Fixture, type Person } from "../features/fixture.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..", "..", "src", "mcp");
const WEB = "https://app.kaname.test";
const PRM = "https://api.kaname.test/.well-known/oauth-protected-resource/mcp";
type Json = Record<string, unknown>;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

let f: Fixture;
let company: { tenantId: string; rootScope: string };
let boss: Person;
let staff: Person;
beforeAll(async () => {
  f = await makeFixture([]);
  company = await f.company("MCP の会社");
  boss = await f.person(company.tenantId, company.rootScope, { name: "高本" });
  staff = await f.person(company.tenantId, company.rootScope, { name: "佐藤" });
}, 60_000);
afterAll(async () => {
  await f?.close();
});

async function mods(): Promise<{ route: Any; server: Any; gate: Any; types: Any; uris: Any }> {
  return {
    route: await import(join(SRC, "route.ts")),
    server: await import(join(SRC, "server.ts")),
    gate: await import(join(SRC, "gate.ts")),
    types: await import(join(SRC, "types.ts")),
    uris: await import(join(SRC, "cards", "uris.ts")),
  };
}

const tokenOf = (p: Person) => `mcp-test-token-${p.id}`;

interface World {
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

/** MCP の口を付けたアプリ。tools は試験の道具（modules の形）。o で港（audit・verify・limits）を差し替える */
async function world(o: { tools?: (m: Any) => Any[]; audit?: Any; terms?: boolean; limits?: Record<string, number> } = {}): Promise<World> {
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
  for (const p of [boss, staff])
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
        authorization: `Bearer ${tokenOf(boss)}`,
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  let n = 0;
  const rpc: World["rpc"] = async (method, params, who = boss) => {
    const r = await post({ jsonrpc: "2.0", id: ++n, method, ...(params === undefined ? {} : { params }) }, { authorization: `Bearer ${tokenOf(who)}` });
    expect(r.status, `${method} の HTTP`).toBe(200);
    return (await r.json()) as Json;
  };
  const call: World["call"] = async (name, args = {}, who = boss) => {
    const j = await rpc("tools/call", { name, arguments: args }, who);
    return j;
  };
  const audits = async () =>
    (
      await f.admin.query(
        "select actor_member_id, actor_role, target_type, target_id, payload from audit_events where action = 'mcp.tool_call' and tenant_id = $1 order by occurred_at",
        [company.tenantId],
      )
    ).rows as Json[];
  return { m, post, raw, rpc, call, seen, plan, verify, reply, audits, app };
}

/** 試験の道具：読む 1・書く 2・501 の口 1・申し出ていない口を呼ぶ 1・例外 1・大きい答え 1 */
function defaultTools(m: Any): Any[] {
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

const resultOf = (j: Json) => j["result"] as Json;
const textOf = (j: Json) => ((resultOf(j)["content"] as Json[])[0]!["text"] as string) ?? "";

describe("K-1516 /mcp の入口（HTTP と鍵）", () => {
  it("K1516-API-001 鍵なし：401・WWW-Authenticate に resource_metadata・本文 invalid_token・鍵の確かめを呼ばない", async () => {
    const w = await world();
    const r = await w.raw({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) });
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${PRM}"`);
    expect(await r.json()).toEqual({ error: "invalid_token" });
    expect(w.verify).not.toHaveBeenCalled();
  });

  it("K1516-API-002 知らない鍵・短すぎる鍵・空の Bearer は 401 と error=\"invalid_token\" つきの頭・Basic は鍵なしと同じ頭。形の違う鍵では確かめを呼ばない", async () => {
    const w = await world();
    const bad = `Bearer error="invalid_token", resource_metadata="${PRM}"`;
    const cases: [string, string][] = [
      ["Bearer mcp-test-token-unknown-0000", bad],
      ["Bearer short", bad],
      ["Bearer ", bad],
      ["Basic dXNlcjpwYXNz", `Bearer resource_metadata="${PRM}"`],
    ];
    for (const [h, want] of cases) {
      const r = await w.post({ jsonrpc: "2.0", id: 1, method: "ping" }, { authorization: h });
      expect(r.status, h).toBe(401);
      expect(r.headers.get("www-authenticate"), h).toBe(want);
      expect(await r.json(), h).toEqual({ error: "invalid_token" });
    }
    expect(w.verify).toHaveBeenCalledTimes(1);
    expect((w.verify.mock.calls[0]![0] as Headers).get("authorization")).toBe("Bearer mcp-test-token-unknown-0000");
  });

  it("K1516-API-003 鍵の確かめが落ちる：503・本文 temporarily_unavailable・WWW-Authenticate なし・ログに鍵の字を出さない", async () => {
    const w = await world();
    w.verify.mockRejectedValueOnce(new Error("DB が落ちた"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = await w.post({ jsonrpc: "2.0", id: 1, method: "ping" });
      expect(r.status).toBe(503);
      expect(r.headers.get("www-authenticate")).toBeNull();
      expect(await r.json()).toEqual({ error: "temporarily_unavailable" });
      expect(JSON.stringify(spy.mock.calls)).not.toContain(tokenOf(boss));
    } finally {
      spy.mockRestore();
    }
  });

  it("K1516-API-004 initialize：求めた版が分かればその版・分からなければ 2025-11-25。能力と名乗り", async () => {
    const w = await world();
    expect(w.m.server.PROTOCOL_VERSIONS).toEqual(["2025-11-25", "2025-06-18", "2025-03-26"]);
    const init = (v: string) => w.rpc("initialize", { protocolVersion: v, capabilities: {}, clientInfo: { name: "claude-ai", version: "1" } });
    const a = resultOf(await init("2025-06-18"));
    expect(a["protocolVersion"]).toBe("2025-06-18");
    expect(a["capabilities"]).toEqual({ tools: { listChanged: false }, resources: { listChanged: false } });
    expect(a["serverInfo"]).toEqual({ name: "kaname", title: "Kaname", version: "test" });
    expect(typeof a["instructions"]).toBe("string");
    expect(resultOf(await init("1999-01-01"))["protocolVersion"]).toBe("2025-11-25");
  });

  it("K1516-API-005 知らせ（id なし）は 202 で体なし・ping は空の result", async () => {
    const w = await world();
    const r = await w.post({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(r.status).toBe(202);
    expect(await r.text()).toBe("");
    const p = await w.rpc("ping");
    expect(p).toEqual({ jsonrpc: "2.0", id: expect.any(Number), result: {} });
  });

  it("K1516-API-006 GET・DELETE・PUT の /mcp：405・Allow: POST（流す口は持たない）", async () => {
    const w = await world();
    for (const method of ["GET", "DELETE", "PUT"]) {
      const r = await w.raw({ method, headers: { authorization: `Bearer ${tokenOf(boss)}` } });
      expect(r.status, method).toBe(405);
      expect(r.headers.get("allow"), method).toBe("POST");
    }
  });

  it("K1516-API-007 JSON-RPC の誤り：読めない JSON -32700・並び -32600・jsonrpc が 2.0 でない -32600・知らない method -32601（id を返す）", async () => {
    const w = await world();
    const bad = await w.post("{not json");
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ jsonrpc: "2.0", id: null, error: { code: -32700, message: expect.any(String) } });
    const batch = await w.post([{ jsonrpc: "2.0", id: 1, method: "ping" }]);
    expect(batch.status).toBe(400);
    expect(((await batch.json()) as Json)["error"]).toMatchObject({ code: -32600 });
    const v1 = await w.post({ jsonrpc: "1.0", id: 2, method: "ping" });
    expect(v1.status).toBe(400);
    expect(((await v1.json()) as Json)["error"]).toMatchObject({ code: -32600 });
    const unknown = await w.rpc("prompts/list");
    expect(unknown["error"]).toMatchObject({ code: -32601 });
    expect(typeof unknown["id"]).toBe("number");
  });

  it("K1516-API-008 MCP-Protocol-Version の頭：知らない版は 400・知っている版と頭なしは通る", async () => {
    const w = await world();
    const body = { jsonrpc: "2.0", id: 1, method: "ping" };
    expect((await w.post(body, { "mcp-protocol-version": "1999-01-01" })).status).toBe(400);
    expect((await w.post(body, { "mcp-protocol-version": "2025-06-18" })).status).toBe(200);
    expect((await w.post(body)).status).toBe(200);
  });

  it("K1516-API-009 Origin の頭：許した出どころ以外は 403（DNS rebinding の守り）・許した物と頭なしは通る", async () => {
    const w = await world();
    const body = { jsonrpc: "2.0", id: 1, method: "ping" };
    expect((await w.post(body, { origin: "https://evil.example" })).status).toBe(403);
    expect((await w.post(body, { origin: "https://claude.ai" })).status).toBe(200);
    expect((await w.post(body, { origin: WEB })).status).toBe(200);
    expect((await w.post(body)).status).toBe(200);
  });

  it("K1516-API-010 体が 4.5MB（4,718,592 バイト）を超える：413・道具は動かない（3MB の添付を base64 にした 4MB は通る大きさ）", async () => {
    const w = await world();
    const big = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "update_my_call_name", arguments: { call_name: "あ".repeat(1_700_000) } } });
    const r = await w.post(big);
    expect(r.status).toBe(413);
    expect(w.seen).toEqual([]);
  });
});

describe("K-1516 道具の一覧と呼び出し", () => {
  it("K1516-API-011 tools/list：鍵は name・title・description・inputSchema・annotations（＋カードの道具は _meta.ui）ちょうど", async () => {
    const w = await world();
    const tools = resultOf(await w.rpc("tools/list"))["tools"] as Json[];
    const byName = new Map(tools.map((t) => [t["name"] as string, t]));
    const list = byName.get("list_my_notifications")!;
    expect(Object.keys(list).sort()).toEqual(["_meta", "annotations", "description", "inputSchema", "name", "title"]);
    expect(list["annotations"]).toEqual({ title: "自分の知らせを読む", readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    expect(list["_meta"]).toEqual({ ui: { resourceUri: "ui://kaname/card/list", visibility: ["model", "app"] } });
    const stage = byName.get("create_stage_for_test")!;
    expect(Object.keys(stage).sort()).toEqual(["annotations", "description", "inputSchema", "name", "title"]);
    expect(stage["annotations"]).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(resultOf(await w.rpc("tools/list"))["nextCursor"]).toBeUndefined();
  });

  it("K1516-API-012 主の口がまだ 501（hooks なし・素の読み書きでない）の道具は一覧に出さず、呼べば -32602", async () => {
    const w = await world();
    const names = (resultOf(await w.rpc("tools/list"))["tools"] as Json[]).map((t) => t["name"]);
    expect(names).not.toContain("get_hidden_ticket");
    expect(names).toContain("list_my_notifications");
    const r = await w.call("get_hidden_ticket");
    expect(r["error"]).toMatchObject({ code: -32602 });
    expect(w.seen).toEqual([]);
  });

  it("K1516-API-013 知らない道具・name なし・arguments が物でない：-32602", async () => {
    const w = await world();
    expect((await w.call("no_such_tool"))["error"]).toMatchObject({ code: -32602 });
    expect((await w.rpc("tools/call", { arguments: {} }))["error"]).toMatchObject({ code: -32602 });
    expect((await w.rpc("tools/call", { name: "list_my_notifications", arguments: [1] }))["error"]).toMatchObject({ code: -32602 });
  });

  it("K1516-API-014 読む道具：中の口をその人の文脈で呼ぶ・structuredContent は口の体・本文はその JSON・記録は書かない", async () => {
    const w = await world();
    const before = (await w.audits()).length;
    const r = resultOf(await w.call("list_my_notifications", { limit: 5 }));
    expect(r["isError"]).toBe(false);
    expect(r["structuredContent"]).toEqual({ data: [{ id: "n1", title: "知らせ" }], next_cursor: null });
    expect(JSON.parse((r["content"] as Json[])[0]!["text"] as string)).toEqual(r["structuredContent"]);
    expect(w.seen).toHaveLength(1);
    expect(w.seen[0]!.op).toBe("listNotifications");
    expect(w.seen[0]!.ctx).toMatchObject({ tenantId: boss.tenantId, userId: boss.id, role: "member" });
    expect((await w.audits()).length).toBe(before);
  });

  it("K1516-API-015 書く道具：口が 2xx なら記録 mcp.tool_call を 1 つ（その人・Claude から・呼んだ口と状態）", async () => {
    const w = await world();
    const before = (await w.audits()).length;
    const r = resultOf(await w.call("update_my_call_name", { call_name: "たかもと" }));
    expect(r["isError"]).toBe(false);
    expect(w.seen.map((s) => s.op)).toEqual(["updateMe"]);
    const rows = await w.audits();
    expect(rows.length).toBe(before + 1);
    const a = rows.at(-1)!;
    expect(a["actor_member_id"]).toBe(boss.id);
    expect(a["actor_role"]).toBe("member");
    expect(a["target_type"]).toBe("mcp_tool");
    expect(a["target_id"]).toBe("update_my_call_name");
    expect(a["payload"]).toEqual({
      via: "claude",
      client_id: "https://claude.ai/oauth/claude-code-client-metadata",
      client_name: "Claude",
      operations: [{ operation_id: "updateMe", status: 200 }],
    });
    expect(JSON.stringify(a["payload"])).not.toContain("たかもと");
  });

  it("K1516-API-016 入力の誤り（必須が無い・型が違う・知らない欄・必須が null）：isError と欄の名前・口は呼ばない・記録なし", async () => {
    const w = await world();
    const before = (await w.audits()).length;
    const cases: [Json, string][] = [
      [{}, "call_name"],
      [{ call_name: 5 }, "call_name"],
      [{ call_name: "x", extra: 1 }, "extra"],
      [{ call_name: null }, "call_name"],
    ];
    for (const [args, field] of cases) {
      const r = resultOf(await w.call("update_my_call_name", args));
      expect(r["isError"], JSON.stringify(args)).toBe(true);
      expect(textOf({ result: r }), JSON.stringify(args)).toContain(field);
    }
    const li = resultOf(await w.call("list_my_notifications", { limit: "5" }));
    expect(li["isError"]).toBe(true);
    expect(w.seen).toEqual([]);
    expect((await w.audits()).length).toBe(before);
  });

  it("K1516-API-017 プランでまとまりが閉じている：isError「いまのプランでは使えません（自分）」・口を呼ばない・判定はその会社とまとまりで 1 回", async () => {
    const w = await world();
    w.plan.closed.add("self");
    const r = resultOf(await w.call("update_my_call_name", { call_name: "x" }));
    expect(r["isError"]).toBe(true);
    expect(textOf({ result: r })).toBe("いまのプランでは使えません（自分）");
    expect(w.plan.calls).toEqual([[boss.tenantId, "self"]]);
    expect(w.seen).toEqual([]);
    // 閉じたまとまりの道具も一覧には出す（使えない訳を道具を呼んだ時に返す）
    const names = (resultOf(await w.rpc("tools/list"))["tools"] as Json[]).map((t) => t["name"]);
    expect(names).toContain("update_my_call_name");
  });

  it("K1516-API-018 プランの判定が落ちる：止める側（isError・E-PAGE-003 の文）・口を呼ばない", async () => {
    const w = await world();
    w.plan.down = true;
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = resultOf(await w.call("update_my_call_name", { call_name: "x" }));
      expect(r["isError"]).toBe(true);
      expect(textOf({ result: r })).toBe("Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）");
      expect(w.seen).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it("K1516-API-019 役割で断る（管理者の口を一般の人が）：本物の入口の 403 → isError「この操作をする権限がありません」・structuredContent に状態と番号・記録なし", async () => {
    const w = await world();
    const before = (await w.audits()).length;
    const r = resultOf(await w.call("create_stage_for_test", { name: "確認中" }, staff));
    expect(r["isError"]).toBe(true);
    expect(textOf({ result: r })).toBe("この操作をする権限がありません");
    expect(r["structuredContent"]).toEqual({ status: 403, code: "FORBIDDEN" });
    expect(w.seen).toEqual([]);
    expect((await w.audits()).length).toBe(before);
  });

  it("K1516-API-020 口の答え → 道具の答え（toResult）：401・403 の 3 種・404・409・422（欄つき）・429・500・503", async () => {
    const w = await world();
    const cases: [HookReply, string][] = [
      [{ status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } }, "Kaname へのつなぎが切れました。Claude の設定から Kaname をつなぎ直してください"],
      [{ status: 403, body: { error: "step_up_required", code: "STEP_UP_REQUIRED" } }, `この操作は Kaname で本人確認を取り直してから行ってください：${WEB}/`],
      [{ status: 403, body: { error: "mfa_required", code: "MFA_REQUIRED" } }, `Kaname でパスキーか 2 段階の確認を付けてから、もう一度お試しください：${WEB}/`],
      [{ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } }, "この操作をする権限がありません"],
      [{ status: 404, body: { error: "not_found", code: "E-PAGE-001" } }, "見つかりません（消されたか、見る権限がありません）"],
      [{ status: 409, body: { error: "conflict", code: "E-TKT-001", message: "自分を親にはできません" } }, "自分を親にはできません"],
      [
        { status: 422, body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field: "title", message: "題名を入れてください" }] } },
        "入力を受け付けられませんでした（title：題名を入れてください）",
      ],
      [{ status: 429, body: { error: "rate_limited", code: "RATE_LIMITED" } }, "混み合っています。1 分ほど待ってからもう一度お試しください"],
      [{ status: 500, body: { error: "internal", code: null } }, "Kaname で問題が起きました。少し待ってからもう一度お試しください（500）"],
      [{ status: 503, body: { error: "unavailable", code: "E-PAGE-003" } }, "Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）"],
    ];
    for (const [rep, text] of cases) {
      w.reply.current = rep;
      const r = resultOf(await w.call("list_my_notifications"));
      expect(r["isError"], String(rep.status)).toBe(true);
      expect(textOf({ result: r }), String(rep.status)).toBe(text);
      expect(r["structuredContent"]).toEqual({ status: rep.status, code: (rep.body as Json)["code"] ?? null });
    }
  });

  it("K1516-API-021 同意し直しが要る人：本物の入口の 403 E-AUTH-010 → isError「新しい利用規約に同意してから」とリンク", async () => {
    const w = await world({ terms: true });
    const r = resultOf(await w.call("list_my_notifications"));
    expect(r["isError"]).toBe(true);
    expect(textOf({ result: r })).toBe(`Kaname で新しい利用規約に同意してから、もう一度お試しください：${WEB}/`);
    expect(w.seen).toEqual([]);
  });

  it("K1516-API-022 中の口の上限（1 分に 1 回）：2 回目は本物の入口の 429 → isError「混み合っています」", async () => {
    const w = await world({ limits: { listNotifications: 1 } });
    expect(resultOf(await w.call("list_my_notifications"))["isError"]).toBe(false);
    const r = resultOf(await w.call("list_my_notifications"));
    expect(r["isError"]).toBe(true);
    expect(r["structuredContent"]).toEqual({ status: 429, code: "RATE_LIMITED" });
  });

  it("K1516-API-023 道具が operationIds に無い口を呼ぶ：口を呼ばず isError（E-PAGE-003 の文）・ログに道具の名前と口", async () => {
    const w = await world();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = resultOf(await w.call("sneaky_tool"));
      expect(r["isError"]).toBe(true);
      expect(textOf({ result: r })).toBe("Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）");
      expect(w.seen).toEqual([]);
      const logged = JSON.stringify(spy.mock.calls);
      expect(logged).toContain("sneaky_tool");
      expect(logged).toContain("updateMe");
    } finally {
      spy.mockRestore();
    }
  });

  it("K1516-API-024 道具が例外を投げる：isError（E-PAGE-003 の文）・ログは道具の名前と例外の種類だけ（例外の文を出さない）", async () => {
    const w = await world();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = resultOf(await w.call("throwing_tool"));
      expect(r["isError"]).toBe(true);
      expect(textOf({ result: r })).toBe("Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）");
      const logged = JSON.stringify(spy.mock.calls);
      expect(logged).toContain("throwing_tool");
      expect(logged).not.toContain("mcp-test-token-secret");
    } finally {
      spy.mockRestore();
    }
  });

  it("K1516-API-025 記録が書けない [残る]：変更は残り、道具の答えは成功のまま _meta に kaname/audit failed・ログに道具の名前（入力の字は出さない）", async () => {
    const audit = vi.fn(async () => {
      throw new Error("証跡を書けない");
    });
    const w = await world({ audit });
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = resultOf(await w.call("update_my_call_name", { call_name: "ひみつの呼び名" }));
      expect(r["isError"]).toBe(false);
      expect(r["_meta"]).toEqual({ "kaname/audit": "failed" });
      expect(w.seen.map((s) => s.op)).toEqual(["updateMe"]);
      expect(audit).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(spy.mock.calls);
      expect(logged).toContain("update_my_call_name");
      expect(logged).not.toContain("ひみつの呼び名");
    } finally {
      spy.mockRestore();
    }
  });

  it("K1516-API-026 2 人が同時に呼ぶ：中の口はそれぞれの人の文脈（混ざらない）", async () => {
    const w = await world();
    await Promise.all([w.call("list_my_notifications", {}, boss), w.call("list_my_notifications", {}, staff), w.call("list_my_notifications", {}, boss)]);
    const users = w.seen.map((s) => s.ctx.userId).sort();
    expect(users).toEqual([boss.id, boss.id, staff.id].sort());
  });

  it("K1516-API-027 MCP の外から /api/v1 を OAuth の鍵で叩いても、withMcpCall は解かない（401）。MCP の中の呼び出しだけが本人の文脈になる", async () => {
    const w = await world();
    const r = await w.raw({ path: "/api/v1/notifications", method: "GET", headers: { authorization: `Bearer ${tokenOf(boss)}` } });
    expect(r.status).toBe(401);
    expect(w.seen).toEqual([]);
    // ふつうの画面のログインは今までどおり解ける（withMcpCall は中の resolver に渡す）
    const ok = await w.raw({ path: "/api/v1/notifications", method: "GET", headers: { authorization: `Bearer fake:member:${boss.tenantId}:${boss.id}` } });
    expect(ok.status).toBe(200);
  });

  it("K1516-API-028 本文が長い答え：content の字は 24000 字で切って印・structuredContent は全部", async () => {
    const w = await world();
    const rows = Array.from({ length: 2000 }, (_, i) => ({ id: `n${i}`, title: "長い知らせの題名".repeat(3) }));
    w.reply.current = { status: 200, body: { data: rows } };
    const r = resultOf(await w.call("list_my_notifications"));
    const text = (r["content"] as Json[])[0]!["text"] as string;
    expect(text.length).toBeLessThanOrEqual(24000 + 40);
    expect(text.endsWith("…（長いので省略。全部は structuredContent に）")).toBe(true);
    expect((r["structuredContent"] as Json)["data"]).toHaveLength(2000);
  });
});

describe("K-1516 道具の型と集め", () => {
  it("K1516-API-029 buildRegistry が止める：名前の形・名前の重なり・契約に無い口・社内の人の口でない・本人確認 always・まとまりとカードの値・読むだけで GET 以外・読むだけで戻せない", async () => {
    const m = await mods();
    const base = defaultTools(m)[0];
    const bad: [Any, RegExp][] = [
      [{ ...base, name: "Bad-Name" }, /名前の形/],
      [{ ...base, operationIds: ["noSuchOp"] }, /契約に無い口/],
      [{ ...base, operationIds: [] }, /口が無い/],
      [{ ...base, operationIds: ["listOpsWorkspaces"] }, /社内の人の口でない/],
      [{ ...base, operationIds: ["updateMemberRole"], readOnly: false }, /本人確認 always/],
      [{ ...base, group: "admin" }, /まとまり/],
      [{ ...base, card: "board" }, /カード/],
      [{ ...base, operationIds: ["updateMe"] }, /読むだけ/],
      [{ ...base, destructive: true }, /読むだけ/],
    ];
    for (const [t, re] of bad) expect(() => m.gate.buildRegistry([[t]]), JSON.stringify(t.name ?? "") + String(re)).toThrow(re);
    expect(() => m.gate.buildRegistry([[base], [{ ...base }]])).toThrow(/重なる/);
    const ok = m.gate.buildRegistry([[base], []]);
    expect([...ok.keys()]).toEqual(["list_my_notifications"]);
    expect("abc".match(m.types.TOOL_NAME_RE)).not.toBeNull();
    expect("ab".match(m.types.TOOL_NAME_RE)).toBeNull();
  });

  it("K1516-API-030 トグルの 12 のまとまり（鍵と名前と並び）は K-1517 の MCP_GROUPS・MCP_GROUP_INFO から作る（2 か所に持たない）", async () => {
    const m = await mods();
    const billing = (await import("@kaname/billing")) as Any;
    expect(m.types.TOGGLE_GROUPS.map((g: Any) => g.key)).toEqual([...billing.MCP_GROUPS]);
    expect(m.types.TOGGLE_GROUPS.map((g: Any) => g.label)).toEqual(billing.MCP_GROUPS.map((k: string) => billing.MCP_GROUP_INFO[k].label));
    expect(m.types.TOGGLE_GROUPS).toEqual([
      { key: "view", label: "見る" },
      { key: "create", label: "作る" },
      { key: "update", label: "更新" },
      { key: "talk", label: "話す" },
      { key: "record", label: "記録" },
      { key: "handover", label: "渡す" },
      { key: "run", label: "実行" },
      { key: "knowledge", label: "知識" },
      { key: "conversation", label: "会話" },
      { key: "self", label: "自分" },
      { key: "settings_read", label: "設定の読み" },
      { key: "settings_write", label: "設定の変更" },
    ]);
  });

  it("K1516-API-031 カードの名前と ui:// の住所（5 枚）", async () => {
    const m = await mods();
    expect(m.uris.CARD_NAMES).toEqual(["list", "ticket", "confirm", "run", "log"]);
    expect(m.uris.CARD_URIS).toEqual({
      list: "ui://kaname/card/list",
      ticket: "ui://kaname/card/ticket",
      confirm: "ui://kaname/card/confirm",
      run: "ui://kaname/card/run",
      log: "ui://kaname/card/log",
    });
    expect(m.uris.CARD_MIME).toBe("text/html;profile=mcp-app");
  });

  it("K1516-API-032 resources/list は 5 枚・resources/read は作ったカードの HTML・無いカードと知らない住所は -32002", async () => {
    const w = await world();
    const list = resultOf(await w.rpc("resources/list"))["resources"] as Json[];
    expect(list.map((r) => r["uri"])).toEqual(["list", "ticket", "confirm", "run", "log"].map((n) => `ui://kaname/card/${n}`));
    for (const r of list) expect(r["mimeType"]).toBe("text/html;profile=mcp-app");
    const read = resultOf(await w.rpc("resources/read", { uri: "ui://kaname/card/list" }));
    expect(read["contents"]).toEqual([{ uri: "ui://kaname/card/list", mimeType: "text/html;profile=mcp-app", text: "<!doctype html><p>一覧のカード</p>" }]);
    expect((await w.rpc("resources/read", { uri: "ui://kaname/card/run" }))["error"]).toMatchObject({ code: -32002 });
    expect((await w.rpc("resources/read", { uri: "https://evil.example/x" }))["error"]).toMatchObject({ code: -32002 });
  });

  it("K1516-API-033 道具の集めは生成物：all.generated.ts の MCP_TOOL_MODULES を本物のサーバーが buildRegistry に渡す", async () => {
    const g = await import(join(SRC, "tools", "all.generated.ts"));
    expect(Array.isArray(g.MCP_TOOL_MODULES)).toBe(true);
    const m = await mods();
    expect(() => m.gate.buildRegistry(g.MCP_TOOL_MODULES)).not.toThrow();
    const { readFileSync } = await import("node:fs");
    const server = readFileSync(join(HERE, "..", "..", "src", "server.ts"), "utf8");
    expect(server).toMatch(/registerMcp\(/);
    expect(server).toMatch(/MCP_TOOL_MODULES/);
    expect(server).toMatch(/withMcpCall\(/);
  });
  it("K1516-API-034 中の呼び出しの頭：道具が渡した idempotency-key だけを口に渡す（ほかの頭は落とす）", async () => {
    const w = await world();
    const r = resultOf(await w.call("update_with_key"));
    expect(r["isError"]).toBe(false);
    expect(w.seen).toHaveLength(1);
    expect(w.seen[0]!.headers).toEqual({ "idempotency-key": "draft-0001", "x-evil": undefined });
  });
});
