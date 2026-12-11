// K-1514「Kaname を OAuth の認可の側にする」の試験の土台。行（it）は oauth-protocol.test.ts・oauth-consent.test.ts にある。
//   組み立ては login.harness.ts の setupLogin（本番と同じ bootApi・本物の画面のログイン）。外に出る所は関門 C1 の差し込み口だけ差し替える：
//     ・outboundFetch … CIMD の文書を返す偽の fetch（URL ごとの答えを cimd に置く・呼ばれた数を数える）
//     ・dnsLookup     … 名前 → IP の偽（既定は公開の番地 160.79.104.10。dns に置くとその IP を返す）
//   鍵を引く関数は packages/auth の createOAuthTokenCheck を、認証の接続（kaname_auth）で直に作る（K-1516 の /mcp が使うのと同じ形）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（11_tickets/K-1514.md の「前提と制約」）：
//   GET  /.well-known/oauth-authorization-server・/.well-known/oauth-protected-resource(/mcp)
//   GET  /oauth/authorize → 302 <WEB>/oauth/consent?request=<uuid> ／ ?error=invalid_client|invalid_redirect_uri ／ <戻り先>?error=…&state=…&iss=…
//   GET  /api/v1/auth/oauth/consent?request=<uuid>（getOAuthConsent）／ POST /api/v1/auth/oauth/consent（decideOAuthConsent）
//   POST /oauth/token・/oauth/revoke（form）・/oauth/register（JSON）
import { createHash, randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, expect } from "vitest";
import { createOAuthTokenCheck } from "@kaname/auth";
import { PW, setupLogin, type Login, type User } from "./login.harness.js";

const ADMIN = process.env["DATABASE_URL"]!;
const AUTH_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_auth:kaname_auth@");

/** login.harness.ts の config と同じ出どころ */
export const API = "http://127.0.0.1:3001";
export const WEB = "http://127.0.0.1:3123";
export const RESOURCE = `${API}/mcp`;
export const CONSENT_PAGE = `${WEB}/oauth/consent`;
export const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
export const CONSENT = "/api/v1/auth/oauth/consent";
/** 公開の番地（Anthropic の出どころの範囲） */
export const PUBLIC_IP = "160.79.104.10";

export interface FakeDoc {
  status?: number;
  body: string | Record<string, unknown>;
  contentType?: string;
  /** 取りに行きを落とす（偽の fetch が投げる） */
  fail?: boolean;
  /** 転送の答え（Location 付き） */
  location?: string;
}

export interface OAuthWorld {
  h: Login;
  /** URL → CIMD の答え */
  cimd: Map<string, FakeDoc>;
  /** URL → 偽の fetch が呼ばれた数 */
  fetched: Map<string, number>;
  /** 名前 → 偽の lookup の答え */
  dns: Map<string, string[]>;
  /** CIMD の client を 1 つ作る（URL ごとに別・文書を cimd に置く）。extra で文書の欄を上書き */
  cimdClient: (extra?: Record<string, unknown>) => string;
  /** PKCE の組（verifier は 64 字・challenge は S256） */
  pkce: () => { verifier: string; challenge: string };
  /** /oauth/authorize を叩く（足りない欄は正しい既定で埋める・null で外す） */
  authorize: (
    clientId: string,
    q?: Record<string, string | null>,
    o?: { ip?: string },
  ) => Promise<{ res: Response; location: string; verifier: string; challenge: string; state: string }>;
  /** Location の request=<uuid> を取り出す */
  requestOf: (location: string) => string;
  /** 2 段階なしのログインで画面の印を作る（付けるまで進めないの印は下ろす・規約は同意済み） */
  webToken: (u: User) => Promise<string>;
  /** 同じログインを別の会社にも入れる（会社の id と、その会社の人の id） */
  secondWorkspace: (
    u: User,
    name: string,
    o?: { status?: string; role?: string },
  ) => Promise<{ tenantId: string; memberId: string }>;
  consentGet: (token: string, request: string) => Promise<Response>;
  consentPost: (token: string, body: unknown, headers?: Record<string, string>) => Promise<Response>;
  /** form の体で送る */
  form: (path: string, fields: Record<string, string>, o?: { ip?: string; contentType?: string }) => Promise<Response>;
  /** 頼み → 許す → コード。workspace を省くと今の会社 */
  codeFor: (
    u: User,
    token: string,
    o?: { clientId?: string; workspace?: string; state?: string },
  ) => Promise<{ code: string; verifier: string; clientId: string; request: string }>;
  /** 頼み → 許す → 鍵の取り替えまで。答えの体を返す */
  connect: (
    u: User,
    token: string,
    o?: { clientId?: string; workspace?: string },
  ) => Promise<{ access: string; refresh: string; clientId: string; body: Record<string, unknown> }>;
  /** 鍵を引く（K-1516 の /mcp と同じ関数）。baseURL を変えると資源の名前（<baseURL>/mcp）が違う関数で引く */
  check: (accessToken: string | null, baseURL?: string) => Promise<Record<string, unknown> | null>;
  hash: (s: string) => string;
  /** 1 行を読む（admin） */
  one: <T extends Record<string, unknown>>(sql: string, args?: unknown[]) => Promise<T>;
  count: (sql: string, args?: unknown[]) => Promise<number>;
}

export const b64url = (b: Buffer): string => b.toString("base64url");

export function setupOAuth(prefix: string): OAuthWorld {
  const cimd = new Map<string, FakeDoc>();
  const fetched = new Map<string, number>();
  const dns = new Map<string, string[]>();
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    fetched.set(url, (fetched.get(url) ?? 0) + 1);
    const d = cimd.get(url);
    if (!d) return new Response("not found", { status: 404 });
    if (d.fail) throw new Error("偽の fetch：つながらない");
    void init;
    const body = typeof d.body === "string" ? d.body : JSON.stringify(d.body);
    const headers: Record<string, string> = { "content-type": d.contentType ?? "application/json" };
    if (d.location) headers["location"] = d.location;
    return new Response(body, { status: d.status ?? 200, headers });
  }) as typeof fetch;
  const dnsLookup = async (host: string): Promise<string[]> => dns.get(host) ?? [PUBLIC_IP];
  const h = setupLogin(prefix, { outboundFetch: fakeFetch, dnsLookup } as never);
  let authPool: pg.Pool;
  let checker: ReturnType<typeof createOAuthTokenCheck>;
  beforeAll(() => {
    authPool = new pg.Pool({ connectionString: AUTH_URL, max: 2 });
    checker = createOAuthTokenCheck({ authPool, baseURL: API });
  });
  afterAll(async () => {
    await authPool?.end();
  });

  let seq = 0;
  const cimdClient: OAuthWorld["cimdClient"] = (extra = {}) => {
    const url = `https://claude.ai/oauth/${prefix}-${Date.now().toString(36)}-${++seq}.json`;
    cimd.set(url, {
      body: {
        client_id: url,
        client_name: "Claude",
        redirect_uris: [CALLBACK],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        ...extra,
      },
    });
    return url;
  };
  const pkce = () => {
    const verifier = b64url(randomBytes(48));
    return { verifier, challenge: b64url(createHash("sha256").update(verifier).digest()) };
  };
  const authorize: OAuthWorld["authorize"] = async (clientId, q = {}, o = {}) => {
    const p = pkce();
    const state = q["state"] === undefined ? `st-${randomBytes(6).toString("hex")}` : (q["state"] ?? "");
    const base: Record<string, string | null> = {
      response_type: "code",
      client_id: clientId,
      redirect_uri: CALLBACK,
      code_challenge: p.challenge,
      code_challenge_method: "S256",
      state,
      scope: "kaname",
      resource: RESOURCE,
      ...q,
    };
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(base)) if (v !== null && v !== "") sp.set(k, v);
    const res = await h.req("GET", `/oauth/authorize?${sp.toString()}`, undefined, o.ip ? { ip: o.ip } : {});
    return {
      res,
      location: res.headers.get("location") ?? "",
      verifier: p.verifier,
      challenge: base["code_challenge"] ?? "",
      state,
    };
  };
  const requestOf = (location: string) => {
    const u = new URL(location);
    expect(`${u.origin}${u.pathname}`).toBe(CONSENT_PAGE);
    const id = u.searchParams.get("request");
    expect(id, location).toMatch(/^[0-9a-f-]{36}$/);
    return id!;
  };
  const webToken: OAuthWorld["webToken"] = async (u) => {
    const r = await h.signIn(u.email, PW);
    expect(r.status, await r.clone().text()).toBe(201);
    const token = String((await h.json(r)).data!["token"]);
    await h.admin.query("update sessions set mfa_pending = false where member_id = $1 and revoked_at is null", [
      u.memberId,
    ]);
    return token;
  };
  const secondWorkspace: OAuthWorld["secondWorkspace"] = async (u, name, o = {}) => {
    const t = (
      await h.admin.query<{ id: string }>(
        "insert into tenants (id, tenant_id, name) select x, x, $1 from gen_random_uuid() x returning id",
        [name],
      )
    ).rows[0]!.id;
    const scope = (
      await h.admin.query<{ id: string }>("insert into scopes (tenant_id, name) values ($1, '会社') returning id", [t])
    ).rows[0]!.id;
    const m = (
      await h.admin.query<{ id: string }>(
        "insert into members (tenant_id, scope_id, kind_id, display_name) values ($1, $2, 'human', '同じ人') returning id",
        [t, scope],
      )
    ).rows[0]!.id;
    await h.admin.query(
      "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status, joined_at) values ($1, $2, $3, $4, $5, now())",
      [t, m, u.userId, o.role ?? "member", o.status ?? "active"],
    );
    return { tenantId: t, memberId: m };
  };
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const consentGet: OAuthWorld["consentGet"] = (token, request) =>
    h.req("GET", `${CONSENT}?request=${encodeURIComponent(request)}`, undefined, { headers: bearer(token) });
  const consentPost: OAuthWorld["consentPost"] = (token, body, headers = {}) =>
    h.req("POST", CONSENT, body, { headers: { ...bearer(token), ...headers } });
  const form: OAuthWorld["form"] = (path, fields, o = {}) =>
    h.req("POST", path, new URLSearchParams(fields).toString(), {
      ...(o.ip ? { ip: o.ip } : {}),
      headers: { "content-type": o.contentType ?? "application/x-www-form-urlencoded" },
    });
  const codeFor: OAuthWorld["codeFor"] = async (u, token, o = {}) => {
    const clientId = o.clientId ?? cimdClient();
    const a = await authorize(clientId, o.state === undefined ? {} : { state: o.state });
    expect(a.res.status, a.location).toBe(302);
    const request = requestOf(a.location);
    const r = await consentPost(token, { request, decision: "allow", workspace_id: o.workspace ?? u.tenantId });
    expect(r.status, await r.clone().text()).toBe(200);
    const to = new URL(String((await h.json(r)).data!["redirect_to"]));
    const code = to.searchParams.get("code")!;
    expect(code).toMatch(/^kmc_[A-Za-z0-9_-]{43}$/);
    return { code, verifier: a.verifier, clientId, request };
  };
  const connect: OAuthWorld["connect"] = async (u, token, o = {}) => {
    const c = await codeFor(u, token, o);
    const r = await form("/oauth/token", {
      grant_type: "authorization_code",
      code: c.code,
      redirect_uri: CALLBACK,
      client_id: c.clientId,
      code_verifier: c.verifier,
      resource: RESOURCE,
    });
    expect(r.status, await r.clone().text()).toBe(200);
    const body = (await r.json()) as Record<string, unknown>;
    return { access: String(body["access_token"]), refresh: String(body["refresh_token"]), clientId: c.clientId, body };
  };
  const check: OAuthWorld["check"] = async (accessToken, baseURL = API) => {
    const headers = new Headers(accessToken === null ? {} : { authorization: `Bearer ${accessToken}` });
    // 資源の名前は <baseURL>/mcp。違う出どころの関数で引くと resource 違い
    const fn = baseURL === API ? checker : createOAuthTokenCheck({ authPool, baseURL });
    return (await fn(headers)) as Record<string, unknown> | null;
  };
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");
  const one: OAuthWorld["one"] = async (sql, args = []) => (await h.admin.query(sql, args)).rows[0] as never;
  const count: OAuthWorld["count"] = async (sql, args = []) =>
    Number(Object.values((await h.admin.query(sql, args)).rows[0] as Record<string, unknown>)[0]);

  return {
    h,
    cimd,
    fetched,
    dns,
    cimdClient,
    pkce,
    authorize,
    requestOf,
    webToken,
    secondWorkspace,
    consentGet,
    consentPost,
    form,
    codeFor,
    connect,
    check,
    hash,
    one,
    count,
  };
}

/** 試験のファイルが共に使う短い道具（form の取り替え・更新・答えの体・人とログインの印） */
export function oauthHelpers(w: OAuthWorld) {
  const { h } = w;
  const requests = (clientId: string) =>
    w.count("select count(*) from kaname_auth.oauth_requests where client_id = $1", [clientId]);
  const grantsOf = (memberId: string) =>
    w.count("select count(*) from kaname_auth.oauth_grants where member_id = $1", [memberId]);
  const tokenForm = (f: Record<string, string>, o: { ip?: string; contentType?: string } = {}) =>
    w.form("/oauth/token", f, o);
  const exchange = (c: { code: string; verifier: string; clientId: string }, over: Record<string, string> = {}) =>
    tokenForm({
      grant_type: "authorization_code",
      code: c.code,
      redirect_uri: CALLBACK,
      client_id: c.clientId,
      code_verifier: c.verifier,
      resource: RESOURCE,
      ...over,
    });
  const refresh = (clientId: string, token: string, over: Record<string, string> = {}) =>
    tokenForm({ grant_type: "refresh_token", refresh_token: token, client_id: clientId, ...over });
  const json = async (r: Response) => (await r.json()) as Record<string, unknown>;
  const person = async (tag: string) => {
    const u = await h.makeUser(tag);
    return { u, token: await w.webToken(u) };
  };
  return { requests, grantsOf, tokenForm, exchange, refresh, json, person };
}
