// K-421「招待のリンク（口と DB）：宛てのメールを持たない招待のリンクを作る createInvitationLink と、そのリンクで参加できる F2 の参加の直し」の試験
//   （本物の DB・本番と同じ bootApi・本物のログインの部品。土台は F2 の invite.harness.ts（K-331）。メールは試験の偽 mails）。
//   行 ID（K421-API-…）は 11_tickets/K-421.md の表と 1 対 1。
//   口の形（K-421 の契約・05_flow/screen_api.d/K-421.py と screen_api.py の acceptInvitation・getInvitation）:
//     createInvitationLink  POST /api/v1/invitations/link ← { scope_id, role_id }（strict）→ 201 { data: { url, expires_at } }・Cache-Control private, no-store・冪等の器に残さない
//     getInvitation         GET  /api/v1/auth/invitations/:token → リンクの招待は email が null（ログイン中は email_matches が true）
//     acceptInvitation      POST /api/v1/auth/invitations/:token/accept ← ログインしていない人は { name, password, email }（email はリンクの招待のときだけ読む）
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { failMailTo, mails } from "../F1/login.harness.js";
import { PW, msg, setupInvite, sha256, type User } from "../F2/invite.harness.js";

const h = setupInvite("k421");
const LINK = "/api/v1/invitations/link";
const NAME = "リンクで入る人";

/** リンクを作る口（ログインの印つき） */
const makeLink = (token: string, body: unknown, headers: Record<string, string> = {}) =>
  h.req("POST", LINK, body, { headers: { ...h.bearer(token), ...headers } });
/** その会社のいちばん上のグループ */
const topOf = async (u: User) =>
  (
    await h.admin.query<{ id: string }>(
      "select id from scopes where tenant_id = $1 and parent_id is null and deleted_at is null order by created_at limit 1",
      [u.tenantId],
    )
  ).rows[0]!.id;
/** 答えの url の末尾のトークン */
const tokenOfUrl = (url: unknown): string => String(url).split("/invite/")[1] ?? "";
/** そのログインの印の本人確認の取り直しの時刻を、secs 秒前にする（null なら取り直していない） */
const stepUp = (token: string, secs: number | null) =>
  h.admin.query(
    `update sessions set step_up_at = case when $2::int is null then null else now() - make_interval(secs => $2::int) end
      where auth_session_id = (select id from kaname_auth.session where token = $1)`,
    [token, secs],
  );
const linkRows = (tenantId: string) =>
  h.admin.query<{
    id: string;
    email: string | null;
    scope_id: string;
    role_id: string;
    created_by: string;
    days: number;
    accepted_member_id: string | null;
  }>(
    `select id, email, scope_id, role_id, created_by, extract(epoch from (expires_at - created_at)) / 86400 as days, accepted_member_id
       from invitations where tenant_id = $1 and email is null order by created_at`,
    [tenantId],
  );
const n = async (sql: string, p: unknown[] = []) => Number((await h.admin.query<{ n: string }>(sql, p)).rows[0]!.n);
/** 管理者がリンクを 1 本作り、平文のトークンを返す */
const linkOf = async (host: User, o: Record<string, unknown> = {}) => {
  const t = await h.tokenOf(host);
  const r = await makeLink(t, { scope_id: await topOf(host), role_id: "member", ...o });
  expect(r.status, await r.clone().text()).toBe(201);
  return tokenOfUrl((await h.json(r)).data!["url"]);
};
/** 招待で host に入った人（招く権限の無いメンバー・マネージャー）。その人のログインの印は host の会社に切り替わっている */
const joinedAs = async (host: User, tag: string, role: string) => {
  const me = await h.makeUser(tag);
  const inv = await h.invite(host, { email: me.email, role });
  const t = await h.tokenOf(me);
  expect((await h.accept(inv.token, {}, { headers: h.bearer(t) })).status).toBe(201);
  return { me, token: t };
};
/** その表の insert で、cond のときだけ落とす引き金を置いて fn を流す（終わったら必ず外す） */
async function failOn(table: string, when: string, cond: string, fn: () => Promise<void>): Promise<void> {
  const name = `k421_fail_${randomUUID().replaceAll("-", "")}`;
  await h.admin.query(
    `create function public.${name}() returns trigger language plpgsql as $$ begin if ${cond} then raise exception 'K421 試験の失敗'; end if; return ${when === "delete" ? "old" : "new"}; end $$`,
  );
  await h.admin.query(
    `create trigger ${name} before ${when} on ${table} for each row execute function public.${name}()`,
  );
  try {
    await fn();
  } finally {
    await h.admin.query(`drop trigger if exists ${name} on ${table}`);
    await h.admin.query(`drop function if exists public.${name}()`);
  }
}

describe("K-421 招待のリンクを作る（createInvitationLink）", () => {
  it("K421-API-001 管理者がリンクを作る：201・鍵は url と expires_at だけ・url は /invite/<43 字のトークン>・no-store。招待の行は宛てのメールが空・グループ・役割・作った人・期限 7 日・token_hash はトークンの sha256。証跡 invitation.link_created 1（トークンの字は書かない）", async () => {
    const host = await h.owner("host001");
    const t = await h.tokenOf(host);
    const top = await topOf(host);
    const r = await makeLink(t, { scope_id: top, role_id: "member" });
    expect(r.status, await r.clone().text()).toBe(201);
    expect(r.headers.get("cache-control") ?? "").toMatch(/private/);
    expect(r.headers.get("cache-control") ?? "").toMatch(/no-store/);
    const d = (await h.json(r)).data!;
    expect(Object.keys(d).sort()).toEqual(["expires_at", "url"]);
    const token = tokenOfUrl(d["url"]);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const rows = (await linkRows(host.tenantId)).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      email: null,
      scope_id: top,
      role_id: "member",
      created_by: host.memberId,
      accepted_member_id: null,
    });
    expect(Math.round(Number(rows[0]!.days))).toBe(7);
    expect(
      await n("select count(*) as n from invitations where id = $1 and token_hash = $2", [rows[0]!.id, sha256(token)]),
    ).toBe(1);
    const ev = await h.admin.query<{ payload: unknown }>(
      "select payload from audit_events where tenant_id = $1 and action = 'invitation.link_created'",
      [host.tenantId],
    );
    expect(ev.rows).toHaveLength(1);
    expect(JSON.stringify(ev.rows[0]!.payload)).not.toContain(token);
  });

  it("K421-API-002 グループが別の会社・在らない・消したグループ：422・E-INV-011・招待 0", async () => {
    const host = await h.owner("host002");
    const other = await h.owner("other002");
    const t = await h.tokenOf(host);
    const gone = (
      await h.admin.query<{ id: string }>(
        "insert into scopes (tenant_id, parent_id, name, ticket_prefix, deleted_at) values ($1, $2, '消した', 'DL', now()) returning id",
        [host.tenantId, await topOf(host)],
      )
    ).rows[0]!.id;
    for (const scope of [await topOf(other), randomUUID(), gone]) {
      const r = await makeLink(t, { scope_id: scope, role_id: "member" });
      expect(r.status, await r.clone().text()).toBe(422);
      expect(JSON.stringify(await h.json(r))).toContain("E-INV-011");
    }
    expect((await linkRows(host.tenantId)).rows).toHaveLength(0);
  });

  it("K421-API-003 管理者として入るリンク（role_id admin）：取り直し無し・16 分前は 403・STEP_UP_REQUIRED・招待 0。1 分前は 201・role_id admin", async () => {
    const host = await h.owner("host003");
    const t = await h.tokenOf(host);
    const top = await topOf(host);
    for (const secs of [null, 16 * 60]) {
      await stepUp(t, secs);
      const r = await makeLink(t, { scope_id: top, role_id: "admin" });
      expect(r.status, await r.clone().text()).toBe(403);
      expect(JSON.stringify(await h.json(r))).toContain("STEP_UP_REQUIRED");
    }
    expect((await linkRows(host.tenantId)).rows).toHaveLength(0);
    await stepUp(t, 60);
    const ok = await makeLink(t, { scope_id: top, role_id: "admin" });
    expect(ok.status, await ok.clone().text()).toBe(201);
    expect((await linkRows(host.tenantId)).rows.map((x) => x.role_id)).toEqual(["admin"]);
  });

  it("K421-API-004 招く権限の無い人（招待で入ったメンバー・マネージャー）は 403・ログインしていない人は 401。どれも招待 0", async () => {
    const host = await h.owner("host004");
    const top = await topOf(host);
    for (const [tag, role] of [
      ["mem004", "member"],
      ["mgr004", "manager"],
    ] as const) {
      const { token } = await joinedAs(host, tag, role);
      const r = await makeLink(token, { scope_id: top, role_id: "member" });
      expect(r.status, `${role}：${await r.clone().text()}`).toBe(403);
    }
    const anon = await h.req("POST", LINK, { scope_id: top, role_id: "member" });
    expect(anon.status).toBe(401);
    expect((await linkRows(host.tenantId)).rows).toHaveLength(0);
  });

  it("K421-API-005 入力の形：知らない役割（owner）・知らない欄（email）・グループが無い：422・招待 0", async () => {
    const host = await h.owner("host005");
    const t = await h.tokenOf(host);
    const top = await topOf(host);
    for (const body of [
      { scope_id: top, role_id: "owner" },
      { scope_id: top, role_id: "member", email: "x@example.com" },
      { role_id: "member" },
    ]) {
      const r = await makeLink(t, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
    }
    expect((await linkRows(host.tenantId)).rows).toHaveLength(0);
  });

  it("K421-API-006 二度押し（同じ Idempotency-Key で 2 回）：答えを器に残さないので 2 回とも 201 で、違うリンクが 2 本・どちらも下見で使える（state ok）", async () => {
    const host = await h.owner("host006");
    const t = await h.tokenOf(host);
    const body = { scope_id: await topOf(host), role_id: "member" };
    const key = randomUUID();
    const a = await makeLink(t, body, { "idempotency-key": key });
    const b = await makeLink(t, body, { "idempotency-key": key });
    expect([a.status, b.status]).toEqual([201, 201]);
    const ta = tokenOfUrl((await h.json(a)).data!["url"]);
    const tb = tokenOfUrl((await h.json(b)).data!["url"]);
    expect(ta).not.toBe(tb);
    expect((await linkRows(host.tenantId)).rows).toHaveLength(2);
    for (const tk of [ta, tb]) expect((await h.json(await h.preview(tk))).data!["state"]).toBe("ok");
  });

  it("K421-API-021 手順 S1（招待の行と証跡を書く）の失敗：503・E-PAGE-003・招待 0・証跡 0", async () => {
    const host = await h.owner("host021");
    const t = await h.tokenOf(host);
    const top = await topOf(host);
    await failOn("invitations", "insert", `new.tenant_id = '${host.tenantId}'`, async () => {
      const r = await makeLink(t, { scope_id: top, role_id: "member" });
      expect(r.status, await r.clone().text()).toBe(503);
      expect(JSON.stringify(await h.json(r))).toContain("E-PAGE-003");
    });
    expect((await linkRows(host.tenantId)).rows).toHaveLength(0);
    expect(
      await n("select count(*) as n from audit_events where tenant_id = $1 and action = 'invitation.link_created'", [
        host.tenantId,
      ]),
    ).toBe(0);
  });
});

describe("K-421 リンクの下見と参加（F2 の口の直し）", () => {
  it("K421-API-007 ログインしていない人がリンクの下見を開く：200・state ok・email は null・account_exists false・ワークスペースの名前と招いた人", async () => {
    const host = await h.owner("host007", "株式会社リンク007");
    const tk = await linkOf(host);
    const r = await h.preview(tk);
    expect(r.status, await r.clone().text()).toBe(200);
    const d = (await h.json(r)).data!;
    expect(d).toMatchObject({ state: "ok", email: null, account_exists: false, workspace_name: "株式会社リンク007" });
  });

  it("K421-API-008 ログイン中の人がリンクの下見を開く：どのメールの人でも email_matches true（宛てを照らさない）・already_member false", async () => {
    const host = await h.owner("host008");
    const me = await h.makeUser("me008");
    const tk = await linkOf(host);
    const d = (await h.json(await h.preview(tk, { headers: h.bearer(await h.tokenOf(me)) }))).data!;
    expect(d["email"]).toBeNull();
    expect(JSON.stringify(d["signed_in"])).toContain('"email_matches":true');
    expect(JSON.stringify(d["signed_in"])).toContain('"already_member":false');
  });

  it('K421-API-009 ログイン中の人がリンクで参加：201・next "/"・招かれた会社に所属（リンクの役割・active）・そのログインの印が切り替わる・招待は使われた', async () => {
    const host = await h.owner("host009");
    const me = await h.makeUser("me009");
    const tk = await linkOf(host, { role_id: "manager" });
    const t = await h.tokenOf(me);
    const r = await h.accept(tk, {}, { headers: h.bearer(t) });
    expect(r.status, await r.clone().text()).toBe(201);
    expect((await h.json(r)).data).toMatchObject({ workspace_id: host.tenantId, next: "/" });
    const tm = await h.admin.query<{ role: string; status: string }>(
      "select role, status from tenant_memberships where tenant_id = $1 and auth_user_id = $2",
      [host.tenantId, me.userId],
    );
    expect(tm.rows).toEqual([{ role: "manager", status: "active" }]);
    const s = await h.admin.query<{ tenant_id: string }>(
      "select x.tenant_id from sessions x join kaname_auth.session a on a.id = x.auth_session_id where a.token = $1",
      [t],
    );
    expect(s.rows[0]!.tenant_id).toBe(host.tenantId);
    expect((await linkRows(host.tenantId)).rows[0]!.accepted_member_id).not.toBeNull();
  });

  it("K421-API-010 もうその会社に入っている人がリンクで参加：409・E-INV-007・招待は使われない（ほかの人がまだ使える）", async () => {
    const host = await h.owner("host010");
    const { token } = await joinedAs(host, "me010", "member");
    const tk = await linkOf(host);
    const r = await h.accept(tk, {}, { headers: h.bearer(token) });
    expect(r.status, await r.clone().text()).toBe(409);
    expect(JSON.stringify(await h.json(r))).toContain("E-INV-007");
    expect((await linkRows(host.tenantId)).rows[0]!.accepted_member_id).toBeNull();
  });

  it('K421-API-011 新しい人がリンクで参加（体に email・name・password）：201・next "/mfa-setup"・利用者 1（そのメール・emailVerified は false）・所属・ワークスペースは増えない・招待は使われた', async () => {
    const host = await h.owner("host011");
    const tk = await linkOf(host);
    const email = h.email("new011");
    const before = await h.tenants();
    const r = await h.accept(tk, { name: NAME, password: PW, email });
    expect(r.status, await r.clone().text()).toBe(201);
    expect((await h.json(r)).data).toMatchObject({ workspace_id: host.tenantId, next: "/mfa-setup" });
    const u = await h.admin.query<{ id: string; emailVerified: boolean }>(
      'select id, "emailVerified" from kaname_auth."user" where email = $1',
      [email],
    );
    expect(u.rows).toHaveLength(1);
    expect(u.rows[0]!.emailVerified).toBe(false);
    expect(
      await n("select count(*) as n from members where tenant_id = $1 and auth_user_id = $2 and deleted_at is null", [
        host.tenantId,
        u.rows[0]!.id,
      ]),
    ).toBe(1);
    expect(await h.tenants()).toBe(before);
    expect((await linkRows(host.tenantId)).rows[0]!.accepted_member_id).not.toBeNull();
  });

  it("K421-API-012 新しい人がリンクで参加するのにメールが無い・メールの形でない：422・E-INV-013・欄 email（文は errors.json のまま）。利用者 0・招待は使われない", async () => {
    const host = await h.owner("host012");
    const tk = await linkOf(host);
    for (const body of [
      { name: NAME, password: PW },
      { name: NAME, password: PW, email: "メールではない" },
    ]) {
      const r = await h.accept(tk, body);
      expect(r.status, await r.clone().text()).toBe(422);
      const j = JSON.stringify(await h.json(r));
      expect(j).toContain("E-INV-013");
      expect(j).toContain('"field":"email"');
      expect(j).toContain(msg("E-INV-013"));
    }
    expect(await h.authUsers("メールではない")).toBe(0);
    expect((await linkRows(host.tenantId)).rows[0]!.accepted_member_id).toBeNull();
  });

  it("K421-API-013 新しい人が入れたメールにもうアカウントがある：409・E-INV-006（ログインしてから参加）・利用者は増えない・その人の会社の所属も増えない・招待は使われない", async () => {
    const host = await h.owner("host013");
    const someone = await h.makeUser("some013");
    const tk = await linkOf(host);
    const r = await h.accept(tk, { name: NAME, password: PW, email: someone.email });
    expect(r.status, await r.clone().text()).toBe(409);
    expect(JSON.stringify(await h.json(r))).toContain("E-INV-006");
    expect(await h.authUsers(someone.email)).toBe(1);
    expect(
      await n("select count(*) as n from tenant_memberships where tenant_id = $1 and auth_user_id = $2", [
        host.tenantId,
        someone.userId,
      ]),
    ).toBe(0);
    expect((await linkRows(host.tenantId)).rows[0]!.accepted_member_id).toBeNull();
  });

  it("K421-API-014 表記ゆらぎ：全角・大文字・前後の空白のメールで参加すると、利用者のメールは小文字の半角 1 つにそろう", async () => {
    const host = await h.owner("host014");
    const tk = await linkOf(host);
    const email = h.email("new014");
    const wide = `  ${email.toUpperCase().replace("@", "＠")}  `;
    const r = await h.accept(tk, { name: NAME, password: PW, email: wide });
    expect(r.status, await r.clone().text()).toBe(201);
    expect(await h.authUsers(email)).toBe(1);
    expect(await n('select count(*) as n from kaname_auth."user" where email = $1', [email.toLowerCase()])).toBe(1);
  });

  it("K421-API-015 宛てのメールを持つ招待（メールで招いた物）では、体の email を読まない：宛てのメールで利用者ができる（K-332 のまま）", async () => {
    const host = await h.owner("host015");
    const inv = await h.invite(host);
    const r = await h.accept(inv.token, { name: NAME, password: PW, email: h.email("other015") });
    expect(r.status, await r.clone().text()).toBe(201);
    expect(await h.authUsers(inv.email)).toBe(1);
    expect(await h.authUsers(h.email("other015"))).toBe(0);
  });

  it("K421-API-016 リンクは 1 回だけ・期限つき：使った後のリンクで参加すると 410・E-INV-004（下見は state used）。期限切れのリンクは 410・E-INV-003", async () => {
    const host = await h.owner("host016");
    const tk = await linkOf(host);
    expect((await h.accept(tk, { name: NAME, password: PW, email: h.email("first016") })).status).toBe(201);
    const again = await h.accept(tk, { name: NAME, password: PW, email: h.email("second016") });
    expect(again.status).toBe(410);
    expect(JSON.stringify(await h.json(again))).toContain("E-INV-004");
    expect((await h.json(await h.preview(tk))).data!["state"]).toBe("used");
    const tk2 = await linkOf(host);
    await h.admin.query("update invitations set expires_at = now() - interval '1 minute' where token_hash = $1", [
      sha256(tk2),
    ]);
    const old = await h.accept(tk2, { name: NAME, password: PW, email: h.email("late016") });
    expect(old.status).toBe(410);
    expect(JSON.stringify(await h.json(old))).toContain("E-INV-003");
    expect(await h.authUsers(h.email("second016"))).toBe(0);
    expect(await h.authUsers(h.email("late016"))).toBe(0);
  });

  it("K421-API-017 同時に 2 人の新しい人が同じリンクで参加：201 は 1 つ・もう 1 つは 410・E-INV-004。負けた方が作った利用者は消える（残る利用者は 1 人）", async () => {
    const host = await h.owner("host017");
    const tk = await linkOf(host);
    const ea = h.email("a017");
    const eb = h.email("b017");
    const [a, b] = await Promise.all([
      h.accept(tk, { name: NAME, password: PW, email: ea }),
      h.accept(tk, { name: NAME, password: PW, email: eb }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 410]);
    expect((await h.authUsers(ea)) + (await h.authUsers(eb))).toBe(1);
  });

  it("K421-API-022 新しい人の参加の手順 S3（受諾：所属を書く）の失敗：503・E-PAGE-003・手順 S2 で作った利用者は後片付けで消える・招待は使われない", async () => {
    const host = await h.owner("host022");
    const tk = await linkOf(host);
    const email = h.email("new022");
    await failOn("tenant_memberships", "insert", `new.tenant_id = '${host.tenantId}'`, async () => {
      const r = await h.accept(tk, { name: NAME, password: PW, email });
      expect(r.status, await r.clone().text()).toBe(503);
      expect(JSON.stringify(await h.json(r))).toContain("E-PAGE-003");
    });
    expect(await h.authUsers(email)).toBe(0);
    expect((await linkRows(host.tenantId)).rows[0]!.accepted_member_id).toBeNull();
  });

  it("K421-API-023 手順 S3 の失敗の後片付け（作った利用者を消す）も失敗：503・ログに「作った利用者を消せなかった」の 1 行（メールの字は出さない）・利用者は 1 人残る", async () => {
    const host = await h.owner("host023");
    const tk = await linkOf(host);
    const email = h.email("new023");
    let logs = "";
    await failOn("tenant_memberships", "insert", `new.tenant_id = '${host.tenantId}'`, async () => {
      await failOn('kaname_auth."user"', "delete", `old.email = '${email}'`, async () => {
        logs = await h.captureLogs(async () => {
          const r = await h.accept(tk, { name: NAME, password: PW, email });
          expect(r.status, await r.clone().text()).toBe(503);
        });
      });
    });
    expect(logs).toContain("作った利用者を消せなかった");
    expect(logs).not.toContain(email);
    expect(await h.authUsers(email)).toBe(1);
  });

  it("K421-API-024 手順 S4（今のアカウントで参加）の失敗：503・E-PAGE-003・所属 0・招待は使われない（ほかの人がまだ使える）・そのログインの印は元の会社のまま", async () => {
    const host = await h.owner("host024");
    const me = await h.makeUser("me024");
    const tk = await linkOf(host);
    const t = await h.tokenOf(me);
    const before = await h.admin.query<{ tenant_id: string | null }>(
      "select x.tenant_id from sessions x join kaname_auth.session a on a.id = x.auth_session_id where a.token = $1",
      [t],
    );
    await failOn("tenant_memberships", "insert", `new.tenant_id = '${host.tenantId}'`, async () => {
      const r = await h.accept(tk, {}, { headers: h.bearer(t) });
      expect(r.status, await r.clone().text()).toBe(503);
      expect(JSON.stringify(await h.json(r))).toContain("E-PAGE-003");
    });
    expect(
      await n("select count(*) as n from tenant_memberships where tenant_id = $1 and auth_user_id = $2", [
        host.tenantId,
        me.userId,
      ]),
    ).toBe(0);
    expect((await linkRows(host.tenantId)).rows[0]!.accepted_member_id).toBeNull();
    const after = await h.admin.query<{ tenant_id: string | null }>(
      "select x.tenant_id from sessions x join kaname_auth.session a on a.id = x.auth_session_id where a.token = $1",
      [t],
    );
    expect(after.rows[0]?.tenant_id ?? null).toBe(before.rows[0]?.tenant_id ?? null);
  });
});

describe("K-421 DB の関数・並び・送り直しの頼み", () => {
  it("K421-API-018 リンクを作る DB の関数を、招く権限の無い人の文脈で直に呼ぶと 42501（守りは入口と関数の 2 層）", async () => {
    const host = await h.owner("host018");
    const { me } = await joinedAs(host, "mem018", "member");
    const mem = (
      await h.admin.query<{ member_id: string }>(
        "select member_id from tenant_memberships where tenant_id = $1 and auth_user_id = $2",
        [host.tenantId, me.userId],
      )
    ).rows[0]!.member_id;
    const c = await h.admin.connect();
    try {
      await c.query("begin");
      await c.query("set local role kaname_app");
      await c.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [
        host.tenantId,
        mem,
      ]);
      const e = await c
        .query("select * from app.create_invitation_link($1, 'member', $2)", [await topOf(host), sha256(randomUUID())])
        .then(
          () => null,
          (x: { code?: string }) => x,
        );
      expect(e?.code).toBe("42501");
    } finally {
      await c.query("rollback");
      c.release();
    }
    expect((await linkRows(host.tenantId)).rows).toHaveLength(0);
  });

  it("K421-API-019 メンバーの並び（getWorkspaceMembers・K-419）の招待中に、リンクの招待は出ない（宛てのメールが空の行が無い・count にも入らない）", async () => {
    const host = await h.owner("host019");
    const t = await h.tokenOf(host);
    await linkOf(host);
    const r = await h.req("GET", "/api/v1/workspace/members", undefined, { headers: h.bearer(t) });
    expect(r.status, await r.clone().text()).toBe(200);
    const d = (await h.json(r)).data as {
      invitations: { email: unknown }[];
      count: number;
      groups: { members: { id: string }[] }[];
    };
    expect(d.invitations.filter((x) => x.email === null)).toHaveLength(0);
    const people = new Set(d.groups.flatMap((g) => g.members.map((m) => m.id))).size;
    expect(d.count).toBe(people + d.invitations.length);
  });

  it("K421-API-020 期限切れのリンクで送り直しを頼む：招いた人へのメールの本文に「招待のリンクを開いた人」と書き、「null」「undefined」の字を出さない", async () => {
    const host = await h.owner("host020");
    const tk = await linkOf(host);
    await h.admin.query("update invitations set expires_at = now() - interval '1 minute' where token_hash = $1", [
      sha256(tk),
    ]);
    failMailTo.delete(host.email);
    const before = mails.length;
    const r = await h.resendRequest(tk);
    expect(r.status, await r.clone().text()).toBeLessThan(300);
    expect(mails.length - before).toBe(1);
    const m = mails.at(-1)!;
    expect(m.to).toBe(host.email);
    expect(m.text).toContain("招待のリンクを開いた人");
    expect(m.text + m.subject).not.toMatch(/null|undefined/);
  });
});
