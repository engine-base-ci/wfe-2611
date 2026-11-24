// K-817「外して 30 日のあいだの招き直し：グループとグループごとの役割だけ戻る（D-154.26）」の試験（本物の DB・本物の行の守り・
//   外す口は K-816 の本物・招く口は K-419 の本物・受けるのは F2 の DB の関数 app.accept_invitation をそのまま呼ぶ。土台 admin.harness.ts）。
//   行 ID（K817-API-…）は 11_tickets/K-817.md の表と 1 対 1。戻し方は K-817.md の「実施事項」：
//     招待を受けた人（accepted_member_id が入った）の引き金が、同じ会社・同じログインで外した最新の人（members.deleted_at が招いた時刻の 30 日前〜招いた時刻の間・
//     status left）を探し、外したときに消した所属の行（deleted_at が members.deleted_at と同じ）の グループと役割を、新しい人に足す（無い・消したグループは飛ばす）。
//     会社の役割は招いた人が選んだ役割のまま。グループの役割は「外す前の役割」と「招いた役割の上限」の低いほう。個人の物・個別の権限は戻さない。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { createHash, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { setupAdmin, type P, type World } from "./admin.harness.js";

const h = setupAdmin();
const DAY = 86_400;
type Role = "admin" | "manager" | "member" | "viewer";
/** 外す前の人：会社の役割・主の所属（営業）の役割・兼務（グループ id と役割） */
async function leaver(
  w: World,
  o: { role?: Role; main?: "manager" | "member" | "viewer"; also?: [string, "manager" | "member" | "viewer"][] } = {},
): Promise<P> {
  const p = await h.make(w, `ret${randomUUID().slice(0, 4)}`, "戻る人", {
    role: o.role ?? "member",
    groupRole: o.main ?? "member",
  });
  for (const [sc, role] of o.also ?? [])
    await h.rows(
      "insert into scope_memberships (tenant_id, scope_id, member_id, is_primary, role) values ($1, $2, $3, false, $4)",
      [w.tenantId, sc, p.id, role],
    );
  return p;
}
const authOf = async (p: P) =>
  (await h.one<{ a: string }>("select auth_user_id as a from members where id = $1", [p.id])).a;
const out = async (w: World, p: P) => {
  const r = await h.call(w.admin, "POST", `/members/${p.id}/remove`, { body: {}, su: h.suNow() });
  expect(r.status, await r.clone().text()).toBe(200);
};
/** 外した時刻を secs 秒前にずらす（members と、外したときに消した所属の行を同じ時刻に） */
const backdate = async (p: P, secs: number) => {
  await h.rows("update members set deleted_at = now() - make_interval(secs => $2) where id = $1", [p.id, secs]);
  await h.rows(
    "update scope_memberships set deleted_at = (select deleted_at from members where id = $1) where member_id = $1 and deleted_at is not null",
    [p.id],
  );
};
const reinvite = async (w: World, email: string, o: { role?: Role; scope?: string; su?: number } = {}) => {
  const r = await h.call(w.admin, "POST", "/invitations", {
    body: { emails: [email], scope_id: o.scope ?? w.eg, role_key: o.role ?? "member" },
    ...(o.su ? { su: o.su } : {}),
  });
  expect(r.status, await r.clone().text()).toBe(201);
  const mail = [...h.mails].reverse().find((m) => m.to === email.normalize("NFKC").replace(/\s/g, "").toLowerCase());
  return /\/invite\/([A-Za-z0-9_-]+)/.exec(mail?.text ?? "")![1]!;
};
/** app.accept_invitation(p_token_hash, p_auth_user_id, p_display_name) の順で渡す */
const accept = async (token: string, name: string, authId: string) =>
  (
    await h.one<{ v: string }>("select app.accept_invitation($1, $2, $3) as v", [
      createHash("sha256").update(token).digest("hex"),
      authId,
      name,
    ])
  ).v;
const groups = async (id: string) =>
  (
    await h.rows<{ scope_id: string; role: string; is_primary: boolean }>(
      "select scope_id, role, is_primary from scope_memberships where member_id = $1 and deleted_at is null order by is_primary desc, scope_id",
      [id],
    )
  ).map((x) => `${x.scope_id}:${x.role}:${x.is_primary ? "主" : "兼"}`);
const roleOf = async (id: string) =>
  (await h.one<{ role: string }>("select role from tenant_memberships where member_id = $1", [id])).role;
const rejoin = async (w: World, p: P, o: { role?: Role; scope?: string; email?: string } = {}) => {
  const token = await reinvite(w, o.email ?? p.email, o);
  return accept(token, p.name, await authOf(p));
};
async function failOn(table: string, cond: string, fn: () => Promise<void>): Promise<void> {
  const name = `k817_fail_${randomUUID().replaceAll("-", "")}`;
  await h.rows(
    `create function app.${name}() returns trigger language plpgsql as $$ begin if ${cond} then raise exception 'K817 試験の失敗'; end if; return new; end $$`,
  );
  await h.rows(`create trigger ${name} before insert on ${table} for each row execute function app.${name}()`);
  try {
    await fn();
  } finally {
    await h.rows(`drop trigger if exists ${name} on ${table}`);
    await h.rows(`drop function if exists app.${name}()`);
  }
}

describe("K-817 外して 30 日のあいだの招き直し（グループと役割だけ戻る）", () => {
  it("K817-API-001 戻る（兼務・D-154.15）：営業のマネージャー（主）・受託開発のマネージャー（兼務）・経理のメンバー（兼務）の人を外し、10 日後に同じメールで営業に「マネージャー」で招き直す → 受けた新しい人は 営業が主・受託開発と経理が兼務で、役割は外す前のまま（マネージャー・マネージャー・メンバー）", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w, {
      role: "manager",
      main: "manager",
      also: [
        [w.jd, "manager"],
        [w.ac, "member"],
      ],
    });
    await out(w, p);
    await backdate(p, 10 * DAY);
    const m = await rejoin(w, p, { role: "manager" });
    expect(m).not.toBe(p.id);
    expect(await groups(m)).toEqual([`${w.eg}:manager:主`, ...[`${w.jd}:manager:兼`, `${w.ac}:member:兼`].sort()]);
    expect(await roleOf(m)).toBe("manager");
  });

  it("K817-API-002 会社の役割は招いた人が選んだ物：外す前は管理者（会社の役割 admin・主のグループではマネージャー）→ メンバーで招き直す → 会社の役割は member・外す前の役割には戻らない（管理者だった人を管理者で戻すには、招く人が管理者を選び本人確認を取り直す）", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w, { role: "admin", main: "manager" });
    await out(w, p);
    const m = await rejoin(w, p, { role: "member" });
    expect(await roleOf(m)).toBe("member");
    const old = await roleOf(p.id);
    expect(old).toBe("admin");
  });

  it("K817-API-003 グループの役割は招いた役割を超えない：外す前は受託開発のマネージャー（兼務）・営業のメンバー（主）→ 「閲覧のみ」で招き直す → 兼務の役割は viewer（外す前の manager と招いた viewer の低いほう）・主の営業は招いた viewer／「メンバー」で招き直した人は member", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w, { main: "member", also: [[w.jd, "manager"]] });
    await out(w, p);
    const m = await rejoin(w, p, { role: "viewer" });
    expect(await groups(m)).toEqual([`${w.eg}:viewer:主`, `${w.jd}:viewer:兼`]);
    const q = await leaver(w, { main: "member", also: [[w.jd, "manager"]] });
    await out(w, q);
    expect(await groups(await rejoin(w, q, { role: "member" }))).toEqual([`${w.eg}:member:主`, `${w.jd}:member:兼`]);
  });

  it("K817-API-004 個人の物は戻らない（D-128.96）：外す前に個人の記憶 1・預けたログイン情報 1・出した招待 1・PC のセッションがあった人が戻る → 新しい人の記憶・預けたログイン情報・出した招待・セッションは 0・外したときに消えた物は消えたまま", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w);
    await h.rows(
      "insert into memories (tenant_id, scope_id, owner_member_id, title, body, visibility) values ($1, $2, $3, 'm', 'b', 'self')",
      [w.tenantId, w.eg, p.id],
    );
    await h.rows("insert into credentials (tenant_id, scope_id, owner_member_id, vault_ref) values ($1, $2, $3, 'v')", [
      w.tenantId,
      w.eg,
      p.id,
    ]);
    await out(w, p);
    const m = await rejoin(w, p);
    for (const sql of [
      "select count(*) as n from memories where owner_member_id = $1 and deleted_at is null",
      "select count(*) as n from credentials where owner_member_id = $1 and revoked_at is null",
      "select count(*) as n from sessions where member_id = $1 and revoked_at is null",
    ])
      expect(await h.num(sql, [m])).toBe(0);
    expect(
      await h.num("select count(*) as n from memories where owner_member_id = $1 and deleted_at is not null", [p.id]),
    ).toBe(1);
  });

  it("K817-API-005 個別に付けた権限は戻らない：外す前に members の invite を個別に付けていた人が戻る → 新しい人の permissions の行は 0（役割の束の権限は所属の引き金が付ける）", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w);
    await h.rows(
      "insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id) values ($1, $2, 'members', null, 'invite')",
      [w.tenantId, p.id],
    );
    await out(w, p);
    const m = await rejoin(w, p);
    expect(
      await h.num(
        "select count(*) as n from permissions where grantee_member_id = $1 and ability_id = 'invite' and target_kind_id = 'members' and revoked_at is null",
        [m],
      ),
    ).toBe(0);
  });

  it("K817-API-006 30 日の境：外してから 29 日 23 時間後の招き直し → 戻る／30 日と 1 分後の招き直し → 戻らない（招いたグループだけ）", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w, { also: [[w.jd, "manager"]] });
    await out(w, p);
    await backdate(p, 29 * DAY + 23 * 3600);
    expect(await groups(await rejoin(w, p))).toHaveLength(2);
    const q = await leaver(w, { also: [[w.jd, "manager"]] });
    await out(w, q);
    await backdate(q, 30 * DAY + 60);
    expect(await groups(await rejoin(w, q))).toEqual([`${w.eg}:member:主`]);
  });

  it("K817-API-007 招いた時刻で見る：外した日から 29 日後に招き（期限は招いてから 7 日）、受けるのは外してから 31 日後 → 戻る（招き直しが 30 日の内ならよい）", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w, { also: [[w.jd, "manager"]] });
    await out(w, p);
    await backdate(p, 31 * DAY);
    const token = await reinvite(w, p.email);
    await h.rows(
      "update invitations set created_at = now() - make_interval(secs => $2), expires_at = now() + make_interval(secs => $3) where lower(email) = lower($1) and revoked_at is null",
      [p.email, 2 * DAY, 5 * DAY],
    );
    const m = await accept(token, p.name, await authOf(p));
    expect(await groups(m)).toHaveLength(2);
  });

  it("K817-API-008 表記ゆらぎ：外した人のメールを全角・大文字・前後と途中の空白で招き直す → 招けて（もう入っている人の 409 にならない・メールは同じ人）→ 受けると戻る", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w, { also: [[w.jd, "manager"]] });
    await out(w, p);
    const fuzzy = ` ${p.email.toUpperCase().replace("@", "＠").replace(".", "．")} `;
    const m = await rejoin(w, p, { email: fuzzy });
    expect(await groups(m)).toHaveLength(2);
  });

  it("K817-API-009 同じ人でなければ戻らない：別のログインの人（外した人とは別のメール・別の会社に入っている人）を招く → 招いたグループだけ（所属の行 1）・安全の出来事 member_restored は 0", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w, { also: [[w.jd, "manager"]] });
    await out(w, p);
    const stranger = await h.make({ tenantId: w.other.tenantId, eg: w.other.rootScope }, "stranger", "別の人", {});
    expect(await groups(await rejoin(w, stranger as P))).toEqual([`${w.eg}:member:主`]);
    expect(
      await h.num("select count(*) as n from security_events where tenant_id = $1 and kind_id = 'member_restored'", [
        w.tenantId,
      ]),
    ).toBe(0);
  });

  it("K817-API-010 外した記録が 2 つある人は最新を使う：外して戻し（新しい人 M2）、M2 の受託開発の兼務を外して（所属の行を消し）もう一度外し、招き直す → 戻るのは M2 の所属（営業だけ）・M1 の受託開発の兼務は戻さない", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w, { also: [[w.jd, "manager"]] });
    await out(w, p);
    await backdate(p, 20 * DAY);
    const m2 = await rejoin(w, p);
    expect(await groups(m2)).toHaveLength(2);
    await h.rows("update scope_memberships set deleted_at = now() where member_id = $1 and scope_id = $2", [m2, w.jd]);
    await out(w, { ...p, id: m2 });
    const m3 = await rejoin(w, p);
    expect(await groups(m3)).toEqual([`${w.eg}:member:主`]);
  });

  it("K817-API-011 無いグループは飛ばす：外した後に受託開発グループを消した（deleted_at）→ 招き直しで経理だけ戻る・失敗しない・受けた人の所属は 営業（主）と経理（兼務）", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w, {
      also: [
        [w.jd, "manager"],
        [w.ac, "member"],
      ],
    });
    await out(w, p);
    await h.rows("update scopes set deleted_at = now() where id = $1", [w.jd]);
    expect(await groups(await rejoin(w, p))).toEqual([`${w.eg}:member:主`, `${w.ac}:member:兼`]);
  });

  it("K817-API-012 戻すのは 1 回だけ：受けた後、引き金を起こす更新（accepted_member_id を同じ値で更新）をもう一度 → 所属の行は増えず変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w, { also: [[w.jd, "manager"]] });
    await out(w, p);
    const m = await rejoin(w, p);
    const before = await groups(m);
    await h.rows("update invitations set accepted_member_id = $1 where accepted_member_id = $1", [m]);
    await h.rows("update invitations set updated_at = now() where accepted_member_id = $1", [m]);
    expect(await groups(m)).toEqual(before);
    expect(await h.num("select count(*) as n from scope_memberships where member_id = $1", [m])).toBe(2);
  });

  it("K817-API-013 全部か無しか：戻しの途中（兼務の所属の挿入）で例外 → 受ける関数ごと失敗・招待は受けていない状態のまま（accepted_member_id が空）・新しい人も所属も作られない", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w, { also: [[w.jd, "manager"]] });
    await out(w, p);
    const token = await reinvite(w, p.email);
    const members0 = await h.num("select count(*) as n from members where tenant_id = $1", [w.tenantId]);
    await failOn("scope_memberships", `new.is_primary = false and new.tenant_id = '${w.tenantId}'`, async () => {
      await expect(accept(token, p.name, await authOf(p))).rejects.toThrow(/K817 試験の失敗/);
    });
    expect(
      await h.num(
        "select count(*) as n from invitations where lower(email) = lower($1) and accepted_member_id is not null",
        [p.email],
      ),
    ).toBe(0);
    expect(await h.num("select count(*) as n from members where tenant_id = $1", [w.tenantId])).toBe(members0);
  });

  it("K817-API-014 記録：戻したとき安全の出来事 member_restored が 1 行（detail は外した人の id・戻したグループの数・受けた人の id だけ・メールも名前もない）・戻さなかった招き直しには出ない", async () => {
    await h.ready();
    const w = await h.world();
    const p = await leaver(w, { also: [[w.jd, "manager"]] });
    await out(w, p);
    const m = await rejoin(w, p);
    const ev = await h.rows<{ member_id: string; detail: Record<string, unknown> }>(
      "select member_id, detail from security_events where tenant_id = $1 and kind_id = 'member_restored'",
      [w.tenantId],
    );
    expect(ev).toHaveLength(1);
    expect(ev[0]!.member_id).toBe(m);
    expect(ev[0]!.detail).toEqual({ removed_member_id: p.id, groups: 1 });
    expect(JSON.stringify(ev[0]!.detail)).not.toContain(p.email);
  });

  it("K817-API-015 外した記録の無い新しい人：普通に招いて受ける → 所属の行は招いた 1 つだけ・member_restored は出ない・今までと同じ（K-419・F2 の動きを変えない）", async () => {
    await h.ready();
    const w = await h.world();
    const fresh = await h.make({ tenantId: w.other.tenantId, eg: w.other.rootScope }, "fresh", "新しい人", {});
    const m = await rejoin(w, fresh as P);
    expect(await groups(m)).toEqual([`${w.eg}:member:主`]);
    expect(
      await h.num("select count(*) as n from security_events where tenant_id = $1 and kind_id = 'member_restored'", [
        w.tenantId,
      ]),
    ).toBe(0);
  });
});
