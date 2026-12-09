// MCP の口 POST /mcp（K-1516・D-191.5）と、道具が中の口を呼ぶ形。
//   鍵の確かめは K-1514 の createOAuthTokenCheck を principalOf で包んだ港（verifyToken）。/api の外に置き、401 に RFC 9728 の頭を付ける。
//   中の呼び出しは HTTP に出ず app.request() で同じアプリへ。そのとき mcpCallStore に確かめた人を入れ、withMcpCall が入口の文脈を解く
//   （判定は入口 op.ts の 1 か所）。外から /api/v1 を同じ鍵で叩いても、店が空なので解けない。
import { AsyncLocalStorage } from "node:async_hooks";
import type { Context, Hono } from "hono";
import { ENDPOINTS, type EndpointDef } from "@kaname/contracts";
import type { Resolved } from "@kaname/auth/resolver";
import type { TenantContext } from "@kaname/db/context";
import type { Vars } from "../middleware/tenant.js";
import { webRoot } from "./gate.js";
import { PROTOCOL_VERSIONS, createMcpServer, type RpcMessage } from "./server.js";
import {
  McpToolBug,
  type ApiReply,
  type CallApi,
  type CardLoader,
  type McpAudit,
  type McpPlanCheck,
  type McpPrincipal,
  type McpPrincipalState,
  type McpSendOut,
  type McpTokenVerifier,
  type McpTool,
  type SendInit,
  type ToolContext,
} from "./types.js";

/** 中の呼び出しの間だけ、確かめた人を持つ店 */
export const mcpCallStore = new AsyncLocalStorage<McpPrincipal>();

/** 入口の resolver を包む：MCP の中の呼び出し（店に人が居る）ならその人の Resolved、ほかは今までどおり */
export function withMcpCall(
  inner: (headers: Headers) => Promise<Resolved | null>,
): (headers: Headers) => Promise<Resolved | null> {
  return async (h) => mcpCallStore.getStore()?.resolved ?? inner(h);
}

/** K-1514 の createOAuthTokenCheck の答え（頭 → 人）。形は K-1514 の md「MCP の口が使う関数」 */
export interface OAuthResolved {
  ctx: TenantContext;
  grantId: string;
  clientId: string;
  clientName: string;
  scope: string;
  termsPending: boolean;
  mfaPending: boolean;
  state: "ok" | McpPrincipalState;
}

/** K-1514 の確かめの答えを MCP の人に包む。運営の止めは route.ts（server.ts の人の状態）で断るので tenantStopped は false で渡す（A6） */
export function principalOf(r: OAuthResolved): McpPrincipal {
  return {
    resolved: {
      ctx: r.ctx,
      sessionId: "",
      authUserId: "",
      termsPending: r.termsPending,
      mfaPending: r.mfaPending,
      tenantStopped: false,
    },
    clientId: r.clientId,
    clientName: r.clientName,
    ...(r.state === "ok" ? {} : { state: r.state }),
  };
}

export interface McpRouteOptions {
  tools: ReadonlyMap<string, McpTool>;
  implemented: (op: string) => boolean;
  planAllows: McpPlanCheck;
  audit: McpAudit;
  verifyToken: McpTokenVerifier;
  loadCard: CardLoader;
  webBaseUrl: string;
  apiBaseUrl: string;
  sendOut: McpSendOut;
  resourceMetadataUrl: string;
  allowedOrigins: readonly string[];
  version: string;
}

/** 体の上限（Vercel の体の上限 4.5MB） */
export const MAX_BODY_BYTES = 4_718_592;
const TOKEN_RE = /^[A-Za-z0-9._~+/=-]{16,512}$/;
const INTERNAL = "http://mcp.internal";
const BY_OP: ReadonlyMap<string, EndpointDef> = new Map(ENDPOINTS.map((e) => [e.operationId, e]));

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

async function replyOf(res: Response): Promise<ApiReply> {
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  return { status: res.status, body };
}

type RequestApp = Pick<Hono<Vars>, "request">;

/** 中の呼び出し：その人の文脈で本物の入口を通す。operationIds の外の口・足りない道の値は McpToolBug（口を呼ばない） */
export function createCallApi(app: RequestApp, principal: McpPrincipal, operationIds: readonly string[]): CallApi {
  const allowed = new Set(operationIds);
  return async (op, call = {}) => {
    if (!allowed.has(op)) throw new McpToolBug("申し出ていない口を呼んだ", op);
    const def = BY_OP.get(op);
    if (!def) throw new McpToolBug("契約に無い口", op);
    const path = def.path.replace(/:([A-Za-z_]+)/g, (_m, name: string) => {
      const v = call.params?.[name];
      if (v === undefined) throw new McpToolBug(`道の値 ${name} が無い`, op);
      return encodeURIComponent(v);
    });
    const qs = call.query ? new URLSearchParams(call.query).toString() : "";
    const key = call.headers?.["idempotency-key"];
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "x-screen-id": "mcp",
      ...(key ? { "idempotency-key": key } : {}),
    };
    const init: RequestInit = {
      method: def.method,
      headers,
      ...(call.body !== undefined && def.method !== "GET" ? { body: JSON.stringify(call.body) } : {}),
    };
    const res = await mcpCallStore.run(principal, () => app.request(`${INTERNAL}${path}${qs ? `?${qs}` : ""}`, init));
    return replyOf(res);
  };
}

const SEND_KEYS = new Set(["method", "headers", "body"]);

function sendProblem(url: string, init: SendInit): string | null {
  if (!isRecord(init)) return "送る物の形";
  if (Object.keys(init).some((k) => !SEND_KEYS.has(k))) return "送る物の鍵";
  if (init.method !== "PUT" && init.method !== "POST") return "送る method";
  if (
    init.headers !== undefined &&
    (!isRecord(init.headers) || Object.keys(init.headers).some((k) => k !== "content-type"))
  )
    return "送る頭";
  if (init.body !== undefined && !(init.body instanceof Uint8Array)) return "送る体";
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "送る先の形";
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "送る先の形";
  return null;
}

/** 道具の文脈（要求ごと）：画面の住所（openLink）と関門を通す送り（send） */
export function toolContext(
  app: RequestApp,
  o: Pick<McpRouteOptions, "webBaseUrl" | "apiBaseUrl" | "sendOut">,
  p: McpPrincipal,
): ToolContext {
  const web = webRoot(o.webBaseUrl);
  const api = webRoot(o.apiBaseUrl);
  const openLink = (path: string): string => {
    if (path === "") return `${web}/`;
    if (!path.startsWith("/") || path.startsWith("//") || path.includes("://") || path.includes("\\"))
      throw new McpToolBug("Kaname の住所の形でない");
    return `${web}${path}`;
  };
  const send = async (url: string, init: SendInit): Promise<ApiReply> => {
    const bad = sendProblem(url, init);
    if (bad) throw new McpToolBug(`送れない（${bad}）`);
    if (!url.startsWith(`${api}/`)) return o.sendOut(p, url, init);
    // 口の住所の下：同じプロセスのアプリへ（鍵と人を渡さない・受け口は印と署名で判定する）
    const ct = init.headers?.["content-type"];
    const res = await mcpCallStore.exit(() =>
      app.request(`${INTERNAL}${url.slice(api.length)}`, {
        method: init.method,
        headers: ct ? { "content-type": ct } : {},
        ...(init.body ? { body: new Uint8Array(init.body) } : {}),
      }),
    );
    return replyOf(res);
  };
  return {
    tenantId: p.resolved.ctx.tenantId ?? "",
    memberId: p.resolved.ctx.userId ?? "",
    clientName: p.clientName,
    openLink,
    send,
  };
}

const rpcError = (id: unknown, code: number, message: string) => ({
  jsonrpc: "2.0" as const,
  id: typeof id === "string" || typeof id === "number" ? id : null,
  error: { code, message },
});

/** /mcp を app に付ける（POST の順：Origin → 版の頭 → 体の長さ → 鍵の形 → 鍵の確かめ → JSON → 並び・jsonrpc → handle） */
export function registerMcp(app: Hono<Vars>, o: McpRouteOptions): void {
  const server = createMcpServer({
    tools: o.tools,
    implemented: o.implemented,
    planAllows: o.planAllows,
    audit: o.audit,
    loadCard: o.loadCard,
    webBaseUrl: o.webBaseUrl,
    version: o.version,
    callApi: (p, ops) => createCallApi(app, p, ops),
    toolContext: (p) => toolContext(app, o, p),
  });
  const plain = `Bearer resource_metadata="${o.resourceMetadataUrl}"`;
  const invalid = `Bearer error="invalid_token", resource_metadata="${o.resourceMetadataUrl}"`;
  const unauthorized = (c: Context<Vars>, header: string) =>
    c.json({ error: "invalid_token" }, 401, { "WWW-Authenticate": header });

  app.on(["GET", "DELETE", "PUT", "PATCH"], "/mcp", (c) =>
    c.json({ error: "method_not_allowed" }, 405, { Allow: "POST" }),
  );
  app.post("/mcp", async (c) => {
    const origin = c.req.header("origin");
    if (origin !== undefined && !o.allowedOrigins.includes(origin)) return c.json({ error: "forbidden_origin" }, 403);
    const version = c.req.header("mcp-protocol-version");
    if (version !== undefined && !(PROTOCOL_VERSIONS as readonly string[]).includes(version))
      return c.json({ error: "unsupported_protocol_version" }, 400);
    const tooBig = () => c.json(rpcError(null, -32600, "体が大きすぎます"), 413);
    const declared = Number(c.req.header("content-length") ?? "0");
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return tooBig();
    const text = await c.req.text();
    if (Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) return tooBig();

    const auth = c.req.header("authorization") ?? "";
    const bearer = /^Bearer(?:\s+(.*))?$/i.exec(auth.trim());
    if (!bearer) return unauthorized(c, plain);
    const token = (bearer[1] ?? "").trim();
    if (!TOKEN_RE.test(token)) return unauthorized(c, invalid);
    let principal: McpPrincipal | null;
    try {
      principal = await o.verifyToken(c.req.raw.headers);
    } catch (e) {
      console.error(`[mcp] token check failed ${e instanceof Error ? e.name : typeof e}`);
      return c.json({ error: "temporarily_unavailable" }, 503);
    }
    if (!principal) return unauthorized(c, invalid);

    let msg: unknown;
    try {
      msg = JSON.parse(text);
    } catch {
      return c.json(rpcError(null, -32700, "Parse error"), 400);
    }
    if (Array.isArray(msg)) return c.json(rpcError(null, -32600, "Invalid Request（並びは受けない）"), 400);
    if (!isRecord(msg) || msg["jsonrpc"] !== "2.0" || typeof msg["method"] !== "string")
      return c.json(rpcError(isRecord(msg) ? msg["id"] : null, -32600, "Invalid Request"), 400);
    const reply = await server.handle(msg as RpcMessage, principal);
    if (reply === null) return c.body(null, 202);
    return c.body(JSON.stringify(reply), 200, { "content-type": "application/json" });
  });
}
