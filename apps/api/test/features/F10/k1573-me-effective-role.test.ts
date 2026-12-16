// K-1573「自分のことを返す口（GET /api/auth-ext/me）の role_id を、今の会社での役割にする」の試験。行 ID（K1573-UN-…／K1573-API-…）は 11_tickets/K-1573.md の行の表と 1 対 1。
//   UN：役割を決める関数 effectiveRoleId（apps/api/src/auth/ext.ts が export する・DB を読まない）だけを呼ぶ。
//   API：本物の DB・本番と同じ bootApi・本物のログインの部品（土台 F2/invite.harness.ts・K-331）。人は本物の招待を受けて会社に入り、
//     役割は本物の口（updateMemberRole PATCH /api/v1/members/:id/role・updateMemberGroups PATCH /api/v1/members/:id/groups・
//     suspendMember／resumeMember）で変え、その後に /me を読む。役割を変える口は本人確認の取り直しが要る（D-128.97）ので、呼ぶ前にその印の step_up_at を今にする。
//   役割を変える・止めると、その人の画面のセッションは切れる（役割の束の引き金 0080 → 権限の引き金・D-125.140）。だから変えた後は「ログインし直して、招かれた会社のその人に印を向ける」
//     （K-253 の me-workspace.test.ts と同じく sessions の行の会社と人を替える）。1 人のアカウントが複数の会社に入る（D-125.150）ので、ログインの口がどちらの会社に入れるかに頼らない。
//   SHELL：外枠の口 getShell（GET /api/v1/shell・apps/api/src/features/F7/shell/read.ts）の member.role_id も、/me と同じ関数 effectiveRoleId で
//     今の会社での役割を返す（PM の決め・D-192.8 と同じ類）。左のメニュー（ticket-shell.tsx）と今日の画面（overview-view.tsx）がこの値を読む。ゲストは今までどおり 403。
// 試験が決める形：答えの鍵は今のまま 6 つ（member_id・tenant_id・display_name・role_id・scope_id・workspace_name）。role_id は
//   会社の役割（tenant_memberships.role）が admin なら、会社を作った人（members.role_id が owner）は "owner"・ほかは "admin"／requester なら "requester"／
//   manager・member・viewer なら、消していないグループの所属（scope_memberships.role）のうち一番上（manager ＞ member ＞ viewer）・所属が無ければ会社の役割／
//   所属の行が無い人（会社の役割が無い）は members.role_id のまま。ゲスト（role client）は今までどおり app.guest_me（role_id requester・scope_id null）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { effectiveRoleId } from "../../../src/auth/ext.js";
import { setupInvite, type User } from "../F2/invite.harness.js";

const h = setupInvite("k1573");
const ME = "/api/auth-ext/me";
const KEYS = ["display_name", "member_id", "role_id", "scope_id", "tenant_id", "workspace_name"];

type Me = {
  member_id: string;
  tenant_id: string;
  display_name: string | null;
  role_id: string | null;
  scope_id: string | null;
  workspace_name: string | null;
};
interface Joined {
  user: User;
  /** 招かれた会社でのその人（members.id） */
  memberId: string;
  /** 受けたときの印（招かれた会社に向いている） */
  token: string;
}

const SHELL = "/api/v1/shell";
const getMe = (token?: string) => h.req("GET", ME, undefined, token ? { headers: h.bearer(token) } : {});
/** /me を読む：200・鍵は 6 つのまま */
async function meOk(token: string): Promise<Me> {
  const r = await getMe(token);
  expect(r.status, await r.clone().text()).toBe(200);
  const d = (await h.json(r)).data as unknown as Me;
  expect(Object.keys(d).sort()).toEqual([...KEYS].sort());
  return d;
}
/** 外枠の口を読む：200・member の鍵は 3 つのまま（id・name・role_id）。member を返す */
async function shellMember(token: string): Promise<{ id: string; name: string; role_id: string | null }> {
  const r = await h.req("GET", SHELL, undefined, { headers: h.bearer(token) });
  expect(r.status, await r.clone().text()).toBe(200);
  const m = (await h.json(r)).data!["member"] as { id: string; name: string; role_id: string | null };
  expect(Object.keys(m).sort()).toEqual(["id", "name", "role_id"]);
  return m;
}
/** 切れた印：401・UNAUTHENTICATED・役割を返さない */
async function meGone(token: string): Promise<void> {
  const r = await getMe(token);
  const text = await r.text();
  expect(r.status, text).toBe(401);
  expect(text).toContain("UNAUTHENTICATED");
  expect(text).not.toContain("role_id");
}
const SESSION_OF = "(select id from kaname_auth.session where token = $1)";
/** その印の本人確認の取り直しを今にする */
const stepUp = (token: string) =>
  h.admin.query(`update sessions set step_up_at = now() where auth_session_id = ${SESSION_OF}`, [token]);
/** その印を、その会社のその人に向ける */
const pointTo = (token: string, tenantId: string, memberId: string) =>
  h.admin.query(`update sessions set tenant_id = $2, member_id = $3 where auth_session_id = ${SESSION_OF}`, [
    token,
    tenantId,
    memberId,
  ]);
/** 会社のいちばん上のグループ */
const topOf = async (tenantId: string) =>
  (
    await h.admin.query<{ id: string }>(
      "select id from scopes where tenant_id = $1 and parent_id is null and deleted_at is null order by created_at limit 1",
      [tenantId],
    )
  ).rows[0]!.id;
const roleIdInDb = async (memberId: string) =>
  (await h.admin.query<{ role_id: string | null }>("select role_id from members where id = $1", [memberId])).rows[0]!
    .role_id;
const companyRole = async (memberId: string) =>
  (
    await h.admin.query<{ role: string; status: string }>(
      "select role, status from tenant_memberships where member_id = $1 and deleted_at is null",
      [memberId],
    )
  ).rows[0]!;
const seats = async (memberId: string) =>
  (
    await h.admin.query<{ scope_id: string; role: string; is_primary: boolean }>(
      "select scope_id, role, is_primary from scope_memberships where member_id = $1 and deleted_at is null order by is_primary desc, scope_id",
      [memberId],
    )
  ).rows;

/** 新しい人を作り、host の会社への招待（役割 role）を本物の口で受ける。受けた印はその会社のその人に向く（K-333） */
async function join(host: User, role: string, tag: string, o: { guestGroup?: string } = {}): Promise<Joined> {
  const user = await h.makeUser(tag);
  const inv = await h.invite(host, { email: user.email, role });
  if (o.guestGroup)
    await h.admin.query("update invitations set guest_group_id = $2 where id = $1", [inv.id, o.guestGroup]);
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
/** ログインし直し、招かれた会社のその人に印を向ける */
async function relogin(j: Joined, tenantId: string): Promise<string> {
  const t = await h.tokenOf(j.user);
  await pointTo(t, tenantId, j.memberId);
  return t;
}
/** 管理者の口を呼ぶ（取り直しを今にしてから） */
async function adminCall(token: string, method: string, path: string, body: unknown = {}): Promise<Response> {
  await stepUp(token);
  return h.req(method, `/api/v1${path}`, body, { headers: h.bearer(token) });
}
const changeRole = (token: string, memberId: string, body: Record<string, unknown>) =>
  adminCall(token, "PATCH", `/members/${memberId}/role`, body);
async function changeRoleOk(token: string, memberId: string, body: Record<string, unknown>): Promise<void> {
  const r = await changeRole(token, memberId, body);
  expect(r.status, await r.clone().text()).toBe(200);
}

describe("K-1573 役割を決める関数 effectiveRoleId（DB を読まない）", () => {
  it("K1573-UN-001 会社の役割が admin：members.role_id が owner なら owner、ほか（admin・member・manager・viewer・staff・null）は admin。グループの所属は見ない", () => {
    expect(effectiveRoleId({ role_id: "owner", company_role: "admin", group_roles: ["member"] })).toBe("owner");
    expect(effectiveRoleId({ role_id: "owner", company_role: "admin", group_roles: [] })).toBe("owner");
    for (const role_id of ["admin", "member", "manager", "viewer", "staff", null])
      for (const group_roles of [[], ["viewer"], ["member", "manager"]])
        expect(
          effectiveRoleId({ role_id, company_role: "admin", group_roles }),
          `${String(role_id)} ${group_roles.join(",")}`,
        ).toBe("admin");
  });

  it("K1573-UN-002 会社の役割が manager・member・viewer：グループの所属のうち一番上（manager ＞ member ＞ viewer）。所属が無ければ会社の役割。members.role_id は見ない", () => {
    const cases: [string | null, string, string[], string][] = [
      ["member", "member", [], "member"],
      ["manager", "manager", [], "manager"],
      ["viewer", "viewer", [], "viewer"],
      ["member", "member", ["manager"], "manager"],
      ["manager", "manager", ["viewer"], "viewer"],
      ["member", "member", ["viewer", "member"], "member"],
      ["viewer", "viewer", ["member", "manager", "viewer"], "manager"],
      ["admin", "member", ["member"], "member"],
      ["owner", "member", ["viewer"], "viewer"],
      ["staff", "member", [], "member"],
      [null, "manager", ["member"], "member"],
    ];
    for (const [role_id, company_role, group_roles, want] of cases)
      expect(
        effectiveRoleId({ role_id, company_role, group_roles }),
        `${String(role_id)} ${company_role} [${group_roles.join(",")}]`,
      ).toBe(want);
  });

  it("K1573-UN-003 所属の行が無い（会社の役割が null）：members.role_id をそのまま（owner・staff・ops・member・null）。グループの所属は見ない", () => {
    for (const role_id of ["owner", "staff", "ops", "member", null])
      expect(effectiveRoleId({ role_id, company_role: null, group_roles: ["viewer"] }), String(role_id)).toBe(role_id);
    expect(effectiveRoleId({ role_id: "owner", company_role: null, group_roles: null })).toBe("owner");
  });

  it("K1573-UN-004 揺れと守り：知らないグループの値（admin・MANAGER・' member'・空・requester）は数えない・group_roles が null は無いと同じ・知らない会社の役割（Admin・ops・owner・空）は members.role_id のまま・渡した物を書き換えない", () => {
    expect(
      effectiveRoleId({
        role_id: "viewer",
        company_role: "member",
        group_roles: ["admin", "MANAGER", " member", "", "requester"],
      }),
    ).toBe("member");
    expect(effectiveRoleId({ role_id: "viewer", company_role: "viewer", group_roles: ["admin"] })).toBe("viewer");
    expect(effectiveRoleId({ role_id: "admin", company_role: "manager", group_roles: null })).toBe("manager");
    for (const company_role of ["Admin", "ops", "owner", ""])
      expect(effectiveRoleId({ role_id: "staff", company_role, group_roles: ["manager"] }), company_role).toBe("staff");
    const groups = Object.freeze(["viewer", "manager"]);
    const row = Object.freeze({ role_id: "member", company_role: "member", group_roles: groups });
    expect(effectiveRoleId(row)).toBe("manager");
    expect(groups).toEqual(["viewer", "manager"]);
  });

  it("K1573-UN-005 会社の役割が requester（ゲスト）：members.role_id・グループに依らず requester", () => {
    for (const role_id of ["member", "owner", null])
      expect(effectiveRoleId({ role_id, company_role: "requester", group_roles: ["manager"] }), String(role_id)).toBe(
        "requester",
      );
  });
});

describe("K-1573 GET /api/auth-ext/me の role_id は今の会社での役割（本物の DB・本物の役割を変える口）", () => {
  it("K1573-API-001 メンバーとして招かれて入った人：200・role_id member・member_id と tenant_id は招かれた会社のその人・scope_id は招いたグループ・members.role_id も member", async () => {
    const host = await h.owner("h001");
    const j = await join(host, "member", "m001");
    const me = await meOk(j.token);
    expect(me).toMatchObject({
      member_id: j.memberId,
      tenant_id: host.tenantId,
      role_id: "member",
      scope_id: await topOf(host.tenantId),
    });
    expect(await roleIdInDb(j.memberId)).toBe("member");
  });

  it("K1573-API-002 メンバーで招いて後から管理者に上げた：役割を変える口が 200・前の印の /me は 401（役割を返さない）・ログインし直すと role_id admin。members.role_id は member のまま（/me が会社の役割を読む）", async () => {
    const host = await h.owner("h002");
    const j = await join(host, "member", "m002");
    expect((await meOk(j.token)).role_id).toBe("member");
    const ht = await h.tokenOf(host);
    await changeRoleOk(ht, j.memberId, { role_key: "admin" });
    expect(await companyRole(j.memberId)).toMatchObject({ role: "admin" });
    await meGone(j.token);
    const me = await meOk(await relogin(j, host.tenantId));
    expect(me).toMatchObject({ member_id: j.memberId, tenant_id: host.tenantId, role_id: "admin" });
    expect(await roleIdInDb(j.memberId)).toBe("member");
  });

  it("K1573-API-003 管理者で招いて後からメンバーに下げた：受けた直後は role_id admin・下げた後にログインし直すと role_id member。members.role_id は admin のまま", async () => {
    const host = await h.owner("h003");
    const j = await join(host, "admin", "a003");
    expect((await meOk(j.token)).role_id).toBe("admin");
    await changeRoleOk(await h.tokenOf(host), j.memberId, { role_key: "member" });
    expect(await companyRole(j.memberId)).toMatchObject({ role: "member" });
    expect((await meOk(await relogin(j, host.tenantId))).role_id).toBe("member");
    expect(await roleIdInDb(j.memberId)).toBe("admin");
  });

  it("K1573-API-004 グループの役割を変える：メンバー → マネージャーで role_id manager・→ 閲覧のみで role_id viewer（どちらもログインし直した後）。会社の役割は member のまま", async () => {
    const host = await h.owner("h004");
    const j = await join(host, "member", "m004");
    const ht = await h.tokenOf(host);
    await changeRoleOk(ht, j.memberId, { role_key: "manager" });
    expect((await meOk(await relogin(j, host.tenantId))).role_id).toBe("manager");
    await changeRoleOk(ht, j.memberId, { role_key: "viewer" });
    expect((await meOk(await relogin(j, host.tenantId))).role_id).toBe("viewer");
    expect(await companyRole(j.memberId)).toMatchObject({ role: "member" });
    expect(await roleIdInDb(j.memberId)).toBe("member");
  });

  it("K1573-API-005 兼務：主のグループでメンバー・兼ねるグループで閲覧のみなら role_id member。兼ねるグループをマネージャーにすると role_id manager。主のグループの役割は member のまま", async () => {
    const host = await h.owner("h005");
    const top = await topOf(host.tenantId);
    const sub = (
      await h.admin.query<{ id: string }>(
        "insert into scopes (tenant_id, parent_id, name, ticket_prefix) values ($1, $2, '兼ねるグループ', 'KB') returning id",
        [host.tenantId, top],
      )
    ).rows[0]!.id;
    const j = await join(host, "member", "m005");
    const ht = await h.tokenOf(host);
    const add = await adminCall(ht, "PATCH", `/members/${j.memberId}/groups`, {
      add_scope_ids: [sub],
      role_key: "viewer",
    });
    expect(add.status, await add.clone().text()).toBe(200);
    expect(await seats(j.memberId)).toEqual([
      { scope_id: top, role: "member", is_primary: true },
      { scope_id: sub, role: "viewer", is_primary: false },
    ]);
    expect((await meOk(await relogin(j, host.tenantId))).role_id).toBe("member");
    await changeRoleOk(ht, j.memberId, { role_key: "manager", scope_id: sub });
    const me = await meOk(await relogin(j, host.tenantId));
    expect(me.role_id).toBe("manager");
    expect(me.scope_id).toBe(top);
    expect((await seats(j.memberId)).find((s) => s.scope_id === top)).toMatchObject({ role: "member" });
  });

  it("K1573-API-006 会社を作った人：role_id owner。2 人目の管理者が会社を作った人をメンバーに下げると、ログインし直した後は role_id member（members.role_id は owner のまま）。2 人目の管理者は role_id admin", async () => {
    const host = await h.owner("h006");
    expect((await meOk(await h.tokenOf(host))).role_id).toBe("owner");
    const a2 = await join(host, "admin", "a006");
    expect((await meOk(a2.token)).role_id).toBe("admin");
    await changeRoleOk(a2.token, host.memberId, { role_key: "member" });
    const me = await meOk(await h.tokenOf(host));
    expect(me).toMatchObject({ member_id: host.memberId, tenant_id: host.tenantId, role_id: "member" });
    expect(await roleIdInDb(host.memberId)).toBe("owner");
    expect((await meOk(a2.token)).role_id).toBe("admin");
  });

  it("K1573-API-007 ゲスト（ゲストのグループつきの招待を受けた人）：200・role_id requester・scope_id null・display_name は本人の名前（ゲストの道 app.guest_me のまま）", async () => {
    const host = await h.owner("h007");
    const g = (
      await h.admin.query<{ id: string }>(
        "insert into guest_groups (tenant_id, name, request_scope_id) values ($1, 'K1573 のゲスト社', $2) returning id",
        [host.tenantId, await topOf(host.tenantId)],
      )
    ).rows[0]!.id;
    const j = await join(host, "requester", "g007", { guestGroup: g });
    expect(await companyRole(j.memberId)).toMatchObject({ role: "requester" });
    const me = await meOk(j.token);
    const name = (
      await h.admin.query<{ n: string }>("select display_name as n from members where id = $1", [j.memberId])
    ).rows[0]!.n;
    expect(me).toMatchObject({
      member_id: j.memberId,
      tenant_id: host.tenantId,
      role_id: "requester",
      scope_id: null,
      display_name: name,
    });
  });

  it("K1573-API-008 所属を止めた人：止める口が 200・前の印の /me は 401（役割を返さない）・所属の status は suspended。戻す口の後にログインし直すと role_id member（役割は止める前のまま）", async () => {
    const host = await h.owner("h008");
    const j = await join(host, "member", "m008");
    expect((await meOk(j.token)).role_id).toBe("member");
    const ht = await h.tokenOf(host);
    const stop = await adminCall(ht, "POST", `/members/${j.memberId}/suspend`);
    expect(stop.status, await stop.clone().text()).toBe(200);
    expect(await companyRole(j.memberId)).toMatchObject({ role: "member", status: "suspended" });
    await meGone(j.token);
    const back = await adminCall(ht, "POST", `/members/${j.memberId}/resume`);
    expect(back.status, await back.clone().text()).toBe(200);
    expect((await meOk(await relogin(j, host.tenantId))).role_id).toBe("member");
  });

  it("K1573-API-009 役割を変える口が断った（自分の役割を変える：409・E-MEM-003）：同じ印の /me は 200 のまま・role_id owner・会社の役割も admin のまま", async () => {
    const host = await h.owner("h009");
    const ht = await h.tokenOf(host);
    const r = await changeRole(ht, host.memberId, { role_key: "member" });
    expect(r.status, await r.clone().text()).toBe(409);
    expect(JSON.stringify(await h.json(r))).toContain("E-MEM-003");
    expect((await meOk(ht)).role_id).toBe("owner");
    expect(await companyRole(host.memberId)).toMatchObject({ role: "admin" });
  });

  it("K1573-API-010 2 つの会社に入っている人：招かれた会社に向いた印では role_id member・tenant_id はその会社。同じ印を自分の会社に向けると role_id owner・tenant_id は自分の会社（会社ごとの役割が混ざらない）", async () => {
    const host = await h.owner("h010");
    const j = await join(host, "member", "m010");
    const there = await meOk(j.token);
    expect(there).toMatchObject({ tenant_id: host.tenantId, member_id: j.memberId, role_id: "member" });
    await pointTo(j.token, j.user.tenantId, j.user.memberId);
    const home = await meOk(j.token);
    expect(home).toMatchObject({ tenant_id: j.user.tenantId, member_id: j.user.memberId, role_id: "owner" });
  });

  it("K1573-API-011 ログインしていない・でたらめの印：401・UNAUTHENTICATED・役割を返さない", async () => {
    for (const r of [await getMe(), await getMe("not-a-real-token")]) {
      const text = await r.text();
      expect(r.status, text).toBe(401);
      expect(text).toContain("UNAUTHENTICATED");
      expect(text).not.toContain("role_id");
    }
  });

  it("K1573-API-012 同じ役割への書き直し（管理者を管理者に）：口は 200・セッションは切れず、同じ印の /me は 200・role_id admin のまま", async () => {
    const host = await h.owner("h012");
    const j = await join(host, "member", "m012");
    const ht = await h.tokenOf(host);
    await changeRoleOk(ht, j.memberId, { role_key: "admin" });
    const t = await relogin(j, host.tenantId);
    expect((await meOk(t)).role_id).toBe("admin");
    await changeRoleOk(ht, j.memberId, { role_key: "admin" });
    expect((await meOk(t)).role_id).toBe("admin");
  });
});

describe("K-1573 外枠の口 getShell（GET /api/v1/shell）の member.role_id も今の会社での役割（/me と同じ関数・本物の DB・本物の役割を変える口）", () => {
  it("K1573-API-013 メンバーで招いて管理者に上げた：ログインし直した後の getShell の member.role_id は admin・member.id は招かれた会社のその人・/me の role_id と同じ。members.role_id は member のまま", async () => {
    const host = await h.owner("h013");
    const j = await join(host, "member", "m013");
    expect((await shellMember(j.token)).role_id).toBe("member");
    await changeRoleOk(await h.tokenOf(host), j.memberId, { role_key: "admin" });
    const t = await relogin(j, host.tenantId);
    const m = await shellMember(t);
    expect(m).toMatchObject({ id: j.memberId, role_id: "admin" });
    expect((await meOk(t)).role_id).toBe(m.role_id);
    expect(await roleIdInDb(j.memberId)).toBe("member");
  });

  it("K1573-API-014 管理者で招いてメンバーに下げた：受けた直後の getShell は admin・下げた後にログインし直すと member。会社を作った人の getShell は owner のまま", async () => {
    const host = await h.owner("h014");
    const ht = await h.tokenOf(host);
    expect((await shellMember(ht)).role_id).toBe("owner");
    const j = await join(host, "admin", "a014");
    expect((await shellMember(j.token)).role_id).toBe("admin");
    await changeRoleOk(ht, j.memberId, { role_key: "member" });
    expect((await shellMember(await relogin(j, host.tenantId))).role_id).toBe("member");
    expect(await roleIdInDb(j.memberId)).toBe("admin");
  });

  it("K1573-API-015 兼務：主のグループでメンバー・兼ねるグループでマネージャーにすると、ログインし直した後の getShell の member.role_id は一番上の manager（/me と同じ）", async () => {
    const host = await h.owner("h015");
    const top = await topOf(host.tenantId);
    const sub = (
      await h.admin.query<{ id: string }>(
        "insert into scopes (tenant_id, parent_id, name, ticket_prefix) values ($1, $2, '兼ねるグループ', 'KC') returning id",
        [host.tenantId, top],
      )
    ).rows[0]!.id;
    const j = await join(host, "member", "m015");
    const ht = await h.tokenOf(host);
    const add = await adminCall(ht, "PATCH", `/members/${j.memberId}/groups`, {
      add_scope_ids: [sub],
      role_key: "viewer",
    });
    expect(add.status, await add.clone().text()).toBe(200);
    expect((await shellMember(await relogin(j, host.tenantId))).role_id).toBe("member");
    await changeRoleOk(ht, j.memberId, { role_key: "manager", scope_id: sub });
    const t = await relogin(j, host.tenantId);
    expect((await shellMember(t)).role_id).toBe("manager");
    expect((await meOk(t)).role_id).toBe("manager");
    expect((await seats(j.memberId)).find((s) => s.scope_id === top)).toMatchObject({ role: "member" });
  });

  it("K1573-API-016 ゲスト（ゲストのグループつきの招待を受けた人）：getShell は今までどおり 403（社内の外枠だけ）・本文に role_id を出さない", async () => {
    const host = await h.owner("h016");
    const g = (
      await h.admin.query<{ id: string }>(
        "insert into guest_groups (tenant_id, name, request_scope_id) values ($1, 'K1573 のゲスト社 016', $2) returning id",
        [host.tenantId, await topOf(host.tenantId)],
      )
    ).rows[0]!.id;
    const j = await join(host, "requester", "g016", { guestGroup: g });
    const r = await h.req("GET", SHELL, undefined, { headers: h.bearer(j.token) });
    const text = await r.text();
    expect(r.status, text).toBe(403);
    expect(text).not.toContain("role_id");
  });
});
