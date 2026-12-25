// K-1674 読む守りの中の、行に依らない関数は 1 つの文で 1 回だけ計算する。見える行は変えない。
//   守りをわざと書き替えて比べるので、使い捨ての DB を自分で作って流す（ほかの試験の DB には触らない）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { migrate } from "../src/migrate.js";
import { seedAccessMatrix } from "../src/seeds.js";

const DB_URL = process.env["DATABASE_URL"]!;
const here = dirname(fileURLToPath(import.meta.url));
const name = `kaname_k1674_${Math.random().toString(36).slice(2, 8)}`;
const OWN_URL = DB_URL.replace(/\/[^/?]+(\?|$)/, `/${name}$1`);
const root = new pg.Pool({ connectionString: DB_URL, max: 1 });
let admin: pg.Pool;

interface Policy {
  t: string;
  n: string;
  cmd: string;
  qual: string | null;
  chk: string | null;
}
interface Who {
  label: string;
  tenant: string;
  user: string;
  role: string;
}
let policies: Policy[] = [];
let people: Who[] = [];

/** 包む関数（scripts/ci/gen_rls.py の READ_ONCE と同じ） */
const HEAVY = "(?:app\\.(?:member_ok|client_ok|my_client|my_guest_group)|visible_scopes|has_permission)";
const WRAPPED = new RegExp(`\\( SELECT (${HEAVY}\\((?:[^()]|\\([^()]*\\))*\\)) AS \\w+\\)`, "g");
/** (select …) を外した、前の字の守り */
const bare = (q: string): string =>
  q.replace(WRAPPED, "$1").replaceAll("visible_scopes(app.user_id())::uuid[]", "visible_scopes(app.user_id())");
const changed = () => policies.filter((p) => p.cmd === "SELECT" && p.qual !== null && bare(p.qual) !== p.qual);

const setContext = (c: pg.PoolClient, w: Who) =>
  c.query(
    "select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', $3, true)",
    [w.tenant, w.user, w.role],
  );

/** 1 つの取引の中で守りを書き替え、全部の人の見える行（表ごとに数と中身の md5）を読んで、元に戻す */
async function visibleRows(rewrite: (p: Policy) => string | null, tables: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const c = await admin.connect();
  try {
    await c.query("begin");
    for (const p of changed()) {
      const q = rewrite(p);
      if (q !== null) await c.query(`alter policy "${p.n}" on "${p.t}" using (${q})`);
    }
    for (const w of people) {
      await setContext(c, w);
      await c.query("set local role kaname_app");
      for (const t of tables) {
        const r = await c.query<{ v: string }>(
          `select count(*) || '|' || md5(coalesce(string_agg(md5(x::text), '' order by md5(x::text)), '')) as v from "${t}" x`,
        );
        out.set(`${w.label} ${t}`, r.rows[0]!.v);
      }
      await c.query("reset role");
    }
  } finally {
    await c.query("rollback");
    c.release();
  }
  return out;
}

beforeAll(async () => {
  await root.query(`create database ${name}`);
  await migrate(OWN_URL, join(here, ".."));
  admin = new pg.Pool({ connectionString: OWN_URL, max: 2 });
  for (const p of [admin, root]) p.on("error", () => undefined);
  const c = await admin.connect();
  try {
    const S = await seedAccessMatrix(c);
    // 表の権限でなく行の守りだけを比べる（この DB の中だけ）
    await c.query("grant select on all tables in schema public to kaname_app");
    await c.query("set session_replication_role = replica");
    const person = async (label: string) =>
      (
        await c.query<{ id: string }>(
          "insert into members (tenant_id, scope_id, kind_id, display_name) values ($1, $2, 'human', $3) returning id",
          [S.tenantA, S.scopeDeptA, label],
        )
      ).rows[0]!.id;
    const contact = await person("K1674 取引先");
    const guest = await person("K1674 ゲスト");
    await c.query("insert into client_contacts (tenant_id, client_id, name, member_id) values ($1, $2, 'K1674', $3)", [
      S.tenantA,
      S.rows["clients"]!.visible,
      contact,
    ]);
    await c.query(
      "insert into tenant_memberships (tenant_id, member_id, role, status) values ($1, $2, 'requester', 'active')",
      [S.tenantA, guest],
    );
    const group = (
      await c.query<{ id: string }>(
        "insert into guest_groups (tenant_id, name, request_scope_id) values ($1, 'K1674', $2) returning id",
        [S.tenantA, S.scopeDeptA],
      )
    ).rows[0]!.id;
    await c.query("insert into guest_group_members (tenant_id, guest_group_id, member_id) values ($1, $2, $3)", [
      S.tenantA,
      group,
      guest,
    ]);
    await c.query("insert into ticket_guest_shares (tenant_id, ticket_id, guest_group_id) values ($1, $2, $3)", [
      S.tenantA,
      S.rows["tickets"]!.visible,
      group,
    ]);
    await c.query("set session_replication_role = origin");
    people = [
      { label: "代表", tenant: S.tenantA, user: S.bossA, role: "member" },
      { label: "担当者", tenant: S.tenantA, user: S.staffA, role: "member" },
      { label: "他社の人", tenant: S.tenantB, user: S.bossA, role: "member" },
      { label: "取引先", tenant: S.tenantA, user: contact, role: "client" },
      { label: "取引先（member の役）", tenant: S.tenantA, user: contact, role: "member" },
      { label: "ゲスト", tenant: S.tenantA, user: guest, role: "client" },
      { label: "ゲスト（member の役）", tenant: S.tenantA, user: guest, role: "member" },
      { label: "運営", tenant: S.tenantA, user: S.opsId, role: "ops" },
      { label: "未ログイン", tenant: "", user: "", role: "" },
    ];
    policies = (
      await c.query<Policy>(
        "select tablename as t, policyname as n, cmd, qual, with_check as chk from pg_policies where schemaname = 'public' order by 1, 2",
      )
    ).rows;
  } finally {
    c.release(true);
  }
}, 300_000);

afterAll(async () => {
  await admin?.end();
  await root.query(`drop database if exists ${name} with (force)`);
  await root.end();
}, 60_000);

describe("K-1674 読む守りは、行に依らない関数を 1 回だけ計算する", { timeout: 120_000 }, () => {
  it("K1674-DB-001 読む守りに、包んでいない「行に依らない関数」が残っていない。書く守りは包んでいない", () => {
    expect(changed().length).toBeGreaterThan(100);
    const noRow =
      /(?:app\.(?:member_ok|client_ok|my_client|my_guest_group)\(\)|visible_scopes\(app\.user_id\(\)\)|has_permission\(app\.user_id\(\), '[^']*'::text, NULL::uuid, '[^']*'::text\))/;
    const left = policies.filter((p) => p.cmd === "SELECT" && noRow.test((p.qual ?? "").replace(WRAPPED, "")));
    expect(left.map((p) => `${p.t}.${p.n}`)).toEqual([]);
    const written = policies.filter(
      (p) => p.cmd !== "SELECT" && [p.qual, p.chk].some((q) => q !== null && bare(q) !== q),
    );
    expect(written.map((p) => `${p.t}.${p.n}`)).toEqual([]);
  });

  it("K1674-DB-002 包む関数はどれも stable（1 つの文の中で答えが変わらない）", async () => {
    const r = await admin.query<{ f: string; v: string }>(
      `select p.oid::regprocedure::text as f, p.provolatile::text as v from pg_proc p
        where (p.pronamespace = 'app'::regnamespace and p.proname in ('member_ok', 'client_ok', 'my_client', 'my_guest_group'))
           or (p.pronamespace = 'public'::regnamespace and p.proname in ('visible_scopes', 'has_permission'))`,
    );
    expect(r.rows).toHaveLength(6);
    expect(r.rows.filter((x) => x.v !== "s")).toEqual([]);
  });

  it("K1674-DB-003 (select …) を外した前の守りと、変わる表の全部・9 通りの人で、見える行が同じ", async () => {
    const tables = [...new Set(changed().map((p) => p.t))];
    const now = await visibleRows(() => null, tables);
    const before = await visibleRows((p) => bare(p.qual!), tables);
    expect([...now].filter(([k, v]) => before.get(k) !== v).map(([k]) => k)).toEqual([]);
    const seen = (label: string) =>
      [...now].filter(([k, v]) => k.startsWith(`${label} `) && !v.startsWith("0|")).length;
    for (const w of ["代表", "担当者", "取引先", "ゲスト", "運営"]) expect(seen(w), w).toBeGreaterThan(0);
    for (const w of ["他社の人", "取引先（member の役）", "ゲスト（member の役）", "未ログイン"])
      expect(seen(w), w).toBe(0);
  });

  it("K1674-DB-004 わざと柵を外すと、同じ比べ方で違いが出る", async () => {
    const now = await visibleRows(() => null, ["tickets"]);
    const open = await visibleRows((p) => (p.n === "tickets_read" ? "true" : null), ["tickets"]);
    expect([...now].some(([k, v]) => open.get(k) !== v)).toBe(true);
  });

  it("K1674-DB-005 同じ取引・同じ用意した文でも、文脈を替えた次の文は新しい人の行になる（古い答えが残らない）", async () => {
    const c = await admin.connect();
    try {
      await c.query("begin");
      await c.query("set local plan_cache_mode = force_generic_plan");
      await c.query("set local role kaname_app");
      const count = async () =>
        Number((await c.query<{ n: string }>({ name: "k1674", text: "select count(*) as n from tickets" })).rows[0]!.n);
      const by = (label: string) => people.find((p) => p.label === label)!;
      await setContext(c, by("代表"));
      const first = await count();
      expect(first).toBeGreaterThan(0);
      await setContext(c, by("他社の人"));
      expect(await count()).toBe(0);
      await setContext(c, by("未ログイン"));
      expect(await count()).toBe(0);
      await setContext(c, by("代表"));
      expect(await count()).toBe(first);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("K1674-DB-006 段の表を全部読んでも、app.member_ok は 1 回だけ呼ばれる", async () => {
    const c = await admin.connect();
    try {
      await c.query("begin");
      await c.query("set local track_functions = 'all'");
      await setContext(c, people[0]!);
      await c.query("set local role kaname_app");
      const n = Number((await c.query<{ n: string }>("select count(*) as n from ticket_stages")).rows[0]!.n);
      expect(n).toBeGreaterThan(1);
      await c.query("reset role");
      const r = await c.query<{ calls: string }>(
        "select calls from pg_stat_xact_user_functions where schemaname = 'app' and funcname = 'member_ok'",
      );
      expect(Number(r.rows[0]!.calls)).toBe(1);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });
});
