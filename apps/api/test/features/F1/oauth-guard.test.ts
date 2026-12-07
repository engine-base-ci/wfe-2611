// K-1514 OAuth の口の取り消し（/oauth/revoke）・DCR（/oauth/register）・上限・DB の失敗・ログの試験（oauth-protocol.test.ts から分けた）。
//   行 ID（K1514-API-…）は 11_tickets/K-1514.md の表と 1 対 1。土台は oauth.harness.ts（本番と同じ bootApi・関門 C1 の偽の fetch）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { CALLBACK, oauthHelpers, setupOAuth } from "./oauth.harness.js";

const w = setupOAuth("k1514g");
const { h } = w;
const { requests, grantsOf, tokenForm, exchange, refresh, json, person } = oauthHelpers(w);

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
      [
        "invalid_redirect_uri",
        { client_name: "x", redirect_uris: Array.from({ length: 6 }, (_, i) => `http://localhost:${i + 1}/c`) },
      ],
      [
        "invalid_client_metadata",
        { client_name: "x", redirect_uris: [CALLBACK], token_endpoint_auth_method: "client_secret_basic" },
      ],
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

  it("K1514-API-028 DB が落ちる：authorize・token・refresh・revoke・register は 503 temporarily_unavailable・何も増えない・戻すと通る／鍵を引く文（S9）は投げる", async () => {
    const { u, token } = await person("k1514-028");
    const c = await w.connect(u, token);
    const code = await w.codeFor(u, token);
    const id = w.cimdClient();
    const swap = async (from: string, to: string) => h.admin.query(`alter table kaname_auth.${from} rename to ${to}`);
    const n = () => w.count("select count(*) from kaname_auth.oauth_grants where member_id = $1", [u.memberId]);
    const before = await n();
    // S3 だけが落ちる：写しの在る client（一度 authorize した）で oauth_requests だけを使えなくする → 503・頼みは 0・写しは残る・戻すと同じ要求が 302
    const known = w.cimdClient();
    expect((await w.authorize(known)).res.status).toBe(302);
    const reqBefore = await requests(known);
    await swap("oauth_requests", "oauth_requests_k1514_off");
    try {
      const r = (await w.authorize(known)).res;
      expect(r.status).toBe(503);
      expect(await json(r)).toEqual({ error: "temporarily_unavailable" });
    } finally {
      await swap("oauth_requests_k1514_off", "oauth_requests");
    }
    expect(await requests(known)).toBe(reqBefore);
    expect(await w.count("select count(*) from kaname_auth.oauth_clients where id = $1", [known])).toBe(1);
    expect((await w.authorize(known)).res.status).toBe(302);
    // S2〜S8：表を全部使えなくする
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
    const rf = await refresh(c.clientId, c.refresh);
    expect(rf.status).toBe(200);
    // S9：鍵を引く文が落ちる → 投げる（null にしない＝呼ぶ側が 503 にできる）・戻すと同じ鍵が引ける
    const live = String((await json(rf))["access_token"]);
    await swap("oauth_grants", "oauth_grants_k1514_off");
    try {
      await expect(w.check(live)).rejects.toThrow();
    } finally {
      await swap("oauth_grants_k1514_off", "oauth_grants");
    }
    expect(await w.check(live)).not.toBeNull();
    // S9 の閉じる場合：閉じる人（所属が left）のまま安全の記録の表を使えなくして引く → 投げる・閉じも記録も last_used_at も残らない（1 つの文で戻る）
    const gone = await w.secondWorkspace(u, "会社 left k1514-028");
    const cg = await w.connect(u, token, { workspace: gone.tenantId });
    await h.admin.query("update tenant_memberships set status = 'left' where member_id = $1", [gone.memberId]);
    await h.admin.query("alter table security_events rename to security_events_k1514_off");
    try {
      await expect(w.check(cg.access)).rejects.toThrow();
    } finally {
      await h.admin.query("alter table security_events_k1514_off rename to security_events");
    }
    expect(
      await w.one(
        "select revoked_at is not null as closed, last_used_at from kaname_auth.oauth_grants where member_id = $1",
        [gone.memberId],
      ),
    ).toEqual({ closed: false, last_used_at: null });
    expect(
      await w.count("select count(*) from security_events where tenant_id = $1 and kind_id = 'ai_disconnected'", [
        gone.tenantId,
      ]),
    ).toBe(0);
    // 戻してから引く → null・member_left・記録 1（次に引く時にまた見る）
    expect(await w.check(cg.access)).toBeNull();
    expect(
      await w.one("select revoke_reason as r from kaname_auth.oauth_grants where member_id = $1", [gone.memberId]),
    ).toEqual({
      r: "member_left",
    });
    expect(
      await w.count("select count(*) from security_events where tenant_id = $1 and kind_id = 'ai_disconnected'", [
        gone.tenantId,
      ]),
    ).toBe(1);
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
