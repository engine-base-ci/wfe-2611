// K-1524「つないだ AI の一覧と取り消し（本人の分・管理者は会社の全員の分）とその口」の口の試験（本物の DB・本番と同じ bootApi）。
//   口 4 本：listMyAiConnections GET /api/v1/me/ai-connections・revokeMyAiConnection DELETE /api/v1/me/ai-connections/:id（本人）
//            listAiConnections GET /api/v1/ai-connections・revokeAiConnection DELETE /api/v1/ai-connections/:id（管理者）
//   つなぎは K-1514 の OAuth の流れ（setupOAuth の connect）で本当に作る。状態の幅（使った時刻・数・取り消し済み）は kaname_auth の表に直に入れる。
//   「仕事中」は K-1532 の action_runs（agent claude・running／asking・last_report_at）を直に入れる。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { setupOAuth, oauthHelpers } from "../F1/oauth.harness.js";
import type { User } from "../F1/login.harness.js";

const ADMIN_URL = process.env["DATABASE_URL"]!;
const APP_URL = ADMIN_URL.replace(/\/\/[^@]*@/, "//kaname_app:kaname_app@");
const MINE = "/api/v1/me/ai-connections";
const ALL = "/api/v1/ai-connections";
// K-1601：1 つのつなぎに confirm_mode（ask／all）を足した（鍵は本人 7・管理者 8）
const CONN_KEYS = ["client", "confirm_mode", "created_at", "id", "last_used_at", "working", "workspace"];
const ADMIN_KEYS = [...CONN_KEYS, "member"].sort();

const w = setupOAuth("k1524");
const { h } = w;
const { json, person, refresh } = oauthHelpers(w);
// 役を変えてから画面の印を取る（役が変わると引き金 app.on_permission_change が画面のセッションを切るので、印の後に変えると 401 になる）
const personAs = async (tag: string, role: string) => {
  const u = await h.makeUser(tag);
  await h.admin.query("update tenant_memberships set role = $2 where member_id = $1", [u.memberId, role]);
  return { u, token: await w.webToken(u) };
};

type Conn = Record<string, unknown> & {
  id: string;
  client: { name: string; host: string; kind: string };
  workspace: { id: string; name: string };
  member?: { id: string; name: string; mine: boolean };
  last_used_at: string | null;
  working: boolean;
};
const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });
const get = (token: string, path: string) => h.req("GET", path, undefined, bearer(token));
const del = (token: string, path: string) => h.req("DELETE", path, undefined, bearer(token));
async function list(token: string, path = MINE): Promise<{ connections: Conn[]; capped?: boolean }> {
  const r = await get(token, path);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await json(r)).data as never;
}
const grantOf = (id: string) =>
  w.one<{ revoked_at: Date | null; revoke_reason: string | null; member_id: string; tenant_id: string }>(
    "select revoked_at, revoke_reason, member_id, tenant_id from kaname_auth.oauth_grants where id = $1",
    [id],
  );
const liveGrantId = async (memberId: string, clientId: string) =>
  (
    await w.one<{ id: string }>(
      "select id from kaname_auth.oauth_grants where member_id = $1 and client_id = $2 and revoked_at is null order by created_at desc limit 1",
      [memberId, clientId],
    )
  ).id;
const events = (memberId: string, kind: string) =>
  w.count("select count(*) from security_events where member_id = $1 and kind_id = $2", [memberId, kind]);
const bells = (memberId: string) =>
  w.count("select count(*) from notifications where member_id = $1 and event_kind_id = 'ai.revoked'", [memberId]);
const audits = (tenantId: string) =>
  w.count("select count(*) from audit_events where tenant_id = $1 and action = 'ai_connection.revoke'", [tenantId]);

/** 同じログインの人を、ほかの会社に役 role で入れる（その会社の人の id） */
async function joinTenant(u: User, tenantId: string, name: string, role = "member"): Promise<string> {
  const scope = (
    await w.one<{ id: string }>("select id from scopes where tenant_id = $1 order by created_at limit 1", [tenantId])
  ).id;
  const m = (
    await w.one<{ id: string }>(
      "insert into members (tenant_id, scope_id, kind_id, display_name) values ($1, $2, 'human', $3) returning id",
      [tenantId, scope, name],
    )
  ).id;
  await h.admin.query(
    "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status, joined_at) values ($1, $2, $3, $4, 'active', now())",
    [tenantId, m, u.userId, role],
  );
  return m;
}
/** 会社の中にログインを持たない人を 1 人足す（名前と id） */
async function plainMember(tenantId: string, name: string): Promise<string> {
  const scope = (
    await w.one<{ id: string }>("select id from scopes where tenant_id = $1 order by created_at limit 1", [tenantId])
  ).id;
  return (
    await w.one<{ id: string }>(
      "insert into members (tenant_id, scope_id, kind_id, display_name) values ($1, $2, 'human', $3) returning id",
      [tenantId, scope, name],
    )
  ).id;
}
let clientSeq = 0;
/** 表に直に 1 つのつなぎを入れる（DCR の client も作る）。使った時刻・作った時刻は分前で */
async function rawGrant(
  tenantId: string,
  memberId: string,
  o: { name?: string; usedMinAgo?: number | null; madeMinAgo?: number; revoked?: boolean; redirect?: string } = {},
): Promise<string> {
  const client = `kac_k1524_${Date.now().toString(36)}_${++clientSeq}`;
  await h.admin.query(
    "insert into kaname_auth.oauth_clients (id, kind, name, redirect_uris) values ($1, 'dcr', $2, $3)",
    [client, o.name ?? "Claude Code", [o.redirect ?? "http://localhost:33418/callback"]],
  );
  const used = o.usedMinAgo === undefined || o.usedMinAgo === null ? null : o.usedMinAgo;
  return (
    await w.one<{ id: string }>(
      `insert into kaname_auth.oauth_grants (tenant_id, member_id, client_id, client_name, scope, resource, created_at, last_used_at, revoked_at, revoke_reason)
       values ($1, $2, $3, $4, 'kaname', 'http://127.0.0.1:3001/mcp', now() - make_interval(mins => $5),
               case when $6::int is null then null else now() - make_interval(mins => $6::int) end,
               case when $7 then now() else null end, case when $7 then 'self_revoked' else null end) returning id`,
      [tenantId, memberId, client, o.name ?? "Claude Code", o.madeMinAgo ?? 60, used, o.revoked ?? false],
    )
  ).id;
}
/** K-1532 の Claude の実行の行（running／asking・最後の記録は分前） */
async function claudeRun(
  tenantId: string,
  memberId: string,
  o: { status?: string; agent?: string; reportMinAgo?: number } = {},
): Promise<void> {
  const scope = (
    await w.one<{ id: string }>("select id from scopes where tenant_id = $1 order by created_at limit 1", [tenantId])
  ).id;
  await h.admin.query(
    `insert into action_runs (tenant_id, scope_id, phase, status_id, agent, started_at, last_report_at, created_by, updated_by)
     values ($1, $2, 'make', $3, $4, now(), now() - make_interval(mins => $5), $6, $6)`,
    [tenantId, scope, o.status ?? "running", o.agent ?? "claude", o.reportMinAgo ?? 0, memberId],
  );
}
let appPool: pg.Pool;
beforeAll(() => {
  appPool = new pg.Pool({ connectionString: APP_URL, max: 2 });
  return async () => {
    await appPool.end();
  };
});

describe("K-1524 本人のつないだ AI（listMyAiConnections・revokeMyAiConnection）", () => {
  it("K1524-API-001 一覧：同じログインの 2 つの会社のつなぎを、最後に使った新しい順に返す。1 つの鍵はちょうど 6・client／workspace の形・ほかの人と取り消したつなぎは出ない", async () => {
    const { u, token } = await person("a1");
    const b = await w.secondWorkspace(u, "会社 B k1524-001");
    const first = await w.connect(u, token);
    const second = await w.connect(u, token, { workspace: b.tenantId });
    await w.check(second.access);
    const { u: other, token: otherToken } = await person("a1o");
    await w.connect(other, otherToken);
    await rawGrant(u.tenantId, u.memberId, { revoked: true });
    const { connections } = await list(token);
    expect(connections).toHaveLength(2);
    for (const c of connections) {
      expect(Object.keys(c).sort()).toEqual(CONN_KEYS);
      expect(Object.keys(c.client).sort()).toEqual(["host", "kind", "name"]);
      expect(Object.keys(c.workspace).sort()).toEqual(["id", "name"]);
      expect(c.client).toEqual({ name: "Claude", host: "claude.ai", kind: "cimd" });
      expect(c.working).toBe(false);
    }
    expect(connections.map((c) => c.workspace.id)).toEqual([b.tenantId, u.tenantId]);
    expect(connections[0]!.workspace.name).toBe("会社 B k1524-001");
    expect(connections[0]!.id).toBe(await liveGrantId(b.memberId, second.clientId));
    expect(connections[1]!.id).toBe(await liveGrantId(u.memberId, first.clientId));
    expect(connections[1]!.last_used_at).toBeNull();
    expect(typeof connections[0]!.last_used_at).toBe("string");
  });

  it("K1524-API-002 一覧：つなぎが 1 つも無い → 200・connections は空の並び", async () => {
    const { token } = await person("a2");
    expect(await list(token)).toEqual({ connections: [] });
  });

  it("K1524-API-003 仕事中：Claude の実行が動いている会社では、その会社で一番新しく使ったつなぎ 1 つだけ working true。同じ人の別の会社のつなぎは false", async () => {
    const { u, token } = await person("a3");
    const b = await w.secondWorkspace(u, "会社 B k1524-003");
    const newest = await rawGrant(u.tenantId, u.memberId, { usedMinAgo: 5 });
    const older = await rawGrant(u.tenantId, u.memberId, { usedMinAgo: 120 });
    const never = await rawGrant(u.tenantId, u.memberId, { usedMinAgo: null });
    const inB = await rawGrant(b.tenantId, b.memberId, { usedMinAgo: 1 });
    await claudeRun(u.tenantId, u.memberId);
    const by = Object.fromEntries((await list(token)).connections.map((c) => [c.id, c.working]));
    expect(by).toEqual({ [newest]: true, [older]: false, [never]: false, [inB]: false });
  });

  it("K1524-API-004 仕事中の境：asking は true／最後の記録が 11 分前（10 分の決まりの外）・PC の実行・終わった実行は false", async () => {
    const { u, token } = await person("a4");
    const g = await rawGrant(u.tenantId, u.memberId, { usedMinAgo: 3 });
    const working = async () => (await list(token)).connections.find((c) => c.id === g)!.working;
    await claudeRun(u.tenantId, u.memberId, { reportMinAgo: 11 });
    await claudeRun(u.tenantId, u.memberId, { agent: "pc" });
    await claudeRun(u.tenantId, u.memberId, { status: "done" });
    expect(await working()).toBe(false);
    await claudeRun(u.tenantId, u.memberId, { status: "asking", reportMinAgo: 9 });
    expect(await working()).toBe(true);
  });

  it("K1524-API-005 取り消す：200 {revoked:true}・つなぎは self_revoked・鍵は引けず更新も断る・安全の記録 ai_disconnected 1・鈴 0・一覧から消える", async () => {
    const { u, token } = await person("a5");
    const c = await w.connect(u, token);
    const id = await liveGrantId(u.memberId, c.clientId);
    const r = await del(token, `${MINE}/${id}`);
    expect(r.status, await r.clone().text()).toBe(200);
    expect(await json(r)).toEqual({ data: { revoked: true } });
    const g = await grantOf(id);
    expect(g.revoked_at).not.toBeNull();
    expect(g.revoke_reason).toBe("self_revoked");
    expect(await w.check(c.access)).toBeNull();
    const re = await refresh(c.clientId, c.refresh);
    expect(re.status).toBe(400);
    expect((await json(re))["error"]).toBe("invalid_grant");
    expect(await events(u.memberId, "ai_disconnected")).toBe(1);
    expect(await bells(u.memberId)).toBe(0);
    expect((await list(token)).connections).toEqual([]);
  });

  it("K1524-API-006 入口：同じログインの別の会社（B）のつなぎを、今の会社（A）の画面から取り消せる → 200・B のつなぎが self_revoked", async () => {
    const { u, token } = await person("a6");
    const b = await w.secondWorkspace(u, "会社 B k1524-006");
    const c = await w.connect(u, token, { workspace: b.tenantId });
    const id = await liveGrantId(b.memberId, c.clientId);
    const r = await del(token, `${MINE}/${id}`);
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await grantOf(id)).revoke_reason).toBe("self_revoked");
  });

  it("K1524-API-007 守り：ほかの人のつなぎ・無い id・取り消し済みのつなぎ → どれも 404 NOT_FOUND・つなぎは前のまま", async () => {
    const { token } = await person("a7");
    const { u: other, token: ot } = await person("a7o");
    const oc = await w.connect(other, ot);
    const otherId = await liveGrantId(other.memberId, oc.clientId);
    const { u: me2, token: t2 } = await person("a7r");
    const gone = await rawGrant(me2.tenantId, me2.memberId, { revoked: true });
    for (const [tk, id] of [
      [token, otherId],
      [token, "0193c5a0-0000-7000-8000-0000000fffff"],
      [t2, gone],
    ] as const) {
      const r = await del(tk, `${MINE}/${id}`);
      expect(r.status, id).toBe(404);
      expect((await json(r))["code"]).toBe("NOT_FOUND");
    }
    expect((await grantOf(otherId)).revoked_at).toBeNull();
    expect(await w.check(oc.access)).not.toBeNull();
  });

  it("K1524-API-008 入力：道の id が uuid でない（数字・字・空白入り）→ 422・どのつなぎも変わらない", async () => {
    const { u, token } = await person("a8");
    const g = await rawGrant(u.tenantId, u.memberId);
    for (const bad of ["123", "not-a-uuid", "%20" + g]) {
      const r = await del(token, `${MINE}/${bad}`);
      expect(r.status, bad).toBe(422);
    }
    expect((await grantOf(g)).revoked_at).toBeNull();
  });

  it("K1524-API-009 操作の揺れ：同じつなぎを同時に 2 回取り消す → 1 回は 200・もう 1 回は 404・安全の記録は 1", async () => {
    const { u, token } = await person("a9");
    const c = await w.connect(u, token);
    const id = await liveGrantId(u.memberId, c.clientId);
    const rs = await Promise.all([del(token, `${MINE}/${id}`), del(token, `${MINE}/${id}`)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 404]);
    expect(await events(u.memberId, "ai_disconnected")).toBe(1);
  });

  it("K1524-API-010 失敗：つなぎの表が使えない → 一覧も取り消しも 503 E-PAGE-003・つなぎは生きたまま。戻すと同じ取り消しが通る", async () => {
    const { u, token } = await person("a10");
    const c = await w.connect(u, token);
    const id = await liveGrantId(u.memberId, c.clientId);
    await h.admin.query("alter table kaname_auth.oauth_grants rename to oauth_grants_k1524");
    try {
      for (const r of [await get(token, MINE), await del(token, `${MINE}/${id}`)]) {
        expect(r.status).toBe(503);
        expect((await json(r))["code"]).toBe("E-PAGE-003");
      }
    } finally {
      await h.admin.query("alter table kaname_auth.oauth_grants_k1524 rename to oauth_grants");
    }
    expect((await grantOf(id)).revoked_at).toBeNull();
    expect((await del(token, `${MINE}/${id}`)).status).toBe(200);
  });

  it("K1524-API-011 守り：ログインの印が無い・壊れている → 4 本とも 401・何も変わらない", async () => {
    const { u } = await person("a11");
    const g = await rawGrant(u.tenantId, u.memberId);
    for (const [m, p] of [
      ["GET", MINE],
      ["DELETE", `${MINE}/${g}`],
      ["GET", ALL],
      ["DELETE", `${ALL}/${g}`],
    ] as const) {
      expect((await h.req(m, p)).status, `${m} ${p}`).toBe(401);
      expect((await h.req(m, p, undefined, bearer("broken-token"))).status, `${m} ${p}`).toBe(401);
    }
    expect((await grantOf(g)).revoked_at).toBeNull();
  });

  it("K1524-API-012 入力：client の名前と出どころ。DCR（戻り先 http://localhost:33418/callback）は host「localhost:33418」・kind dcr／CIMD は host「claude.ai」・kind cimd", async () => {
    const { u, token } = await person("a12");
    await w.connect(u, token);
    const dcr = await rawGrant(u.tenantId, u.memberId, { name: "Claude Code", usedMinAgo: 1 });
    const { connections } = await list(token);
    expect(connections.find((c) => c.id === dcr)!.client).toEqual({
      name: "Claude Code",
      host: "localhost:33418",
      kind: "dcr",
    });
    expect(connections.find((c) => c.id !== dcr)!.client).toEqual({ name: "Claude", host: "claude.ai", kind: "cimd" });
  });

  it("K1524-API-013 時間：鍵を使うと last_used_at が入る（使う前は null）。作った時刻 created_at は ISO の字", async () => {
    const { u, token } = await person("a13");
    const c = await w.connect(u, token);
    const before = (await list(token)).connections[0]!;
    expect(before.last_used_at).toBeNull();
    expect(Number.isNaN(Date.parse(String(before["created_at"])))).toBe(false);
    await w.check(c.access);
    expect((await list(token)).connections[0]!.last_used_at).not.toBeNull();
  });

  it("K1524-API-023 利用者の状態：管理者でない人（メンバー・マネージャー・閲覧のみ）も本人の口で自分のつなぎを一覧して取り消せる → GET 200・1 件／DELETE 200・self_revoked", async () => {
    for (const role of ["member", "manager", "viewer"]) {
      const { u, token } = await personAs(`a23${role}`, role);
      const g = await rawGrant(u.tenantId, u.memberId, { usedMinAgo: 1 });
      expect(
        (await list(token)).connections.map((c) => c.id),
        role,
      ).toEqual([g]);
      const r = await del(token, `${MINE}/${g}`);
      expect(r.status, role).toBe(200);
      expect(await json(r)).toEqual({ data: { revoked: true } });
      expect((await grantOf(g)).revoke_reason, role).toBe("self_revoked");
    }
  });
});

describe("K-1524 会社の全員のつないだ AI（listAiConnections・revokeAiConnection・管理者）", () => {
  it("K1524-API-014 管理者の一覧：会社の全員のつなぎ（鍵ちょうど 7・member {id, name, mine}）。自分の分は mine true・ほかの会社のつなぎは出ない・capped false", async () => {
    const { u: boss, token } = await person("b14");
    const sato = await plainMember(boss.tenantId, "佐藤 花子");
    const mineId = await rawGrant(boss.tenantId, boss.memberId, { usedMinAgo: 1 });
    const satoId = await rawGrant(boss.tenantId, sato, { usedMinAgo: 30, name: "Claude" });
    const { u: other } = await person("b14o");
    await rawGrant(other.tenantId, other.memberId);
    const data = await list(token, ALL);
    expect(data.capped).toBe(false);
    expect(data.connections.map((c) => c.id)).toEqual([mineId, satoId]);
    for (const c of data.connections) expect(Object.keys(c).sort()).toEqual(ADMIN_KEYS);
    expect(data.connections[0]!.member).toEqual({ id: boss.memberId, name: expect.any(String), mine: true });
    expect(data.connections[1]!.member).toEqual({ id: sato, name: "佐藤 花子", mine: false });
  });

  it("K1524-API-015 利用者の状態：管理者でない人（メンバー・マネージャー・閲覧のみ）→ 一覧も取り消しも 403 FORBIDDEN・つなぎは前のまま", async () => {
    const { u: boss } = await person("b15");
    const target = await rawGrant(boss.tenantId, boss.memberId);
    for (const role of ["member", "manager", "viewer"]) {
      const { u, token } = await personAs(`b15${role}`, role);
      const own = await rawGrant(u.tenantId, u.memberId);
      for (const r of [
        await get(token, ALL),
        await del(token, `${ALL}/${own}`),
        await del(token, `${ALL}/${target}`),
      ]) {
        expect(r.status, role).toBe(403);
        expect((await json(r))["code"]).toBe("FORBIDDEN");
      }
      expect((await grantOf(own)).revoked_at).toBeNull();
    }
    expect((await grantOf(target)).revoked_at).toBeNull();
  });

  it("K1524-API-016 ほかの人の分を取り消す：200・admin_revoked・その人の鍵は引けない・その人に鈴 ai.revoked 1（from_name と client_name）・記録 ai_connection.revoke 1（対象はその人）・安全の記録はその人に", async () => {
    const { u: boss, token } = await person("b16");
    const { u: p, token: pt } = await person("b16p");
    const pm = await joinTenant(p, boss.tenantId, "佐藤 花子");
    const c = await w.connect(p, pt, { workspace: boss.tenantId });
    const id = await liveGrantId(pm, c.clientId);
    const r = await del(token, `${ALL}/${id}`);
    expect(r.status, await r.clone().text()).toBe(200);
    expect(await json(r)).toEqual({ data: { revoked: true } });
    expect((await grantOf(id)).revoke_reason).toBe("admin_revoked");
    expect(await w.check(c.access)).toBeNull();
    const bell = await w.one<{ payload: Record<string, unknown>; tenant_id: string }>(
      "select payload, tenant_id from notifications where member_id = $1 and event_kind_id = 'ai.revoked'",
      [pm],
    );
    expect(bell.tenant_id).toBe(boss.tenantId);
    expect(bell.payload).toMatchObject({ client_name: "Claude", from_name: expect.any(String) });
    const a = await w.one<{
      target_type: string;
      target_id: string;
      actor_member_id: string;
      payload: Record<string, unknown>;
    }>(
      "select target_type, target_id, actor_member_id, payload from audit_events where tenant_id = $1 and action = 'ai_connection.revoke'",
      [boss.tenantId],
    );
    expect(a).toMatchObject({ target_type: "members", target_id: pm, actor_member_id: boss.memberId });
    expect(a.payload).toEqual({ grant_id: id, client_name: "Claude" });
    expect(await events(pm, "ai_disconnected")).toBe(1);
  });

  it("K1524-API-017 管理者が管理の画面で自分の分を取り消す：200・self_revoked・鈴は 0・記録 ai_connection.revoke は 1 残る", async () => {
    const { u: boss, token } = await person("b17");
    const c = await w.connect(boss, token);
    const id = await liveGrantId(boss.memberId, c.clientId);
    expect((await del(token, `${ALL}/${id}`)).status).toBe(200);
    expect((await grantOf(id)).revoke_reason).toBe("self_revoked");
    expect(await bells(boss.memberId)).toBe(0);
    expect(await audits(boss.tenantId)).toBe(1);
  });

  it("K1524-API-018 守り：ほかの会社のつなぎ・自分の別の会社（B）のつなぎを管理の口で → 404 NOT_FOUND・前のまま・鈴も記録も 0", async () => {
    const { u: boss, token } = await person("b18");
    const b = await w.secondWorkspace(boss, "会社 B k1524-018", { role: "admin" });
    const inB = await rawGrant(b.tenantId, b.memberId);
    const { u: other } = await person("b18o");
    const elsewhere = await rawGrant(other.tenantId, other.memberId);
    for (const id of [inB, elsewhere]) {
      const r = await del(token, `${ALL}/${id}`);
      expect(r.status, id).toBe(404);
      expect((await json(r))["code"]).toBe("NOT_FOUND");
      expect((await grantOf(id)).revoked_at).toBeNull();
    }
    expect(await audits(boss.tenantId)).toBe(0);
    expect(await bells(other.memberId)).toBe(0);
  });

  it("K1524-API-019 対象の状態：会社に 501 のつなぎ → 500 件だけ（最後に使った新しい順）・capped true", async () => {
    const { u: boss, token } = await person("b19");
    const sato = await plainMember(boss.tenantId, "佐藤 花子");
    await h.admin.query(
      "insert into kaname_auth.oauth_clients (id, kind, name, redirect_uris) values ($1, 'dcr', 'Claude', $2)",
      [`kac_k1524_bulk_${boss.tenantId}`, ["http://localhost:33418/callback"]],
    );
    await h.admin.query(
      `insert into kaname_auth.oauth_grants (tenant_id, member_id, client_id, client_name, scope, resource, created_at, last_used_at)
       select $1, $2, $3, 'Claude', 'kaname', 'http://127.0.0.1:3001/mcp', now() - interval '1 day', now() - make_interval(mins => i)
       from generate_series(1, 501) i`,
      [boss.tenantId, sato, `kac_k1524_bulk_${boss.tenantId}`],
    );
    const data = await list(token, ALL);
    expect(data.connections).toHaveLength(500);
    expect(data.capped).toBe(true);
    const used = data.connections.map((c) => Date.parse(String(c.last_used_at)));
    expect([...used].sort((x, y) => y - x)).toEqual(used);
    // 落ちたのは一番古い 1 件（501 分前）：古い順に 500 件を取って並べ替える形では、この行が赤になる
    expect(Math.min(...used)).toBeGreaterThan(Date.now() - 501 * 60_000 + 30_000);
  });

  it("K1524-API-020 入口：取り消した後、記録の口 listAuditEvents の 1 行の字は「佐藤 花子 の Claude のつなぎを取り消した」", async () => {
    const { u: boss, token } = await person("b20");
    const sato = await plainMember(boss.tenantId, "佐藤 花子");
    const id = await rawGrant(boss.tenantId, sato, { name: "Claude" });
    expect((await del(token, `${ALL}/${id}`)).status).toBe(200);
    const r = await get(token, "/api/v1/audit_events");
    expect(r.status).toBe(200);
    const entries = ((await json(r)).data as { entries: { action: string; text: string }[] }).entries;
    expect(entries.find((e) => e.action === "ai_connection.revoke")?.text).toBe(
      "佐藤 花子 の Claude のつなぎを取り消した",
    );
  });

  it("K1524-API-021 失敗：鈴を書く所で DB が落ちる → 503 E-PAGE-003・つなぎは生きたまま・記録も安全の記録も増えない（1 つの取引）", async () => {
    const { u: boss, token } = await person("b21");
    const { u: p, token: pt } = await person("b21p");
    const pm = await joinTenant(p, boss.tenantId, "鈴木 一郎");
    const c = await w.connect(p, pt, { workspace: boss.tenantId });
    const id = await liveGrantId(pm, c.clientId);
    await h.admin.query("alter table notifications rename to notifications_k1524");
    let r: Response;
    try {
      r = await del(token, `${ALL}/${id}`);
    } finally {
      await h.admin.query("alter table notifications_k1524 rename to notifications");
    }
    expect(r.status).toBe(503);
    expect((await json(r))["code"]).toBe("E-PAGE-003");
    expect((await grantOf(id)).revoked_at).toBeNull();
    expect(await w.check(c.access)).not.toBeNull();
    expect(await audits(boss.tenantId)).toBe(0);
    expect(await events(pm, "ai_disconnected")).toBe(0);
  });

  it("K1524-API-022 守り：DB の 2 層目。管理者でない人が関数を直に呼ぶと app.ai_connections_workspace・app.ai_connection_revoke_admin は 42501。本人の関数はほかの人のつなぎで false", async () => {
    const { u } = await person("b22");
    await h.admin.query("update tenant_memberships set role = 'member' where member_id = $1", [u.memberId]);
    const { u: other } = await person("b22o");
    const otherGrant = await rawGrant(other.tenantId, other.memberId);
    const ctx: TenantContext = { tenantId: u.tenantId, userId: u.memberId, role: "member", stepUpAt: null };
    await expect(
      withTenant(appPool, ctx, (cl) => cl.query("select app.ai_connections_workspace()")),
    ).rejects.toMatchObject({
      code: "42501",
    });
    await expect(
      withTenant(appPool, ctx, (cl) => cl.query("select app.ai_connection_revoke_admin($1)", [otherGrant])),
    ).rejects.toMatchObject({ code: "42501" });
    const v = await withTenant(
      appPool,
      ctx,
      async (cl) =>
        (await cl.query<{ v: boolean }>("select app.ai_connection_revoke_mine($1) as v", [otherGrant])).rows[0]!.v,
    );
    expect(v).toBe(false);
    expect((await grantOf(otherGrant)).revoked_at).toBeNull();
  });

  it("K1524-API-024 対象の状態：外れた人のつなぎ（K-1514・K-1516 が revoke_reason member_left で閉じた物・A6）は会社の一覧に出ず、管理の口の取り消しは 404・理由は member_left のまま・記録 0", async () => {
    const { u: boss, token } = await person("b24");
    const left = await plainMember(boss.tenantId, "山田 太郎");
    const closed = await rawGrant(boss.tenantId, left, { usedMinAgo: 1 });
    await h.admin.query(
      "update kaname_auth.oauth_grants set revoked_at = now(), revoke_reason = 'member_left' where id = $1",
      [closed],
    );
    const live = await rawGrant(boss.tenantId, boss.memberId, { usedMinAgo: 2 });
    expect((await list(token, ALL)).connections.map((c) => c.id)).toEqual([live]);
    const r = await del(token, `${ALL}/${closed}`);
    expect(r.status).toBe(404);
    expect((await json(r))["code"]).toBe("NOT_FOUND");
    expect((await grantOf(closed)).revoke_reason).toBe("member_left");
    expect(await audits(boss.tenantId)).toBe(0);
  });
});

describe("K-1601 つないだ AI の一覧の confirm_mode", () => {
  it("K1601-API-008 本人の一覧・管理者の一覧とも、1 つのつなぎに confirm_mode（全部許可のつなぎは all・ほかは ask）", async () => {
    const { u: boss, token } = await person("k1601-008");
    const askId = await rawGrant(boss.tenantId, boss.memberId, { usedMinAgo: 1 });
    const allId = await rawGrant(boss.tenantId, boss.memberId, { usedMinAgo: 5 });
    await h.admin.query("update kaname_auth.oauth_grants set confirm_mode = 'all' where id = $1", [allId]);
    for (const path of [MINE, ALL]) {
      const { connections } = await list(token, path);
      expect(
        connections.map((c) => [c.id, c["confirm_mode"]]),
        path,
      ).toEqual([
        [askId, "ask"],
        [allId, "all"],
      ]);
    }
  });
});
