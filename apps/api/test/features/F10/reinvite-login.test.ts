// K-852「外した人が招き直しを受けるときのログイン」（ログインの門 app.login_gate・ログインの口の invite_only・招待の下見と参加の口が
//   会社の人の無いログインを本人と見る・参加で 30 日の内の所属を戻す）の単体の試験（D-154.82・D-154.26・D-154.41）。
// 名前の頭の行 ID（K852-API-…）は 11_tickets/K-852.md の表に 1 対 1 で結ぶ。土台は F2/invite.harness.ts（K-331・本番と同じ bootApi・本物の DB・本物のログインの部品）。
// 外した印は K-849 の app.member_erase と同じ形を DB に直に置く（members.deleted_at・所属の status left・グループの所属の行に同じ時刻の消した印・セッションの失効）。
//   外す口（K-848）は本人確認と引き継ぎ先が要り、この葉の分岐（ログイン）と関係が無いので通さない（外す口の通しは K-845 の中間テストが持つ）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { describe, expect, it } from "vitest";
import { PW, msg, setupInvite, type User } from "../F2/invite.harness.js";
import { pendingOf, totp } from "../F1/login.harness.js";

const h = setupInvite("k852");

interface Joined {
  email: string;
  userId: string;
  memberId: string;
  tenantId: string;
}
/** host のワークスペースに新しいアカウントで参加した人（参加の口・K-332） */
async function joinNew(host: User, tag: string): Promise<Joined> {
  const inv = await h.invite(host, { email: h.email(tag) });
  const r = await h.accept(inv.token, { name: `外される ${tag}`, password: PW });
  expect(r.status, await r.clone().text()).toBe(201);
  const m = await h.admin.query<{ m: string; u: string }>(
    `select m.id as m, u.id as u from kaname_auth."user" u join members m on m.auth_user_id = u.id
      where lower(u.email) = lower($1) and m.tenant_id = $2`,
    [inv.email, host.tenantId],
  );
  return { email: inv.email, userId: m.rows[0]!.u, memberId: m.rows[0]!.m, tenantId: host.tenantId };
}
/** K-849 の外した印と同じ形を置く（ago 前に外した）。グループの所属の行は members と同じ時刻で消す */
async function removed(memberId: string, ago = "1 minute"): Promise<void> {
  await h.admin.query("update members set deleted_at = now() - $2::interval where id = $1", [memberId, ago]);
  await h.admin.query("update tenant_memberships set status = 'left' where member_id = $1", [memberId]);
  await h.admin.query(
    "update scope_memberships set deleted_at = (select deleted_at from members where id = $1) where member_id = $1 and deleted_at is null",
    [memberId],
  );
  await h.admin.query("update sessions set revoked_at = now() where member_id = $1 and revoked_at is null", [memberId]);
}
async function groupOf(host: User, name: string, prefix: string): Promise<string> {
  const top = await h.admin.query<{ id: string }>(
    "select id from scopes where tenant_id = $1 and parent_id is null and deleted_at is null order by created_at limit 1",
    [host.tenantId],
  );
  const r = await h.admin.query<{ id: string }>(
    "insert into scopes (tenant_id, name, parent_id, ticket_prefix) values ($1, $2, $3, $4) returning id",
    [host.tenantId, name, top.rows[0]!.id, prefix],
  );
  return r.rows[0]!.id;
}
const alsoIn = (j: Joined, scopeId: string, role: string) =>
  h.admin.query(
    "insert into scope_memberships (tenant_id, member_id, scope_id, is_primary, role) values ($1, $2, $3, false, $4)",
    [j.tenantId, j.memberId, scopeId, role],
  );
const membershipsOf = async (memberId: string) =>
  (
    await h.admin.query<{ scope_id: string; role: string; is_primary: boolean }>(
      "select scope_id, role, is_primary from scope_memberships where member_id = $1 and deleted_at is null order by is_primary desc, scope_id",
      [memberId],
    )
  ).rows;
const signInBody = async (email: string) => {
  const r = await h.signIn(email, PW);
  return { status: r.status, body: await h.json(r) };
};
const ticketKinds = (token: string) => h.req("GET", "/api/v1/ticket_kinds", undefined, { headers: h.bearer(token) });

describe("K-852 ログインの門：外した人 × 本人のメール宛ての招待", () => {
  it("K852-API-001 その会社しか持たない人を外し、同じ会社が同じメールで招き直した：ログインの口 201・鍵はちょうど token・two_factor・pending・invite_only・invite_only は真", async () => {
    const host = await h.owner("h001");
    const b = await joinNew(host, "b001");
    await removed(b.memberId);
    await h.invite(host, { email: b.email });
    const r = await signInBody(b.email);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(Object.keys(r.body.data!).sort()).toEqual(["invite_only", "pending", "token", "two_factor"]);
    expect(r.body.data!["invite_only"]).toBe(true);
    expect(typeof r.body.data!["token"]).toBe("string");
  });

  it("K852-API-002 外した人に招待が無い：今までどおり 403・E-AUTH-007・その人の認証のセッションは残らない", async () => {
    const host = await h.owner("h002");
    const b = await joinNew(host, "b002");
    await removed(b.memberId);
    const before = await h.authSessions(b.userId);
    const r = await signInBody(b.email);
    expect(r.status).toBe(403);
    expect(r.body["code"]).toBe("E-AUTH-007");
    expect(await h.authSessions(b.userId)).toBe(before);
  });

  it.each([
    ["期限切れ", { expired: true }],
    ["取り消した", { revoked: true }],
    ["使った", { used: true }],
  ] as const)("K852-API-003 使えない招待（%s）しか無い：403・E-AUTH-007", async (_label, o) => {
    const host = await h.owner(`h003-${_label}`);
    const b = await joinNew(host, `b003-${_label}`);
    await removed(b.memberId);
    await h.invite(host, { email: b.email, ...o });
    const r = await signInBody(b.email);
    expect(r.status).toBe(403);
    expect(r.body["code"]).toBe("E-AUTH-007");
  });

  it("K852-API-004 招待がほかのメール宛て：403・E-AUTH-007（宛てを大文字小文字だけ変えた招待・宛ての前後に空白がある招待は本人宛てとみなし 201）", async () => {
    const host = await h.owner("h004");
    const b = await joinNew(host, "b004");
    await removed(b.memberId);
    await h.invite(host, { email: h.email("someone-else-004") });
    expect((await signInBody(b.email)).status).toBe(403);
    const upper = await h.invite(host, { email: b.email.toUpperCase() });
    const r = await signInBody(b.email);
    expect(r.status).toBe(201);
    expect(r.body.data!["invite_only"]).toBe(true);
    await h.admin.query("update invitations set revoked_at = now() where id = $1", [upper.id]);
    expect((await signInBody(b.email)).status).toBe(403);
    const padded = await h.invite(host, { email: h.email("pad-004") });
    await h.admin.query("update invitations set email = $2 where id = $1", [padded.id, `  ${b.email} `]);
    const r2 = await signInBody(b.email);
    expect(r2.status).toBe(201);
    expect(r2.body.data!["invite_only"]).toBe(true);
  });

  it("K852-API-005 ほかに使える会社がある人：今までどおり 201・invite_only は偽（招待があっても変えない）・その印で会社の口が使える", async () => {
    const host = await h.owner("h005");
    const me = await h.makeUser("me005");
    await h.invite(host, { email: me.email });
    const r = await signInBody(me.email);
    expect(r.status).toBe(201);
    expect(r.body.data!["invite_only"]).toBe(false);
    expect((await ticketKinds(String(r.body.data!["token"]))).status).toBe(200);
  });

  it("K852-API-006 使える会社で止められている人に招待がある：今までどおり 403・E-AUTH-011（止めが先）", async () => {
    const host = await h.owner("h006");
    const me = await h.makeUser("me006");
    await h.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [me.memberId]);
    await h.invite(host, { email: me.email });
    const r = await signInBody(me.email);
    expect(r.status).toBe(403);
    expect(r.body["code"]).toBe("E-AUTH-011");
    expect(r.body["message"]).toBe(msg("E-AUTH-011"));
  });

  it("K852-API-007 招待だけのログインの印で会社の口を呼ぶ：401（会社の画面は開けない）。public.sessions に行は無い", async () => {
    const host = await h.owner("h007");
    const b = await joinNew(host, "b007");
    await removed(b.memberId);
    await h.invite(host, { email: b.email });
    const t = String((await signInBody(b.email)).body.data!["token"]);
    expect((await ticketKinds(t)).status).toBe(401);
    const rows = await h.admin.query<{ n: number }>(
      "select count(*)::int as n from sessions x join kaname_auth.session a on a.id = x.auth_session_id where a.token = $1 and x.revoked_at is null",
      [t],
    );
    expect(rows.rows[0]!.n).toBe(0);
  });

  it("K852-API-008 2 段階を付けた人：パスワードの段は 201・two_factor 真・pending。6 けたの口（verifySignInCode）が 201・鍵は token・backup_codes_left・invite_only で invite_only は真", async () => {
    const host = await h.owner("h008");
    const me = await h.makeUser("me008", { twoFactor: true });
    await removed(me.memberId);
    await h.invite(host, { email: me.email });
    const pending = await pendingOf(h, me);
    const r = await h.verifyCode({ pending, code: totp(me.secret!) });
    expect(r.status, await r.clone().text()).toBe(201);
    const d = (await h.json(r)).data!;
    expect(Object.keys(d).sort()).toEqual(["backup_codes_left", "invite_only", "token"]);
    expect(d["invite_only"]).toBe(true);
  });
});

describe("K-852 招待の下見と参加：招待だけのログインの印", () => {
  it("K852-API-009 下見（getInvitation）を招待だけの印で開く：200・signed_in は { email: 本人のメール, email_matches: 真, already_member: 偽 }", async () => {
    const host = await h.owner("h009");
    const b = await joinNew(host, "b009");
    await removed(b.memberId);
    const inv = await h.invite(host, { email: b.email });
    const t = String((await signInBody(b.email)).body.data!["token"]);
    const r = await h.preview(inv.token, { headers: h.bearer(t) });
    expect(r.status).toBe(200);
    expect((await h.json(r)).data!["signed_in"]).toEqual({
      email: b.email.toLowerCase(),
      email_matches: true,
      already_member: false,
    });
  });

  it("K852-API-010 今のアカウントで参加（acceptInvitation）を招待だけの印で：201・workspace_id は招いた会社。その印の sessions の行ができて会社の人に結ばれ、会社の口が 200", async () => {
    const host = await h.owner("h010");
    const b = await joinNew(host, "b010");
    await removed(b.memberId);
    const inv = await h.invite(host, { email: b.email });
    const t = String((await signInBody(b.email)).body.data!["token"]);
    const r = await h.accept(inv.token, {}, { headers: h.bearer(t) });
    expect(r.status, await r.clone().text()).toBe(201);
    const d = (await h.json(r)).data!;
    expect(d["workspace_id"]).toBe(host.tenantId);
    const s = await h.admin.query<{ tenant_id: string; member_id: string }>(
      "select x.tenant_id, x.member_id from sessions x join kaname_auth.session a on a.id = x.auth_session_id where a.token = $1 and x.revoked_at is null",
      [String(d["token"])],
    );
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0]!.tenant_id).toBe(host.tenantId);
    expect((await ticketKinds(String(d["token"]))).status).toBe(200);
  });

  it("K852-API-011 外して 30 日の内に参加：招いたグループが主（招いた役割）・外す前の兼務が戻る。役割は外す前と招いた役割の低いほう（経理部 manager → member）。member_restored の安全の出来事が 1 行", async () => {
    const host = await h.owner("h011");
    const b = await joinNew(host, "b011");
    const acct = await groupOf(host, "経理部", "ACC011");
    await alsoIn(b, acct, "manager");
    await removed(b.memberId, "10 days");
    const inv = await h.invite(host, { email: b.email, role: "member" });
    const t = String((await signInBody(b.email)).body.data!["token"]);
    expect((await h.accept(inv.token, {}, { headers: h.bearer(t) })).status).toBe(201);
    const [m] = (
      await h.admin.query<{ id: string }>(
        `select m.id from members m join tenant_memberships tm on tm.member_id = m.id
          where tm.tenant_id = $1 and (tm.auth_user_id = $2 or m.auth_user_id = $2) and m.deleted_at is null and tm.status = 'active'`,
        [host.tenantId, b.userId],
      )
    ).rows;
    expect(m, "参加した人の行が 1 つ").toBeTruthy();
    expect(await membershipsOf(m!.id)).toEqual([
      { scope_id: inv.scopeId, role: "member", is_primary: true },
      { scope_id: acct, role: "member", is_primary: false },
    ]);
    const ev = await h.admin.query<{ n: number }>(
      "select count(*)::int as n from security_events where tenant_id = $1 and kind_id = 'member_restored'",
      [host.tenantId],
    );
    expect(ev.rows[0]!.n).toBe(1);
  });

  it("K852-API-012 外して 31 日たってから招かれて参加：招いたグループだけ（兼務は戻らない）・member_restored は 0", async () => {
    const host = await h.owner("h012");
    const b = await joinNew(host, "b012");
    const acct = await groupOf(host, "経理部", "ACC012");
    await alsoIn(b, acct, "member");
    await removed(b.memberId, "31 days");
    const inv = await h.invite(host, { email: b.email });
    const t = String((await signInBody(b.email)).body.data!["token"]);
    expect((await h.accept(inv.token, {}, { headers: h.bearer(t) })).status).toBe(201);
    const rows = await h.admin.query<{ scope_id: string }>(
      `select sm.scope_id from scope_memberships sm join tenant_memberships tm on tm.member_id = sm.member_id
        where tm.tenant_id = $1 and tm.auth_user_id = $2 and sm.deleted_at is null`,
      [host.tenantId, b.userId],
    );
    expect(rows.rows.map((r) => r.scope_id)).toEqual([inv.scopeId]);
    const ev = await h.admin.query<{ n: number }>(
      "select count(*)::int as n from security_events where tenant_id = $1 and kind_id = 'member_restored'",
      [host.tenantId],
    );
    expect(ev.rows[0]!.n).toBe(0);
  });

  it("K852-API-013 参加の途中で失敗（招待が参加の直前に取り消された）：410・E-INV-002。sessions の行は作られず、その印は会社の口で 401 のまま", async () => {
    const host = await h.owner("h013");
    const b = await joinNew(host, "b013");
    await removed(b.memberId);
    const inv = await h.invite(host, { email: b.email });
    const t = String((await signInBody(b.email)).body.data!["token"]);
    await h.admin.query("update invitations set revoked_at = now() where id = $1", [inv.id]);
    const r = await h.accept(inv.token, {}, { headers: h.bearer(t) });
    expect(r.status).toBe(410);
    expect((await h.json(r))["code"]).toBe("E-INV-002");
    expect((await ticketKinds(t)).status).toBe(401);
  });
});
