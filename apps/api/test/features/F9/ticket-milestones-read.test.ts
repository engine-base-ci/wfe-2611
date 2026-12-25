// v1.0.4 K-1490「節目のマスタの表 ticket_milestones・tickets.milestone_id と守り・節目を変えた更新の行の引き金・読む口 listTicketMilestones」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1490-API-… / K1490-DB-…）は 11_tickets/K-1490.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。
//
// 試験が決める形（決める人の答え answer=64c4dc682019・D-128.210・D-128.211）:
//   listTicketMilestones  GET /api/v1/ticket_milestones  200 { data: TicketMilestoneSetting[], meta }
//   TicketMilestoneSetting = { id, name, due_on, description, position, ticket_count }（鍵ちょうど 6）
//     due_on は "YYYY-MM-DD" の字。description は字か null。ticket_count は消していないチケットの数で、
//     ticket_milestones の edit を持つ人にだけ数を返す（持たない人は null）。並びは position・id の順。消した節目・別の会社の節目は出ない。
//     会社ができても節目は入らない（0 件から始まる）
// DB（migration 20261202130000_ticket_milestones.sql）:
//   ticket_milestones（名前は前後の空白〔半角・全角・タブ・改行〕を落として 1〜40 字・消していない中で一意・期日は要る・説明は 500 字まで）。行は直に消せない（22023）
//   tickets.milestone_id（null 可・外部キー）と引き金 tickets_milestone_guard：同じ会社の消していない節目でなければ 23503
//   取引の終わりの引き金 tickets_change_milestone：節目を変えたら app.ticket_change_log（K-1462）が更新の行（欄の鍵 milestone・from／to は節目の名前・raw は id）と証跡を残す。
//     消したチケットには書かない。app.ticket_item_name('milestone') は「節目」
// 準備の行は DB に直に入れる（admin）。表の行は beforeAll で触らない（切る段の準備の検査で、表が無い木でもフックを落とさない）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { startSettings, type Settings, type World } from "./settings.harness.js";

const KEYS = ["color_key", "description", "due_on", "id", "name", "position", "ticket_count"];
interface Mile {
  id: string;
  name: string;
  due_on: string;
  description: string | null;
  position: number;
  ticket_count: number | null;
}
interface Change {
  field: string;
  from: string | null;
  to: string | null;
  raw_from: string | null;
  raw_to: string | null;
}
let s: Settings;
let A: World;
let B: World;
beforeAll(async () => {
  s = await startSettings(["ticket-milestones"]);
  A = await s.world("設定 マイルストーン A");
  B = await s.world("設定 マイルストーン B");
});
afterAll(async () => {
  await s.close();
});
const fresh = (): Promise<World> => s.world("設定 マイルストーン 一時");
const listRes = (w: World, who = w.admin) => s.call(who, "GET", "/ticket_milestones");
const list = async (w: World, who = w.admin): Promise<Mile[]> =>
  ((await s.json(await listRes(w, who))).data ?? []) as Mile[];
const ctxOf = (w: World, p = w.admin): TenantContext => ({
  tenantId: w.tenantId,
  userId: p.id,
  role: "member",
  stepUpAt: null,
});
/** 節目を 1 つ（DB に直に） */
const addMile = (
  w: World,
  name: string,
  o: { due?: string; description?: string | null; position?: number; deleted?: boolean } = {},
) =>
  s.one(
    `insert into ticket_milestones (tenant_id, name, due_on, description, position, deleted_at)
     values ($1, $2, $3::date, $4, $5, $6) returning id`,
    [
      w.tenantId,
      name,
      o.due ?? "2026-12-25",
      o.description ?? null,
      o.position ?? 10,
      o.deleted ? new Date().toISOString() : null,
    ],
  );
/** チケットを 1 枚（節目と消した印を選べる） */
const ticket = (w: World, o: { milestone?: string | null; deleted?: boolean } = {}) =>
  s.one(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, created_by, updated_by, milestone_id, deleted_at)
     values ($1, $2, '', (select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null limit 1),
             (select id from ticket_stages where tenant_id = $1 and key = 'todo' and deleted_at is null), '請求書を送る', $3, $3, $3, $4, $5) returning id`,
    [w.tenantId, w.rootScope, w.member.id, o.milestone ?? null, o.deleted ? new Date().toISOString() : null],
  );
/** 管理者として（アプリの接続・行の守りの中で）チケットの節目を書き換える。取引の終わりに引き金が更新の行を書く */
const setMile = (w: World, ticketId: string, milestone: string | null) =>
  withTenant(s.f.pool, ctxOf(w), (c) =>
    c.query("update tickets set milestone_id = $2 where id = $1", [ticketId, milestone]),
  );
const changes = async (ticketId: string) =>
  (
    await s.f.admin.query<{ changes: Change[]; body: string; author_member_id: string | null }>(
      "select changes, body, author_member_id from ticket_messages where ticket_id = $1 and kind = 'change' order by created_at, id",
      [ticketId],
    )
  ).rows;

describe("節目を読む", () => {
  it("K1490-API-001 読む：会社ができた直後は 0 件（200・data は空）。足すと鍵ちょうど 7（color_key は K-1621）・position・id の順・期日は YYYY-MM-DD の字・説明は字か null", async () => {
    const w = await fresh();
    const r0 = await listRes(w);
    expect(r0.status).toBe(200);
    expect(await list(w)).toEqual([]);
    await addMile(w, "保守契約の更新", { due: "2027-01-15", position: 20 });
    await addMile(w, "12 月の締め", { due: "2026-12-25", description: "12 月分の請求をすべて送る", position: 10 });
    const rows = await list(w);
    expect(rows.every((x) => Object.keys(x).sort().join() === KEYS.join())).toBe(true);
    expect(rows.map((x) => [x.name, x.due_on, x.description, x.position])).toEqual([
      ["12 月の締め", "2026-12-25", "12 月分の請求をすべて送る", 10],
      ["保守契約の更新", "2027-01-15", null, 20],
    ]);
  });
  it("K1490-API-002 使っている数：edit を持つ人には消していないチケットの数（節目ごと・消したチケットは数えない・使っていない節目は 0）・持たない人（チケットは書ける）には null", async () => {
    const w = await fresh();
    const m1 = await addMile(w, "12 月の締め", { position: 10 });
    await addMile(w, "新年度の準備", { position: 20 });
    await ticket(w, { milestone: m1 });
    await ticket(w, { milestone: m1 });
    await ticket(w, { milestone: m1, deleted: true });
    await ticket(w);
    expect((await list(w)).map((x) => [x.name, x.ticket_count])).toEqual([
      ["12 月の締め", 2],
      ["新年度の準備", 0],
    ]);
    const asMember = await list(w, w.member);
    expect(asMember.map((x) => x.name)).toEqual(["12 月の締め", "新年度の準備"]);
    expect(asMember.every((x) => x.ticket_count === null)).toBe(true);
  });
  it("K1490-API-003 消した節目・別の会社の節目は出ない・同じ position は id の順", async () => {
    const w = await fresh();
    await addMile(w, "消したマイルストーン", { deleted: true });
    await addMile(B, "B のマイルストーン");
    const x = await addMile(w, "同じ並び 1", { position: 10 });
    const y = await addMile(w, "同じ並び 2", { position: 10 });
    expect((await list(w)).map((r) => r.id)).toEqual([x, y].sort());
    expect((await list(A)).some((r) => r.name === "B のマイルストーン")).toBe(false);
  });
  it("K1490-API-004 ログインなしは 401・何も返さない", async () => {
    const r = await s.call(null, "GET", "/ticket_milestones");
    expect(r.status).toBe(401);
    expect((await s.json(r)).data).toBeUndefined();
  });
});

describe("節目の表と tickets の守り", () => {
  it("K1490-DB-001 表の守り：名前（空白だけ・41 字は 23514・40 字と、前後に空白〔半角・タブ・全角・改行〕を付けた 40 字は入る）・期日が無いは 23502・説明の 501 字は 23514（500 字は入る）・消していない中で同じ名前は 23505・消した名前は使い回せる・行を直に消すのは 22023", async () => {
    const w = await fresh();
    await expect(addMile(w, "　 \t")).rejects.toMatchObject({ code: "23514" });
    await expect(addMile(w, "あ".repeat(41))).rejects.toMatchObject({ code: "23514" });
    await expect(addMile(w, "あ".repeat(40))).resolves.toBeTruthy();
    // 前後の空白（半角・タブ・全角・改行）は数えない：前後に空白を付けた 40 字も入る
    await expect(addMile(w, " \t" + "う".repeat(40) + "　\n")).resolves.toBeTruthy();
    await expect(
      s.f.admin.query("insert into ticket_milestones (tenant_id, name, position) values ($1, '期日なし', 10)", [
        w.tenantId,
      ]),
    ).rejects.toMatchObject({ code: "23502" });
    await expect(addMile(w, "長い説明", { description: "い".repeat(501) })).rejects.toMatchObject({ code: "23514" });
    await expect(addMile(w, "ちょうど", { description: "い".repeat(500) })).resolves.toBeTruthy();
    const m = await addMile(w, "12 月の締め");
    await expect(addMile(w, "12 月の締め")).rejects.toMatchObject({ code: "23505" });
    await s.f.admin.query("update ticket_milestones set deleted_at = now() where id = $1", [m]);
    await expect(addMile(w, "12 月の締め")).resolves.toBeTruthy();
    await expect(s.f.admin.query("delete from ticket_milestones where id = $1", [m])).rejects.toMatchObject({
      code: "22023",
    });
  });
  it("K1490-DB-002 チケットの節目：同じ会社の消していない節目と null は入る・別の会社の節目・消した節目・無い id は 23503・節目を後で消してもチケットの題名だけの更新は通る", async () => {
    const w = await fresh();
    const mine = await addMile(w, "12 月の締め");
    const other = await addMile(B, "B のマイルストーン 付け先");
    const gone = await addMile(w, "消したマイルストーン", { deleted: true });
    await expect(ticket(w, { milestone: other })).rejects.toMatchObject({ code: "23503" });
    await expect(ticket(w, { milestone: gone })).rejects.toMatchObject({ code: "23503" });
    await expect(ticket(w, { milestone: "00000000-0000-4000-8000-000000000000" })).rejects.toMatchObject({
      code: "23503",
    });
    const t = await ticket(w, { milestone: mine });
    await expect(ticket(w, { milestone: null })).resolves.toBeTruthy();
    await expect(
      s.f.admin.query("update tickets set milestone_id = $2 where id = $1", [t, other]),
    ).rejects.toMatchObject({ code: "23503" });
    await s.f.admin.query("update ticket_milestones set deleted_at = now() where id = $1", [mine]);
    await expect(s.f.admin.query("update tickets set title = '題名だけ直す' where id = $1", [t])).resolves.toBeTruthy();
  });
  it("K1490-DB-003 節目を変えた更新の行：A→B・null→A・A→null のたびに 1 行（欄の鍵 milestone・from／to は節目の名前・raw は id・本文「管理者 が節目を変えた」・書いた人は変えた人）・同じ値と題名だけの更新は行なし・項目の名前は「節目」", async () => {
    const w = await fresh();
    const a = await addMile(w, "12 月の締め");
    const b = await addMile(w, "保守契約の更新", { position: 20 });
    const t = await ticket(w);
    await setMile(w, t, a);
    await setMile(w, t, b);
    await setMile(w, t, b);
    await setMile(w, t, null);
    await withTenant(s.f.pool, ctxOf(w), (c) => c.query("update tickets set title = '題名だけ' where id = $1", [t]));
    // 題名だけの更新は題名の行（K-1464 の引き金）を書くことがあるので、節目の欄を持つ行だけを見る
    const rows = (await changes(t)).filter((r) => r.changes.some((c) => c.field === "milestone"));
    expect(rows.map((r) => r.changes)).toEqual([
      [{ field: "milestone", from: null, to: "12 月の締め", raw_from: null, raw_to: a }],
      [{ field: "milestone", from: "12 月の締め", to: "保守契約の更新", raw_from: a, raw_to: b }],
      [{ field: "milestone", from: "保守契約の更新", to: null, raw_from: b, raw_to: null }],
    ]);
    expect(rows.every((r) => r.body === "管理者 がマイルストーンを変えた" && r.author_member_id === w.admin.id)).toBe(
      true,
    );
    const name = (await s.f.admin.query<{ n: string }>("select app.ticket_item_name('milestone') as n")).rows[0]!.n;
    expect(name).toBe("マイルストーン");
  });
  it("K1490-DB-004 消したチケット・消した節目：誰がを入れた取引で、生きたチケットの節目を変えると 1 行残る（対照）が、消したチケットの節目を変えても更新の行は書かない・消した節目から移したときの from は消した節目の名前", async () => {
    const w = await fresh();
    const a = await addMile(w, "12 月の締め");
    const b = await addMile(w, "保守契約の更新", { position: 20 });
    const live = await ticket(w, { milestone: a });
    const dead = await ticket(w, { milestone: a, deleted: true });
    /** admin の接続（行の守りの外・消したチケットも書ける）で、誰が（管理者）を入れて 1 取引で節目を変え、commit する */
    const asAdmin = async (ticketId: string, milestone: string) => {
      const c = await s.f.admin.connect();
      try {
        await c.query("begin");
        await c.query("select set_config('app.tenant_id', $1, true)", [w.tenantId]);
        await c.query("select app.ticket_change_as('member', $1::uuid)", [w.admin.id]);
        await c.query("update tickets set milestone_id = $2 where id = $1", [ticketId, milestone]);
        await c.query("commit");
      } catch (e) {
        await c.query("rollback");
        throw e;
      } finally {
        c.release();
      }
    };
    await asAdmin(live, b);
    await asAdmin(dead, b);
    expect((await changes(live)).length).toBe(1);
    expect(await changes(dead)).toEqual([]);
    const t = await ticket(w, { milestone: a });
    await s.f.admin.query("update ticket_milestones set deleted_at = now() where id = $1", [a]);
    await setMile(w, t, b);
    expect((await changes(t)).map((r) => r.changes[0])).toEqual([
      { field: "milestone", from: "12 月の締め", to: "保守契約の更新", raw_from: a, raw_to: b },
    ]);
  });
  it("K1490-DB-005 行の守り：メンバーは自分の会社の節目だけ読める（別の会社の節目は 0 行）・edit を持たないメンバーはアプリの接続で直に足せない・直せない", async () => {
    const w = await fresh();
    await addMile(w, "12 月の締め");
    await addMile(B, "B のマイルストーン 守り");
    const read = await withTenant(
      s.f.pool,
      ctxOf(w, w.member),
      async (c) => (await c.query<{ tenant_id: string }>("select tenant_id from ticket_milestones")).rows,
    );
    expect(read.length).toBe(1);
    expect(read.every((r) => r.tenant_id === w.tenantId)).toBe(true);
    await expect(
      withTenant(s.f.pool, ctxOf(w, w.member), (c) =>
        c.query(
          "insert into ticket_milestones (tenant_id, name, due_on, position) values ($1, '勝手', '2026-12-31', 50)",
          [w.tenantId],
        ),
      ),
    ).rejects.toBeTruthy();
    const changed = await withTenant(
      s.f.pool,
      ctxOf(w, w.member),
      async (c) => (await c.query("update ticket_milestones set name = '勝手に'")).rowCount,
    );
    expect(changed).toBe(0);
  });
  it("K1490-DB-006 失敗（手順 2）：取引の終わりに更新の行を書く所で DB が落ちる → commit ごと失敗・チケットの節目は前のまま・証跡も増えない", async () => {
    const w = await fresh();
    const a = await addMile(w, "12 月の締め");
    const t = await ticket(w);
    const a0 = await s.n("select count(*) n from audit_events where tenant_id = $1", [w.tenantId]);
    const fix = await s.breakWrites("ticket_messages");
    try {
      await expect(setMile(w, t, a)).rejects.toBeTruthy();
    } finally {
      await fix();
    }
    expect(await s.n("select count(*) n from tickets where id = $1 and milestone_id is null", [t])).toBe(1);
    expect(await s.n("select count(*) n from audit_events where tenant_id = $1", [w.tenantId])).toBe(a0);
  });
  it("K1490-DB-007 更新の行の関門（K-1467）：tickets.milestone_id は引き金 tickets_change_milestone が見る列（pg_trigger の列に入る）", async () => {
    const r = await s.f.admin.query<{ c: string }>(
      `select a.attname as c
         from pg_trigger g
         join pg_class t on t.oid = g.tgrelid and t.relname = 'tickets'
         join pg_attribute a on a.attrelid = g.tgrelid and a.attnum = any(g.tgattr::int2[])
        where g.tgname = 'tickets_change_milestone'`,
    );
    expect(r.rows.map((x) => x.c)).toEqual(["milestone_id"]);
  });
});
