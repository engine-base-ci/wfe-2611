// K-1613「本人の PC（Bridge）で埋め込みを作る」の DB の試験（本物の DB・migration を全部当てた後）。名前の頭の行 ID（K1613-DB-…）は 11_tickets/K-1613.md の表と 1 対 1。
//   見ること：PC（Bridge）が呼ぶ関数（p_session を受ける形・関門 C2）
//     app.bridge_embedding_model／app.bridge_embedding_targets／app.bridge_embedding_write／
//     app.bridge_embedding_queries_take／app.bridge_embedding_query_done
//   と、探す口が呼ぶ関数 app.embedding_query_ask／app.embedding_query_result（検索語のベクトルの専用の取り口・今の仕事の列とは別）。
//   行の守りは元の行に従う（D-098.3・D-193.7）：その PC の人が見えるチケットだけ渡し、見えるチケットにだけ書ける。
//   ベクトルの値は作り物（単位ベクトル）。本物のモデルはここでは動かさない。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createHash, randomUUID } from "node:crypto";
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
let boss: TenantContext, staff: TenantContext, other: TenantContext;
let kindA: string, todoA: string, kindB: string, todoB: string, scopeB: string, bossB: string;
let pcBoss: string, pcStaff: string, pcOther: string;

const MODEL = "ruri-v3-310m-int8";
const DIM = 768;
const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
/** i 番目だけ 1 の単位ベクトル（次元 dim） */
const unit = (i: number, dim = DIM): number[] => Array.from({ length: dim }, (_, k) => (k === i ? 1 : 0));
const one = async (sql: string, p: unknown[] = []) => (await admin.query<{ id: string }>(sql, p)).rows[0]!.id;
/** アプリの役の接続（文脈なし）。PC の関数は口がこの形で呼ぶ */
const fn = async <T>(sql: string, p: unknown[] = []): Promise<T> => (await app.query<{ v: T }>(sql, p)).rows[0]!.v;
const q = async <T = Record<string, unknown>>(ctx: TenantContext, sql: string, p: unknown[] = []) =>
  withTenant(app, ctx, async (c) => (await c.query(sql, p)).rows as T[]);
const codeOf = async (run: () => Promise<unknown>): Promise<string | null> => {
  try {
    await run();
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? String((e as Error).message);
  }
};
/** Bridge の行（PC）を 1 つ置く。返すのは sessions.id（関数の p_session） */
const pc = (tenant: string, member: string) =>
  one(
    "insert into sessions (tenant_id, member_id, kind_id, device_label, device_token_hash, issued_at, last_seen_at, created_by) values ($1, $2, 'bridge', 'K-1613 の PC', $3, now(), now(), $2) returning id",
    [tenant, member, sha(randomUUID())],
  );
/** 本文（ticket_sections の鍵 body）の列の形：{ doc, text }。鍵 body の行は doc（文書の木）と text の両方が要る
 *  （ticket_sections_body_ok＝app.ticket_body_valid・K-561）。埋め込みの元の文は text の方 */
const bodyOf = (text: string): string =>
  JSON.stringify({
    doc: {
      type: "doc",
      content: text.split("\n").map((line) => ({ type: "paragraph", content: [{ type: "text", text: line }] })),
    },
    text,
  });
const ticket = async (tenant: string, scope: string, kind: string, stage: string, title: string, body?: string) => {
  const id = await one(
    "insert into tickets (tenant_id, scope_id, kind_id, stage_id, title, number) values ($1, $2, $3, $4, $5, '') returning id",
    [tenant, scope, kind, stage, title],
  );
  if (body !== undefined)
    await admin.query(
      "insert into ticket_sections (tenant_id, ticket_id, section_key, body) values ($1, $2, 'body', $3::jsonb) on conflict (ticket_id, section_key) do update set body = excluded.body, deleted_at = null",
      [tenant, id, bodyOf(body)],
    );
  return id;
};
const ticketA = (title: string, body?: string) => ticket(S.tenantA, S.scopeRootA, kindA, todoA, title, body);
const ticketB = (title: string) => ticket(S.tenantB, scopeB, kindB, todoB, title);

type Target = { ticket_id: string; content_hash: string; text: string };
const targets = (session: string, model = MODEL, limit = 20) =>
  fn<Target[] | null>("select app.bridge_embedding_targets($1, $2, $3) as v", [session, model, limit]);
const targetOf = async (session: string, id: string) =>
  (await targets(session, MODEL, 20))?.find((t) => t.ticket_id === id);
const write = (session: string, id: string, hash: string, vectors: unknown, model = MODEL) =>
  fn<string | null>("select app.bridge_embedding_write($1, $2, $3, $4, $5::jsonb) as v", [
    session,
    id,
    model,
    hash,
    JSON.stringify(vectors),
  ]);
const rowsOf = async (id: string) =>
  (
    await admin.query<{ chunk_no: number; content_hash: string; tenant_id: string; scope_id: string; d: number }>(
      "select chunk_no, content_hash, tenant_id, scope_id, vector_dims(embedding) as d from search_embeddings where target_type_id = 'tickets' and target_id = $1 and model_id = $2 order by chunk_no",
      [id, MODEL],
    )
  ).rows;
type Query = { id: string; text: string };
const takeQueries = (session: string, model = MODEL, limit = 8) =>
  fn<Query[] | null>("select app.bridge_embedding_queries_take($1, $2, $3) as v", [session, model, limit]);
const done = (session: string, id: string, vector: number[] | null) =>
  fn<boolean>("select app.bridge_embedding_query_done($1, $2, $3::jsonb) as v", [
    session,
    id,
    vector === null ? null : JSON.stringify(vector),
  ]);
const ask = async (ctx: TenantContext, text: string) =>
  (await q<{ v: string | null }>(ctx, "select app.embedding_query_ask($1) as v", [text]))[0]!.v;
type Result = { state: string; model: string; embedding: string | null } | null;
const result = async (ctx: TenantContext, id: string) =>
  (await q<{ v: Result }>(ctx, "select app.embedding_query_result($1) as v", [id]))[0]!.v;
/** 前の行の待ちを片づける（行どうしで待っている問いを混ぜない） */
const clearQueries = () => admin.query("delete from app.embedding_queries");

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
  bossB = await one("select id from members where tenant_id = $1 and display_name = '別会社'", [S.tenantB]);
  scopeB = await one("select scope_id as id from members where id = $1", [bossB]);
  other = { tenantId: S.tenantB, userId: bossB, role: "member" };
  kindA = await one("select id from ticket_kinds where tenant_id = $1 and name = 'タスク'", [S.tenantA]);
  todoA = await one("select id from ticket_stages where tenant_id = $1 and key = 'todo'", [S.tenantA]);
  kindB = await one("select id from ticket_kinds where tenant_id = $1 and name = 'タスク'", [S.tenantB]);
  todoB = await one("select id from ticket_stages where tenant_id = $1 and key = 'todo'", [S.tenantB]);
  pcBoss = await pc(S.tenantA, S.bossA);
  pcStaff = await pc(S.tenantA, S.staffA);
  pcOther = await pc(S.tenantB, bossB);
});
afterAll(async () => {
  await app.end();
  await admin.end();
});

describe("モデルの配る先を読む app.bridge_embedding_model", () => {
  it("K1613-DB-001 つないだ PC は使用中のモデルの key・次元・配布物の名前と指紋を読める（今は名前も指紋も null）。外した PC・PC でない行・無い行は null", async () => {
    const m = await fn<{ model: Record<string, unknown> | null } | null>("select app.bridge_embedding_model($1) as v", [
      pcBoss,
    ]);
    expect(m).toEqual({ model: { key: MODEL, dim: DIM, artifact_url: null, sha256: null } });
    const gone = await pc(S.tenantA, S.bossA);
    await admin.query("update sessions set revoked_at = now() where id = $1", [gone]);
    expect(await fn("select app.bridge_embedding_model($1) as v", [gone])).toBeNull();
    const web = await one("select id from sessions where kind_id = 'web' limit 1");
    expect(await fn("select app.bridge_embedding_model($1) as v", [web])).toBeNull();
    expect(await fn("select app.bridge_embedding_model($1) as v", [randomUUID()])).toBeNull();
  });
});

describe("埋め込みを作る元を渡す app.bridge_embedding_targets", () => {
  it("K1613-DB-002 その PC の人が見えるチケットで、まだ今の中身のベクトルが無い物だけを渡す。文は「題名＋改行＋本文」、指紋はその sha256", async () => {
    const plain = await ticketA("K1613 題名だけ");
    const full = await ticketA("K1613 見積を出す", "取引先に\n金額を伝える");
    const a = await targetOf(pcBoss, plain);
    expect(a).toEqual({ ticket_id: plain, text: "K1613 題名だけ", content_hash: sha("K1613 題名だけ") });
    const b = await targetOf(pcBoss, full);
    const text = "K1613 見積を出す\n取引先に\n金額を伝える";
    expect(b).toEqual({ ticket_id: full, text, content_hash: sha(text) });
    // グループの外の担当者の PC・別の会社の PC には渡さない
    expect(await targetOf(pcStaff, full)).toBeUndefined();
    expect(await targetOf(pcOther, full)).toBeUndefined();
    // 担当者になれば渡す
    await admin.query("update tickets set assignee_member_id = $2 where id = $1", [full, S.staffA]);
    expect((await targetOf(pcStaff, full))?.content_hash).toBe(sha(text));
    // 消したチケットは渡さない
    await admin.query("update tickets set deleted_at = now() where id = $1", [plain]);
    expect(await targetOf(pcBoss, plain)).toBeUndefined();
  });

  it("K1613-DB-003 使用中でないモデルを名乗る PC には空の並び。件数は上限で切る（1〜20 に丸める）。外した PC は null", async () => {
    await ticketA("K1613 件数 1");
    await ticketA("K1613 件数 2");
    expect(await targets(pcBoss, "k1613-none")).toEqual([]);
    expect(await targets(pcBoss, MODEL, 1)).toHaveLength(1);
    expect((await targets(pcBoss, MODEL, 0))!.length).toBe(1);
    expect((await targets(pcBoss, MODEL, 1000))!.length).toBeLessThanOrEqual(20);
    const gone = await pc(S.tenantA, S.bossA);
    await admin.query("update sessions set revoked_at = now() where id = $1", [gone]);
    expect(await targets(gone)).toBeNull();
  });
});

describe("ベクトルを書く app.bridge_embedding_write（行の守りは元の行に従う）", () => {
  it("K1613-DB-004 見えるチケットに、今の中身の指紋で書ける：切れ端の番号は 0 から・会社とグループはチケットのもの。書いた後は渡す元に出ない。題名が変わるとまた出る", async () => {
    const t = await ticketA("K1613 書く", "本文");
    const tg = (await targetOf(pcBoss, t))!;
    expect(await write(pcBoss, t, tg.content_hash, [unit(0), unit(1)])).toBe("written");
    expect(await rowsOf(t)).toEqual([
      { chunk_no: 0, content_hash: tg.content_hash, tenant_id: S.tenantA, scope_id: S.scopeRootA, d: DIM },
      { chunk_no: 1, content_hash: tg.content_hash, tenant_id: S.tenantA, scope_id: S.scopeRootA, d: DIM },
    ]);
    expect(await targetOf(pcBoss, t)).toBeUndefined();
    // 書いた行は、見える人が読める（K-1612 の読む守りのまま）
    expect((await q(boss, "select id from search_embeddings where target_id = $1", [t])).length).toBe(2);
    expect((await q(staff, "select id from search_embeddings where target_id = $1", [t])).length).toBe(0);
    await admin.query("update tickets set title = 'K1613 書く（直した）' where id = $1", [t]);
    const again = (await targetOf(pcBoss, t))!;
    expect(again.content_hash).toBe(sha("K1613 書く（直した）\n本文"));
    // 書き直すと前の切れ端は残らない（2 つ → 1 つ）
    expect(await write(pcBoss, t, again.content_hash, [unit(2)])).toBe("written");
    expect(await rowsOf(t)).toEqual([
      { chunk_no: 0, content_hash: again.content_hash, tenant_id: S.tenantA, scope_id: S.scopeRootA, d: DIM },
    ]);
  });

  it("K1613-DB-005 作っている間に中身が変わった（指紋が今と違う）：stale で何も書かない。前の中身のベクトルは、中身が変わった時に消えている", async () => {
    const t = await ticketA("K1613 古い指紋");
    const tg = (await targetOf(pcBoss, t))!;
    expect(await write(pcBoss, t, tg.content_hash, [unit(0)])).toBe("written");
    expect(await rowsOf(t)).toHaveLength(1);
    await admin.query("update tickets set title = 'K1613 新しい題名' where id = $1", [t]);
    // 題名が変わった時点で、前の中身のベクトルは残らない（K1613-DB-015）
    expect(await rowsOf(t)).toHaveLength(0);
    expect(await write(pcBoss, t, tg.content_hash, [unit(1), unit(2)])).toBe("stale");
    expect(await rowsOf(t)).toHaveLength(0);
    // 今の中身の指紋なら書ける
    expect(await write(pcBoss, t, sha("K1613 新しい題名"), [unit(1)])).toBe("written");
    expect((await rowsOf(t)).map((r) => r.content_hash)).toEqual([sha("K1613 新しい題名")]);
  });

  it("K1613-DB-006 行の守り：見えないチケット（グループの外の担当者の PC・別の会社の PC）・消したチケット・外した PC・無いチケットは null で 1 行も書かない。使用中でないモデルは model", async () => {
    const t = await ticketA("K1613 守り");
    const h = sha("K1613 守り");
    expect(await write(pcStaff, t, h, [unit(0)])).toBeNull();
    expect(await write(pcOther, t, h, [unit(0)])).toBeNull();
    expect(await write(pcBoss, randomUUID(), h, [unit(0)])).toBeNull();
    const gone = await pc(S.tenantA, S.bossA);
    await admin.query("update sessions set revoked_at = now() where id = $1", [gone]);
    expect(await write(gone, t, h, [unit(0)])).toBeNull();
    expect(await write(pcBoss, t, h, [unit(0)], "k1613-none")).toBe("model");
    expect(await rowsOf(t)).toHaveLength(0);
    // 別の会社のチケットに、会社 a の PC は書けない（逆も）
    const tb = await ticketB("K1613 別会社");
    expect(await write(pcBoss, tb, sha("K1613 別会社"), [unit(0)])).toBeNull();
    expect(await write(pcOther, tb, sha("K1613 別会社"), [unit(0)])).toBe("written");
    await admin.query("update tickets set deleted_at = now() where id = $1", [t]);
    expect(await write(pcBoss, t, h, [unit(0)])).toBeNull();
  });

  it("K1613-DB-014 行の守りの柵：取引先の人の PC には、その人が担当者のチケットでも渡さず、書かせない（社内の人として見えるチケットだけ）", async () => {
    const t = await ticketA("K1613 取引先の人が担当", "社内だけの本文");
    const h = sha("K1613 取引先の人が担当\n社内だけの本文");
    const cli = await one("insert into clients (tenant_id, name) values ($1, 'K1613 の取引先') returning id", [
      S.tenantA,
    ]);
    const guest = await one(
      "insert into members (tenant_id, scope_id, kind_id, display_name) values ($1, $2, 'human', 'K1613 の先方の人') returning id",
      [S.tenantA, S.scopeRootA],
    );
    await admin.query(
      "insert into client_contacts (tenant_id, client_id, name, member_id, role) values ($1, $2, 'K1613', $3, 'requester')",
      [S.tenantA, cli, guest],
    );
    await admin.query("update tickets set assignee_member_id = $2 where id = $1", [t, guest]);
    // 柵が無ければ見えてしまう形になっている事を確かめる（担当者なので app.ticket_visible は真）
    expect(
      (
        await q<{ v: boolean }>(
          { tenantId: S.tenantA, userId: guest, role: "member" },
          "select app.ticket_visible($1) as v",
          [t],
        )
      )[0]!.v,
    ).toBe(true);
    const pcGuest = await pc(S.tenantA, guest);
    expect(await targets(pcGuest)).toEqual([]);
    expect(await write(pcGuest, t, h, [unit(0)])).toBeNull();
    expect(await rowsOf(t)).toHaveLength(0);
    // 社内の人（代表）の PC には渡り、書ける
    expect((await targetOf(pcBoss, t))?.content_hash).toBe(h);
    expect(await write(pcBoss, t, h, [unit(0)])).toBe("written");
  });

  it("K1613-DB-015 古い中身のベクトルを残さない：題名・本文を直す・本文を消すと、その時に前のベクトルが消えて渡す元にまた出る。中身が同じ保存・ほかのチケットの行は消さない", async () => {
    const t = await ticketA("K1613 古い本文", "前の本文");
    const keep = await ticketA("K1613 触らない", "そのまま");
    const hOf = async (id: string) => (await targetOf(pcBoss, id))!.content_hash;
    const body = (id: string, text: string) =>
      admin.query("update ticket_sections set body = $2::jsonb where ticket_id = $1 and section_key = 'body'", [
        id,
        bodyOf(text),
      ]);
    expect(await write(pcBoss, keep, await hOf(keep), [unit(9)])).toBe("written");
    expect(await write(pcBoss, t, await hOf(t), [unit(0), unit(1)])).toBe("written");
    // 中身が同じ保存（同じ本文・同じ題名）では消さない
    await body(t, "前の本文");
    await admin.query("update tickets set title = title where id = $1", [t]);
    expect(await rowsOf(t)).toHaveLength(2);
    // 本文を直す
    await body(t, "新しい本文");
    expect(await rowsOf(t)).toHaveLength(0);
    expect((await targetOf(pcBoss, t))?.content_hash).toBe(sha("K1613 古い本文\n新しい本文"));
    // 本文を消す（deleted_at）
    expect(await write(pcBoss, t, await hOf(t), [unit(2)])).toBe("written");
    await admin.query("update ticket_sections set deleted_at = now() where ticket_id = $1 and section_key = 'body'", [
      t,
    ]);
    expect(await rowsOf(t)).toHaveLength(0);
    expect((await targetOf(pcBoss, t))?.content_hash).toBe(sha("K1613 古い本文"));
    // 本文を足す（insert の形・消した行を戻す）
    expect(await write(pcBoss, t, await hOf(t), [unit(3)])).toBe("written");
    await admin.query(
      "insert into ticket_sections (tenant_id, ticket_id, section_key, body) values ($1, $2, 'body', $3::jsonb) on conflict (ticket_id, section_key) do update set body = excluded.body, deleted_at = null",
      [S.tenantA, t, bodyOf("足した本文")],
    );
    expect(await rowsOf(t)).toHaveLength(0);
    // 題名を直す
    expect(await write(pcBoss, t, await hOf(t), [unit(4)])).toBe("written");
    await admin.query("update tickets set title = 'K1613 直した題名' where id = $1", [t]);
    expect(await rowsOf(t)).toHaveLength(0);
    // 本文でない区画の変更・ほかのチケットの行は消さない
    expect(await write(pcBoss, t, await hOf(t), [unit(5)])).toBe("written");
    await admin.query(
      "insert into ticket_sections (tenant_id, ticket_id, section_key, body) values ($1, $2, 'k1613_note', $3::jsonb)",
      [S.tenantA, t, JSON.stringify({ text: "本文でない区画" })],
    );
    expect(await rowsOf(t)).toHaveLength(1);
    expect(await rowsOf(keep)).toHaveLength(1);
  });

  it("K1613-DB-016 消した印の付いたベクトルの行は「在る」に数えない：同じ指紋の行が消した印つきで残っていても渡す元にまた出て、書くと前の行ごと入れ直す（消した印の行は残らない）", async () => {
    const t = await ticketA("K1613 消した印のベクトル", "本文");
    const tg = (await targetOf(pcBoss, t))!;
    expect(await write(pcBoss, t, tg.content_hash, [unit(0), unit(1)])).toBe("written");
    expect(await targetOf(pcBoss, t)).toBeUndefined();
    // 片方だけ消した印：生きている行が在る間は、渡す元に出ない
    await admin.query(
      "update search_embeddings set deleted_at = now() where target_type_id = 'tickets' and target_id = $1 and chunk_no = 1",
      [t],
    );
    expect(await targetOf(pcBoss, t)).toBeUndefined();
    // 全部が消した印：指紋は今の中身と同じでも、渡す元にまた出る
    await admin.query(
      "update search_embeddings set deleted_at = now() where target_type_id = 'tickets' and target_id = $1",
      [t],
    );
    expect(await targetOf(pcBoss, t)).toEqual({ ticket_id: t, text: tg.text, content_hash: tg.content_hash });
    // 書き直すと、消した印の行は残らず、生きている行だけになる（一意の決まりに当たらない）
    expect(await write(pcBoss, t, tg.content_hash, [unit(2)])).toBe("written");
    const rows = (
      await admin.query<{ chunk_no: number; live: boolean }>(
        "select chunk_no, deleted_at is null as live from search_embeddings where target_type_id = 'tickets' and target_id = $1 order by chunk_no",
        [t],
      )
    ).rows;
    expect(rows).toEqual([{ chunk_no: 0, live: true }]);
    expect(await targetOf(pcBoss, t)).toBeUndefined();
  });

  it("K1613-DB-017 退役したモデルのベクトルを残さない：モデルが retired になると、そのモデルの行だけが消える（ほかのモデルの行は残る）。切り替え（app.embedding_model_activate）で退役になった前のモデルの行も消える", async () => {
    const t = await ticketA("K1613 退役したモデル");
    expect(await write(pcBoss, t, sha("K1613 退役したモデル"), [unit(0)])).toBe("written");
    const c = await admin.connect();
    try {
      // 使用中のモデルを替えるので、取引の中だけで確かめて戻す（ほかの行の試験に残さない）
      await c.query("begin");
      const countOf = async (model: string) =>
        (
          await c.query<{ n: number }>(
            "select count(*)::int as n from search_embeddings where target_type_id = 'tickets' and target_id = $1 and model_id = $2",
            [t, model],
          )
        ).rows[0]!.n;
      await c.query("insert into embedding_models (key, label, dim) values ('k1613-old', '古いモデル', 4)");
      await c.query(
        "insert into search_embeddings (tenant_id, scope_id, target_type_id, target_id, model_id, chunk_no, content_hash, embedding) values ($1, $2, 'tickets', $3, 'k1613-old', 0, $4, '[1,0,0,0]'::vector)",
        [S.tenantA, S.scopeRootA, t, sha("K1613 退役したモデル")],
      );
      expect(await countOf("k1613-old")).toBe(1);
      // 状態でない列を直しても消さない
      await c.query("update embedding_models set label = '古いモデル（直した）' where key = 'k1613-old'");
      expect(await countOf("k1613-old")).toBe(1);
      // building のまま退役：そのモデルの行だけ消える
      await c.query("update embedding_models set state_id = 'retired' where key = 'k1613-old'");
      expect(await countOf("k1613-old")).toBe(0);
      expect(await countOf(MODEL)).toBe(1);
      // 切り替え：前の使用中のモデルが退役になり、その行が消える
      await c.query("insert into embedding_models (key, label, dim) values ('k1613-next', '次のモデル', 4)");
      expect(
        (await c.query<{ ok: boolean }>("select app.embedding_model_activate('k1613-next') as ok")).rows[0]!.ok,
      ).toBe(true);
      expect(await countOf(MODEL)).toBe(0);
    } finally {
      await c.query("rollback");
      c.release();
    }
    // 取引を戻した後は元のまま（使用中のモデルも行も）
    expect(await rowsOf(t)).toHaveLength(1);
  });

  it("K1613-DB-007 ベクトルの形を守る：次元がモデルと違う・空の並び・65 個以上・並びでない物は 22023 で何も書かない", async () => {
    const t = await ticketA("K1613 形");
    const h = sha("K1613 形");
    expect(await codeOf(() => write(pcBoss, t, h, [unit(0, 4)]))).toBe("22023");
    expect(await codeOf(() => write(pcBoss, t, h, []))).toBe("22023");
    expect(
      await codeOf(() =>
        write(
          pcBoss,
          t,
          h,
          Array.from({ length: 65 }, () => unit(0)),
        ),
      ),
    ).toBe("22023");
    expect(await codeOf(() => write(pcBoss, t, h, { a: 1 }))).toBe("22023");
    expect(await rowsOf(t)).toHaveLength(0);
    // 64 個は入る
    expect(
      await write(
        pcBoss,
        t,
        h,
        Array.from({ length: 64 }, (_, i) => unit(i)),
      ),
    ).toBe("written");
    expect(await rowsOf(t)).toHaveLength(64);
  });

  it("K1613-DB-008 アプリの役は、ベクトルの表にも検索語の待ちの表にも直に書けない・読めない（道は関数だけ）", async () => {
    const t = await ticketA("K1613 直書き");
    expect(
      await codeOf(() =>
        q(
          boss,
          "insert into search_embeddings (tenant_id, scope_id, target_type_id, target_id, model_id, chunk_no, content_hash, embedding) values ($1, $2, 'tickets', $3, $4, 0, $5, $6::vector)",
          [S.tenantA, S.scopeRootA, t, MODEL, sha("x"), JSON.stringify(unit(0))],
        ),
      ),
    ).toBe("42501");
    expect(await codeOf(() => q(boss, "select 1 from app.embedding_queries"))).toBe("42501");
    expect(await codeOf(() => q(boss, "select 1 from app.embedding_workers"))).toBe("42501");
    expect(
      await codeOf(() =>
        q(boss, "insert into app.embedding_queries (member_id, model_id, query_text) values ($1, $2, 'x')", [
          S.bossA,
          MODEL,
        ]),
      ),
    ).toBe("42501");
  });
});

describe("検索語のベクトルの専用の取り口（今の仕事の列とは別）", () => {
  it("K1613-DB-009 本人の PC が待っていない間は、問いを置かず null（言葉の検索だけで答える）。待っている PC が居れば問いを置き、その PC だけが 1 回だけ取れる", async () => {
    await clearQueries();
    await admin.query("delete from app.embedding_workers");
    expect(await ask(boss, "見積の出し方")).toBeNull();
    expect((await admin.query("select 1 from app.embedding_queries")).rowCount).toBe(0);
    // PC が取り口を待ち始める（待つだけで「この PC は作れる」が残る）
    expect(await takeQueries(pcBoss)).toEqual([]);
    const id = (await ask(boss, "見積の出し方"))!;
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    // ほかの人の PC・別の会社の PC は取れない
    expect(await takeQueries(pcStaff)).toEqual([]);
    expect(await takeQueries(pcOther)).toEqual([]);
    expect(await takeQueries(pcBoss)).toEqual([{ id, text: "見積の出し方" }]);
    expect(await takeQueries(pcBoss)).toEqual([]);
    // まだ答えが無い間は waiting
    expect(await result(boss, id)).toEqual({ state: "waiting", model: MODEL, embedding: null });
  });

  it("K1613-DB-010 PC が答えを返すと、聞いた本人だけが 1 回だけ受け取れる（受け取った行は消える）。ほかの人は受け取れない", async () => {
    await clearQueries();
    await takeQueries(pcBoss);
    const id = (await ask(boss, "去年揉めた取引先"))!;
    await takeQueries(pcBoss);
    // 別の PC は答えられない
    expect(await done(pcStaff, id, unit(3))).toBe(false);
    expect(await done(pcBoss, id, unit(3))).toBe(true);
    expect(await result(staff, id)).toBeNull();
    expect(await result(other, id)).toBeNull();
    const r = (await result(boss, id))!;
    expect(r.state).toBe("done");
    expect(r.model).toBe(MODEL);
    const v = JSON.parse(r.embedding!) as number[];
    expect(v).toHaveLength(DIM);
    expect(v[3]).toBe(1);
    // 受け取った行は残らない（検索語を残さない）
    expect(await result(boss, id)).toBeNull();
    expect((await admin.query("select 1 from app.embedding_queries where id = $1", [id])).rowCount).toBe(0);
  });

  it("K1613-DB-011 PC が「作れなかった」（null）・次元の違うベクトルを返した：failed で渡す（探す口は言葉だけで答える）。2 回目の答えは受けない", async () => {
    await clearQueries();
    await takeQueries(pcBoss);
    const a = (await ask(boss, "作れない問い"))!;
    const b = (await ask(boss, "次元の違う問い"))!;
    expect((await takeQueries(pcBoss))!.map((x) => x.id).sort()).toEqual([a, b].sort());
    expect(await done(pcBoss, a, null)).toBe(true);
    expect(await done(pcBoss, b, unit(0, 4))).toBe(true);
    expect(await done(pcBoss, a, unit(0))).toBe(false);
    expect(await result(boss, a)).toEqual({ state: "failed", model: MODEL, embedding: null });
    expect(await result(boss, b)).toEqual({ state: "failed", model: MODEL, embedding: null });
  });

  it("K1613-DB-012 時間切れ：置いてから 10 秒を過ぎた問いは PC に渡さない。PC が 45 秒より前から待っていなければ問いを置かない。1 分を過ぎた行は次の問いで片づく", async () => {
    await clearQueries();
    await takeQueries(pcBoss);
    const old = (await ask(boss, "古い問い"))!;
    await admin.query("update app.embedding_queries set created_at = now() - interval '11 seconds' where id = $1", [
      old,
    ]);
    expect(await takeQueries(pcBoss)).toEqual([]);
    await admin.query("update app.embedding_queries set created_at = now() - interval '61 seconds' where id = $1", [
      old,
    ]);
    const fresh = (await ask(boss, "新しい問い"))!;
    expect((await admin.query("select 1 from app.embedding_queries where id = $1", [old])).rowCount).toBe(0);
    expect((await admin.query("select 1 from app.embedding_queries where id = $1", [fresh])).rowCount).toBe(1);
    // PC の待ちが 45 秒より前なら、もう居ないものとして問いを置かない
    await admin.query(
      "update app.embedding_workers set seen_at = now() - interval '46 seconds' where session_id = $1",
      [pcBoss],
    );
    expect(await ask(boss, "PC が居ない問い")).toBeNull();
    // 外した PC の待ちは数えない
    await takeQueries(pcBoss);
    await admin.query("update sessions set revoked_at = now() where id = $1", [pcBoss]);
    expect(await ask(boss, "外した PC の問い")).toBeNull();
    await admin.query("update sessions set revoked_at = null where id = $1", [pcBoss]);
  });

  it("K1613-DB-013 使用中でないモデルで待つ PC は「作れる PC」に数えない。問いの文は 500 字で切り、空の問いは置かない", async () => {
    await clearQueries();
    await admin.query("delete from app.embedding_workers");
    expect(await takeQueries(pcBoss, "k1613-none")).toEqual([]);
    expect(await ask(boss, "モデル違いの PC")).toBeNull();
    await takeQueries(pcBoss);
    expect(await ask(boss, "   ")).toBeNull();
    const id = (await ask(boss, "あ".repeat(600)))!;
    const got = (await takeQueries(pcBoss))!;
    expect(got).toHaveLength(1);
    expect(got[0]!.id).toBe(id);
    expect([...got[0]!.text]).toHaveLength(500);
  });
});
