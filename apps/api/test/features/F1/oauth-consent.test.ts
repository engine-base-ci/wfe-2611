// K-1514 許可の画面が呼ぶ口（契約・本人 self）の試験：getOAuthConsent（GET /auth/oauth/consent）・decideOAuthConsent（POST /auth/oauth/consent）。
//   行 ID（K1514-API-…）は 11_tickets/K-1514.md の表と 1 対 1。土台は oauth.harness.ts（本番と同じ bootApi・本物の画面のログイン）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { API, CALLBACK, setupOAuth } from "./oauth.harness.js";
import { msg } from "./login.harness.js";

const w = setupOAuth("k1514c");
const { h } = w;

const E_GONE = "E-AUTH-024";
const E_WS = "E-AUTH-025";
const GONE_MSG = "この接続の手続きは時間が過ぎたか、もう済んでいます";
const WS_MSG = "このワークスペースには AI をつなげません";

async function person(tag: string) {
  const u = await h.makeUser(tag, { company: `会社 A ${tag}` });
  return { u, token: await w.webToken(u) };
}
/** 頼みを 1 つ作り、その id を返す */
async function newRequest(state = "st-k1514") {
  const a = await w.authorize(w.cimdClient(), { state });
  expect(a.res.status, a.location).toBe(302);
  return w.requestOf(a.location);
}
const authSession = async (token: string) =>
  (await w.one<{ id: string }>("select id from kaname_auth.session where token = $1", [token.split(".")[0]])).id;
const codes = (request: string) =>
  w.count("select count(*) from kaname_auth.oauth_codes where request_id = $1", [request]);
const outcome = async (request: string) =>
  (await w.one<{ o: string | null }>("select outcome as o from kaname_auth.oauth_requests where id = $1", [request])).o;
const expectGone = async (r: Response) => {
  expect(r.status, await r.clone().text()).toBe(404);
  const b = await h.json(r);
  expect(b["code"]).toBe(E_GONE);
  expect(b["message"]).toBe(msg(E_GONE));
  expect(msg(E_GONE)).toBe(GONE_MSG);
  for (const k of ["field", "details", "detail"]) expect(b).not.toHaveProperty(k);
};
const expectWs = async (r: Response) => {
  expect(r.status, await r.clone().text()).toBe(403);
  const b = await h.json(r);
  expect(b["code"]).toBe(E_WS);
  expect(msg(E_WS)).toBe(WS_MSG);
};

describe("K-1514 getOAuthConsent", () => {
  it("K1514-API-008 2 つのワークスペースの人が読む：鍵ちょうど 5・client・A と B を名前の順・1 つずつ 7 つの欄・A だけ current・秘密の字は出ない", async () => {
    const { u, token } = await person("k1514-008");
    await w.secondWorkspace(u, "会社 B k1514-008");
    const req = await newRequest("st-secret-008");
    const r = await w.consentGet(token, req);
    expect(r.status, await r.clone().text()).toBe(200);
    const text = await r.clone().text();
    const d = (await h.json(r)).data!;
    expect(Object.keys(d).sort()).toEqual(["client", "expires_at", "request_id", "scope", "workspaces"]);
    expect(d["request_id"]).toBe(req);
    expect(d["scope"]).toBe("kaname");
    expect(typeof d["expires_at"]).toBe("string");
    const client = d["client"] as Record<string, unknown>;
    expect(Object.keys(client).sort()).toEqual(["id", "kind", "name", "redirect_host", "uri"]);
    expect([client["name"], client["uri"], client["kind"], client["redirect_host"]]).toEqual([
      "Claude",
      null,
      "cimd",
      "claude.ai",
    ]);
    // 足しの欄（P14・許可の画面 K-1515 が読む）：役割・プランの名前・プランで閉じたまとまり・つないだ印
    const planName = async (t: string) =>
      (await w.one<{ n: string | null }>("select (select name from plans where id = app.tenant_plan_id($1)) as n", [t]))
        .n;
    const ws = d["workspaces"] as Record<string, unknown>[];
    for (const x of ws)
      expect(Object.keys(x).sort()).toEqual([
        "closed_groups",
        "connected",
        "current",
        "id",
        "name",
        "plan_name",
        "role",
      ]);
    expect(ws.map((x) => [x["name"], x["current"], x["role"], x["connected"]])).toEqual([
      ["会社 A k1514-008", true, "admin", false],
      ["会社 B k1514-008", false, "member", false],
    ]);
    expect(ws[0]!["id"]).toBe(u.tenantId);
    expect(ws[0]!["plan_name"]).toBe(await planName(u.tenantId));
    expect(ws[1]!["plan_name"]).toBe(await planName(String(ws[1]!["id"])));
    for (const x of ws) expect(Array.isArray(x["closed_groups"])).toBe(true);
    expect(text).not.toContain("st-secret-008");
    expect(text).not.toContain("auth_callback");
    const challenge = await w.one<{ c: string }>(
      "select code_challenge as c from kaname_auth.oauth_requests where id = $1",
      [req],
    );
    expect(text).not.toContain(challenge.c);
  });

  it("K1514-API-009 無い・期限切れ・決めた頼みは 404 E-AUTH-024／ログインなしは 401／uuid でないは 422 欄 request", async () => {
    const { u, token } = await person("k1514-009");
    await expectGone(await w.consentGet(token, "00000000-0000-4000-8000-00000000abcd"));
    const old = await newRequest();
    await h.admin.query(
      "update kaname_auth.oauth_requests set expires_at = now() - interval '1 second' where id = $1",
      [old],
    );
    await expectGone(await w.consentGet(token, old));
    const done = await newRequest();
    expect((await w.consentPost(token, { request: done, decision: "deny" })).status).toBe(200);
    await expectGone(await w.consentGet(token, done));
    const live = await newRequest();
    expect((await h.req("GET", `/api/v1/auth/oauth/consent?request=${live}`)).status).toBe(401);
    const bad = await w.consentGet(token, "abc");
    expect(bad.status).toBe(422);
    const b = await h.json(bad);
    expect(b["code"]).toBe("VALIDATION_ERROR");
    expect(JSON.stringify(b)).toContain("request");
    void u;
  });

  it("K1514-API-010 つなげない会社は並ばない：止められた・抜けた・requester・止まった会社", async () => {
    const { u, token } = await person("k1514-010");
    await w.secondWorkspace(u, "B 止められた", { status: "suspended" });
    await w.secondWorkspace(u, "C 抜けた", { status: "left" });
    await w.secondWorkspace(u, "D 取引先", { role: "requester" });
    const e = await w.secondWorkspace(u, "E 止まった会社");
    await h.admin.query("update tenants set stopped_at = now() where id = $1", [e.tenantId]);
    const r = await w.consentGet(token, await newRequest());
    expect(r.status).toBe(200);
    const ws = (await h.json(r)).data!["workspaces"] as { id: string }[];
    expect(ws.map((x) => x.id)).toEqual([u.tenantId]);
  });

  it("K1514-API-036 同意し直しが要る人は 403 E-AUTH-010・2 段階を付けるまで進めない人は 403 MFA_REQUIRED", async () => {
    const { u, token } = await person("k1514-036");
    const req = await newRequest();
    await h.admin.query("update sessions set terms_pending = true where member_id = $1 and revoked_at is null", [
      u.memberId,
    ]);
    const t = await w.consentGet(token, req);
    expect([t.status, (await h.json(t))["code"]]).toEqual([403, "E-AUTH-010"]);
    const p2 = await h.makeUser("k1514-036b");
    // 試験の誤りの直し（cutfix-b1）：makeUser（verifiedUser）は試験の鍵（passkey 1 行）を置くので、入り方の無い人にするには鍵を外す
    await h.admin.query('delete from kaname_auth.passkey where "userId" = $1', [p2.userId]);
    const r = await h.signIn(p2.email);
    const tok2 = String((await h.json(r)).data!["token"]);
    const m = await w.consentGet(tok2, req);
    expect([m.status, (await h.json(m))["code"]]).toEqual([403, "MFA_REQUIRED"]);
  });
});

describe("K-1514 getOAuthConsent の足し（P14）", () => {
  it("K1514-API-039 つないだ印は同じ人・同じ client・その会社の生きたつなぎ／閉じたまとまりは運営の行のそのプランの並び／回数は数えない", async () => {
    const { u, token } = await person("k1514-039");
    const b = await w.secondWorkspace(u, "会社 B k1514-039");
    const x = w.cimdClient();
    const cx = await w.connect(u, token, { clientId: x, workspace: b.tenantId });
    const wsOf = async (clientId: string) => {
      const a = await w.authorize(clientId);
      expect(a.res.status, a.location).toBe(302);
      const r = await w.consentGet(token, w.requestOf(a.location));
      expect(r.status, await r.clone().text()).toBe(200);
      return new Map(((await h.json(r)).data!["workspaces"] as Record<string, unknown>[]).map((v) => [v["id"], v]));
    };
    const withX = await wsOf(x);
    expect([withX.get(b.tenantId)!["connected"], withX.get(u.tenantId)!["connected"]]).toEqual([true, false]);
    const withY = await wsOf(w.cimdClient());
    expect(withY.get(b.tenantId)!["connected"]).toBe(false);
    // 取り消したつなぎは数えない（revoked_at is null の物だけ）：X のつなぎを取り消してから X の頼みを読む → B は false
    const rv = await w.form("/oauth/revoke", { token: cx.refresh, client_id: x });
    expect(rv.status).toBe(200);
    expect(
      await w.count(
        "select count(*) from kaname_auth.oauth_grants where member_id = $1 and client_id = $2 and revoked_at is null",
        [b.memberId, x],
      ),
    ).toBe(0);
    expect((await wsOf(x)).get(b.tenantId)!["connected"]).toBe(false);
    // 閉じたまとまり：運営の行（K-1517 の ops_mcp_plan_caps・全部の会社で 1 行）は同じ取引の中だけで変え、戻す（ほかの試験に響かせない）
    const req = await newRequest();
    const cl = await h.admin.connect();
    try {
      await cl.query("begin");
      const plan = (
        await cl.query<{ key: string | null; name: string | null }>(
          "select p.key, p.name from plans p where p.id = app.tenant_plan_id($1)",
          [b.tenantId],
        )
      ).rows[0];
      expect(plan?.key, "会社にプランが引ける（無料の行）").toBeTruthy();
      const uses = async () =>
        Number(
          (await cl.query("select count(*) as n from mcp_group_uses where target_tenant_id = $1", [b.tenantId])).rows[0]
            .n,
        );
      const before = await uses();
      await cl.query(
        'insert into ops_mcp_plan_caps (closed) values (jsonb_build_object($1::text, \'["view","run"]\'::jsonb)) on conflict (tenant_id) do update set closed = excluded.closed',
        [plan!.key],
      );
      await cl.query(
        "select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', 'member', true)",
        [u.tenantId, u.memberId],
      );
      const read = async () =>
        (
          (await cl.query<{ v: Record<string, unknown> }>("select app.oauth_consent_read($1) as v", [req])).rows[0]!.v[
            "workspaces"
          ] as Record<string, unknown>[]
        ).find((v) => v["id"] === b.tenantId)!;
      const closed = await read();
      expect(closed["closed_groups"]).toEqual(["view", "run"]);
      expect(closed["plan_name"]).toBe(plan!.name);
      await cl.query("update ops_mcp_plan_caps set closed = '{}'::jsonb");
      expect((await read())["closed_groups"]).toEqual([]);
      expect(await uses()).toBe(before);
    } finally {
      await cl.query("rollback");
      cl.release();
    }
  });
});

describe("K-1514 decideOAuthConsent", () => {
  it("K1514-API-011 allow で B を選ぶ：200・redirect_to にコードと state と iss・コードの行は B・期限 5 分・頼みは allowed・つなぎはまだ 0", async () => {
    const { u, token } = await person("k1514-011");
    const b = await w.secondWorkspace(u, "会社 B k1514-011");
    const req = await newRequest("状態-①");
    const r = await w.consentPost(token, { request: req, decision: "allow", workspace_id: b.tenantId });
    expect(r.status, await r.clone().text()).toBe(200);
    const d = (await h.json(r)).data!;
    expect(Object.keys(d)).toEqual(["redirect_to"]);
    const to = new URL(String(d["redirect_to"]));
    expect(`${to.origin}${to.pathname}`).toBe(CALLBACK);
    expect(to.searchParams.get("code")).toMatch(/^kmc_[A-Za-z0-9_-]{43}$/);
    expect([to.searchParams.get("state"), to.searchParams.get("iss")]).toEqual(["状態-①", API]);
    const c = await w.one<Record<string, unknown>>(
      "select tenant_id, member_id, used_at, extract(epoch from (expires_at - now()))::int as left_sec from kaname_auth.oauth_codes where request_id = $1",
      [req],
    );
    expect([c["tenant_id"], c["member_id"], c["used_at"]]).toEqual([b.tenantId, b.memberId, null]);
    expect(Math.abs(Number(c["left_sec"]) - 300)).toBeLessThanOrEqual(5);
    expect(await outcome(req)).toBe("allowed");
    expect(await w.count("select count(*) from kaname_auth.oauth_grants where member_id = $1", [b.memberId])).toBe(0);
  });

  it("K1514-API-012 allow の断り：422 欄 workspace_id・欄 decision／403 E-AUTH-025 ×4・頼みは決まらず A で選び直せる", async () => {
    const { u, token } = await person("k1514-012");
    const req = await newRequest();
    const noWs = await w.consentPost(token, { request: req, decision: "allow" });
    expect([noWs.status, (await h.json(noWs))["code"]]).toEqual([422, "VALIDATION_ERROR"]);
    expect(JSON.stringify(await h.json(await w.consentPost(token, { request: req, decision: "allow" })))).toContain(
      "workspace_id",
    );
    const maybe = await w.consentPost(token, { request: req, decision: "maybe", workspace_id: u.tenantId });
    expect(maybe.status).toBe(422);
    expect(JSON.stringify(await h.json(maybe))).toContain("decision");
    const other = await h.makeUser("k1514-012x");
    const sus = await w.secondWorkspace(u, "B 止められた 012", { status: "suspended" });
    const reqr = await w.secondWorkspace(u, "C 取引先 012", { role: "requester" });
    const stop = await w.secondWorkspace(u, "D 止まった 012");
    await h.admin.query("update tenants set stopped_at = now() where id = $1", [stop.tenantId]);
    for (const ws of [other.tenantId, sus.tenantId, reqr.tenantId, stop.tenantId])
      await expectWs(await w.consentPost(token, { request: req, decision: "allow", workspace_id: ws }));
    expect(await outcome(req)).toBeNull();
    expect(await codes(req)).toBe(0);
    const ok = await w.consentPost(token, { request: req, decision: "allow", workspace_id: u.tenantId });
    expect(ok.status, await ok.clone().text()).toBe(200);
  });

  it("K1514-API-013 ログインから 20 分・取り直し無し：allow は 403 STEP_UP_REQUIRED で決まらない／deny は 200 access_denied", async () => {
    const { u, token } = await person("k1514-013");
    const id = await authSession(token);
    await h.admin.query(`update kaname_auth.session set "createdAt" = now() - interval '20 minutes' where id = $1`, [
      id,
    ]);
    await h.admin.query(
      "update sessions set issued_at = now() - interval '20 minutes', step_up_at = null where auth_session_id = $1",
      [id],
    );
    const req = await newRequest("s13");
    const a = await w.consentPost(token, { request: req, decision: "allow", workspace_id: u.tenantId });
    expect([a.status, (await h.json(a))["code"]]).toEqual([403, "STEP_UP_REQUIRED"]);
    expect(await outcome(req)).toBeNull();
    const d = await w.consentPost(token, { request: req, decision: "deny" });
    expect(d.status, await d.clone().text()).toBe(200);
    const to = new URL(String((await h.json(d)).data!["redirect_to"]));
    expect(`${to.origin}${to.pathname}`).toBe(CALLBACK);
    expect([to.searchParams.get("error"), to.searchParams.get("state"), to.searchParams.get("iss")]).toEqual([
      "access_denied",
      "s13",
      API,
    ]);
    expect(to.searchParams.has("code")).toBe(false);
    expect(await outcome(req)).toBe("denied");
    expect(await codes(req)).toBe(0);
  });

  it("K1514-API-014 allow を 2 回（同じ Idempotency-Key）：2 回目は 404 E-AUTH-024・答えを写さない・コードは 1", async () => {
    const { u, token } = await person("k1514-014");
    const req = await newRequest();
    const key = { "idempotency-key": `k1514-014-${Date.now()}` };
    const body = { request: req, decision: "allow", workspace_id: u.tenantId };
    const first = await w.consentPost(token, body, key);
    expect(first.status).toBe(200);
    await expectGone(await w.consentPost(token, body, key));
    expect(await codes(req)).toBe(1);
  });

  it("K1514-API-031 許す前に頼みの期限が切れる：404 E-AUTH-024・コードは 0", async () => {
    const { u, token } = await person("k1514-031");
    const req = await newRequest();
    await h.admin.query(
      "update kaname_auth.oauth_requests set expires_at = now() - interval '1 second' where id = $1",
      [req],
    );
    await expectGone(await w.consentPost(token, { request: req, decision: "allow", workspace_id: u.tenantId }));
    expect(await codes(req)).toBe(0);
  });

  it("K1514-API-028 決める所で DB が落ちる：503 E-PAGE-003・コードも決めも無い・戻すと通る", async () => {
    const { u, token } = await person("k1514-028c");
    const req = await newRequest();
    await h.admin.query("alter table kaname_auth.oauth_codes rename to oauth_codes_k1514_off");
    try {
      const r = await w.consentPost(token, { request: req, decision: "allow", workspace_id: u.tenantId });
      expect([r.status, (await h.json(r))["code"]]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await h.admin.query("alter table kaname_auth.oauth_codes_k1514_off rename to oauth_codes");
    }
    expect(await outcome(req)).toBeNull();
    expect(await codes(req)).toBe(0);
    const ok = await w.consentPost(token, { request: req, decision: "allow", workspace_id: u.tenantId });
    expect(ok.status).toBe(200);
  });
});
