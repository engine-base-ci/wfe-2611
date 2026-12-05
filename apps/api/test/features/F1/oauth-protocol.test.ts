// K-1514 OAuth の口（契約の外：/.well-known・/oauth/authorize・/oauth/token・/oauth/revoke・/oauth/register）と鍵を引く関数の試験。
//   行 ID（K1514-API-…）は 11_tickets/K-1514.md の表と 1 対 1。土台は oauth.harness.ts（本番と同じ bootApi・関門 C1 の偽の fetch）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import {
  API,
  CALLBACK,
  CONSENT_PAGE,
  RESOURCE,
  setupOAuth,
} from "./oauth.harness.js";

const w = setupOAuth("k1514p");
const { h } = w;

const AS_META = {
  issuer: API,
  authorization_endpoint: `${API}/oauth/authorize`,
  token_endpoint: `${API}/oauth/token`,
  revocation_endpoint: `${API}/oauth/revoke`,
  registration_endpoint: `${API}/oauth/register`,
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  revocation_endpoint_auth_methods_supported: ["none"],
  scopes_supported: ["kaname"],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
};
const PR_META = {
  resource: RESOURCE,
  authorization_servers: [API],
  scopes_supported: ["kaname"],
  bearer_methods_supported: ["header"],
  resource_name: "Kaname",
};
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
async function person(tag: string) {
  const u = await h.makeUser(tag);
  return { u, token: await w.webToken(u) };
}

describe("K-1514 認可の側の文書", () => {
  it("K1514-API-001 文書 3 つ：200・json・鍵と値ちょうど・no-store", async () => {
    for (const [path, want] of [
      ["/.well-known/oauth-authorization-server", AS_META],
      ["/.well-known/oauth-protected-resource/mcp", PR_META],
      ["/.well-known/oauth-protected-resource", PR_META],
    ] as const) {
      const r = await h.req("GET", path);
      expect(r.status, path).toBe(200);
      expect(r.headers.get("content-type") ?? "").toMatch(/^application\/json/);
      expect(r.headers.get("cache-control") ?? "").toContain("no-store");
      expect(await r.json()).toEqual(want);
    }
  });

  it("K1514-API-002 文書の道に POST は 405・知らない文書と /oauth の知らない道は 404", async () => {
    const p = await h.req("POST", "/.well-known/oauth-authorization-server", {});
    expect(p.status).toBe(405);
    expect(p.headers.get("allow") ?? "").toContain("GET");
    expect((await h.req("GET", "/.well-known/openid-configuration")).status).toBe(404);
    expect((await h.req("GET", "/oauth/nope")).status).toBe(404);
  });
});

describe("K-1514 /oauth/authorize", () => {
  it("K1514-API-003 CIMD の正しい頼み：302 で許可の画面へ・頼みの行・身元の写し・取りに行きは 1 回", async () => {
    const id = w.cimdClient({ client_name: "Claude" });
    const a = await w.authorize(id, { state: "あ🎉x" });
    expect(a.res.status).toBe(302);
    const req = w.requestOf(a.location);
    const row = await w.one<Record<string, unknown>>(
      `select client_id, redirect_uri, code_challenge, state, scope, resource,
              extract(epoch from (expires_at - now()))::int as left_sec
         from kaname_auth.oauth_requests where id = $1`,
      [req],
    );
    expect(row).toEqual({
      client_id: id,
      redirect_uri: CALLBACK,
      code_challenge: a.challenge,
      state: "あ🎉x",
      scope: "kaname",
      resource: RESOURCE,
      left_sec: expect.any(Number),
    });
    expect(Math.abs(Number(row["left_sec"]) - 600)).toBeLessThanOrEqual(5);
    const c = await w.one<Record<string, unknown>>(
      "select kind, name, redirect_uris from kaname_auth.oauth_clients where id = $1",
      [id],
    );
    expect(c).toEqual({ kind: "cimd", name: "Claude", redirect_uris: [CALLBACK] });
    expect(w.fetched.get(id)).toBe(1);
  });

  it("K1514-API-004 身元が確かめられない：どれも 302 <WEB>/oauth/consent?error=invalid_client・頼みは増えない・内側の番地は取りに行かない", async () => {
    const cases: { name: string; id: () => string }[] = [
      { name: "文書が 404", id: () => "https://claude.ai/oauth/none-404.json" },
      { name: "client_id 違い", id: () => w.cimdClient({ client_id: "https://claude.ai/oauth/other.json" }) },
      { name: "http", id: () => "http://claude.ai/oauth/x.json" },
      {
        name: "JSON でない",
        id: () => {
          const u = w.cimdClient();
          w.cimd.set(u, { body: "<html>", contentType: "text/html" });
          return u;
        },
      },
      {
        name: "5,121 バイト",
        id: () => {
          const u = w.cimdClient();
          const doc = JSON.stringify({ client_id: u, redirect_uris: [CALLBACK], client_name: "C" });
          w.cimd.set(u, { body: doc + " ".repeat(5121 - Buffer.byteLength(doc)) });
          return u;
        },
      },
      {
        name: "転送",
        id: () => {
          const u = w.cimdClient();
          w.cimd.set(u, { status: 302, body: "", location: "https://claude.ai/elsewhere.json" });
          return u;
        },
      },
      {
        name: "取りに行きが落ちる",
        id: () => {
          const u = w.cimdClient();
          w.cimd.set(u, { body: "", fail: true });
          return u;
        },
      },
      { name: "知らない kac_", id: () => `kac_${"A".repeat(43)}` },
    ];
    for (const c of cases) {
      const id = c.id();
      const a = await w.authorize(id);
      expect(a.res.status, c.name).toBe(302);
      expect(a.location, c.name).toBe(`${CONSENT_PAGE}?error=invalid_client`);
      expect(await requests(id), c.name).toBe(0);
    }
    const none = await w.authorize("", { client_id: null });
    expect(none.location).toBe(`${CONSENT_PAGE}?error=invalid_client`);
    // 名前が内側の番地を指す：取りに行かない
    const inner = `https://inner-${Date.now()}.example/oauth/c.json`;
    w.cimd.set(inner, { body: { client_id: inner, redirect_uris: [CALLBACK] } });
    w.dns.set(new URL(inner).hostname, ["10.0.0.5"]);
    const a = await w.authorize(inner);
    expect(a.location).toBe(`${CONSENT_PAGE}?error=invalid_client`);
    expect(w.fetched.get(inner) ?? 0).toBe(0);
    // 取りに行った回は関門 C1 の証跡が運営のテナントに残る
    const ok = w.cimdClient();
    await w.authorize(ok);
    expect(
      await w.count(
        "select count(*) from audit_events where tenant_id = app.ops_tenant_id() and action in ('action.done:oauth.cimd', 'action.failed:oauth.cimd') and occurred_at > now() - interval '5 minutes'",
      ),
    ).toBeGreaterThanOrEqual(1);
  });

  it("K1514-API-005 戻り先が確かめられない：302 <WEB>/oauth/consent?error=invalid_redirect_uri・evil へは飛ばない", async () => {
    const evil = "https://evil.example/cb";
    const id = w.cimdClient({ redirect_uris: [CALLBACK, evil] });
    for (const [name, q] of [
      ["無し", { redirect_uri: null }],
      ["文書に無い", { redirect_uri: "https://claude.com/api/mcp/auth_callback" }],
      ["許す先でない", { redirect_uri: evil }],
      ["末尾の /", { redirect_uri: `${CALLBACK}/` }],
    ] as const) {
      const a = await w.authorize(id, q as Record<string, string | null>);
      expect(a.res.status, name).toBe(302);
      expect(a.location, name).toBe(`${CONSENT_PAGE}?error=invalid_redirect_uri`);
      expect(a.location).not.toContain("evil.example");
    }
    expect(await requests(id)).toBe(0);
  });

  it("K1514-API-006 戻り先が正しい上の断り：<戻り先>?error=…&state=…&iss=…・頼みは増えない", async () => {
    const id = w.cimdClient();
    for (const [want, q] of [
      ["unsupported_response_type", { response_type: "token" }],
      ["invalid_request", { code_challenge: null }],
      ["invalid_request", { code_challenge_method: "plain" }],
      ["invalid_request", { code_challenge: "a".repeat(42) }],
      ["invalid_scope", { scope: "kaname admin" }],
      ["invalid_target", { resource: `${API}/other` }],
    ] as const) {
      const a = await w.authorize(id, { ...q, state: "s1" } as Record<string, string | null>);
      expect(a.res.status, want).toBe(302);
      const u = new URL(a.location);
      expect(`${u.origin}${u.pathname}`).toBe(CALLBACK);
      expect([u.searchParams.get("error"), u.searchParams.get("state"), u.searchParams.get("iss")]).toEqual([
        want,
        "s1",
        API,
      ]);
      expect(u.searchParams.get("code")).toBeNull();
    }
    expect(await requests(id)).toBe(0);
  });

  it("K1514-API-007 写しは 1 時間使う：2 回目は取りに行かない・2 時間前にずらすと取り直す", async () => {
    const id = w.cimdClient();
    await w.authorize(id);
    await w.authorize(id);
    expect(w.fetched.get(id)).toBe(1);
    await h.admin.query(
      "update kaname_auth.oauth_clients set doc_fetched_at = now() - interval '2 hours' where id = $1",
      [id],
    );
    await w.authorize(id);
    expect(w.fetched.get(id)).toBe(2);
    const at = await w.one<{ s: number }>(
      "select extract(epoch from (now() - doc_fetched_at))::int as s from kaname_auth.oauth_clients where id = $1",
      [id],
    );
    expect(at.s).toBeLessThan(10);
  });

  it("K1514-API-032 識別子は整えない：client_id の host の大文字は invalid_client・戻り先の大文字は invalid_redirect_uri", async () => {
    const id = w.cimdClient();
    const upper = id.replace("https://claude.ai/", "https://Claude.AI/");
    w.cimd.set(upper, { body: { client_id: id, redirect_uris: [CALLBACK] } });
    expect((await w.authorize(upper)).location).toBe(`${CONSENT_PAGE}?error=invalid_client`);
    const a = await w.authorize(id, { redirect_uri: CALLBACK.replace("auth_callback", "AUTH_CALLBACK") });
    expect(a.location).toBe(`${CONSENT_PAGE}?error=invalid_redirect_uri`);
  });

  it("K1514-API-033 state が 1,025 字：invalid_request で state を付けない／state 無しは redirect_to にも付かない", async () => {
    const id = w.cimdClient();
    const a = await w.authorize(id, { state: "x".repeat(1025) });
    const u = new URL(a.location);
    expect(u.searchParams.get("error")).toBe("invalid_request");
    expect(u.searchParams.has("state")).toBe(false);
    expect(u.searchParams.get("iss")).toBe(API);
    const { u: p, token } = await person("k1514-033");
    const b = await w.authorize(id, { state: null });
    const r = await w.consentPost(token, { request: w.requestOf(b.location), decision: "allow", workspace_id: p.tenantId });
    expect(r.status, await r.clone().text()).toBe(200);
    const to = new URL(String((await h.json(r)).data!["redirect_to"]));
    expect(to.searchParams.has("state")).toBe(false);
  });
});

describe("K-1514 /oauth/token・鍵を引く", () => {
  it("K1514-API-015 鍵の取り替え：200・鍵ちょうど 5・no-store と no-cache・つなぎ 1・鍵は hash だけ・ai_connected", async () => {
    const { u, token } = await person("k1514-015");
    const c = await w.codeFor(u, token);
    const r = await exchange(c);
    expect(r.status, await r.clone().text()).toBe(200);
    expect(r.headers.get("cache-control") ?? "").toContain("no-store");
    expect(r.headers.get("pragma")).toBe("no-cache");
    const b = await json(r);
    expect(Object.keys(b).sort()).toEqual(["access_token", "expires_in", "refresh_token", "scope", "token_type"]);
    expect(b["access_token"]).toMatch(/^kma_[A-Za-z0-9_-]{43}$/);
    expect(b["refresh_token"]).toMatch(/^kmr_[A-Za-z0-9_-]{43}$/);
    expect([b["token_type"], b["expires_in"], b["scope"]]).toEqual(["Bearer", 3600, "kaname"]);
    const g = await w.one<Record<string, unknown>>(
      "select id, tenant_id, member_id, client_id, client_name, scope, resource, revoked_at from kaname_auth.oauth_grants where member_id = $1",
      [u.memberId],
    );
    expect({ ...g, id: undefined }).toEqual({
      id: undefined,
      tenant_id: u.tenantId,
      member_id: u.memberId,
      client_id: c.clientId,
      client_name: "Claude",
      scope: "kaname",
      resource: RESOURCE,
      revoked_at: null,
    });
    expect(await w.count("select count(*) from kaname_auth.oauth_tokens where grant_id = $1", [g["id"]])).toBe(2);
    for (const raw of [b["access_token"], b["refresh_token"], c.code])
      expect(
        await w.count(
          "select (select count(*) from kaname_auth.oauth_tokens where token_hash = $1) + (select count(*) from kaname_auth.oauth_codes where code_hash = $1)",
          [raw],
        ),
      ).toBe(0);
    expect(
      await w.count("select count(*) from kaname_auth.oauth_tokens where token_hash = $1 and kind = 'access'", [
        w.hash(String(b["access_token"])),
      ]),
    ).toBe(1);
    expect(
      await w.count("select count(*) from kaname_auth.oauth_codes where code_hash = $1 and used_at is not null", [
        w.hash(c.code),
      ]),
    ).toBe(1);
    const ev = await w.one<{ n: string; name: string | null }>(
      "select count(*)::text as n, max(detail->>'client_name') as name from security_events where tenant_id = $1 and kind_id = 'ai_connected'",
      [u.tenantId],
    );
    expect(ev).toEqual({ n: "1", name: "Claude" });
  });

  it("K1514-API-016 取り替えの断り：どれもつなぎ 0・verifier 違いの後でも正しい verifier で 200", async () => {
    const { u, token } = await person("k1514-016");
    const c = await w.codeFor(u, token);
    const other = w.cimdClient();
    const base: Record<string, string> = {
      grant_type: "authorization_code",
      code: c.code,
      redirect_uri: CALLBACK,
      client_id: c.clientId,
      code_verifier: c.verifier,
      resource: RESOURCE,
    };
    const { code_verifier: _v, ...noVerifier } = base;
    void _v;
    for (const [status, err, body, ct] of [
      [400, "invalid_grant", { ...base, code_verifier: w.pkce().verifier }],
      [400, "invalid_grant", { ...base, redirect_uri: "https://claude.com/api/mcp/auth_callback" }],
      [400, "invalid_grant", { ...base, client_id: other }],
      [400, "invalid_request", noVerifier],
      [400, "invalid_request", base, "application/json"],
      [400, "unsupported_grant_type", { ...base, grant_type: "password" }],
      [400, "invalid_target", { ...base, resource: `${API}/other` }],
      [401, "invalid_client", { ...base, client_id: `kac_${"Z".repeat(43)}` }],
    ] as [number, string, Record<string, string>, string?][]) {
      const r = await tokenForm(body, ct ? { contentType: ct } : {});
      expect(r.status, `${err} ${JSON.stringify(body)}`).toBe(status);
      expect((await json(r))["error"]).toBe(err);
    }
    expect(await grantsOf(u.memberId)).toBe(0);
    expect((await exchange(c)).status).toBe(200);
    // 期限切れのコード
    const c2 = await w.codeFor(u, token);
    await h.admin.query(
      "update kaname_auth.oauth_codes set expires_at = now() - interval '1 second' where code_hash = $1",
      [w.hash(c2.code)],
    );
    const r2 = await exchange(c2);
    expect([r2.status, (await json(r2))["error"]]).toEqual([400, "invalid_grant"]);
    expect(await grantsOf(u.memberId)).toBe(1);
  });

  it("K1514-API-017 使ったコードをもう一度：invalid_grant・1 回目のつなぎを code_reuse で切る・ai_token_reuse", async () => {
    const { u, token } = await person("k1514-017");
    const c = await w.codeFor(u, token);
    const first = await json(await exchange(c));
    expect(await w.check(String(first["access_token"]))).not.toBeNull();
    const again = await exchange(c);
    expect([again.status, (await json(again))["error"]]).toEqual([400, "invalid_grant"]);
    const g = await w.one<{ reason: string | null; revoked: boolean }>(
      "select revoke_reason as reason, revoked_at is not null as revoked from kaname_auth.oauth_grants where member_id = $1",
      [u.memberId],
    );
    expect(g).toEqual({ reason: "code_reuse", revoked: true });
    expect(await w.check(String(first["access_token"]))).toBeNull();
    expect(
      await w.count("select count(*) from security_events where tenant_id = $1 and kind_id = 'ai_token_reuse'", [
        u.tenantId,
      ]),
    ).toBe(1);
  });

  it("K1514-API-018 鍵を引く：ctx と grant・resource 違い／期限切れ／形違い／Bearer 無しは null", async () => {
    const { u, token } = await person("k1514-018");
    const two = await w.secondWorkspace(u, "会社 B 018");
    const c = await w.connect(u, token, { workspace: two.tenantId });
    const got = await w.check(c.access);
    expect(got).toEqual({
      ctx: { tenantId: two.tenantId, userId: two.memberId, role: "member", stepUpAt: null },
      grantId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      clientId: c.clientId,
      clientName: "Claude",
      scope: "kaname",
    });
    expect(
      await w.count("select count(*) from kaname_auth.oauth_grants where member_id = $1 and last_used_at is not null", [
        two.memberId,
      ]),
    ).toBe(1);
    expect(await w.check(c.access, "https://api.other.example")).toBeNull();
    expect(await w.check("kma_x")).toBeNull();
    expect(await w.check(null)).toBeNull();
    await h.admin.query("update kaname_auth.oauth_tokens set expires_at = now() - interval '1 second' where token_hash = $1", [
      w.hash(c.access),
    ]);
    expect(await w.check(c.access)).toBeNull();
  });

  it("K1514-API-019 人と会社の状態を毎回見る：止め・left・requester・会社の止めは null／更新は invalid_grant／戻すとまた引ける", async () => {
    const { u, token } = await person("k1514-019");
    const two = await w.secondWorkspace(u, "会社 B 019");
    const c = await w.connect(u, token, { workspace: two.tenantId });
    const setTm = (col: string, v: string) =>
      h.admin.query(`update tenant_memberships set ${col} = $1 where member_id = $2`, [v, two.memberId]);
    await setTm("status", "suspended");
    expect(await w.check(c.access)).toBeNull();
    const rf = await refresh(c.clientId, c.refresh);
    expect([rf.status, (await json(rf))["error"]]).toEqual([400, "invalid_grant"]);
    await setTm("status", "active");
    expect(await w.check(c.access)).not.toBeNull();
    await h.admin.query("update members set suspended_at = now() where id = $1", [two.memberId]);
    expect(await w.check(c.access)).toBeNull();
    await h.admin.query("update members set suspended_at = null where id = $1", [two.memberId]);
    expect(await w.check(c.access)).not.toBeNull();
    await setTm("role", "requester");
    expect(await w.check(c.access)).toBeNull();
    await setTm("role", "member");
    await setTm("status", "left");
    expect(await w.check(c.access)).toBeNull();
    await setTm("status", "active");
    expect(await w.check(c.access)).not.toBeNull();
    await h.admin.query("update tenants set deleted_at = now() where id = $1", [two.tenantId]);
    expect(await w.check(c.access)).toBeNull();
    await h.admin.query("update tenants set deleted_at = null where id = $1", [two.tenantId]);
    expect(await w.check(c.access)).not.toBeNull();
    // 会社の止め（運営が止めた・app.tenant_stopped）
    await h.admin.query("update tenants set stopped_at = now() where id = $1", [two.tenantId]);
    expect(await w.check(c.access)).toBeNull();
    const st = await refresh(c.clientId, c.refresh);
    expect([st.status, (await json(st))["error"]]).toEqual([400, "invalid_grant"]);
    await h.admin.query("update tenants set stopped_at = null where id = $1", [two.tenantId]);
    expect(await w.check(c.access)).not.toBeNull();
  });

  it("K1514-API-020 MCP の鍵は画面のログインとして解けない：/api/v1/me は 401", async () => {
    const { u, token } = await person("k1514-020");
    const c = await w.connect(u, token);
    const r = await h.req("GET", "/api/v1/me", undefined, { headers: { authorization: `Bearer ${c.access}` } });
    expect(r.status).toBe(401);
  });

  it("K1514-API-021 更新：新しい組・前の更新の鍵に used_at・新旧のアクセスとも期限まで引ける", async () => {
    const { u, token } = await person("k1514-021");
    const c = await w.connect(u, token);
    const r = await refresh(c.clientId, c.refresh);
    expect(r.status, await r.clone().text()).toBe(200);
    const b = await json(r);
    expect(Object.keys(b).sort()).toEqual(["access_token", "expires_in", "refresh_token", "scope", "token_type"]);
    expect(b["access_token"]).not.toBe(c.access);
    expect(b["refresh_token"]).not.toBe(c.refresh);
    expect(
      await w.count("select count(*) from kaname_auth.oauth_tokens where token_hash = $1 and used_at is not null", [
        w.hash(c.refresh),
      ]),
    ).toBe(1);
    expect(await w.check(String(b["access_token"]))).not.toBeNull();
    expect(await w.check(c.access)).not.toBeNull();
  });

  it("K1514-API-022 回した後の古い更新の鍵をもう一度：invalid_grant・refresh_reuse でつなぎごと切る", async () => {
    const { u, token } = await person("k1514-022");
    const c = await w.connect(u, token);
    const b = await json(await refresh(c.clientId, c.refresh));
    const again = await refresh(c.clientId, c.refresh);
    expect([again.status, (await json(again))["error"]]).toEqual([400, "invalid_grant"]);
    expect(
      await w.one("select revoke_reason as r from kaname_auth.oauth_grants where member_id = $1", [u.memberId]),
    ).toEqual({ r: "refresh_reuse" });
    expect(await w.check(String(b["access_token"]))).toBeNull();
    const nr = await refresh(c.clientId, String(b["refresh_token"]));
    expect(nr.status).toBe(400);
    expect(
      await w.count("select count(*) from security_events where tenant_id = $1 and kind_id = 'ai_token_reuse'", [
        u.tenantId,
      ]),
    ).toBe(1);
  });

  it("K1514-API-023 更新の断り：client 違い・期限切れ・知らない鍵は invalid_grant（つなぎは生きたまま）・scope 違いは invalid_scope", async () => {
    const { u, token } = await person("k1514-023");
    const c = await w.connect(u, token);
    const other = w.cimdClient();
    await w.authorize(other); // 身元の写しを作る
    for (const [want, r] of [
      ["invalid_grant", await refresh(other, c.refresh)],
      ["invalid_grant", await refresh(c.clientId, `kmr_${"Q".repeat(43)}`)],
      ["invalid_scope", await refresh(c.clientId, c.refresh, { scope: "kaname admin" })],
    ] as const) {
      expect([r.status, (await json(r))["error"]]).toEqual([400, want]);
    }
    await h.admin.query("update kaname_auth.oauth_tokens set expires_at = now() - interval '1 second' where token_hash = $1", [
      w.hash(c.refresh),
    ]);
    const ex = await refresh(c.clientId, c.refresh);
    expect([ex.status, (await json(ex))["error"]]).toEqual([400, "invalid_grant"]);
    expect(
      await w.one("select revoked_at as r from kaname_auth.oauth_grants where member_id = $1", [u.memberId]),
    ).toEqual({ r: null });
    expect(await w.check(c.access)).not.toBeNull();
  });

  it("K1514-API-034 コードの 5 分・アクセスの 1 時間を過ぎると使えない（更新の鍵では取れる）", async () => {
    const { u, token } = await person("k1514-034");
    const c = await w.codeFor(u, token);
    const left = await w.one<{ s: number }>(
      "select extract(epoch from (expires_at - now()))::int as s from kaname_auth.oauth_codes where code_hash = $1",
      [w.hash(c.code)],
    );
    expect(Math.abs(left.s - 300)).toBeLessThanOrEqual(5);
    const t = await json(await exchange(c));
    const acc = await w.one<{ s: number }>(
      "select extract(epoch from (expires_at - now()))::int as s from kaname_auth.oauth_tokens where token_hash = $1",
      [w.hash(String(t["access_token"]))],
    );
    expect(Math.abs(acc.s - 3600)).toBeLessThanOrEqual(5);
    const rf = await w.one<{ s: number }>(
      "select extract(epoch from (expires_at - now()))::int as s from kaname_auth.oauth_tokens where token_hash = $1",
      [w.hash(String(t["refresh_token"]))],
    );
    expect(Math.abs(rf.s - 2592000)).toBeLessThanOrEqual(5);
    await h.admin.query("update kaname_auth.oauth_tokens set expires_at = now() - interval '1 second' where token_hash = $1", [
      w.hash(String(t["access_token"])),
    ]);
    expect(await w.check(String(t["access_token"]))).toBeNull();
    expect((await refresh(c.clientId, String(t["refresh_token"]))).status).toBe(200);
  });

  it("K1514-API-035 last_used_at は 60 秒に 1 回だけ進む", async () => {
    const { u, token } = await person("k1514-035");
    const c = await w.connect(u, token);
    await w.check(c.access);
    const at1 = await w.one<{ t: Date }>("select last_used_at as t from kaname_auth.oauth_grants where member_id = $1", [
      u.memberId,
    ]);
    await w.check(c.access);
    const at2 = await w.one<{ t: Date }>("select last_used_at as t from kaname_auth.oauth_grants where member_id = $1", [
      u.memberId,
    ]);
    expect(at2.t.getTime()).toBe(at1.t.getTime());
    await h.admin.query(
      "update kaname_auth.oauth_grants set last_used_at = now() - interval '2 minutes' where member_id = $1",
      [u.memberId],
    );
    await w.check(c.access);
    const at3 = await w.one<{ s: number }>(
      "select extract(epoch from (now() - last_used_at))::int as s from kaname_auth.oauth_grants where member_id = $1",
      [u.memberId],
    );
    expect(at3.s).toBeLessThan(10);
  });
});

describe("K-1514 /oauth/revoke・/oauth/register・上限・失敗・ログ", () => {
  it("K1514-API-024 取り消し：更新の鍵でもアクセスでもつなぎごと切る・知らない・ほかの client・2 回目は 200 で何もしない・token 無しは 400", async () => {
    const { u, token } = await person("k1514-024");
    const a = await w.connect(u, token);
    const b = await w.connect(u, token);
    const rv = (t: string, client: string) => w.form("/oauth/revoke", { token: t, client_id: client });
    const r1 = await rv(a.refresh, a.clientId);
    expect([r1.status, await json(r1)]).toEqual([200, {}]);
    expect(await w.check(a.access)).toBeNull();
    expect((await refresh(a.clientId, a.refresh)).status).toBe(400);
    expect(
      await w.one("select revoke_reason as r from kaname_auth.oauth_grants where client_id = $1", [a.clientId]),
    ).toEqual({ r: "client_revoked" });
    expect(
      await w.count("select count(*) from security_events where tenant_id = $1 and kind_id = 'ai_disconnected'", [
        u.tenantId,
      ]),
    ).toBe(1);
    // ほかの client の鍵・知らない鍵・もう取り消した鍵：何も変えない
    for (const [t, cl] of [
      [b.access, a.clientId],
      [`kma_${"P".repeat(43)}`, b.clientId],
      [a.refresh, a.clientId],
    ] as const) {
      const r = await rv(t, cl);
      expect([r.status, await json(r)]).toEqual([200, {}]);
    }
    expect(await w.check(b.access)).not.toBeNull();
    const r2 = await rv(b.access, b.clientId);
    expect(r2.status).toBe(200);
    expect(await w.check(b.access)).toBeNull();
    const none = await w.form("/oauth/revoke", { client_id: b.clientId });
    expect([none.status, (await json(none))["error"]]).toEqual([400, "invalid_request"]);
  });

  it("K1514-API-025 DCR：201・鍵ちょうど 7・その id で頼み → 許す → 鍵まで・client.kind は dcr", async () => {
    const r = await h.req("POST", "/oauth/register", {
      client_name: "Claude Code",
      redirect_uris: ["http://localhost:33418/callback"],
      token_endpoint_auth_method: "none",
    });
    expect(r.status, await r.clone().text()).toBe(201);
    const b = await json(r);
    expect(Object.keys(b).sort()).toEqual([
      "client_id",
      "client_id_issued_at",
      "client_name",
      "grant_types",
      "redirect_uris",
      "response_types",
      "token_endpoint_auth_method",
    ]);
    expect(b["client_id"]).toMatch(/^kac_[A-Za-z0-9_-]{43}$/);
    expect([b["client_name"], b["redirect_uris"], b["token_endpoint_auth_method"]]).toEqual([
      "Claude Code",
      ["http://localhost:33418/callback"],
      "none",
    ]);
    const id = String(b["client_id"]);
    const { u, token } = await person("k1514-025");
    const a = await w.authorize(id, { redirect_uri: "http://localhost:33418/callback" });
    const req = w.requestOf(a.location);
    const g = await w.consentGet(token, req);
    expect(((await h.json(g)).data!["client"] as Record<string, unknown>)["kind"]).toBe("dcr");
    const d = await w.consentPost(token, { request: req, decision: "allow", workspace_id: u.tenantId });
    const code = new URL(String((await h.json(d)).data!["redirect_to"])).searchParams.get("code")!;
    const t = await tokenForm({
      grant_type: "authorization_code",
      code,
      redirect_uri: "http://localhost:33418/callback",
      client_id: id,
      code_verifier: a.verifier,
    });
    expect(t.status, await t.clone().text()).toBe(200);
  });

  it("K1514-API-026 DCR の断り：戻り先は invalid_redirect_uri・ほかは invalid_client_metadata・行は増えない", async () => {
    const before = await w.count("select count(*) from kaname_auth.oauth_clients where kind = 'dcr'");
    for (const [want, body] of [
      ["invalid_redirect_uri", { client_name: "x", redirect_uris: ["https://evil.example/cb"] }],
      ["invalid_redirect_uri", { client_name: "x", redirect_uris: [] }],
      ["invalid_redirect_uri", { client_name: "x", redirect_uris: Array.from({ length: 6 }, (_, i) => `http://localhost:${i + 1}/c`) }],
      ["invalid_client_metadata", { client_name: "x", redirect_uris: [CALLBACK], token_endpoint_auth_method: "client_secret_basic" }],
      ["invalid_client_metadata", { redirect_uris: [CALLBACK] }],
      ["invalid_client_metadata", "not json"],
    ] as const) {
      const r = await h.req("POST", "/oauth/register", body);
      expect([r.status, (await json(r))["error"]], JSON.stringify(body)).toEqual([400, want]);
    }
    expect(await w.count("select count(*) from kaname_auth.oauth_clients where kind = 'dcr'")).toBe(before);
  });

  it("K1514-API-027 上限：register 21 回目・token 61 回目・authorize 61 回目が 429（Retry-After）・ほかの IP は通る", async () => {
    const ip = "192.0.2.77";
    let last: Response | null = null;
    for (let i = 0; i < 21; i++)
      last = await h.req("POST", "/oauth/register", { client_name: "x", redirect_uris: [CALLBACK] }, { ip });
    expect(last!.status).toBe(429);
    expect(last!.headers.get("retry-after")).toBe("3600");
    expect(await json(last!)).toEqual({ error: "too_many_requests" });
    for (let i = 0; i < 61; i++) last = await tokenForm({ grant_type: "password" }, { ip: "192.0.2.78" });
    expect([last!.status, last!.headers.get("retry-after")]).toEqual([429, "60"]);
    const id = w.cimdClient();
    for (let i = 0; i < 61; i++) last = (await w.authorize(id, {}, { ip: "192.0.2.79" })).res;
    expect([last!.status, last!.headers.get("retry-after")]).toEqual([429, "60"]);
    expect((await w.authorize(id, {}, { ip: "192.0.2.80" })).res.status).toBe(302);
  });

  it("K1514-API-028 DB が落ちる：authorize・token・refresh・revoke・register は 503 temporarily_unavailable・何も増えない・戻すと通る", async () => {
    const { u, token } = await person("k1514-028");
    const c = await w.connect(u, token);
    const code = await w.codeFor(u, token);
    const id = w.cimdClient();
    const swap = async (from: string, to: string) => h.admin.query(`alter table kaname_auth.${from} rename to ${to}`);
    const n = () => w.count("select count(*) from kaname_auth.oauth_grants where member_id = $1", [u.memberId]);
    const before = await n();
    await swap("oauth_tokens", "oauth_tokens_k1514_off");
    await swap("oauth_requests", "oauth_requests_k1514_off");
    await swap("oauth_clients", "oauth_clients_k1514_off");
    try {
      const rs = [
        (await w.authorize(id)).res,
        await exchange(code),
        await refresh(c.clientId, c.refresh),
        await w.form("/oauth/revoke", { token: c.refresh, client_id: c.clientId }),
        await h.req("POST", "/oauth/register", { client_name: "x", redirect_uris: [CALLBACK] }),
      ];
      for (const r of rs) {
        expect(r.status).toBe(503);
        expect(await json(r)).toEqual({ error: "temporarily_unavailable" });
      }
    } finally {
      await swap("oauth_clients_k1514_off", "oauth_clients");
      await swap("oauth_requests_k1514_off", "oauth_requests");
      await swap("oauth_tokens_k1514_off", "oauth_tokens");
    }
    expect(await n()).toBe(before);
    expect((await exchange(code)).status).toBe(200);
    expect((await refresh(c.clientId, c.refresh)).status).toBe(200);
  });

  it("K1514-API-029 通しの間のログに鍵・コード・verifier・state の字が出ない", async () => {
    const { u, token } = await person("k1514-029");
    const secrets: string[] = [];
    const logs = await h.captureLogs(async () => {
      const c = await w.codeFor(u, token, { state: "state-secret-k1514" });
      const t = await json(await exchange(c));
      const r = await json(await refresh(c.clientId, String(t["refresh_token"])));
      await w.form("/oauth/revoke", { token: String(r["refresh_token"]), client_id: c.clientId });
      secrets.push(c.code, c.verifier, "state-secret-k1514", String(t["access_token"]), String(t["refresh_token"]));
      secrets.push(String(r["access_token"]), String(r["refresh_token"]));
    });
    for (const s of secrets) expect(logs).not.toContain(s);
  });

  it("K1514-API-030 同じ人が同じ client で 2 回つなぐ：つなぎ 2 つ・どちらも引ける", async () => {
    const { u, token } = await person("k1514-030");
    const clientId = w.cimdClient();
    const a = await w.connect(u, token, { clientId });
    const b = await w.connect(u, token, { clientId });
    expect(await grantsOf(u.memberId)).toBe(2);
    expect(await w.check(a.access)).not.toBeNull();
    expect(await w.check(b.access)).not.toBeNull();
  });
});

