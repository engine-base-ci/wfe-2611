// K-1916・K-1917・K-1918 の口の試験（本物の DB・偽の画面のログイン・認証の部品は getSession だけの偽。土台 me.harness.ts）。
//   行 ID（K1916-API-…・K1917-API-…・K1918-API-…）は 11_tickets/K-1916.md・K-1917.md・K-1918.md の表と 1 対 1。
//   acceptMyInvitation  POST /me/invitations/:id/accept → 200 { data: { tenant_id, joined: true } }（D-192.14）
//   createMyWorkspace   POST /me/workspaces             → 201 { data: { tenant_id } }（D-192.15）
//   setScopeFavorite    PUT    /scopes/:id/favorite     → 200 { data: { favorite: true } }（D-192.16）
//   unsetScopeFavorite  DELETE /scopes/:id/favorite     → 200 { data: { favorite: false } }
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { setupMe, type MeWorld, type P } from "./me.harness.js";

const h = setupMe("me-workspaces.ts", { extraHooks: ["shell.ts"] });
const loginOf = async (p: P) =>
  (await h.one<{ a: string }>("select auth_user_id as a from tenant_memberships where member_id = $1", [p.id])).a;
/** 今の端末：Kaname の sessions の行と、同じ id の認証の部品のセッションの行（DB の関数が同じログインの物かを確かめる） */
async function device(p: P) {
  const cur = await h.session(p);
  await h.f.admin.query(
    `insert into kaname_auth.session (id, token, "userId", "expiresAt", "createdAt", "updatedAt")
     values ($1, $1, $2, now() + interval '1 day', now(), now())`,
    [cur.auth, await loginOf(p)],
  );
  return cur;
}
const row = (auth: string) =>
  h.one<{ t: string; m: string }>("select tenant_id as t, member_id as m from sessions where auth_session_id = $1", [
    auth,
  ]);
async function invite(
  w: MeWorld,
  email: string,
  o: { expiresHours?: number; accepted?: boolean; revoked?: boolean } = {},
) {
  const r = await h.one<{ id: string }>(
    `insert into invitations (tenant_id, email, role_id, token_hash, expires_at, created_by, accepted_member_id, revoked_at)
     values ($1, $2, 'member', $3, now() + make_interval(hours => $4), $5, $6, $7) returning id`,
    [
      w.other.tenantId,
      email,
      `hash-${randomUUID()}`,
      o.expiresHours ?? 72,
      w.outsider.id,
      o.accepted ? w.outsider.id : null,
      o.revoked ? new Date() : null,
    ],
  );
  return r.id;
}
const accept = (p: P, id: string, sid?: string, body: unknown = {}) =>
  h.call(p, "POST", `/me/invitations/${id}/accept`, { body, ...(sid ? { sid } : {}) });
const create = (p: P, body: unknown, sid?: string) =>
  h.call(p, "POST", "/me/workspaces", { body, ...(sid ? { sid } : {}) });
const fav = (p: P, id: string, on: boolean, body: unknown = {}) =>
  on ? h.call(p, "PUT", `/scopes/${id}/favorite`, { body }) : h.call(p, "DELETE", `/scopes/${id}/favorite`);
const mine = async (p: P) =>
  (
    await h.f.admin.query<{ s: string }>("select scope_id as s from app.scope_favorites where member_id = $1", [p.id])
  ).rows.map((x) => x.s);

describe("K-1916 一覧から招待を受ける（acceptMyInvitation）", () => {
  it("K1916-API-001 受ける：200・tenant_id と joined true・所属ができ・今の端末の会社が招かれた会社になり・招待は使用済み", async () => {
    await h.ready();
    const w = await h.world();
    const cur = await device(w.member);
    const id = await invite(w, w.member.email);
    const r = await accept(w.member, id, cur.auth);
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await h.json(r)).data).toEqual({ tenant_id: w.other.tenantId, joined: true });
    const now = await row(cur.auth);
    expect(now.t).toBe(w.other.tenantId);
    const tm = await h.one<{ n: number }>(
      "select count(*)::int as n from tenant_memberships where tenant_id = $1 and auth_user_id = $2 and status = 'active'",
      [w.other.tenantId, await loginOf(w.member)],
    );
    expect(tm.n).toBe(1);
    const inv = await h.one<{ a: string | null }>("select accepted_member_id as a from invitations where id = $1", [
      id,
    ]);
    expect(inv.a).toBe(now.m);
  });

  it("K1916-API-002 ほかの人宛ての招待・無い id：同じ 404・何も変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const cur = await device(w.member);
    const id = await invite(w, w.admin.email);
    for (const x of [id, randomUUID()]) {
      const r = await accept(w.member, x, cur.auth);
      expect(r.status).toBe(404);
      expect((await h.json(r)).code).toBe("NOT_FOUND");
    }
    expect((await row(cur.auth)).t).toBe(w.tenantId);
  });

  it("K1916-API-003 取り消した・もう使った招待：404", async () => {
    await h.ready();
    const w = await h.world();
    const cur = await device(w.member);
    expect((await accept(w.member, await invite(w, w.member.email, { revoked: true }), cur.auth)).status).toBe(404);
    expect((await accept(w.member, await invite(w, w.member.email, { accepted: true }), cur.auth)).status).toBe(404);
    expect((await row(cur.auth)).t).toBe(w.tenantId);
  });

  it("K1916-API-004 期限切れ：410・E-INV-003・所属を作らない", async () => {
    await h.ready();
    const w = await h.world();
    const cur = await device(w.member);
    const r = await accept(w.member, await invite(w, w.member.email, { expiresHours: -1 }), cur.auth);
    expect(r.status).toBe(410);
    expect((await h.json(r)).code).toBe("E-INV-003");
    expect((await row(cur.auth)).t).toBe(w.tenantId);
  });

  it("K1916-API-005 もう入っている会社の招待：409・E-INV-007・招待は使わない", async () => {
    await h.ready();
    const w = await h.world();
    const cur = await device(w.member);
    await h.f.alsoIn(w.member, w.other.tenantId, w.other.eg);
    const id = await invite(w, w.member.email);
    const r = await accept(w.member, id, cur.auth);
    expect(r.status).toBe(409);
    expect((await h.json(r)).code).toBe("E-INV-007");
    const inv = await h.one<{ a: string | null }>("select accepted_member_id as a from invitations where id = $1", [
      id,
    ]);
    expect(inv.a).toBeNull();
  });

  it("K1916-API-006 入口：ログインなしは 401・道の id が uuid でない・体に知らない欄は 422", async () => {
    await h.ready();
    const w = await h.world();
    const cur = await device(w.member);
    const id = await invite(w, w.member.email);
    expect((await h.f.req("POST", `/me/invitations/${id}/accept`, { body: {} })).status).toBe(401);
    expect((await accept(w.member, "not-a-uuid", cur.auth)).status).toBe(422);
    expect((await accept(w.member, id, cur.auth, { role: "admin" })).status).toBe(422);
    expect((await row(cur.auth)).t).toBe(w.tenantId);
  });
});

describe("K-1917 新しいワークスペースを作る（createMyWorkspace）", () => {
  it("K1917-API-001 作る：201・会社と根のグループと人（管理者）と所属と分身ができ・今の端末の会社が新しい会社になる", async () => {
    await h.ready();
    const w = await h.world();
    const cur = await device(w.member);
    const r = await create(w.member, { name: "  新しい会社  " }, cur.auth);
    expect(r.status, await r.clone().text()).toBe(201);
    const t = (await h.json(r)).data!["tenant_id"] as string;
    const now = await row(cur.auth);
    expect(now.t).toBe(t);
    const made = await h.one<{ name: string; role: string; status: string; scopes: number; clones: number }>(
      `select t.name, tm.role, tm.status,
              (select count(*)::int from scopes s where s.tenant_id = t.id) as scopes,
              (select count(*)::int from clones c where c.tenant_id = t.id) as clones
         from tenants t join tenant_memberships tm on tm.tenant_id = t.id
        where t.id = $1 and tm.member_id = $2`,
      [t, now.m],
    );
    expect(made).toEqual({ name: "新しい会社", role: "admin", status: "active", scopes: 1, clones: 1 });
  });

  it("K1917-API-002 2 回作る：2 つとも出来る（上限なし）・元の会社の所属はそのまま", async () => {
    await h.ready();
    const w = await h.world();
    const cur = await device(w.member);
    const a = await create(w.member, { name: "一つ目" }, cur.auth);
    expect(a.status).toBe(201);
    // 2 回目は元の会社の人として呼ぶ（今の端末は 1 回目で新しい会社へ移っている）
    const cur2 = await device(w.member);
    const b = await create(w.member, { name: "二つ目" }, cur2.auth);
    expect(b.status).toBe(201);
    const n = await h.one<{ n: number }>(
      "select count(*)::int as n from tenant_memberships where auth_user_id = $1 and status = 'active'",
      [await loginOf(w.member)],
    );
    expect(n.n).toBe(3);
  });

  it("K1917-API-003 名前が無い・空・空白だけ・121 字・知らない欄：422・何も作らない", async () => {
    await h.ready();
    const w = await h.world();
    const cur = await device(w.member);
    const before = await h.one<{ n: number }>("select count(*)::int as n from tenants");
    for (const body of [{}, { name: "" }, { name: "　 " }, { name: "あ".repeat(121) }, { name: "A", plan: "pro" }]) {
      expect((await create(w.member, body, cur.auth)).status, JSON.stringify(body).slice(0, 40)).toBe(422);
    }
    expect((await h.one<{ n: number }>("select count(*)::int as n from tenants")).n).toBe(before.n);
    expect((await row(cur.auth)).t).toBe(w.tenantId);
  });

  it("K1917-API-005 新しい会社は元の会社の人から見えない：元の会社の管理者の外枠に新しい会社のグループが出ない・自分の会社のまま", async () => {
    await h.ready();
    const w = await h.world();
    const cur = await device(w.member);
    const r = await create(w.member, { name: "見えない会社" }, cur.auth);
    expect(r.status).toBe(201);
    const t = (await h.json(r)).data!["tenant_id"] as string;
    const root = await h.one<{ id: string }>("select id from scopes where tenant_id = $1", [t]);
    const shell = (await h.json(await h.call(w.admin, "GET", "/shell"))).data!;
    expect((shell["workspace"] as { id: string }).id).toBe(w.tenantId);
    expect((shell["groups"] as { id: string }[]).map((g) => g.id)).not.toContain(root.id);
    expect((await fav(w.admin, root.id, true)).status).toBe(404);
  });

  it("K1917-API-004 ログインなし：401", async () => {
    await h.ready();
    expect((await h.f.req("POST", "/me/workspaces", { body: { name: "A" } })).status).toBe(401);
  });
});

describe("K-1918 グループのお気に入り（setScopeFavorite・unsetScopeFavorite）", () => {
  it("K1918-API-001 入れる：200・favorite true・外枠（getShell）でそのグループが favorite: true で先頭", async () => {
    await h.ready();
    const w = await h.world();
    const r = await fav(w.admin, w.jd, true);
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await h.json(r)).data).toEqual({ favorite: true });
    const shell = await h.call(w.admin, "GET", "/shell");
    expect(shell.status).toBe(200);
    const groups = (await h.json(shell)).data!["groups"] as { id: string; favorite: boolean }[];
    expect(groups[0]).toMatchObject({ id: w.jd, favorite: true });
    expect(groups.filter((g) => g.favorite).map((g) => g.id)).toEqual([w.jd]);
  });

  it("K1918-API-002 外す：200・favorite false・外枠で favorite: false", async () => {
    await h.ready();
    const w = await h.world();
    await fav(w.admin, w.jd, true);
    const r = await fav(w.admin, w.jd, false);
    expect(r.status).toBe(200);
    expect((await h.json(r)).data).toEqual({ favorite: false });
    const groups = (await h.json(await h.call(w.admin, "GET", "/shell"))).data!["groups"] as { favorite: boolean }[];
    expect(groups.every((g) => g.favorite === false)).toBe(true);
  });

  it("K1918-API-003 2 回入れる・2 回外す：どちらも 200・行は 1 つ／0", async () => {
    await h.ready();
    const w = await h.world();
    expect((await fav(w.admin, w.jd, true)).status).toBe(200);
    expect((await fav(w.admin, w.jd, true)).status).toBe(200);
    expect(await mine(w.admin)).toEqual([w.jd]);
    expect((await fav(w.admin, w.jd, false)).status).toBe(200);
    expect((await fav(w.admin, w.jd, false)).status).toBe(200);
    expect(await mine(w.admin)).toEqual([]);
  });

  it("K1918-API-004 ほかの会社のグループ・無い id：404・何も変わらない", async () => {
    await h.ready();
    const w = await h.world();
    for (const id of [w.other.eg, randomUUID()]) {
      expect((await fav(w.admin, id, true)).status).toBe(404);
      expect((await fav(w.admin, id, false)).status).toBe(404);
    }
    expect(await mine(w.admin)).toEqual([]);
  });

  it("K1918-API-005 ほかの人のお気に入りは自分の外枠に出ない", async () => {
    await h.ready();
    const w = await h.world();
    await fav(w.admin, w.jd, true);
    const groups = (await h.json(await h.call(w.admin2, "GET", "/shell"))).data!["groups"] as { favorite: boolean }[];
    expect(groups.every((g) => g.favorite === false)).toBe(true);
    expect(await mine(w.admin2)).toEqual([]);
  });

  it("K1918-API-006 入口：ログインなしは 401・道の id が uuid でない・体に知らない欄は 422", async () => {
    await h.ready();
    const w = await h.world();
    expect((await h.f.req("PUT", `/scopes/${w.jd}/favorite`, { body: {} })).status).toBe(401);
    expect((await h.f.req("DELETE", `/scopes/${w.jd}/favorite`)).status).toBe(401);
    expect((await fav(w.admin, "not-a-uuid", true)).status).toBe(422);
    expect((await fav(w.admin, "not-a-uuid", false)).status).toBe(422);
    expect((await fav(w.admin, w.jd, true, { color: "red" })).status).toBe(422);
    expect(await mine(w.admin)).toEqual([]);
  });
});
