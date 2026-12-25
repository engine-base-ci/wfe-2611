// K-1901 見える範囲（visible_scopes）は、グループの木を 1 回だけたどる。答え（見えるグループの集まり）は前と同じ。
//   前の形（0075 の本体）を別の名前で作って比べるので、使い捨ての DB を自分で作って流す（ほかの試験の DB には触らない）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { migrate } from "../src/migrate.js";
import { seedAccessMatrix } from "../src/seeds.js";

const DB_URL = process.env["DATABASE_URL"]!;
const here = dirname(fileURLToPath(import.meta.url));
const name = `kaname_k1901_${Math.random().toString(36).slice(2, 8)}`;
const OWN_URL = DB_URL.replace(/\/[^/?]+(\?|$)/, `/${name}$1`);
const root = new pg.Pool({ connectionString: DB_URL, max: 1 });
let admin: pg.Pool;

/** 前の形（packages/db/migrations/0075_workspace_people.sql の visible_scopes の本体そのまま） */
const OLD = `
create function visible_scopes_k1901_old(uid uuid) returns uuid[] language sql stable security definer set search_path = public, app as $$
  select coalesce(array_agg(distinct x), '{}'::uuid[]) from (
    select app.scope_tree(m.scope_id) as x from members m where m.id = uid and m.tenant_id = app.tenant_id()
    union all
    select app.scope_tree(sm.scope_id) from scope_memberships sm
      where sm.member_id = uid and sm.tenant_id = app.tenant_id() and sm.deleted_at is null
    union all
    select app.scope_tree(coalesce(p.scope_id, (select scope_id from members where id = uid))) from permissions p
      where p.grantee_member_id = uid and p.tenant_id = app.tenant_id() and p.revoked_at is null and p.ability_id in ('view', 'edit')
  ) q
$$`;

interface Seed {
  tenantA: string;
  tenantB: string;
  bossA: string;
  staffA: string;
  rootA: string;
  deptA: string;
  /** 層 1 の下の枝（層 1 → 枝 1 → 枝 1-1）と、会社の直下の別の枝 */
  leaf1: string;
  leaf11: string;
  side: string;
  /** 足した人：兼務だけの人・消した兼務だけの人・取り消した権限だけの人・枝に view の権限だけの人・席の無い（グループなしの）権限の人 */
  multi: string;
  goneMulti: string;
  revoked: string;
  granted: string;
  wide: string;
}
let S: Seed;

const one = async (c: pg.PoolClient, sql: string, params: unknown[]): Promise<string> =>
  (await c.query<{ id: string }>(sql, params)).rows[0]!.id;

/** その会社の文脈で、新しい形と前の形の答えを読む */
async function both(tenant: string, uid: string): Promise<{ now: string[]; old: string[] }> {
  const c = await admin.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [tenant, uid]);
    const r = await c.query<{ now: string[]; old: string[] }>(
      "select visible_scopes($1::uuid) as now, visible_scopes_k1901_old($1::uuid) as old",
      [uid],
    );
    return r.rows[0]!;
  } finally {
    await c.query("rollback");
    c.release();
  }
}

beforeAll(async () => {
  await root.query(`create database ${name}`);
  await migrate(OWN_URL, join(here, ".."));
  admin = new pg.Pool({ connectionString: OWN_URL, max: 2 });
  for (const p of [admin, root]) p.on("error", () => undefined);
  const c = await admin.connect();
  try {
    const M = await seedAccessMatrix(c);
    await c.query(OLD);
    await c.query("set session_replication_role = replica");
    const scope = (parent: string, label: string) =>
      one(c, "insert into scopes (tenant_id, parent_id, name) values ($1, $2, $3) returning id", [
        M.tenantA,
        parent,
        label,
      ]);
    const person = (at: string, label: string) =>
      one(
        c,
        "insert into members (tenant_id, scope_id, kind_id, display_name) values ($1, $2, 'human', $3) returning id",
        [M.tenantA, at, label],
      );
    const rootA = (await c.query<{ id: string }>("select parent_id as id from scopes where id = $1", [M.scopeDeptA]))
      .rows[0]!.id;
    const leaf1 = await scope(M.scopeDeptA, "K1901 枝 1");
    const leaf11 = await scope(leaf1, "K1901 枝 1-1");
    const side = await scope(rootA, "K1901 別の枝");
    const multi = await person(side, "K1901 兼務の人");
    const goneMulti = await person(side, "K1901 消した兼務の人");
    const revoked = await person(side, "K1901 取り消した権限の人");
    const granted = await person(side, "K1901 枝に権限の人");
    const wide = await person(leaf11, "K1901 会社全体の権限の人");
    await c.query("insert into scope_memberships (tenant_id, member_id, scope_id) values ($1, $2, $3)", [
      M.tenantA,
      multi,
      leaf1,
    ]);
    await c.query(
      "insert into scope_memberships (tenant_id, member_id, scope_id, deleted_at) values ($1, $2, $3, now())",
      [M.tenantA, goneMulti, leaf1],
    );
    await c.query(
      "insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id, revoked_at) values ($1, $2, 'layers', $3, 'view', now())",
      [M.tenantA, revoked, leaf1],
    );
    // 同じ枝に view と edit を 2 行（重なり）。見える範囲に入らない力（view・edit のほか）があれば 1 行足す
    for (const ability of ["view", "edit"])
      await c.query(
        "insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id) values ($1, $2, 'layers', $3, $4)",
        [M.tenantA, granted, leaf1, ability],
      );
    await c.query(
      "insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id) select $1, $2, 'layers', $3, key from abilities where key not in ('view', 'edit') limit 1",
      [M.tenantA, granted, M.scopeDeptA],
    );
    // グループなし（会社全体）の権限：その人の席のグループから下
    await c.query(
      "insert into permissions (tenant_id, grantee_member_id, target_kind_id, ability_id) select $1, $2, key, 'view' from target_kinds",
      [M.tenantA, wide],
    );
    await c.query("set session_replication_role = origin");
    S = {
      tenantA: M.tenantA,
      tenantB: M.tenantB,
      bossA: M.bossA,
      staffA: M.staffA,
      rootA,
      deptA: M.scopeDeptA,
      leaf1,
      leaf11,
      side,
      multi,
      goneMulti,
      revoked,
      granted,
      wide,
    };
  } finally {
    c.release(true);
  }
}, 300_000);

afterAll(async () => {
  await admin?.end();
  await root.query(`drop database if exists ${name} with (force)`);
  await root.end();
});

const sorted = (a: string[]): string[] => [...a].sort();

describe("K-1901 見える範囲は木を 1 回だけたどる（答えは前と同じ）", () => {
  it("K1901-DB-001 会社の全部の人（種の人と足した人）× 自分の会社の文脈：新しい形の答えが前の形と同じ配列（中身も並びも）", async () => {
    const c = await admin.connect();
    let ids: { id: string; tenant_id: string }[];
    try {
      ids = (await c.query<{ id: string; tenant_id: string }>("select id, tenant_id from members order by id")).rows;
    } finally {
      c.release();
    }
    expect(ids.length).toBeGreaterThanOrEqual(8);
    let some = 0;
    for (const m of ids) {
      const r = await both(m.tenant_id, m.id);
      expect(r.now, `人 ${m.id}`).toEqual(r.old);
      if (r.now.length > 1) some += 1;
    }
    expect(some, "2 つ以上のグループが見える人").toBeGreaterThanOrEqual(3);
  });

  it("K1901-DB-002 代表（会社の席・全部の種類に edit の権限）：会社とその下の全部（層 1・枝 1・枝 1-1・別の枝）が 1 回ずつ入る", async () => {
    const r = await both(S.tenantA, S.bossA);
    expect(r.now).toEqual(r.old);
    for (const id of [S.rootA, S.deptA, S.leaf1, S.leaf11, S.side]) expect(r.now).toContain(id);
    expect(new Set(r.now).size).toBe(r.now.length);
    expect(r.now).toEqual(sorted(r.now));
  });

  it("K1901-DB-003 兼務の人（席は別の枝・兼務は枝 1）：別の枝と、枝 1 とその下（枝 1-1）だけ。層 1 と会社は入らない", async () => {
    const r = await both(S.tenantA, S.multi);
    expect(sorted(r.now)).toEqual(sorted([S.side, S.leaf1, S.leaf11]));
    expect(r.now).toEqual(r.old);
  });

  it("K1901-DB-004 消した兼務・取り消した権限は数えない：席の別の枝だけ", async () => {
    for (const uid of [S.goneMulti, S.revoked]) {
      const r = await both(S.tenantA, uid);
      expect(r.now).toEqual([S.side]);
      expect(r.now).toEqual(r.old);
    }
  });

  it("K1901-DB-005 枝 1 に view と edit の 2 行（重なり）と、層 1 に view・edit でない力：別の枝・枝 1・枝 1-1 が 1 回ずつ。層 1 は入らない", async () => {
    const r = await both(S.tenantA, S.granted);
    expect(sorted(r.now)).toEqual(sorted([S.side, S.leaf1, S.leaf11]));
    expect(r.now).not.toContain(S.deptA);
    expect(r.now).toEqual(r.old);
  });

  it("K1901-DB-006 グループなし（会社全体）の権限は、その人の席（枝 1-1）から下だけ", async () => {
    const r = await both(S.tenantA, S.wide);
    expect(r.now).toEqual([S.leaf11]);
    expect(r.now).toEqual(r.old);
  });

  it("K1901-DB-007 ほかの会社の文脈・文脈なし・居ない人：空の配列（前と同じ）", async () => {
    for (const [tenant, uid] of [
      [S.tenantB, S.bossA],
      ["", S.bossA],
      [S.tenantA, "00000000-0000-4000-8000-000000000000"],
    ] as const) {
      const r = await both(tenant, uid);
      expect(r.now).toEqual(r.old);
    }
    expect((await both(S.tenantB, S.staffA)).now).toEqual([]);
  });
});
