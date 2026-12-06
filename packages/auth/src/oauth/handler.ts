// K-1514 OAuth の口（契約の外：RFC が形を決める）。/.well-known の 2 つの文書・/oauth/authorize・/oauth/token・/oauth/revoke・/oauth/register。
//   OAuth の道でなければ null（app.ts が次へ回す）。上限は IP ごと（limit.ts）。DB が落ちたら 503 {error:"temporarily_unavailable"}・何も残さない。
//   ログ・答えに鍵・コード・code_verifier・state の字を出さない（場所と例外の種類だけ）
import type pg from "pg";
import { ipOf } from "../device.js";
import { authorize } from "./authorize.js";
import type { CimdFetch } from "./cimd.js";
import { createWindowLimiter, type WindowLimiter } from "./limit.js";
import { authorizationServerMetadata, protectedResourceMetadata } from "./metadata.js";
import { register } from "./register.js";
import { revoke } from "./revoke.js";
import { token } from "./token.js";
import { oauthUrls, type OAuthUrls } from "./urls.js";

export interface OAuthHandlerOptions {
  /** 認証の接続（kaname_auth）。oauth_* の表と app.oauth_* の関数 */
  authPool: pg.Pool;
  baseURL: string;
  webBaseURL: string;
  /** CIMD の文書を取りに行く（関門 C1 の行為 oauth.cimd・apps/api の cimdFetcher） */
  fetchCimd: CimdFetch;
  now?: () => number;
}

/** 口ごとの答え（handler が Response にする） */
export interface OAuthReply {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface OAuthEnv {
  authPool: pg.Pool;
  urls: OAuthUrls;
  fetchCimd: CimdFetch;
}

/** form・JSON の体の上限（バイト） */
const BODY_MAX = 16 * 1024;
const MINUTE = 60_000;
const HOUR = 3_600_000;

type Route = "as" | "pr" | "authorize" | "token" | "revoke" | "register";
const ROUTES: Record<string, { route: Route; method: "GET" | "POST" }> = {
  "/.well-known/oauth-authorization-server": { route: "as", method: "GET" },
  "/.well-known/oauth-protected-resource": { route: "pr", method: "GET" },
  "/.well-known/oauth-protected-resource/mcp": { route: "pr", method: "GET" },
  "/oauth/authorize": { route: "authorize", method: "GET" },
  "/oauth/token": { route: "token", method: "POST" },
  "/oauth/revoke": { route: "revoke", method: "POST" },
  "/oauth/register": { route: "register", method: "POST" },
};

const json = (r: OAuthReply): Response =>
  new Response(r.body === undefined ? null : JSON.stringify(r.body), {
    status: r.status,
    headers: { ...(r.body === undefined ? {} : { "content-type": "application/json" }), ...(r.headers ?? {}) },
  });

const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};

/** 体を上限まで読む。超えたら null */
async function readCapped(req: Request, max: number): Promise<string | null> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > max) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const isForm = (req: Request): boolean =>
  /^application\/x-www-form-urlencoded\s*(;|$)/i.test(req.headers.get("content-type") ?? "");

export function createOAuthHandler(o: OAuthHandlerOptions): (req: Request) => Promise<Response | null> {
  const env: OAuthEnv = { authPool: o.authPool, urls: oauthUrls(o.baseURL, o.webBaseURL), fetchCimd: o.fetchCimd };
  const now = o.now ?? Date.now;
  const limits: Partial<Record<Route, { limiter: WindowLimiter; retryAfter: string }>> = {
    authorize: { limiter: createWindowLimiter(60, MINUTE, now), retryAfter: "60" },
    token: { limiter: createWindowLimiter(60, MINUTE, now), retryAfter: "60" },
    revoke: { limiter: createWindowLimiter(60, MINUTE, now), retryAfter: "60" },
    register: { limiter: createWindowLimiter(20, HOUR, now), retryAfter: "3600" },
  };

  async function form(req: Request): Promise<URLSearchParams | null> {
    if (!isForm(req)) return null;
    const text = await readCapped(req, BODY_MAX);
    return text === null ? null : new URLSearchParams(text);
  }

  async function run(route: Route, req: Request, url: URL): Promise<OAuthReply> {
    switch (route) {
      case "as":
        return { status: 200, body: authorizationServerMetadata(env.urls) };
      case "pr":
        return { status: 200, body: protectedResourceMetadata(env.urls) };
      case "authorize":
        return authorize(env, url.searchParams);
      case "token": {
        const f = await form(req);
        return f ? token(env, f) : { status: 400, body: { error: "invalid_request" } };
      }
      case "revoke": {
        const f = await form(req);
        return f ? revoke(env, f) : { status: 400, body: { error: "invalid_request" } };
      }
      case "register": {
        const text = await readCapped(req, BODY_MAX);
        return register(env, text, ipOf(req.headers));
      }
    }
  }

  return async (req) => {
    const url = new URL(req.url);
    const hit = ROUTES[url.pathname];
    if (!hit) return null;
    if (req.method !== hit.method)
      return json({ status: 405, body: { error: "method_not_allowed" }, headers: { allow: hit.method } });
    const lim = limits[hit.route];
    if (lim && !lim.limiter.take(ipOf(req.headers) ?? "-"))
      return json({ status: 429, body: { error: "too_many_requests" }, headers: { "retry-after": lim.retryAfter } });
    try {
      return json(await run(hit.route, req, url));
    } catch (e) {
      console.error(`[oauth] ${url.pathname} で DB が使えなかった（${kindOf(e)}）`);
      return json({ status: 503, body: { error: "temporarily_unavailable" } });
    }
  };
}
