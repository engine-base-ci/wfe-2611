// v1.0.4 K-1422「優先度のマスタの表 ticket_priorities・今の priority を表に結ぶ・読む口 listTicketPriorities」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1422-API-… / K1422-DB-…）は 11_tickets/K-1422.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。
//
// 試験が決める形（代表の答え answer=08ef99a9aba9・D-150.62）:
//   listTicketPriorities  GET /api/v1/ticket_priorities  200 { data: TicketPrioritySetting[], meta }
//   TicketPrioritySetting = { id, key, name, color_key, dir, reason_required, is_default, position, ticket_count }（鍵ちょうど 9）
//     is_default は key が mid の段だけ true（既定の段は「中」の行で固定・消せない）。ticket_count は消していないチケットの数で、
//     ticket_priorities の edit を持つ人にだけ数を返す（持たない人は null）。並びは position・id の順。消した段・別の会社の段は出ない
// DB（migration 20261202100000_ticket_priorities.sql）:
//   ticket_priorities（key は会社の中で一意・名前は消していない中で一意・color_key は選べる色 16（K-1620）・dir 4 つ・名前 1〜20 字）。
//   会社ができると 高（high・danger・up・理由が必須）・中（mid・amber・flat）・低（low・neutral・down）が入る（今の会社にも入る）。
//   tickets.priority は外部キーにせず（汎用の種が落ちるため）、前の check（mid・high だけ・高は理由）を外して
//   引き金 tickets_priority_guard（優先度か理由を書いたとき）：消していない段でなければ 23503・理由が必須の段で理由が空なら 23514
//   外部キーの代わりに、段の行は消せず key も変えられない（ticket_priorities_no_delete・before delete or update of key・22023）。
//   既定の段（mid）は理由の必須にも消した印にもできない（表の check・23514）
// 準備の行は DB に直に入れる（admin）。表の行は beforeAll で触らない（切る段の準備の検査で、表が無い木でもフックを落とさない）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { startSettings, type Settings, type World } from "./settings.harness.js";

const KEYS = ["color_key", "dir", "id", "is_default", "key", "name", "position", "reason_required", "ticket_count"];
interface Prio {
  id: string;
  key: string;
  name: string;
  color_key: string;
  dir: string;
  reason_required: boolean;
  is_default: boolean;
  position: number;
  ticket_count: number | null;
}
let s: Settings;
let A: World;
let B: World;
beforeAll(async () => {
  s = await startSettings(["ticket-priorities"]);
  A = await s.world("設定 優先度 A");
  B = await s.world("設定 優先度 B");
});
afterAll(async () => {
  await s.close();
});
const fresh = (): Promise<World> => s.world("設定 優先度 一時");
const listRes = (w: World, who = w.admin) => s.call(who, "GET", "/ticket_priorities");
const list = async (w: World, who = w.admin): Promise<Prio[]> =>
  ((await s.json(await listRes(w, who))).data ?? []) as Prio[];
const ctxOf = (w: World, p = w.admin): TenantContext => ({
  tenantId: w.tenantId,
  userId: p.id,
  role: "member",
  stepUpAt: null,
});
/** チケットを 1 枚（優先度と理由を選べる・消した印も） */
const ticket = (w: World, o: { priority?: string; reason?: string | null; deleted?: boolean } = {}) =>
  s.one(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, created_by, updated_by, priority, priority_reason, deleted_at)
     values ($1, $2, '', (select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null limit 1),
             (select id from ticket_stages where tenant_id = $1 and key = 'todo' and deleted_at is null), '請求書を送る', $3, $3, $3,
             coalesce($4, 'mid'), $5, $6) returning id`,
    [
      w.tenantId,
      w.rootScope,
      w.member.id,
      o.priority ?? null,
      o.reason ?? null,
      o.deleted ? new Date().toISOString() : null,
    ],
  );
const addPrio = (
  w: World,
  key: string,
  name: string,
  o: { reason?: boolean; deleted?: boolean; position?: number } = {},
) =>
  s.one(
    `insert into ticket_priorities (tenant_id, key, name, color_key, dir, reason_required, position, deleted_at)
     values ($1, $2, $3, 'teal', 'up2', $4, $5, $6) returning id`,
    [w.tenantId, key, name, o.reason ?? false, o.position ?? 5, o.deleted ? new Date().toISOString() : null],
  );

describe("優先度を読む", () => {
  it("K1422-API-001 読む：200・鍵ちょうど 9・既定の 高・中・低 が並びの順（10・20・30）・高だけ理由が必須・既定は中（key mid）だけ・色と印は 高＝red/up・中＝amber/flat・低＝gray/down", async () => {
    const r = await listRes(A);
    expect(r.status).toBe(200);
    const rows = await list(A);
    expect(rows.every((x) => Object.keys(x).sort().join() === KEYS.join())).toBe(true);
    expect(rows.map((x) => [x.key, x.name, x.color_key, x.dir, x.reason_required, x.is_default, x.position])).toEqual([
      ["high", "高", "red", "up", true, false, 10],
      ["mid", "中", "amber", "flat", false, true, 20],
      ["low", "低", "gray", "down", false, false, 30],
    ]);
  });
  it("K1422-API-002 使っている数：edit を持つ人には消していないチケットの数（段ごと・消したチケットは数えない・使っていない段は 0）・持たない人（チケットは書ける）には null", async () => {
    const w = await fresh();
    await ticket(w, { priority: "high", reason: "先方の締め" });
    await ticket(w, { priority: "high", reason: "先方の締め" });
    await ticket(w, { priority: "mid" });
    await ticket(w, { priority: "mid", deleted: true });
    const byKey = Object.fromEntries((await list(w)).map((x) => [x.key, x.ticket_count]));
    expect(byKey).toEqual({ high: 2, mid: 1, low: 0 });
    const asMember = await list(w, w.member);
    expect(asMember.map((x) => x.key)).toEqual(["high", "mid", "low"]);
    expect(asMember.every((x) => x.ticket_count === null)).toBe(true);
  });
  it("K1422-API-003 消した段と別の会社の段は出ない・足した段は position・id の順に混ざる（position 5 の段は高より前・position が同じ生きた段 2 つは id の小さい順）", async () => {
    const w = await fresh();
    await addPrio(w, "p-gone", "消した段", { deleted: true });
    const id1 = await addPrio(w, "p-top", "最優先", { position: 5 });
    const id2 = await addPrio(w, "p-top2", "最優先 2", { position: 5 });
    const [first, second] = [id1, id2].sort();
    const rows = await list(w);
    expect(rows.map((x) => x.id).slice(0, 2)).toEqual([first, second]);
    expect(rows.slice(2).map((x) => x.key)).toEqual(["high", "mid", "low"]);
    const other = new Set((await list(B)).map((x) => x.id));
    expect(rows.some((x) => other.has(x.id))).toBe(false);
  });
  it("K1422-API-004 ログインしていない人は 401・何も返さない", async () => {
    const r = await s.call(null, "GET", "/ticket_priorities");
    expect(r.status).toBe(401);
    expect(JSON.stringify(await s.json(r))).not.toContain("中");
  });
});

describe("DB の守り", () => {
  it("K1422-DB-001 新しい会社には 高・中・低 の 3 段が入る（key high・mid・low・中だけが既定の鍵）・入れる関数を 2 回流しても増えない・今の会社にも入っている", async () => {
    const w = await fresh();
    const rows = (
      await s.f.admin.query<{ key: string; name: string; reason_required: boolean }>(
        "select key, name, reason_required from ticket_priorities where tenant_id = $1 and deleted_at is null order by position",
        [w.tenantId],
      )
    ).rows;
    expect(rows).toEqual([
      { key: "high", name: "高", reason_required: true },
      { key: "mid", name: "中", reason_required: false },
      { key: "low", name: "低", reason_required: false },
    ]);
    await s.f.admin.query("select app.ticket_priority_basics($1)", [w.tenantId]);
    await s.f.admin.query("select app.ticket_priority_basics($1)", [w.tenantId]);
    expect(await s.n("select count(*) n from ticket_priorities where tenant_id = $1", [w.tenantId])).toBe(3);
    expect(
      await s.n(
        "select count(*) n from tenants t where not exists (select 1 from ticket_priorities p where p.tenant_id = t.id and p.key = 'mid')",
      ),
    ).toBe(0);
  });
  it("K1422-DB-002 表の守り：段の行を直に消すのと key を変えるのは 22023・色は 16 の鍵（app.color_keys）の外と前の名前 danger・neutral を外部キー 23503 で・印は up2・up・flat・down の外を・名前は空白だけと 21 字を・既定の段（mid）の理由の必須と消した印を 23514 で断る・読み直しで中と低が残る・消していない同じ名前と同じ key は 23505・消した段の key も 23505（key は使い回さない）・消した名前は使い回せる", async () => {
    const w = await fresh();
    const ins = (vals: { key: string; name: string; color?: string; dir?: string }) =>
      s.f.admin.query(
        "insert into ticket_priorities (tenant_id, key, name, color_key, dir, reason_required, position) values ($1, $2, $3, $4, $5, false, 40)",
        [w.tenantId, vals.key, vals.name, vals.color ?? "teal", vals.dir ?? "flat"],
      );
    await expect(
      s.f.admin.query("delete from ticket_priorities where tenant_id = $1 and key = 'low'", [w.tenantId]),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(ins({ key: "k1", name: "赤い", color: "crimson" })).rejects.toMatchObject({ code: "23503" });
    for (const color of ["danger", "neutral"]) {
      await expect(ins({ key: `old-${color}`, name: `前 ${color}`, color })).rejects.toMatchObject({ code: "23503" });
    }
    await expect(ins({ key: "k2", name: "斜め", dir: "left" })).rejects.toMatchObject({ code: "23514" });
    await expect(ins({ key: "k3", name: "　 \t" })).rejects.toMatchObject({ code: "23514" });
    await expect(ins({ key: "k4", name: "字".repeat(21) })).rejects.toMatchObject({ code: "23514" });
    await expect(
      s.f.admin.query("update ticket_priorities set reason_required = true where tenant_id = $1 and key = 'mid'", [
        w.tenantId,
      ]),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      s.f.admin.query("update ticket_priorities set deleted_at = now() where tenant_id = $1 and key = 'mid'", [
        w.tenantId,
      ]),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      s.f.admin.query("update ticket_priorities set key = 'low-x' where tenant_id = $1 and key = 'low'", [w.tenantId]),
    ).rejects.toMatchObject({ code: "22023" });
    expect(
      await s.n(
        "select count(*) n from ticket_priorities where tenant_id = $1 and deleted_at is null and key in ('mid', 'low')",
        [w.tenantId],
      ),
    ).toBe(2);
    await expect(ins({ key: "k5", name: "中" })).rejects.toMatchObject({ code: "23505" });
    await expect(ins({ key: "mid", name: "別の名前" })).rejects.toMatchObject({ code: "23505" });
    for (const color of ["red", "gray", "indigo", "teal-light"]) {
      await expect(ins({ key: `c-${color}`, name: `色 ${color}`, color })).resolves.toBeTruthy();
    }
    await s.f.admin.query("update ticket_priorities set deleted_at = now() where tenant_id = $1 and key = 'low'", [
      w.tenantId,
    ]);
    await expect(ins({ key: "low", name: "低 2" })).rejects.toMatchObject({ code: "23505" });
    await expect(ins({ key: "low2", name: "低" })).resolves.toBeTruthy();
  });
  it("K1422-DB-003 チケットの優先度は会社の段の key だけ：無い key・別の会社だけに在る key・消した段の key は断る（23503）・低（low）は入る（前の mid・high だけの check は無い）", async () => {
    const w = await fresh();
    await addPrio(B, "only-b", "B だけ");
    await addPrio(w, "p-gone", "消した段", { deleted: true });
    await expect(ticket(w, { priority: "zzz" })).rejects.toMatchObject({ code: "23503" });
    await expect(ticket(w, { priority: "only-b" })).rejects.toMatchObject({ code: "23503" });
    await expect(ticket(w, { priority: "p-gone" })).rejects.toMatchObject({ code: "23503" });
    const id = await ticket(w, { priority: "low" });
    await expect(s.f.admin.query("update tickets set priority = 'p-gone' where id = $1", [id])).rejects.toMatchObject({
      code: "23503",
    });
    expect(await s.n("select count(*) n from tickets where id = $1 and priority = 'low'", [id])).toBe(1);
  });
  it("K1422-DB-004 理由：理由が必須の段（高・足した段）で理由が空（null・空白だけ）なら 23514・理由つきは入る・あとで低を必須にしても今の低のチケットは残り、題名だけの更新も通る", async () => {
    const w = await fresh();
    await expect(ticket(w, { priority: "high" })).rejects.toMatchObject({ code: "23514" });
    await expect(ticket(w, { priority: "high", reason: "　 " })).rejects.toMatchObject({ code: "23514" });
    await expect(ticket(w, { priority: "high", reason: "先方の締め" })).resolves.toBeTruthy();
    await addPrio(w, "p-must", "要理由", { reason: true });
    await expect(ticket(w, { priority: "p-must" })).rejects.toMatchObject({ code: "23514" });
    const low = await ticket(w, { priority: "low" });
    await s.f.admin.query("update ticket_priorities set reason_required = true where tenant_id = $1 and key = 'low'", [
      w.tenantId,
    ]);
    await expect(
      s.f.admin.query("update tickets set title = '題名だけ直す' where id = $1", [low]),
    ).resolves.toBeTruthy();
    await expect(
      s.f.admin.query("update tickets set priority_reason = null, priority = 'low' where id = $1", [low]),
    ).rejects.toMatchObject({ code: "23514" });
  });
  it("K1422-DB-005 行の守り：メンバーは自分の会社の段だけ読める（別の会社の段は 0 行）・edit を持たないメンバーはアプリの接続で直に足せない（42501）・直せない", async () => {
    const w = await fresh();
    const read = await withTenant(
      s.f.pool,
      ctxOf(w, w.member),
      async (c) => (await c.query<{ tenant_id: string }>("select tenant_id from ticket_priorities")).rows,
    );
    expect(read.length).toBe(3);
    expect(read.every((r) => r.tenant_id === w.tenantId)).toBe(true);
    await expect(
      withTenant(s.f.pool, ctxOf(w, w.member), (c) =>
        c.query(
          "insert into ticket_priorities (tenant_id, key, name, color_key, dir, reason_required, position) values ($1, 'x', '勝手', 'teal', 'up', false, 50)",
          [w.tenantId],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });
    const changed = await withTenant(
      s.f.pool,
      ctxOf(w, w.member),
      async (c) => (await c.query("update ticket_priorities set name = '勝手に' where key = 'low'")).rowCount,
    );
    expect(changed).toBe(0);
    expect(
      await s.n("select count(*) n from ticket_priorities where tenant_id = $1 and name = '低'", [w.tenantId]),
    ).toBe(1);
  });
});
