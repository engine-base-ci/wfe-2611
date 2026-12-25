// K-1612「ベクトルの検索の土台（DB）」の試験（本物の DB・migration を全部当てた後）。名前の頭の行 ID（K1612-DB-…）は 11_tickets/K-1612.md の表と 1 対 1。
//   見ること：モデルのマスタ（使用中は 1 つ・状態の向き・切り替え）／ベクトルの表の決まり（次元・一意・値の形）／
//   行の守り（元のチケットが見える人だけ・アプリの役は書けない）／モデルごとの式の HNSW 部分索引と、それを使う問い合わせの形。
//   場合表（access-matrix）の行は matrix.test.ts が流す。ここは場合表に出ない所（消したチケット・チケットでない対象・グループの移し）を見る。
//   モデルのマスタを変える試験は、管理者の接続の取引の中で流して必ず戻す（ほかの試験の使用中のモデルを動かさない）。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { migrate } from "../src/migrate.js";
import { seedAccessMatrix } from "../src/seeds.js";
import { withTenant, type TenantContext } from "../src/context.js";

const DB_URL = process.env["DATABASE_URL"]!;
const APP_URL = DB_URL.replace(/\/\/[^@]*@/, "//kaname_app:kaname_app@");
const here = dirname(fileURLToPath(import.meta.url));
const admin = new pg.Pool({ connectionString: DB_URL, max: 2 });
let app: pg.Pool;
let S: Awaited<ReturnType<typeof seedAccessMatrix>>;
let boss: TenantContext, staff: TenantContext, other: TenantContext, ops: TenantContext;
let kindA: string, todoA: string, kindB: string, todoB: string, scopeB: string;

const MODEL = "ruri-v3-310m-int8";
const DIM = 768;
const HASH = "a".repeat(64);
/** i 番目だけ 1 の単位ベクトル（次元 dim）の文字の形 */
const unit = (i: number, dim = DIM) => `[${Array.from({ length: dim }, (_, k) => (k === i ? 1 : 0)).join(",")}]`;

const q = async <T = Record<string, unknown>>(ctx: TenantContext, sql: string, p: unknown[] = []) =>
  withTenant(app, ctx, async (c) => (await c.query(sql, p)).rows as T[]);
/** 文脈なし（SET LOCAL を飛ばした要求）のアプリの接続 */
const bare = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) =>
  (await app.query(sql, p)).rows as T[];
const codeOf = async (run: () => Promise<unknown>): Promise<string | null> => {
  try {
    await run();
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? String((e as Error).message);
  }
};
const one = async (sql: string, p: unknown[] = []) => (await admin.query<{ id: string }>(sql, p)).rows[0]!.id;
const ticket = (tenant: string, scope: string, kind: string, stage: string) =>
  one(
    "insert into tickets (tenant_id, scope_id, kind_id, stage_id, title, number) values ($1, $2, $3, $4, '見積を出す', '') returning id",
    [tenant, scope, kind, stage],
  );
const ticketA = () => ticket(S.tenantA, S.scopeRootA, kindA, todoA);
const ticketB = () => ticket(S.tenantB, scopeB, kindB, todoB);
type Emb = {
  tenant: string;
  scope: string;
  target: string;
  type?: string;
  model?: string;
  chunk?: number;
  vec?: string;
};
const EMB_SQL =
  "insert into search_embeddings (tenant_id, scope_id, target_type_id, target_id, model_id, chunk_no, content_hash, embedding) values ($1, $2, $3, $4, $5, $6, $7, $8::vector) returning id";
const embParams = (e: Emb, hash = HASH) => [
  e.tenant,
  e.scope,
  e.type ?? "tickets",
  e.target,
  e.model ?? MODEL,
  e.chunk ?? 0,
  hash,
  e.vec ?? unit(0),
];
/** ベクトルの行を管理者の接続で置く（書く口は K-1613。ここでは表の決まりと読む守りを見る） */
const embed = (e: Emb) => one(EMB_SQL, embParams(e));
const embA = (target: string, o: Partial<Emb> = {}) => embed({ tenant: S.tenantA, scope: S.scopeRootA, target, ...o });
const seen = async (ctx: TenantContext, id: string) =>
  (await q(ctx, "select id from search_embeddings where id = $1", [id])).length;
/** 管理者の接続の取引の中で流して必ず戻す */
async function rolledBack<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await admin.connect();
  try {
    await c.query("begin");
    return await fn(c);
  } finally {
    await c.query("rollback");
    c.release();
  }
}
/** 取引の中の 1 文が出した誤りの番号（savepoint で囲み、取引は続ける） */
async function codeIn(c: pg.PoolClient, sql: string, p: unknown[] = []): Promise<string | null> {
  await c.query("savepoint s");
  try {
    await c.query(sql, p);
    await c.query("release savepoint s");
    return null;
  } catch (e) {
    await c.query("rollback to savepoint s");
    return (e as { code?: string }).code ?? String((e as Error).message);
  }
}

beforeAll(async () => {
  await migrate(DB_URL, join(here, ".."));
  const c = await admin.connect();
  try {
    S = await seedAccessMatrix(c);
  } finally {
    c.release();
  }
  app = new pg.Pool({ connectionString: APP_URL, max: 3 });
  boss = { tenantId: S.tenantA, userId: S.bossA, role: "member" };
  staff = { tenantId: S.tenantA, userId: S.staffA, role: "member" };
  const bossB = await one("select id from members where tenant_id = $1 and display_name = '別会社'", [S.tenantB]);
  scopeB = await one("select scope_id as id from members where id = $1", [bossB]);
  other = { tenantId: S.tenantB, userId: bossB, role: "member" };
  ops = { tenantId: S.tenantA, userId: S.opsId, role: "ops" };
  kindA = await one("select id from ticket_kinds where tenant_id = $1 and name = 'タスク'", [S.tenantA]);
  todoA = await one("select id from ticket_stages where tenant_id = $1 and key = 'todo'", [S.tenantA]);
  kindB = await one("select id from ticket_kinds where tenant_id = $1 and name = 'タスク'", [S.tenantB]);
  todoB = await one("select id from ticket_stages where tenant_id = $1 and key = 'todo'", [S.tenantB]);
});
afterAll(async () => {
  await app.end();
  await admin.end();
});

describe("モデルのマスタ embedding_models", () => {
  it("K1612-DB-001 使用中（active）のモデルは 1 つだけで、ruri-v3-310m-int8・768 次元。配布物の名前と指紋はまだ空", async () => {
    const rows = (
      await admin.query<{ key: string; dim: number; artifact_url: string | null; sha256: string | null }>(
        "select key, dim, artifact_url, sha256 from embedding_models where state_id = 'active'",
      )
    ).rows;
    expect(rows).toEqual([{ key: MODEL, dim: DIM, artifact_url: null, sha256: null }]);
  });

  it("K1612-DB-002 使用中の 2 つ目は入らない（一意）。足すときの既定は building", async () => {
    await rolledBack(async (c) => {
      expect(
        await codeIn(
          c,
          "insert into embedding_models (key, label, dim, state_id) values ('k1612-second', '2 つ目', 4, 'active')",
        ),
      ).toBe("23505");
      await c.query("insert into embedding_models (key, label, dim) values ('k1612-second', '2 つ目', 4)");
      const st = await c.query<{ state_id: string }>(
        "select state_id from embedding_models where key = 'k1612-second'",
      );
      expect(st.rows[0]!.state_id).toBe("building");
    });
  });

  it("K1612-DB-003 状態は building → active → retired の向きだけ。key と dim は変えられない", async () => {
    await rolledBack(async (c) => {
      await c.query("insert into embedding_models (key, label, dim) values ('k1612-next', '次', 4)");
      const set = (key: string, state: string) =>
        codeIn(c, "update embedding_models set state_id = $2 where key = $1", [key, state]);
      // 使用中を building に戻せない
      expect(await set(MODEL, "building")).toBe("22023");
      // dim・key は変えられない
      expect(await codeIn(c, "update embedding_models set dim = 8 where key = 'k1612-next'")).toBe("22023");
      expect(await codeIn(c, "update embedding_models set key = 'k1612-renamed' where key = 'k1612-next'")).toBe(
        "22023",
      );
      // 使用中が居る間は、もう 1 つを active にできない（一意）
      expect(await set("k1612-next", "active")).toBe("23505");
      // 使用中 → retired、building → active は通る。retired からは戻せない
      expect(await set(MODEL, "retired")).toBeNull();
      expect(await set("k1612-next", "active")).toBeNull();
      expect(await set(MODEL, "active")).toBe("22023");
      expect(await set(MODEL, "building")).toBe("22023");
      // 状態でない列（名前・配布物）は直せる
      expect(
        await codeIn(
          c,
          "update embedding_models set label = '次（直した）', artifact_url = $1, sha256 = $2 where key = 'k1612-next'",
          ["ruri-v3-310m-int8.tar", HASH],
        ),
      ).toBeNull();
    });
  });

  it("K1612-DB-004 切り替え app.embedding_model_activate：今の使用中を retired にし、building の 1 つを active にする。building でない・無い key は false で何も変えない", async () => {
    await rolledBack(async (c) => {
      const call = async (key: string) =>
        (await c.query<{ ok: boolean }>("select app.embedding_model_activate($1) as ok", [key])).rows[0]!.ok;
      const states = async () =>
        Object.fromEntries(
          (
            await c.query<{ key: string; state_id: string }>(
              "select key, state_id from embedding_models where key in ($1, 'k1612-swap')",
              [MODEL],
            )
          ).rows.map((r) => [r.key, r.state_id]),
        );
      await c.query("insert into embedding_models (key, label, dim) values ('k1612-swap', '替え', 4)");
      expect(await call("k1612-none")).toBe(false);
      expect(await call(MODEL)).toBe(false);
      expect(await states()).toEqual({ [MODEL]: "active", "k1612-swap": "building" });
      expect(await call("k1612-swap")).toBe(true);
      expect(await states()).toEqual({ [MODEL]: "retired", "k1612-swap": "active" });
      // もう一度は false（もう building でない）
      expect(await call("k1612-swap")).toBe(false);
    });
  });

  it("K1612-DB-005 会社の人はモデルを読めるが、足せない・直せない・切り替えられない。文脈なしは読めない", async () => {
    expect((await q<{ key: string }>(staff, "select key from embedding_models where key = $1", [MODEL])).length).toBe(
      1,
    );
    expect((await bare("select key from embedding_models where key = $1", [MODEL])).length).toBe(0);
    expect(
      await codeOf(() => q(boss, "insert into embedding_models (key, label, dim) values ('k1612-member', 'x', 4)")),
    ).toBe("42501");
    expect(
      (await q(boss, "update embedding_models set label = 'x' where key = $1 returning key", [MODEL])).length,
    ).toBe(0);
    await admin.query("insert into embedding_models (key, label, dim) values ('k1612-member-swap', '替え', 4)");
    try {
      expect(await codeOf(() => q(boss, "select app.embedding_model_activate('k1612-member-swap')"))).toBe("42501");
      const st = await admin.query<{ key: string; state_id: string }>(
        "select key, state_id from embedding_models where key in ($1, 'k1612-member-swap') order by key",
        [MODEL],
      );
      expect(st.rows).toEqual([
        { key: "k1612-member-swap", state_id: "building" },
        { key: MODEL, state_id: "active" },
      ]);
    } finally {
      await admin.query("delete from embedding_models where key = 'k1612-member-swap'");
    }
  });
});

describe("ベクトルの表 search_embeddings の決まり", () => {
  it("K1612-DB-006 モデルごとの式の HNSW 部分索引が在る（768 次元・コサイン・このモデルの行だけ）", async () => {
    const defs = (
      await admin.query<{ indexdef: string }>(
        "select indexdef from pg_indexes where schemaname = 'public' and tablename = 'search_embeddings' and indexname = 'search_embeddings_ruri_v3_310m_int8_hnsw'",
      )
    ).rows.map((r) => r.indexdef);
    expect(defs).toHaveLength(1);
    expect(defs[0]).toMatch(/using hnsw/i);
    expect(defs[0]).toMatch(/vector\(768\)/);
    expect(defs[0]).toMatch(/vector_cosine_ops/);
    expect(defs[0]).toContain(`model_id = '${MODEL}'`);
    // 列そのものは次元なし（モデルごとに次元が違ってよい）
    const col = await admin.query<{ t: string }>(
      "select format_type(a.atttypid, a.atttypmod) as t from pg_attribute a where a.attrelid = 'public.search_embeddings'::regclass and a.attname = 'embedding'",
    );
    expect(col.rows[0]!.t).toBe("vector");
  });

  it("K1612-DB-007 次元の違うベクトルは入らない。次元の違うモデルは、自分の次元の行だけを持てる（混ざらない）", async () => {
    const t = await ticketA();
    // 使用中のモデル（768）に 4 次元は入らない
    expect(await codeOf(() => embA(t, { vec: unit(0, 4) }))).toBe("22023");
    // 無いモデルは入らない
    expect(await codeOf(() => embA(t, { model: "k1612-none" }))).toBe("23503");
    await rolledBack(async (c) => {
      await c.query("insert into embedding_models (key, label, dim) values ('k1612-dim4', '4 次元', 4)");
      const put = (e: Emb) => codeIn(c, EMB_SQL, embParams(e));
      const base = { tenant: S.tenantA, scope: S.scopeRootA, target: t };
      // 4 次元のモデルは 4 次元だけ。768 次元は入らない
      expect(await put({ ...base, model: "k1612-dim4", vec: unit(1, 4) })).toBeNull();
      expect(await put({ ...base, model: "k1612-dim4", chunk: 1, vec: unit(1) })).toBe("22023");
      // 同じチケットに、2 つのモデルの行が並んで在れる
      expect(await put({ ...base, vec: unit(1) })).toBeNull();
      // 後からベクトルを別の次元に直すこともできない
      expect(
        await codeIn(c, "update search_embeddings set embedding = $1::vector where target_id = $2 and model_id = $3", [
          unit(0, 4),
          t,
          MODEL,
        ]),
      ).toBe("22023");
      const n = await c.query<{ model_id: string; d: number }>(
        "select model_id, vector_dims(embedding) as d from search_embeddings where target_id = $1 order by model_id",
        [t],
      );
      expect(n.rows).toEqual([
        { model_id: "k1612-dim4", d: 4 },
        { model_id: MODEL, d: DIM },
      ]);
    });
  });

  it("K1612-DB-008 同じモデル・同じ元の行・同じ切れ端の番号は 1 行だけ。対象の種類・指紋・切れ端の番号の形を守る", async () => {
    const t = await ticketA();
    await embA(t);
    expect(await codeOf(() => embA(t))).toBe("23505");
    // 切れ端の番号が違えば入る
    expect(await codeOf(() => embA(t, { chunk: 1 }))).toBeNull();
    expect(await codeOf(() => embA(t, { chunk: -1 }))).toBe("23514");
    expect(await codeOf(() => embA(t, { type: "knowledge_pages", chunk: 2 }))).toBe("23514");
    // 指紋は sha256 の 16 進 64 字
    const badHash = { tenant: S.tenantA, scope: S.scopeRootA, target: t, chunk: 3 };
    expect(await codeOf(() => admin.query(EMB_SQL, embParams(badHash, "abc")))).toBe("23514");
    expect(await codeOf(() => admin.query(EMB_SQL, embParams(badHash, "A".repeat(64))))).toBe("23514");
    // ER 図の対象の種類 4 つは入る
    for (const [i, type] of ["memories", "ledger_records", "audit_events"].entries())
      expect(await codeOf(() => embA(t, { type, chunk: 10 + i })), type).toBeNull();
  });
});

describe("行の守り（元の行が見える人だけ・D-098.3）", () => {
  it("K1612-DB-009 見えるチケットのベクトルだけ読める：代表は読める・グループの外の担当者は 0 行・他の会社は 0 行・文脈なしは 0 行", async () => {
    const a = await embA(await ticketA());
    const b = await embed({ tenant: S.tenantB, scope: scopeB, target: await ticketB() });
    expect(await seen(boss, a)).toBe(1);
    expect(await seen(staff, a)).toBe(0);
    expect(await seen(other, a)).toBe(0);
    expect(await seen(boss, b)).toBe(0);
    expect(await seen(other, b)).toBe(1);
    expect((await bare("select id from search_embeddings where id = any($1::uuid[])", [[a, b]])).length).toBe(0);
    // 会社の文脈を別の会社に向けても読めない（代表 a が会社 b の文脈を名乗る）
    expect(await seen({ tenantId: S.tenantB, userId: S.bossA, role: "member" }, b)).toBe(0);
  });

  it("K1612-DB-010 担当者になれば読める。チケットを消すと誰にも見えない", async () => {
    const t = await ticketA();
    const e = await embA(t);
    expect(await seen(staff, e)).toBe(0);
    await admin.query("update tickets set assignee_member_id = $2 where id = $1", [t, S.staffA]);
    expect(await seen(staff, e)).toBe(1);
    await admin.query("update tickets set deleted_at = now() where id = $1", [t]);
    expect(await seen(staff, e)).toBe(0);
    expect(await seen(boss, e)).toBe(0);
  });

  it("K1612-DB-011 チケットでない対象の行は、会社の人には誰にも見えない（元の行の見え方の式を足すまで）", async () => {
    const t = await ticketA();
    for (const type of ["memories", "ledger_records", "audit_events"]) {
      const e = await embA(t, { type, chunk: 20 });
      expect(await seen(boss, e), type).toBe(0);
    }
    // 元の行が無い id を指す行も見えない
    const ghost = await embA("00000000-0000-4000-8000-000000001612");
    expect(await seen(boss, ghost)).toBe(0);
  });

  it("K1612-DB-012 アプリの役は足せない・直せない・消せない（書く道は DB の関数だけ）。会社の人でも運営でも同じ", async () => {
    const t = await ticketA();
    const e = await embA(t);
    for (const ctx of [boss, ops]) {
      expect(
        await codeOf(() => q(ctx, EMB_SQL, embParams({ tenant: S.tenantA, scope: S.scopeRootA, target: t, chunk: 5 }))),
      ).toBe("42501");
      expect(await codeOf(() => q(ctx, "update search_embeddings set chunk_no = 9 where id = $1", [e]))).toBe("42501");
      expect(await codeOf(() => q(ctx, "delete from search_embeddings where id = $1", [e]))).toBe("42501");
    }
    const row = await admin.query<{ chunk_no: number }>("select chunk_no from search_embeddings where id = $1", [e]);
    expect(row.rows).toEqual([{ chunk_no: 0 }]);
    expect(
      Number(
        (await admin.query<{ n: string }>("select count(*) as n from search_embeddings where target_id = $1", [t]))
          .rows[0]!.n,
      ),
    ).toBe(1);
  });

  it("K1612-DB-013 運営は、中を見る許可のある会社の行だけ読める（会社 a は許可あり・会社 b は期限切れ）", async () => {
    const a = await embA(await ticketA());
    const b = await embed({ tenant: S.tenantB, scope: scopeB, target: await ticketB() });
    expect(await seen(ops, a)).toBe(1);
    expect(await seen({ tenantId: S.tenantB, userId: S.opsId, role: "ops" }, b)).toBe(0);
  });
});

describe("チケットとのつながり", () => {
  it("K1612-DB-014 チケットを別のグループへ移すと、そのチケットのベクトルの行の scope_id も同じになる（ほかのチケット・チケットでない対象の行は動かない）", async () => {
    const t = await ticketA();
    const keep = await ticketA();
    const e = await embA(t);
    const e2 = await embA(t, { chunk: 1 });
    const otherTicket = await embA(keep);
    const otherType = await embA(t, { type: "memories", chunk: 30 });
    await q(boss, "update tickets set scope_id = $2 where id = $1", [t, S.scopeDeptA]);
    const scopes = await admin.query<{ id: string; scope_id: string }>(
      "select id, scope_id from search_embeddings where id = any($1::uuid[])",
      [[e, e2, otherTicket, otherType]],
    );
    const by = Object.fromEntries(scopes.rows.map((r) => [r.id, r.scope_id]));
    expect(by).toEqual({
      [e]: S.scopeDeptA,
      [e2]: S.scopeDeptA,
      [otherTicket]: S.scopeRootA,
      [otherType]: S.scopeRootA,
    });
    // 移した先のグループの担当者に見えるようになる（見え方は元のチケットに従う）
    expect(await seen(staff, e)).toBe(1);
  });

  it("K1612-DB-015 探す口が使う形（同じ式と model_id）で近い順に引くと、見えるチケットの行だけが近い順に返る", async () => {
    const near = await ticketA();
    const far = await ticketA();
    const hidden = await ticketA();
    const eNear = await embA(near, { vec: unit(7) });
    const eFar = await embA(far, { vec: unit(8) });
    const eHidden = await embA(hidden, { vec: unit(7) });
    await admin.query("update tickets set deleted_at = now() where id = $1", [hidden]);
    const eOther = await embed({ tenant: S.tenantB, scope: scopeB, target: await ticketB(), vec: unit(7) });
    const rows = await q<{ id: string; d: number }>(
      boss,
      `select id, (embedding::vector(${DIM})) <=> $1::vector(${DIM}) as d
         from search_embeddings
        where model_id = $2 and id = any($3::uuid[])
        order by (embedding::vector(${DIM})) <=> $1::vector(${DIM})`,
      [unit(7), MODEL, [eNear, eFar, eHidden, eOther]],
    );
    expect(rows.map((r) => r.id)).toEqual([eNear, eFar]);
    expect(Number(rows[0]!.d)).toBeCloseTo(0, 6);
    expect(Number(rows[1]!.d)).toBeCloseTo(1, 6);
  });
});
