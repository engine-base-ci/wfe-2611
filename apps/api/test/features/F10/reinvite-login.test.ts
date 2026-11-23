// K-852「外した人を招き直したとき」（その会社しか持たない外した人は招待があってもログインできないまま＝門は変えない・
//   ほかの会社を持つ外した人が今のアカウントで参加し直すと、参加の関数 app.join_invitation が 30 日の内の兼務と役割を戻す）の単体の試験（D-154.85・D-154.26・D-154.41）。
// 名前の頭の行 ID（K852-API-…）は 11_tickets/K-852.md の表に 1 対 1 で結ぶ。土台は F2/invite.harness.ts（K-331・本番と同じ bootApi・本物の DB・本物のログインの部品）。
// 外した印は K-849 の app.member_erase と同じ形を DB に直に置く（members.deleted_at・所属の status left・グループの所属の行に同じ時刻の消した印・セッションの失効）。
//   外す口（K-848）は本人確認と引き継ぎ先が要り、この葉の分岐と関係が無いので通さない（外す口の通しは K-845 の中間テストが持つ）。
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
/** host のワークスペースに新しいアカウントで参加した人（参加の口・K-332）。その会社しか持たない */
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
/** 自分の会社を持つ人が、host のワークスペースに今のアカウントで参加した（参加の口・K-333）。ほかに使える会社を持つ */
async function joinCurrent(host: User, tag: string): Promise<Joined & { me: User }> {
  const me = await h.makeUser(tag);
  const inv = await h.invite(host, { email: me.email });
  const r = await h.accept(inv.token, {}, { headers: h.bearer(await h.tokenOf(me)) });
  expect(r.status, await r.clone().text()).toBe(201);
  const m = await h.admin.query<{ m: string }>(
    "select member_id as m from tenant_memberships where tenant_id = $1 and auth_user_id = $2",
    [host.tenantId, me.userId],
  );
  return { me, email: me.email, userId: me.userId, memberId: m.rows[0]!.m, tenantId: host.tenantId };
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
const restoredEvents = async (tenantId: string) =>
  (
    await h.admin.query<{ n: number }>(
      "select count(*)::int as n from security_events where tenant_id = $1 and kind_id = 'member_restored'",
      [tenantId],
    )
  ).rows[0]!.n;
const signInBody = async (email: string) => {
  const r = await h.signIn(email, PW);
  return { status: r.status, body: await h.json(r) };
};
const ticketKinds = (token: string) => h.req("GET", "/api/v1/ticket_kinds", undefined, { headers: h.bearer(token) });
/** ほかの会社を持つ外した人が、今のアカウントで招待に参加し直す（ログイン → 参加の口） */
async function rejoin(j: Joined & { me: User }, inviteToken: string): Promise<Response> {
  return h.accept(inviteToken, {}, { headers: h.bearer(await h.tokenOf(j.me)) });
}

describe("K-852 その会社しか持たない外した人：招待があってもログインできない（門は変えない・D-154.85）", () => {
  it("K852-API-001 外した人に本人宛ての使える招待（宛てをそのまま・大文字・前後に空白の 3 通り）：どれも 403・E-AUTH-007。認証のセッションは増えず、門は 'member_left'", async () => {
    const host = await h.owner("h001");
    const b = await joinNew(host, "b001");
    await removed(b.memberId);
    const plain = await h.invite(host, { email: b.email });
    const upper = await h.invite(host, { email: h.email("upper-001") });
    await h.admin.query("update invitations set email = $2 where id = $1", [upper.id, b.email.toUpperCase()]);
    const padded = await h.invite(host, { email: h.email("pad-001") });
    await h.admin.query("update invitations set email = $2 where id = $1", [padded.id, `  ${b.email} `]);
    for (const keep of [plain.id, upper.id, padded.id]) {
      await h.admin.query("update invitations set revoked_at = now() where tenant_id = $1 and id <> $2 and revoked_at is null", [
        host.tenantId,
        keep,
      ]);
      await h.admin.query("update invitations set revoked_at = null where id = $1", [keep]);
      const before = await h.authSessions(b.userId);
      const r = await signInBody(b.email);
      expect(r.status, JSON.stringify(r.body)).toBe(403);
      expect(r.body["code"]).toBe("E-AUTH-007");
      expect(await h.authSessions(b.userId)).toBe(before);
    }
    const gate = await h.admin.query<{ v: string }>("select app.login_gate($1) as v", [b.userId]);
    expect(gate.rows[0]!.v).toBe("member_left");
  });

  it("K852-API-002 2 段階を付けた人を、その人の唯一の会社から外し、別の会社が同じメールで招いた：パスワードの段の後、6 けたの口（verifySignInCode）が 403・E-AUTH-007。認証のセッションは増えない", async () => {
    const host = await h.owner("h002");
    const me = await h.makeUser("me002", { twoFactor: true });
    await removed(me.memberId);
    await h.invite(host, { email: me.email });
    const pending = await pendingOf(h, me);
    const before = await h.authSessions(me.userId);
    const r = await h.verifyCode({ pending, code: totp(me.secret!) });
    expect(r.status, await r.clone().text()).toBe(403);
    expect((await h.json(r))["code"]).toBe("E-AUTH-007");
    expect(await h.authSessions(me.userId)).toBe(before);
  });

  it("K852-API-003 使える会社で止められている人に招待がある：今までどおり 403・E-AUTH-011（止めが先・文は正本）", async () => {
    const host = await h.owner("h003");
    const me = await h.makeUser("me003");
    await h.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [me.memberId]);
    await h.invite(host, { email: me.email });
    const r = await signInBody(me.email);
    expect(r.status).toBe(403);
    expect(r.body["code"]).toBe("E-AUTH-011");
    expect(r.body["message"]).toBe(msg("E-AUTH-011"));
  });
});

describe("K-852 ほかの会社を持つ外した人：今のアカウントで参加し直すと 30 日の内の兼務と役割が戻る（D-154.26・D-154.41）", () => {
  it("K852-API-004 ログイン 201（答えの鍵は今のまま token・two_factor・pending）→ 下見の signed_in は本人 → 参加 201・workspace_id は招いた会社。会社の人の行は外す前と同じ id で生き返り、その印で会社の口が 200", async () => {
    const host = await h.owner("h004");
    const b = await joinCurrent(host, "b004");
    await removed(b.memberId);
    const inv = await h.invite(host, { email: b.email });
    await h.tokenOf(b.me);
    const s = await signInBody(b.email);
    expect(s.status, JSON.stringify(s.body)).toBe(201);
    expect(Object.keys(s.body.data!).sort()).toEqual(["pending", "token", "two_factor"]);
    const t = String(s.body.data!["token"]);
    const p = await h.preview(inv.token, { headers: h.bearer(t) });
    expect(p.status).toBe(200);
    expect((await h.json(p)).data!["signed_in"]).toEqual({
      email: b.email.toLowerCase(),
      email_matches: true,
      already_member: false,
    });
    const r = await h.accept(inv.token, {}, { headers: h.bearer(t) });
    expect(r.status, await r.clone().text()).toBe(201);
    const d = (await h.json(r)).data!;
    expect(d["workspace_id"]).toBe(host.tenantId);
    const alive = await h.admin.query<{ n: number }>(
      "select count(*)::int as n from members where id = $1 and deleted_at is null",
      [b.memberId],
    );
    expect(alive.rows[0]!.n, "外す前と同じ行が生き返る").toBe(1);
    expect((await ticketKinds(String(d["token"] ?? t))).status).toBe(200);
  });

  it("K852-API-005 外して 10 日：招いたグループが主（招いた役割）・外す前の兼務が戻る。役割は外す前と招いた役割の低いほう（経理部 manager → member）。member_restored の安全の出来事が 1 行", async () => {
    const host = await h.owner("h005");
    const b = await joinCurrent(host, "b005");
    const acct = await groupOf(host, "経理部", "ACC005");
    await alsoIn(b, acct, "manager");
    await removed(b.memberId, "10 days");
    const inv = await h.invite(host, { email: b.email, role: "member" });
    expect((await rejoin(b, inv.token)).status).toBe(201);
    expect(await membershipsOf(b.memberId)).toEqual([
      { scope_id: inv.scopeId, role: "member", is_primary: true },
      { scope_id: acct, role: "member", is_primary: false },
    ]);
    expect(await restoredEvents(host.tenantId)).toBe(1);
  });

  it("K852-API-006 外して 31 日たってから招かれて参加：招いたグループだけ（兼務は戻らない）・member_restored は 0", async () => {
    const host = await h.owner("h006");
    const b = await joinCurrent(host, "b006");
    const acct = await groupOf(host, "経理部", "ACC006");
    await alsoIn(b, acct, "member");
    await removed(b.memberId, "31 days");
    const inv = await h.invite(host, { email: b.email });
    expect((await rejoin(b, inv.token)).status).toBe(201);
    expect((await membershipsOf(b.memberId)).map((r) => r.scope_id)).toEqual([inv.scopeId]);
    expect(await restoredEvents(host.tenantId)).toBe(0);
  });

  it("K852-API-007 参加の途中で失敗：(1) 招待が参加の直前に取り消された → 410・E-INV-002。(2) 戻す手順の後で落ちる（参加の関数を、生きた招待・本人・無いログインの印で直に呼ぶ → 末尾の「切り替えるセッションが無い」で例外）→ 取引ごと戻る。どちらも会社の人の行は消えたまま・所属は 0・member_restored は 0・招待は使われないまま", async () => {
    const host = await h.owner("h007");
    const b = await joinCurrent(host, "b007");
    const acct = await groupOf(host, "経理部", "ACC007");
    await alsoIn(b, acct, "member");
    await removed(b.memberId, "10 days");
    const gone = await h.invite(host, { email: b.email });
    await h.admin.query("update invitations set revoked_at = now() where id = $1", [gone.id]);
    const r = await rejoin(b, gone.token);
    expect(r.status).toBe(410);
    expect((await h.json(r))["code"]).toBe("E-INV-002");
    const live = await h.invite(host, { email: b.email });
    const hash = await h.admin.query<{ token_hash: string }>("select token_hash from invitations where id = $1", [live.id]);
    await expect(
      h.admin.query("select * from app.join_invitation($1, $2, $3)", [hash.rows[0]!.token_hash, b.userId, "no-such-session"]),
    ).rejects.toThrow(/切り替えるセッションが無い/);
    const alive = await h.admin.query<{ n: number }>(
      "select count(*)::int as n from members where id = $1 and deleted_at is null",
      [b.memberId],
    );
    expect(alive.rows[0]!.n).toBe(0);
    expect(await membershipsOf(b.memberId)).toEqual([]);
    expect(await restoredEvents(host.tenantId)).toBe(0);
    expect((await h.row(live.id)).accepted_member_id).toBeNull();
  });

  it("K852-API-008 外して 10 日・兼務の 1 つのグループを外した後に消した：今も在る兼務（経理部）だけ戻り、消したグループ（総務部）は戻さない。member_restored は 1", async () => {
    const host = await h.owner("h008");
    const b = await joinCurrent(host, "b008");
    const acct = await groupOf(host, "経理部", "ACC008");
    const gone = await groupOf(host, "総務部", "GEN008");
    await alsoIn(b, acct, "member");
    await alsoIn(b, gone, "member");
    await removed(b.memberId, "10 days");
    await h.admin.query("update scopes set deleted_at = now() where id = $1", [gone]);
    const inv = await h.invite(host, { email: b.email });
    expect((await rejoin(b, inv.token)).status).toBe(201);
    expect(await membershipsOf(b.memberId)).toEqual([
      { scope_id: inv.scopeId, role: "member", is_primary: true },
      { scope_id: acct, role: "member", is_primary: false },
    ]);
    expect(await restoredEvents(host.tenantId)).toBe(1);
  });

  it("K852-API-009 外す前 member・招いた役割 manager（外して 10 日・兼務 経理部 member）：主＝招いたグループ manager・兼務 経理部は member のまま（低いほう・招いた役割まで上げない）。member_restored は 1", async () => {
    const host = await h.owner("h009");
    const b = await joinCurrent(host, "b009");
    const acct = await groupOf(host, "経理部", "ACC009");
    await alsoIn(b, acct, "member");
    await removed(b.memberId, "10 days");
    const inv = await h.invite(host, { email: b.email, role: "manager" });
    expect((await rejoin(b, inv.token)).status).toBe(201);
    expect(await membershipsOf(b.memberId)).toEqual([
      { scope_id: inv.scopeId, role: "manager", is_primary: true },
      { scope_id: acct, role: "member", is_primary: false },
    ]);
    expect(await restoredEvents(host.tenantId)).toBe(1);
  });

  it("K852-API-010 招いたグループが外す前の主と違う（外す前の主は一番上のグループ manager・招いたのは経理部 member）：主＝経理部 member・外す前の主（一番上）は兼務で戻り役割は低いほう（member）。主の所属は 1 つだけ", async () => {
    const host = await h.owner("h010");
    const b = await joinCurrent(host, "b010");
    const top = await h.admin.query<{ scope_id: string }>(
      "select scope_id from scope_memberships where member_id = $1 and is_primary and deleted_at is null",
      [b.memberId],
    );
    const topId = top.rows[0]!.scope_id;
    await h.admin.query("update scope_memberships set role = 'manager' where member_id = $1 and scope_id = $2", [b.memberId, topId]);
    const acct = await groupOf(host, "経理部", "ACC010");
    await removed(b.memberId, "10 days");
    const inv = await h.invite(host, { email: b.email, role: "member", scopeId: acct });
    expect((await rejoin(b, inv.token)).status).toBe(201);
    expect(await membershipsOf(b.memberId)).toEqual(
      [
        { scope_id: acct, role: "member", is_primary: true },
        { scope_id: topId, role: "member", is_primary: false },
      ],
    );
    expect(await restoredEvents(host.tenantId)).toBe(1);
  });

  it("K852-API-011 30 日の境の内側の端：外して 29 日 23 時間で招かれて参加 → 兼務 経理部が戻る・member_restored 1", async () => {
    const host = await h.owner("h011");
    const b = await joinCurrent(host, "b011");
    const acct = await groupOf(host, "経理部", "ACC011");
    await alsoIn(b, acct, "member");
    await removed(b.memberId, "29 days 23 hours");
    const inv = await h.invite(host, { email: b.email });
    expect((await rejoin(b, inv.token)).status).toBe(201);
    expect((await membershipsOf(b.memberId)).map((r) => r.scope_id)).toEqual([inv.scopeId, acct]);
    expect(await restoredEvents(host.tenantId)).toBe(1);
  });

  it("K852-API-012 招待が外す前に作られていた（招待を作った 2 分前の後、1 分前に外した＝招き直しではない）：参加は 201 だが兼務は戻らない（招いたグループだけ）・member_restored 0", async () => {
    const host = await h.owner("h012");
    const b = await joinCurrent(host, "b012");
    const acct = await groupOf(host, "経理部", "ACC012");
    await alsoIn(b, acct, "member");
    const inv = await h.invite(host, { email: b.email });
    await h.admin.query("update invitations set created_at = now() - interval '2 minutes' where id = $1", [inv.id]);
    await removed(b.memberId, "1 minute");
    expect((await rejoin(b, inv.token)).status).toBe(201);
    expect((await membershipsOf(b.memberId)).map((r) => r.scope_id)).toEqual([inv.scopeId]);
    expect(await restoredEvents(host.tenantId)).toBe(0);
  });
});
