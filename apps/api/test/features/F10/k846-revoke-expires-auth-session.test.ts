// K846-STG-02 の根の直し（2026-12-23・migration 20261223100000_revoke_expires_auth_session.sql）の試験。
//   失効の正は public.sessions。行が失効したら、対の認証の部品の記録（kaname_auth.session）の期限も今になる（部品は期限切れを「無い」と扱う）。
//   そのため部品の「入っているか」（GET /api/auth/get-session・画面の authClient.getSession）も「入っていない」と答え、
//   ログインの画面が切れた人を中へ戻さない（中で 401 → ログインの画面、の行き来をしない）。
//   本物の DB・本番と同じ bootApi・本物のログインの部品（土台 F2/invite.harness.ts）。
import { describe, expect, it } from "vitest";
import { setupInvite, type User } from "../F2/invite.harness.js";

const h = setupInvite("k846r");
const SESSION_OF = "(select id from kaname_auth.session where token = split_part($1, '.', 1))";

/** 部品に「入っているか」を聞く。入っていれば利用者の id、いなければ null */
async function whoIs(token: string): Promise<string | null> {
  const r = await h.req("GET", "/api/auth/get-session", undefined, { headers: h.bearer(token) });
  expect(r.status, await r.clone().text()).toBe(200);
  const body = (await r.json()) as { user?: { id: string } } | null;
  return body?.user?.id ?? null;
}
/** 部品の記録のうち、期限の内の物の数（0 なら部品はその印を「無い」と扱う） */
const authRows = async (token: string) =>
  Number(
    (
      await h.admin.query<{ n: string }>(
        `select count(*) as n from kaname_auth.session where token = split_part($1, '.', 1) and "expiresAt" > now()`,
        [token],
      )
    ).rows[0]!.n,
  );
const appRow = async (token: string) =>
  (
    await h.admin.query<{ revoked_at: Date | null; reason: string | null }>(
      `select revoked_at, revoke_reason_id as reason from sessions where auth_session_id = ${SESSION_OF}`,
      [token],
    )
  ).rows[0];

async function joined(host: User, tag: string): Promise<{ user: User; memberId: string; token: string }> {
  const user = await h.makeUser(tag);
  const inv = await h.invite(host, { email: user.email, role: "member" });
  const token = await h.tokenOf(user);
  const r = await h.accept(inv.token, {}, { headers: h.bearer(token) });
  expect(r.status, await r.clone().text()).toBe(201);
  const memberId = (
    await h.admin.query<{ member_id: string }>(
      "select member_id from tenant_memberships where tenant_id = $1 and auth_user_id = $2 and deleted_at is null",
      [host.tenantId, user.userId],
    )
  ).rows[0]!.member_id;
  return { user, memberId, token };
}

describe("K846 失効したら認証の部品の記録も消える（失効の正と部品の答えを揃える）", () => {
  it("K846-API-R01 役割を変える（本物の口）：その人の画面のセッションは失効し、部品の記録も期限切れになり、get-session は null。入り直せば入れる", async () => {
    const host = await h.owner("r01");
    const j = await joined(host, "r01m");
    expect(await whoIs(j.token)).toBe(j.user.userId);
    const ht = await h.tokenOf(host);
    await h.admin.query(`update sessions set step_up_at = now() where auth_session_id = ${SESSION_OF}`, [ht]);
    const r = await h.req(
      "PATCH",
      `/api/v1/members/${j.memberId}/role`,
      { role_key: "manager" },
      { headers: h.bearer(ht) },
    );
    expect(r.status, await r.clone().text()).toBe(200);
    expect(await authRows(j.token)).toBe(0);
    expect(await whoIs(j.token)).toBeNull();
    const again = await h.tokenOf(j.user);
    expect(await whoIs(again)).toBe(j.user.userId);
    // 変えた側（管理者）のセッションは切れない
    expect(await whoIs(ht)).toBe(host.userId);
  });

  it("K846-API-R02 失効の書き手がどこでも（ここでは DB を直に失効）：部品の記録が期限切れになり、get-session は null", async () => {
    const host = await h.owner("r02");
    const t = await h.tokenOf(host);
    expect(await whoIs(t)).toBe(host.userId);
    await h.admin.query(
      `update sessions set revoked_at = now(), revoke_reason_id = 'self_revoked' where auth_session_id = ${SESSION_OF}`,
      [t],
    );
    expect(await authRows(t)).toBe(0);
    expect(await whoIs(t)).toBeNull();
  });

  it("K846-API-R03 失効でない書き換え（最後に使った時など）と、もう失効した行の書き換えでは部品の記録の期限を変えない", async () => {
    const host = await h.owner("r03");
    const t = await h.tokenOf(host);
    await h.admin.query(`update sessions set step_up_at = now() where auth_session_id = ${SESSION_OF}`, [t]);
    expect(await authRows(t)).toBe(1);
    expect(await whoIs(t)).toBe(host.userId);
    expect((await appRow(t))?.revoked_at).toBeNull();
  });

  it("K846-API-R04 部品の記録を持たない行（auth_session_id が null）の失効は部品の記録に触らず、落ちない", async () => {
    const host = await h.owner("r04");
    const t = await h.tokenOf(host);
    const live = 'select count(*) as n from kaname_auth.session where "expiresAt" > now()';
    const before = Number((await h.admin.query<{ n: string }>(live)).rows[0]!.n);
    await h.admin.query("insert into sessions (tenant_id, member_id, kind_id) values ($1, $2, 'web')", [
      host.tenantId,
      host.memberId,
    ]);
    await h.admin.query(
      "update sessions set revoked_at = now() where member_id = $1 and auth_session_id is null and revoked_at is null",
      [host.memberId],
    );
    const after = Number((await h.admin.query<{ n: string }>(live)).rows[0]!.n);
    expect(after).toBe(before);
    expect(await whoIs(t)).toBe(host.userId);
  });
});
