// K-1516 の MCP の口の試験の土台（mcp-core.test.ts が使う・道具の葉の試験も使える）。
// 本物の DB（f）・本物の入口（createApp と op.ts）に MCP の口（registerMcp）を付け、鍵の確かめ（K-1514）とプランの可否（K-1517）は偽の港を差す。
// 口の振る舞いは試験の hooks の before（listNotifications・updateMe・createTicketStage・getMe・findSimilarKnowledge）。src のモジュールは呼ばれた時に動的 import で読む。
//   本物の鍵の確かめ（oauth: true）：K-1514 の createOAuthTokenCheck を route.ts の principalOf で包む（本物のサーバーと同じ）。鍵は oauthKey(人) が K-1514 の表に置く
// MCP の道具の葉の試験の土台はこれ 1 つ（PM14 の決め P1）。足りない物は .ticket-flow/out/v1.0.5/fix/harness-needs.md に書き、K-1516 がここに足す。
//   送り（ToolContext.send・A1）：API の住所（API）の下は同じプロセスのアプリへ（mounts で口の外の受け口を差す）・外は偽の sendOut（sent に残す）
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。
import { createHash, randomBytes } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { expect, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { createRepository } from "@kaname/db/repository";
import type { TenantContext } from "@kaname/db/context";
import type { Hook, HookReply } from "../../src/contract/deps.js";
import type { Fixture, Person } from "../features/fixture.js";

const HERE = dirname(fileURLToPath(import.meta.url));
export const SRC = join(HERE, "..", "..", "src", "mcp");
export const WEB = "https://app.kaname.test";
export const API = "https://api.kaname.test";
export const PRM = `${API}/.well-known/oauth-protected-resource/mcp`;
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
  /** 鍵なしで POST /mcp（401 を見る） */
  postAnon: (body: unknown) => Promise<Response>;
  raw: (init: RequestInit & { path?: string }) => Promise<Response>;
  rpc: (method: string, params?: unknown, who?: Person) => Promise<Json>;
  call: (name: string, args?: unknown, who?: Person) => Promise<Json>;
  /** 道具の run を /mcp を通さずに直に呼ぶ（鍵・プラン・入力の確かめ・記録を通らない）。api を省くと本物の入口をその人の文脈で通る createCallApi（calls に残る） */
  run: (name: string, input?: Json, who?: Person, api?: Any) => Promise<Json>;
  /** 鍵を後から足す（後で作った人・別の会社の人） */
  addPeople: (more: readonly Person[]) => void;
  /** 試験の hooks（listNotifications・updateMe・createTicketStage）が受けた物 */
  seen: { op: string; ctx: TenantContext; input: unknown; headers: Record<string, string | undefined> }[];
  /** 道具が api に渡した要求（呼んだ順・道具の名前・口・ApiCall をそのまま・答えの状態） */
  calls: { tool: string; op: string; call: Any; status: number | null }[];
  /** closed はまとまり（全部の会社）か「<tenantId>|<まとまり>」（その会社だけ） */
  plan: { calls: [string, string][]; closed: Set<string>; down: boolean };
  verify: ReturnType<typeof vi.fn>;
  reply: { current: HookReply };
  /** mcp.tool_call の行（「Claude から」の印・P4）。tenant を省くと mcpWorld の会社 */
  audits: (tenant?: string) => Promise<Json[]>;
  /** 外へ送った物（ToolContext.send の API の住所の外・偽の sendOut が残す） */
  sent: { tenantId: string; url: string; method: string; contentType: string | null; size: number }[];
  /** 中の口の 1 分の上限（createApp に渡した物と同じ物。後から書き替えてよい） */
  limits: Record<string, number>;
  app: Any;
  /** oauth: true のとき：その人の鍵を K-1514 の表（oauth_clients・oauth_grants・oauth_tokens）に置き、ログインの印と所属をそろえて鍵の字を返す。以後 post・rpc・call はこの鍵で送る */
  oauthKey: (p: Person) => Promise<string>;
  /** oauth: true で開いた認証の接続を閉じる */
  close: () => Promise<void>;
  /** その人の鍵の確かめのしかたを替える（K-1601・つなぎの confirm_mode。以後の addPeople でも残る） */
  setConfirmMode: (p: Person, mode: "ask" | "all") => void;
}

/** 鍵ごとの人の形（既定は役 member・同意し直しなし・付けるまでなし） */
export interface KeyShape {
  role?: TenantContext["role"];
  terms?: boolean;
  mfa?: boolean;
  clientName?: string;
  /** 人の状態（K-1514 の確かめの state・A6）。無ければふつう */
  state?: "member_suspended" | "workspace_stopped" | "workspace_suspended";
  /** つなぎの確かめのしかた（K-1601）。無ければ ask（毎回確かめる） */
  confirmMode?: "ask" | "all";
}

export interface WorldOptions {
  tools?: (m: Any) => Any[];
  audit?: Any;
  /** 全員を同意し直しの人にする（人ごとは keys） */
  terms?: boolean;
  /** 人ごとの鍵の形（鍵は Person.id。役 client のゲスト・同意し直しの人など） */
  keys?: Record<string, KeyShape>;
  limits?: Record<string, number>;
  /** 本物の口の hooks（makeFixture の hooks・register.make の答えなど）。試験の hooks 3 つに重ねる（同じ名前はこちら） */
  hooks?: Record<string, Hook>;
  /** 既に作ったアプリに MCP の口だけを付ける（resolve は withMcpCall で包んでおく）。このとき hooks はそのアプリの hooks（501 の判定に使う） */
  app?: Any;
  /** 口の外の受け口を道に差す（例 { "/api/uploads": inquiryUploadRoute(...) }）。ToolContext.send の API の住所の下はここに届く */
  mounts?: Record<string, Any>;
  /** 口の住所（ToolContext.send がアプリへ送る頭）。既定は API。口の hooks の config.baseUrl と揃える（K-1537 の上げる先 upload_url） */
  apiBaseUrl?: string;
  /** 外へ送る港（本物は関門 C1 の executeAction）。既定は sent に残して 200・体 null */
  sendOut?: Any;
  /** 鍵の確かめを本物（K-1514 の createOAuthTokenCheck → route.ts の principalOf）にする。keys・terms は効かない（状態は DB から） */
  oauth?: boolean;
}

/** MCP の口を付けたアプリ（f の DB・people の鍵）。tools は試験の道具（modules の形）。o で港（audit・sendOut・limits・hooks・app）を差し替える */
export async function mcpWorld(
  f: Fixture,
  tenantId: string,
  people: readonly Person[],
  o: WorldOptions = {},
): Promise<World> {
  const m = await mods();
  const repo = await createRepository(f.pool);
  const seen: World["seen"] = [];
  const calls: World["calls"] = [];
  const reply = {
    current: { status: 200, body: { data: [{ id: "n1", title: "知らせ" }], next_cursor: null } } as HookReply,
  };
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
    getMe: record("getMe", () => ({ status: 200, body: { data: { id: "me" } } })),
    findSimilarKnowledge: record("findSimilarKnowledge", () => ({ status: 200, body: { data: [] } })),
    ...(o.hooks ?? {}),
  };
  const limits = o.limits ?? {};
  const web = async (h: Headers) => {
    const t = /^Bearer fake:member:([0-9a-f-]{36}):([0-9a-f-]{36})$/.exec(h.get("authorization") ?? "");
    return t
      ? {
          ctx: { tenantId: t[1]!, userId: t[2]!, role: "member" as const, stepUpAt: null },
          sessionId: "",
          authUserId: "",
          termsPending: false,
        }
      : null;
  };
  const app =
    o.app ??
    createApp({
      version: "test",
      repo,
      resolve: m.route.withMcpCall(web),
      contract: { hooks, limits },
    });
  for (const [path, sub] of Object.entries(o.mounts ?? {})) app.route(path, sub);
  const principals = new Map<string, Any>();
  const modes = new Map<string, "ask" | "all">();
  const principalOf = (p: Person) => {
    const k: KeyShape = o.keys?.[p.id] ?? {};
    return {
      resolved: {
        ctx: { tenantId: p.tenantId, userId: p.id, role: k.role ?? "member", stepUpAt: null },
        sessionId: "",
        authUserId: "",
        termsPending: k.terms ?? o.terms === true,
        mfaPending: k.mfa ?? false,
        tenantStopped: false,
      },
      clientId: "https://claude.ai/oauth/claude-code-client-metadata",
      clientName: k.clientName ?? "Claude",
      confirmMode: modes.get(p.id) ?? k.confirmMode ?? "ask",
      ...(k.state ? { state: k.state } : {}),
    };
  };
  const addPeople: World["addPeople"] = (more) => {
    for (const p of more) principals.set(tokenOf(p), principalOf(p));
  };
  addPeople(people);
  const setConfirmMode: World["setConfirmMode"] = (p, mode) => {
    modes.set(p.id, mode);
    addPeople([p]);
  };
  // K-1514 の createOAuthTokenCheck と同じ形：頭を受けて人か null。oauth: true なら本物の確かめを principalOf で包む
  let authPool: pg.Pool | null = null;
  let check: ((h: Headers) => Promise<Any>) | null = null;
  if (o.oauth) {
    const { createOAuthTokenCheck } = (await import("@kaname/auth")) as Any;
    authPool = new pg.Pool({
      connectionString: process.env["DATABASE_URL"]!.replace(/\/\/[^@]*@/, "//kaname_auth:kaname_auth@"),
      max: 2,
    });
    check = createOAuthTokenCheck({ authPool, baseURL: API });
  }
  const verify = vi.fn(async (h: Headers) => {
    if (check) {
      const r = await check(h);
      return r ? m.route.principalOf(r) : null;
    }
    return principals.get((h.get("authorization") ?? "").replace(/^Bearer /, "")) ?? null;
  });
  const oauthKeys = new Map<string, string>();
  const oauthKey: World["oauthKey"] = async (p) => {
    const au =
      (await f.admin.query<{ a: string | null }>("select auth_user_id as a from members where id = $1", [p.id])).rows[0]
        ?.a ?? `au-k1516-${randomBytes(6).toString("hex")}`;
    await f.admin.query("update members set auth_user_id = $2 where id = $1 and auth_user_id is null", [p.id, au]);
    await f.admin.query(
      "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, $3, 'member', 'active') on conflict (tenant_id, member_id) do update set auth_user_id = coalesce(tenant_memberships.auth_user_id, excluded.auth_user_id)",
      [p.tenantId, p.id, au],
    );
    const client = `https://claude.ai/oauth/k1516-${randomBytes(4).toString("hex")}.json`;
    await f.admin.query(
      "insert into kaname_auth.oauth_clients (id, kind, name, redirect_uris) values ($1, 'cimd', 'Claude', $2)",
      [client, ["https://claude.ai/api/mcp/auth_callback"]],
    );
    const grant = (
      await f.admin.query<{ id: string }>(
        "insert into kaname_auth.oauth_grants (id, tenant_id, member_id, client_id, client_name, scope, resource) values (gen_random_uuid(), $1, $2, $3, 'Claude', 'kaname', $4) returning id",
        [p.tenantId, p.id, client, `${API}/mcp`],
      )
    ).rows[0]!.id;
    const token = `kma_${randomBytes(32).toString("base64url")}`;
    await f.admin.query(
      "insert into kaname_auth.oauth_tokens (token_hash, grant_id, kind, expires_at) values ($1, $2, 'access', now() + interval '1 hour')",
      [createHash("sha256").update(token).digest("hex"), grant],
    );
    oauthKeys.set(p.id, token);
    return token;
  };
  const keyOf = (p: Person) => oauthKeys.get(p.id) ?? tokenOf(p);
  const close: World["close"] = async () => {
    await authPool?.end();
  };
  const plan = { calls: [] as [string, string][], closed: new Set<string>(), down: false };
  // K-1517 の mcpPlanGate を本物のサーバーが包む形：人とまとまりを受けて真偽（まとまりだけ＝全部の会社・「会社|まとまり」＝その会社だけ）
  const planAllows = async (p: Any, group: string) => {
    const t = p.resolved.ctx.tenantId as string;
    plan.calls.push([t, group]);
    if (plan.down) throw new Error("プランの表を読めない");
    return !plan.closed.has(group) && !plan.closed.has(`${t}|${group}`);
  };
  const sent: World["sent"] = [];
  // 外へ送る港（K-1516 の McpSendOut）：人と URL と送る物を受けて口の答えの形
  const sendOut =
    o.sendOut ??
    (async (p: Any, url: string, init: Any) => {
      sent.push({
        tenantId: p.resolved.ctx.tenantId,
        url,
        method: init.method,
        contentType: init.headers?.["content-type"] ?? null,
        size: init.body ? init.body.byteLength : 0,
      });
      return { status: 200, body: null };
    });
  // 道具が api に渡した要求を calls に残す（中身は変えない）
  const recorded = (name: string, api: Any) => async (op: string, call?: Any) => {
    const row: World["calls"][number] = { tool: name, op, call: call ?? {}, status: null };
    calls.push(row);
    const r = await api(op, call);
    row.status = r?.status ?? null;
    return r;
  };
  const tools = (o.tools ? o.tools(m) : defaultTools(m)).map((t: Any) => ({
    ...t,
    run: (input: Json, api: Any, ctx: Any) => t.run(input, recorded(t.name, api), ctx),
  }));
  const routeOptions = {
    tools: m.gate.buildRegistry([tools]),
    implemented: m.gate.implementedBy(o.app ? (o.hooks ?? {}) : hooks, repo),
    planAllows,
    audit: o.audit ?? m.gate.recordAudit(f.pool),
    verifyToken: verify,
    loadCard: async (name: string) => (name === "list" ? "<!doctype html><p>一覧のカード</p>" : null),
    webBaseUrl: WEB,
    apiBaseUrl: o.apiBaseUrl ?? API,
    sendOut,
    resourceMetadataUrl: PRM,
    allowedOrigins: ["https://claude.ai", WEB],
    version: "test",
  };
  m.route.registerMcp(app, routeOptions);
  const raw: World["raw"] = (init) => Promise.resolve(app.request(`http://localhost${init.path ?? "/mcp"}`, init));
  const headersOf = (extra: Record<string, string>) => ({
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    ...extra,
  });
  const bodyOf = (body: unknown) => (typeof body === "string" ? body : JSON.stringify(body));
  const post: World["post"] = (body, headers = {}) =>
    raw({
      method: "POST",
      headers: headersOf({ authorization: `Bearer ${keyOf(people[0]!)}`, ...headers }),
      body: bodyOf(body),
    });
  const postAnon: World["postAnon"] = (body) => raw({ method: "POST", headers: headersOf({}), body: bodyOf(body) });
  let n = 0;
  const rpc: World["rpc"] = async (method, params, who = people[0]!) => {
    const r = await post(
      { jsonrpc: "2.0", id: ++n, method, ...(params === undefined ? {} : { params }) },
      { authorization: `Bearer ${keyOf(who)}` },
    );
    expect(r.status, `${method} の HTTP`).toBe(200);
    return (await r.json()) as Json;
  };
  const call: World["call"] = async (name, args = {}, who = people[0]!) => {
    const j = await rpc("tools/call", { name, arguments: args }, who);
    return j;
  };
  // route.ts の createCallApi（中の呼び出し）と toolContext（道具の ctx）をそのまま使う
  const run: World["run"] = async (name, input = {}, who = people[0]!, api) => {
    const t = tools.find((x: Any) => x.name === name);
    if (!t) throw new Error(`試験の道具に無い：${name}`);
    const p = principals.get(tokenOf(who)) ?? principalOf(who);
    const inner = api ?? m.route.createCallApi(app, p, t.operationIds);
    return (await t.run(input, inner, m.route.toolContext(app, routeOptions, p))) as Json;
  };
  const audits: World["audits"] = async (tenant = tenantId) =>
    (
      await f.admin.query(
        "select actor_member_id, actor_role, target_type, target_id, payload from audit_events where action = 'mcp.tool_call' and tenant_id = $1 order by occurred_at",
        [tenant],
      )
    ).rows as Json[];
  return {
    m,
    post,
    postAnon,
    raw,
    rpc,
    call,
    run,
    addPeople,
    seen,
    calls,
    plan,
    verify,
    reply,
    audits,
    sent,
    limits,
    app,
    oauthKey,
    close,
    setConfirmMode,
  };
}

/** 試験の道具：読む 1・書く 2・管理者の口 1・501 の口 1・申し出ていない口を呼ぶ 1・例外 1・GET だけの書く道具 1・住所 2・送り 1・識別子 1・自分の取得 1・自分の取得とほかの口 1・書かない POST 1 */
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
      inputSchema: {
        type: "object",
        properties: { limit: { type: "integer", description: "件数" } },
        additionalProperties: false,
      },
      run: async (input: Json, api: Any) =>
        toResult(
          await api("listNotifications", input.limit === undefined ? {} : { query: { limit: String(input.limit) } }),
          WEB,
        ),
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
      inputSchema: {
        type: "object",
        properties: { call_name: { type: "string" } },
        required: ["call_name"],
        additionalProperties: false,
      },
      run: async (input: Json, api: Any) =>
        toResult(await api("updateMe", { body: { call_name: input.call_name } }), WEB),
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
        toResult(
          await api("updateMe", {
            body: { call_name: "x" },
            headers: { "idempotency-key": "draft-0001", "x-evil": "1" },
          }),
          WEB,
        ),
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
      inputSchema: {
        type: "object",
        properties: { name: { type: "string" } },
        required: ["name"],
        additionalProperties: false,
      },
      run: async (input: Json, api: Any) =>
        toResult(await api("createTicketStage", { body: { name: input.name } }), WEB),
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
      run: async (_i: Json, api: Any) =>
        toResult(await api("getTicket", { params: { id: "00000000-0000-4000-8000-000000000000" } }), WEB),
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
    {
      // 下書き（確かめのカードを出すだけ）：書く道具だが GET の口しか呼ばない → 記録しない（A5）
      name: "preview_only",
      title: "下書きを見せる",
      description: "GET の口だけを呼ぶ書く道具",
      operationIds: ["listNotifications"],
      readOnly: false,
      destructive: false,
      group: "self",
      card: "confirm",
      inputSchema: { type: "object", properties: {} },
      run: async (_i: Json, api: Any, ctx: Any) => toResult(await api("listNotifications"), ctx.openLink("/")),
    },
    {
      // Kaname の住所は ctx.openLink(path) だけで作る（P3）
      name: "link_tool",
      title: "住所を作る",
      description: "openLink の答えを返す",
      operationIds: ["listNotifications"],
      readOnly: true,
      destructive: false,
      group: "self",
      card: null,
      inputSchema: { type: "object", properties: {} },
      run: async (_i: Json, _api: Any, ctx: Any) => ({
        content: [{ type: "text", text: "ok" }],
        structuredContent: { links: [ctx.openLink(""), ctx.openLink("/"), ctx.openLink("/tickets?new=1&draft=d1")] },
      }),
    },
    {
      name: "bad_link_tool",
      title: "外の住所を作ろうとする",
      description: "openLink に外の URL を渡す",
      operationIds: ["listNotifications"],
      readOnly: true,
      destructive: false,
      group: "self",
      card: null,
      inputSchema: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
        additionalProperties: false,
      },
      run: async (input: Json, _api: Any, ctx: Any) => ({
        content: [{ type: "text", text: ctx.openLink(input.path as string) }],
      }),
    },
    {
      // 関門を通す送り（A1）：API の住所の下は同じプロセス・外は sendOut
      name: "send_tool",
      title: "送る",
      description: "ctx.send で送る",
      operationIds: ["updateMe"],
      readOnly: false,
      destructive: false,
      group: "self",
      card: null,
      inputSchema: {
        type: "object",
        properties: { url: { type: "string" }, method: { type: "string" } },
        required: ["url", "method"],
        additionalProperties: false,
      },
      run: async (input: Json, _api: Any, ctx: Any) => {
        const r = await ctx.send(input.url, {
          method: input.method,
          headers: { "content-type": "application/octet-stream" },
          body: new Uint8Array([1, 2, 3]),
        });
        return {
          content: [{ type: "text", text: String(r.status) }],
          structuredContent: { status: r.status, body: r.body },
        };
      },
    },
    {
      // 識別子の入力（format uuid）：前後の空白を外してから形を確かめる（P5）
      name: "echo_ticket_id",
      title: "チケットの id を返す",
      description: "受けた ticket_id を返す（口は呼ばない）",
      operationIds: ["listNotifications"],
      readOnly: true,
      destructive: false,
      group: "view",
      card: null,
      inputSchema: {
        type: "object",
        properties: {
          ticket_id: { type: "string", description: "チケットの uuid" },
          ticket_ids: { type: "array", items: { type: "string" }, description: "チケットの uuid の並び" },
          note: { type: "string", description: "メモ（識別子でない）" },
          // 印が items.description にだけ在る並び（並びそのものの description には無い・P13 の足し・K1516-API-038）
          stage_ids: { type: "array", items: { type: "string", description: "段の uuid" }, description: "段の並び" },
        },
        required: ["ticket_id"],
        additionalProperties: false,
      },
      run: async (input: Json) => ({
        content: [{ type: "text", text: "ok" }],
        structuredContent: {
          ticket_id: input.ticket_id,
          ...(input.ticket_ids ? { ticket_ids: input.ticket_ids } : {}),
          ...(input.stage_ids ? { stage_ids: input.stage_ids } : {}),
          ...(input.note !== undefined ? { note: input.note } : {}),
        },
      }),
    },
    {
      // 自分の取得（getMe だけの道具）：人の状態・同意し直し・付けるまででも通す（A6）
      name: "whoami_for_test",
      title: "自分を読む",
      description: "getMe だけを呼ぶ",
      operationIds: ["getMe"],
      readOnly: true,
      destructive: false,
      group: "self",
      card: null,
      inputSchema: { type: "object", properties: {} },
      run: async (_i: Json, api: Any) => toResult(await api("getMe"), WEB),
    },
    {
      // getMe とほかの口を持つ道具（A6・K1516-API-041）：operationIds が「全部」STATE_OPEN_OPS の中でないので、止められた人は口を呼ばずに断る
      // （「getMe を 1 つでも含めば通す」「主の口が getMe なら通す」の実装では getMe が呼ばれて赤）
      name: "me_then_update_for_test",
      title: "自分を読んでから直す",
      description: "getMe の後に updateMe を呼ぶ",
      operationIds: ["getMe", "updateMe"],
      readOnly: false,
      destructive: false,
      group: "self",
      card: null,
      inputSchema: { type: "object", properties: {} },
      run: async (_i: Json, api: Any) => {
        await api("getMe");
        return toResult(await api("updateMe", { body: { call_name: "x" } }), WEB);
      },
    },
    {
      // 書かない POST（P12）：readOnly true で許し、2xx でも記録しない
      name: "find_similar_for_test",
      title: "似たページを探す",
      description: "書かない POST を呼ぶ読む道具",
      operationIds: ["findSimilarKnowledge"],
      readOnly: true,
      destructive: false,
      group: "knowledge",
      card: null,
      inputSchema: { type: "object", properties: {} },
      run: async (_i: Json, api: Any) => toResult(await api("findSimilarKnowledge", { body: { title: "x" } }), WEB),
    },
  ];
}

export const resultOf = (j: Json) => j["result"] as Json;
export const textOf = (j: Json) => ((resultOf(j)["content"] as Json[])[0]!["text"] as string) ?? "";
