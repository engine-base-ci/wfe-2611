// K-1462「更新の行を書く 1 つの口（app.ticket_change_log）・誰が（人・AI・自動の処理）・同じ取引の控え・やり取りと版の頁」の単体の試験（本物の DB）。
//   行 ID（K1462-DB-…）は 11_tickets/K-1462.md の行の表に 1 対 1。土台は ./change-log.harness.ts。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（migration packages/db/migrations/20261202110000_ticket_change_log.sql）:
//   ticket_messages.actor_kind text not null（member・ai・system。前からの行は author が null の change を ai、ほかを member）
//   app.ticket_change_as(p_kind text, p_member uuid) returns text … 取引の中だけ誰が（kaname.actor）を入れ、前の値を返す。null で消す。ほかの字は 22023
//   app.ticket_change_actor() returns jsonb { kind, member } … kaname.actor（member:<id>・ai:<id>・ai・system）＞ app.user_id()（member）＞ system
//   app.ticket_change_log(p_ticket uuid, p_changes jsonb, p_body text default null, p_action text default 'ticket.change', p_auto boolean default false) returns uuid
//     文脈（app.tenant_id か kaname.actor）が無い・チケットが無い・別の会社・changes が空か並びでない → null（何も書かない）
//     ただし kaname.actor が member:<id> で、その人か同じログインの人（app.account_members）がチケットの会社に居れば、その会社の人で書く（PC を外す口が別の会社の文脈で呼ぶ道）
//     要素に field が無い・空・字でない → 22023（何も書かない）
//     更新の行（kind change・changes はそのまま・actor_kind・作った時刻は clock_timestamp()）と証跡（action・target tickets・C2・payload { number, fields, by }）を同じ取引で
//     p_auto true：同じ取引で別の書き手が残した欄を外す（全部外れたら null）。同じ取引にそのチケットを的にした証跡が在れば証跡は書かない
//   app.ticket_change_logged(p_ticket uuid, p_field text) returns boolean … 同じ取引でその欄の更新の行（kind change・post の changes）が在るか
//   やり取り（app.ticket_timeline_item）：人の更新の行の actor は今のまま。ai は { member_id, display_name, call_name, by: 'ai' }（持ち主が無ければ null）・system は { by: 'system' }
//   版の頁（app.ticket_item_changes）：書き込み（post）の changes も項目の変更に数える（消した書き込みも）。点に by_kind。by_ai は ai のときだけ true
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { makeFixture, type Fixture } from "../fixture.js";
import {
  AUTO_NAME,
  asPerson,
  changeRows,
  failInsert,
  inCtx,
  mkTicket,
  stageName,
  ticketAudits,
  world,
  type World,
} from "./change-log.harness.js";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
}, 60_000);
afterAll(async () => {
  await f?.close();
});

type Json = Record<string, unknown>;
const STAGE = (from: string, to: string) => [{ field: "stage", from, to }];
const log = async (
  c: PoolClient,
  ticket: string,
  changes: unknown,
  o: { body?: string | null; action?: string; auto?: boolean } = {},
): Promise<string | null> =>
  (
    await c.query<{ v: string | null }>("select app.ticket_change_log($1::uuid, $2::jsonb, $3, $4, $5) as v", [
      ticket,
      changes === undefined ? null : JSON.stringify(changes),
      o.body ?? null,
      o.action ?? "ticket.change",
      o.auto ?? false,
    ])
  ).rows[0]!.v;
const logged = async (c: PoolClient, ticket: string, field: string): Promise<boolean> =>
  (await c.query<{ v: boolean }>("select app.ticket_change_logged($1, $2) as v", [ticket, field])).rows[0]!.v;
const timelineItem = (w: World, id: string): Promise<Json> =>
  asPerson(
    f,
    w.boss,
    async (c) => (await c.query<{ v: Json }>("select app.ticket_timeline_item($1, null) as v", [id])).rows[0]!.v,
  );
const itemChanges = (w: World, ticket: string, from: number | null = null, to: number | null = null): Promise<Json> =>
  asPerson(
    f,
    w.boss,
    async (c) =>
      (await c.query<{ v: Json }>("select app.ticket_item_changes($1, $2, $3) as v", [ticket, from, to])).rows[0]!.v,
  );

describe("K-1462 更新の行を書く 1 つの口", () => {
  it("K1462-DB-001 正常 × 人の操作（会社の文脈と本人）× 状態を変えた並び：返りは行の id。更新の行 1 つ（kind change・author と created_by が本人・actor_kind member・changes はそのまま・本文「高本 が状態を変えた」）と証跡 1 つ（actor 本人・role member・action ticket.change・target tickets と id・choke C2・payload は number・fields・by の 3 つだけ）", async () => {
    const w = await world(f, "K1462-001");
    const t = await mkTicket(f, w);
    const id = await asPerson(f, w.boss, (c) => log(c, t.id, STAGE("作業中", "保留")));
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const rows = await changeRows(f, t.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id,
      author_member_id: w.boss.id,
      created_by: w.boss.id,
      actor_kind: "member",
      body: "高本 が状態を変えた",
      changes: STAGE("作業中", "保留"),
    });
    const a = await ticketAudits(f, t.id);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ actor_member_id: w.boss.id, actor_role: "member", action: "ticket.change" });
    expect(a[0]!.payload).toEqual({ number: t.number, fields: ["stage"], by: "member" });
    const cp = (
      await f.admin.query<{ c: string }>(
        "select choke_point_id as c from audit_events where target_type = 'tickets' and target_id = $1 and action = 'ticket.change'",
        [t.id],
      )
    ).rows[0]!.c;
    expect(cp).toBe("C2");
  });

  it("K1462-DB-002 正常 × AI（kaname.actor＝ai と持ち主・本人の文脈なし）：author は null・created_by は持ち主・actor_kind ai・本文「高本のAI が状態を変えた」。証跡は actor 持ち主・role bridge・payload.by ai", async () => {
    const w = await world(f, "K1462-002");
    const t = await mkTicket(f, w);
    await inCtx(f, { actor: { kind: "ai", member: w.boss.id } }, (c) => log(c, t.id, STAGE("実行中", "作業中")));
    const r = (await changeRows(f, t.id))[0]!;
    expect(r).toMatchObject({
      author_member_id: null,
      created_by: w.boss.id,
      actor_kind: "ai",
      body: "高本のAI が状態を変えた",
    });
    const a = (await ticketAudits(f, t.id))[0]!;
    expect(a).toMatchObject({ actor_member_id: w.boss.id, actor_role: "bridge" });
    expect(a.payload["by"]).toBe("ai");
  });

  it("K1462-DB-003 正常 × AI の持ち主が分からない（kaname.actor＝ai だけ）：created_by は null・本文「AI が状態を変えた」・証跡の actor は null・role bridge", async () => {
    const w = await world(f, "K1462-003");
    const t = await mkTicket(f, w);
    await inCtx(f, { actor: { kind: "ai" } }, (c) => log(c, t.id, STAGE("実行中", "作業中")));
    expect((await changeRows(f, t.id))[0]).toMatchObject({
      author_member_id: null,
      created_by: null,
      actor_kind: "ai",
      body: "AI が状態を変えた",
    });
    expect((await ticketAudits(f, t.id))[0]).toMatchObject({ actor_member_id: null, actor_role: "bridge" });
  });

  it("K1462-DB-004 正常 × 自動の処理（本人の文脈の中で ticket_change_as('system')）：本人の名前にしない。author・created_by は null・actor_kind system・本文「自動の処理 が状態を変えた」・証跡は actor null・role system・by system", async () => {
    const w = await world(f, "K1462-004");
    const t = await mkTicket(f, w);
    await inCtx(f, { tenantId: w.tenantId, userId: w.boss.id, actor: { kind: "system" } }, (c) =>
      log(c, t.id, STAGE("実行中", "承認待ち")),
    );
    expect((await changeRows(f, t.id))[0]).toMatchObject({
      author_member_id: null,
      created_by: null,
      actor_kind: "system",
      body: `${AUTO_NAME} が状態を変えた`,
    });
    const a = (await ticketAudits(f, t.id))[0]!;
    expect(a).toMatchObject({ actor_member_id: null, actor_role: "system" });
    expect(a.payload["by"]).toBe("system");
  });

  it("K1462-DB-005 守り × 文脈が無い（会社の文脈も kaname.actor も無い＝移行・管理の手当て・試験の準備）：null・更新の行も証跡も 0", async () => {
    const w = await world(f, "K1462-005");
    const t = await mkTicket(f, w);
    expect(await inCtx(f, {}, (c) => log(c, t.id, STAGE("作業中", "完了")))).toBeNull();
    expect(await changeRows(f, t.id)).toHaveLength(0);
    expect(await ticketAudits(f, t.id, null)).toHaveLength(0);
  });

  it("K1462-DB-006 守り × 別の会社の文脈・無いチケット：本人だけ・つながらない人・無いチケットは null で何も書かない。kaname.actor がチケットの会社の人ならその人で、同じログインの別の会社の人ならチケットの会社の人に寄せて書く（PC を外す口が別の会社の文脈で呼ぶ道）。消したチケット（deleted_at あり）には書く（削除の行を残すため）", async () => {
    const w = await world(f, "K1462-006");
    const o = await world(f, "K1462-006-別");
    const t = await mkTicket(f, w);
    expect(await asPerson(f, o.boss, (c) => log(c, t.id, STAGE("作業中", "完了")))).toBeNull();
    // つながらない人（別の会社の人を kaname.actor に入れても、同じログインの人がチケットの会社に居ない）
    expect(
      await inCtx(f, { tenantId: o.tenantId, userId: o.boss.id, actor: { kind: "member", member: o.boss.id } }, (c) =>
        log(c, t.id, STAGE("作業中", "完了")),
      ),
    ).toBeNull();
    expect(
      await asPerson(f, w.boss, (c) => log(c, "00000000-0000-4000-8000-000000000000", STAGE("a", "b"))),
    ).toBeNull();
    expect(await changeRows(f, t.id)).toHaveLength(0);
    expect(await ticketAudits(f, t.id, null)).toHaveLength(0);
    // kaname.actor がチケットの会社の人（別の会社の文脈の中で、PC を外す包みが PC の持ち主を入れた形）：その人で書く
    expect(
      await inCtx(f, { tenantId: o.tenantId, userId: o.boss.id, actor: { kind: "member", member: w.boss.id } }, (c) =>
        log(c, t.id, STAGE("作業中", "完了")),
      ),
    ).not.toBeNull();
    // 同じログインの別の会社の人（1 つの取引で別の会社の PC を何台も外し、kaname.actor が最後の PC の持ち主になった形）：チケットの会社の佐藤に寄せる
    await f.admin.query("update members set auth_user_id = $2 where id = $1", [w.sato.id, `k1462-${randomUUID()}`]);
    const there = await f.alsoIn(w.sato, o.tenantId, o.root);
    expect(
      await inCtx(f, { tenantId: o.tenantId, userId: there.id, actor: { kind: "member", member: there.id } }, (c) =>
        log(c, t.id, STAGE("完了", "作業中")),
      ),
    ).not.toBeNull();
    const rows = await changeRows(f, t.id);
    expect(rows.map((r) => [r.author_member_id, r.created_by, r.actor_kind])).toEqual([
      [w.boss.id, w.boss.id, "member"],
      [w.sato.id, w.sato.id, "member"],
    ]);
    expect((await ticketAudits(f, t.id)).map((a) => a.actor_member_id)).toEqual([w.boss.id, w.sato.id]);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [t.id]);
    expect(
      await asPerson(f, w.boss, (c) => log(c, t.id, [{ field: "deleted", from: false, to: true }])),
    ).not.toBeNull();
    expect(await changeRows(f, t.id)).toHaveLength(3);
  });

  it("K1462-DB-007 入力 × changes が空の並び・物・JSON の null・文字・SQL の NULL：どれも null で何も書かない", async () => {
    const w = await world(f, "K1462-007");
    const t = await mkTicket(f, w);
    for (const bad of [[], { field: "stage" }, null, "stage", undefined]) {
      expect(await asPerson(f, w.boss, (c) => log(c, t.id, bad)), JSON.stringify(bad)).toBeNull();
    }
    expect(await changeRows(f, t.id)).toHaveLength(0);
    expect(await ticketAudits(f, t.id, null)).toHaveLength(0);
  });

  it("K1462-DB-008 入力 × 要素に field が無い・空の字・字でない（数）・並びに数：22023 で断り、取引ごと戻る（更新の行も証跡も 0）", async () => {
    const w = await world(f, "K1462-008");
    const t = await mkTicket(f, w);
    for (const bad of [
      [{ from: "a", to: "b" }],
      [{ field: "", from: "a", to: "b" }],
      [{ field: 1, from: "a", to: "b" }],
      [{ field: "stage", from: "a", to: "b" }, 1],
    ]) {
      await expect(
        asPerson(f, w.boss, (c) => log(c, t.id, bad)),
        JSON.stringify(bad),
      ).rejects.toMatchObject({ code: "22023" });
    }
    expect(await changeRows(f, t.id)).toHaveLength(0);
  });

  it("K1462-DB-009 失敗 × 証跡を書く所で DB が落ちる：例外が外に出て、同じ取引の更新の行も残らない（途中まで残さない）", async () => {
    const w = await world(f, "K1462-009");
    const t = await mkTicket(f, w);
    await failInsert(f, "audit_events", w.tenantId, async () => {
      await expect(asPerson(f, w.boss, (c) => log(c, t.id, STAGE("作業中", "完了")))).rejects.toThrow();
    });
    expect(await changeRows(f, t.id)).toHaveLength(0);
  });

  it("K1462-DB-010 操作の揺れ × 自動（p_auto）と別の書き手：同じ取引で app.ticket_progress_set が状態の更新の行を書いた後の p_auto の状態は null（2 行にしない）。状態と担当の並びなら、担当だけの行になる", async () => {
    const w = await world(f, "K1462-010");
    const t = await mkTicket(f, w);
    const out = await asPerson(f, w.boss, async (c) => {
      await c.query("select app.ticket_progress_set($1, $2::jsonb, true)", [
        t.id,
        JSON.stringify({ stage_key: "todo" }),
      ]);
      const a = await logged(c, t.id, "stage");
      const only = await log(c, t.id, STAGE("作業中", "未着手"), { auto: true });
      const mixed = await log(
        c,
        t.id,
        [...STAGE("作業中", "未着手"), { field: "assignee", from: "高本", to: "佐藤" }],
        { auto: true },
      );
      return { a, only, mixed };
    });
    expect(out.a).toBe(true);
    expect(out.only).toBeNull();
    expect(out.mixed).not.toBeNull();
    const rows = await changeRows(f, t.id);
    expect(rows).toHaveLength(2);
    expect(rows[1]!.changes.map((c) => c.field)).toEqual(["assignee"]);
  });

  it("K1462-DB-011 操作の揺れ × 書き込みと一緒に段を変えた（app.ticket_message_post の stage_key・changes は post の行）：同じ取引の控えに数え、p_auto の状態は null", async () => {
    const w = await world(f, "K1462-011");
    const t = await mkTicket(f, w);
    const r = await asPerson(f, w.boss, async (c) => {
      await c.query("select app.ticket_message_post($1, $2::jsonb)", [
        t.id,
        JSON.stringify({ body: "保留します", stage_key: "todo" }),
      ]);
      return { a: await logged(c, t.id, "stage"), v: await log(c, t.id, STAGE("作業中", "未着手"), { auto: true }) };
    });
    expect(r).toEqual({ a: true, v: null });
    expect(await changeRows(f, t.id)).toHaveLength(0);
  });

  it("K1462-DB-012 操作の揺れ × 同じ取引にそのチケットを的にした証跡が在る：p_auto の更新の行は書くが証跡は足さない。無ければ足す", async () => {
    const w = await world(f, "K1462-012");
    const t1 = await mkTicket(f, w);
    const t2 = await mkTicket(f, w);
    await asPerson(f, w.boss, async (c) => {
      await c.query(
        "insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, choke_point_id, payload) values ($1, $2, 'member', 'ticket.complete', 'tickets', $3, 'C2', '{}')",
        [w.tenantId, w.boss.id, t1.id],
      );
      await log(c, t1.id, STAGE("作業中", "完了"), { auto: true });
      await log(c, t2.id, STAGE("作業中", "完了"), { auto: true });
    });
    expect(await changeRows(f, t1.id)).toHaveLength(1);
    expect(await ticketAudits(f, t1.id)).toHaveLength(0);
    expect(await ticketAudits(f, t2.id)).toHaveLength(1);
  });

  it("K1462-DB-013 時間の流れ × 控えは取引の中だけ：前の取引で残した欄は次の取引で false。savepoint を戻した中の行も false", async () => {
    const w = await world(f, "K1462-013");
    const t = await mkTicket(f, w);
    await asPerson(f, w.boss, (c) => log(c, t.id, STAGE("作業中", "完了")));
    const r = await asPerson(f, w.boss, async (c) => {
      const fresh = await logged(c, t.id, "stage");
      await c.query("savepoint s");
      await log(c, t.id, [{ field: "assignee", from: "高本", to: "佐藤" }]);
      const inside = await logged(c, t.id, "assignee");
      await c.query("rollback to savepoint s");
      return { fresh, inside, after: await logged(c, t.id, "assignee") };
    });
    expect(r).toEqual({ fresh: false, inside: true, after: false });
  });

  it("K1462-DB-014 入力 × ticket_change_as：前の値を返す（初めは空）・null で消す・member と人で本人より先にその人・member／ai／system 以外と member で人が無いのは 22023", async () => {
    const w = await world(f, "K1462-014");
    const r = await inCtx(f, { tenantId: w.tenantId, userId: w.boss.id }, async (c) => {
      const as = async (k: string | null, m: string | null = null) =>
        (await c.query<{ v: string | null }>("select app.ticket_change_as($1, $2::uuid) as v", [k, m])).rows[0]!.v;
      const actor = async () => (await c.query<{ v: Json }>("select app.ticket_change_actor() as v")).rows[0]!.v;
      const p0 = await as("system");
      const a1 = await actor();
      const p1 = await as("ai", w.sato.id);
      const a2 = await actor();
      await as(null);
      const a3 = await actor();
      const p3 = await as("member", w.sato.id);
      const a4 = await actor();
      return { p0, a1, p1, a2, a3, p3, a4 };
    });
    expect(r.p0 ?? "").toBe("");
    expect(r.a1).toEqual({ kind: "system", member: null });
    expect(r.p1).toBe("system");
    expect(r.a2).toEqual({ kind: "ai", member: w.sato.id });
    expect(r.a3).toEqual({ kind: "member", member: w.boss.id });
    // member と人を入れると、文脈の本人（高本）より先にその人（佐藤）になる
    expect(r.p3 ?? "").toBe("");
    expect(r.a4).toEqual({ kind: "member", member: w.sato.id });
    await expect(inCtx(f, {}, (c) => c.query("select app.ticket_change_as('member', null)"))).rejects.toMatchObject({
      code: "22023",
    });
    await expect(inCtx(f, {}, (c) => c.query("select app.ticket_change_as('admin', null)"))).rejects.toMatchObject({
      code: "22023",
    });
  });

  it("K1462-DB-015 入力 × 誰がの決め方：kaname.actor が本人より先。読めない字（set_config で直に入れた 'x:y'）は無いものとして本人（member）。本人も無ければ system", async () => {
    const w = await world(f, "K1462-015");
    const r = await inCtx(f, { tenantId: w.tenantId, userId: w.boss.id }, async (c) => {
      await c.query("select set_config('kaname.actor', 'x:y', true)");
      return (await c.query<{ v: Json }>("select app.ticket_change_actor() as v")).rows[0]!.v;
    });
    expect(r).toEqual({ kind: "member", member: w.boss.id });
    const s = await inCtx(
      f,
      { tenantId: w.tenantId },
      async (c) => (await c.query<{ v: Json }>("select app.ticket_change_actor() as v")).rows[0]!.v,
    );
    expect(s).toEqual({ kind: "system", member: null });
  });

  it("K1462-DB-016 対象の状態 × actor_kind の列：null でない・member／ai／system 以外は 23514。前からの行の埋め方（author が null の change は ai・ほかは member）が DB の全部で崩れていない（author が null の change に member・author の在る行に member 以外が 0）", async () => {
    const w = await world(f, "K1462-016");
    const t = await mkTicket(f, w);
    const col = (
      await f.admin.query<{ n: string; d: string | null }>(
        "select is_nullable as n, column_default as d from information_schema.columns where table_name = 'ticket_messages' and column_name = 'actor_kind'",
      )
    ).rows[0]!;
    expect(col.n).toBe("NO");
    // 前からの書き手（AI の knowledge_ticket_line・確認項目の AI の行・仕組みの行 ticket_system_line）は actor_kind を書かない：入れる時に埋める（author が null でも change でなければ member）
    const filled = (
      await f.admin.query<{ k: string }>(
        `insert into ticket_messages (tenant_id, ticket_id, kind, body, changes, guest_visible)
         values ($1, $2, 'change', 'AI の行', '[{"field":"guard_list"}]', false), ($1, $2, 'system', '仕組みの行', null, false)
         returning actor_kind as k`,
        [w.tenantId, t.id],
      )
    ).rows.map((r) => r.k);
    expect(filled).toEqual(["ai", "member"]);
    await expect(
      f.admin.query(
        "insert into ticket_messages (tenant_id, ticket_id, kind, body, actor_kind, guest_visible) values ($1, $2, 'change', 'x', 'robot', false)",
        [w.tenantId, t.id],
      ),
    ).rejects.toMatchObject({ code: "23514" });
    const bad = await f.admin.query<{ n: string }>(
      `select count(*) as n from ticket_messages
        where (kind = 'change' and author_member_id is null and actor_kind = 'member')
           or (author_member_id is not null and actor_kind <> 'member')`,
    );
    expect(Number(bad.rows[0]!.n)).toBe(0);
  });

  it("K1462-DB-017 正常 × やり取りの 1 行（ticket_timeline_item）：人の更新の行の actor は今の 3 つの鍵のまま（by を足さない）", async () => {
    const w = await world(f, "K1462-017");
    const t = await mkTicket(f, w);
    const id = (await asPerson(f, w.boss, (c) => log(c, t.id, STAGE("作業中", "完了"))))!;
    const it_ = await timelineItem(w, id);
    expect(it_["kind"]).toBe("change");
    expect(Object.keys(it_["actor"] as Json).sort()).toEqual(["call_name", "display_name", "member_id"]);
    expect((it_["actor"] as Json)["member_id"]).toBe(w.boss.id);
  });

  it("K1462-DB-018 正常 × やり取りの 1 行：AI の行は actor に持ち主と by ai（持ち主の無い AI の行は null）・自動の処理の行は { by: system } だけ", async () => {
    const w = await world(f, "K1462-018");
    const t = await mkTicket(f, w);
    const ai = (await inCtx(f, { actor: { kind: "ai", member: w.boss.id } }, (c) =>
      log(c, t.id, STAGE("実行中", "作業中")),
    ))!;
    const anon = (await inCtx(f, { actor: { kind: "ai" } }, (c) => log(c, t.id, STAGE("作業中", "実行中"))))!;
    const sys = (await inCtx(f, { actor: { kind: "system" } }, (c) => log(c, t.id, STAGE("実行中", "承認待ち"))))!;
    expect((await timelineItem(w, ai))["actor"]).toMatchObject({
      member_id: w.boss.id,
      display_name: "高本",
      by: "ai",
    });
    expect((await timelineItem(w, anon))["actor"]).toBeNull();
    expect((await timelineItem(w, sys))["actor"]).toEqual({ by: "system" });
  });

  it("K1462-DB-019 正常 × 版の頁（ticket_item_changes）：書き込みと一緒に段を変えた（post の changes）が項目の変更の点になり、差分に状態の前と後・点の要約「状態を変えた」。その書き込みを消しても点は残る", async () => {
    const w = await world(f, "K1462-019");
    const t = await mkTicket(f, w);
    const from = await stageName(f, w.tenantId, "doing");
    const to = await stageName(f, w.tenantId, "todo");
    const item = await asPerson(
      f,
      w.boss,
      async (c) =>
        (
          await c.query<{ v: Json }>("select app.ticket_message_post($1, $2::jsonb) as v", [
            t.id,
            JSON.stringify({ body: "戻します", stage_key: "todo" }),
          ])
        ).rows[0]!.v,
    );
    const v = await itemChanges(w, t.id);
    const pts = v["points"] as Json[];
    expect(pts.map((p) => p["n"])).toEqual([2, 1]);
    expect(pts[0]).toMatchObject({ summary: "状態を変えた", by_kind: "member", by_ai: false });
    expect(v["diff"]).toEqual([expect.objectContaining({ field: "stage", name: "状態", from, to })]);
    const mid = ((item["item"] as Json)["id"] as string) ?? "";
    await f.admin.query("update ticket_messages set deleted_at = now(), deleted_by = $2 where id = $1", [
      mid,
      w.boss.id,
    ]);
    expect(((await itemChanges(w, t.id))["points"] as Json[]).map((p) => p["n"])).toEqual([2, 1]);
  });

  it("K1462-DB-020 正常 × 版の頁：点の by_kind（member・ai・system）。by_ai は ai のときだけ true・AI の点の by は持ち主（answer=ca6e30bdb31e）・自動の処理の by は null。作成の点 1 は作った人が無ければ ai（今までの by_ai true のまま）。作成・削除・リンク・ゲストへの共有・AI に任せる印・仕様を書かない訳の欄だけの行は点にしない", async () => {
    const w = await world(f, "K1462-020");
    const t = await mkTicket(f, w);
    await asPerson(f, w.boss, (c) => log(c, t.id, [{ field: "assignee", from: "高本", to: "佐藤" }]));
    await inCtx(f, { actor: { kind: "ai", member: w.boss.id } }, (c) => log(c, t.id, STAGE("作業中", "実行中")));
    await inCtx(f, { actor: { kind: "system" } }, (c) => log(c, t.id, STAGE("実行中", "承認待ち")));
    for (const field of ["created", "deleted", "link", "guest_share", "delegated_to_clone", "no_spec_reason"]) {
      await asPerson(f, w.boss, (c) => log(c, t.id, [{ field, from: null, to: "x" }]));
    }
    const pts = (await itemChanges(w, t.id))["points"] as Json[];
    expect(pts.map((p) => [p["n"], p["by_kind"], p["by_ai"]])).toEqual([
      [4, "system", false],
      [3, "ai", true],
      [2, "member", false],
      // 作成の点 1：作った人（tickets.created_by）が無い（素の insert・前の版の AI の作成）は今までどおり AI（by_ai true）
      [1, "ai", true],
    ]);
    expect(pts[0]!["by"]).toBeNull();
    // AI の行は created_by に持ち主が入り、点の by はその持ち主（画面は「高本のAI」と出す・answer=ca6e30bdb31e・D-150.64）
    expect((pts[1]!["by"] as Json)["id"]).toBe(w.boss.id);
    expect((pts[2]!["by"] as Json)["id"]).toBe(w.boss.id);
  });

  it("K1462-DB-021 正常 × 項目の名前（ticket_item_name）：scope グループ・title 題名・kind 種別・created 作成・deleted 削除・link リンク・guest_share ゲストへの共有・delegated_to_clone AI に任せる印・no_spec_reason 仕様を書かない訳。どれも戻せない（ticket_item_restorable が訳を返す）", async () => {
    const want: Record<string, string> = {
      scope: "グループ",
      title: "題名",
      kind: "種別",
      created: "作成",
      deleted: "削除",
      link: "リンク",
      guest_share: "ゲストへの共有",
      delegated_to_clone: "AI に任せる印",
      no_spec_reason: "仕様を書かない訳",
    };
    for (const [k, name] of Object.entries(want)) {
      const r = (
        await f.admin.query<{ n: string; why: string | null }>(
          "select app.ticket_item_name($1) as n, app.ticket_item_restorable($1) as why",
          [k],
        )
      ).rows[0]!;
      expect(r.n, k).toBe(name);
      expect(r.why, k).not.toBeNull();
    }
  });

  it("K1462-DB-022 守り × 口の接続（kaname_app）からは直に呼べない：ticket_change_log・ticket_change_as・ticket_change_actor・ticket_change_logged・ticket_change_audited の 5 つは実行できない（関門 C2 の中の物）", async () => {
    for (const sig of [
      "app.ticket_change_log(uuid, jsonb, text, text, boolean)",
      "app.ticket_change_as(text, uuid)",
      "app.ticket_change_actor()",
      "app.ticket_change_logged(uuid, text)",
      "app.ticket_change_audited(uuid)",
    ]) {
      const r = await f.admin.query<{ ok: boolean }>(
        "select has_function_privilege('kaname_app', $1, 'execute') as ok",
        [sig],
      );
      expect(r.rows[0]!.ok, sig).toBe(false);
    }
  });

  it("K1462-DB-023 時間の流れ × 同じ取引で 2 行：作った時刻は書いた順に増える（並びは書いた順・id の乱数で入れ替わらない）", async () => {
    const w = await world(f, "K1462-023");
    const t = await mkTicket(f, w);
    const [a, b] = await asPerson(f, w.boss, async (c) => [
      await log(c, t.id, STAGE("作業中", "実行中")),
      await log(c, t.id, [{ field: "assignee", from: "高本", to: "佐藤" }]),
    ]);
    const rows = await changeRows(f, t.id);
    expect(rows.map((r) => r.id)).toEqual([a, b]);
    // 時刻はマイクロ秒で DB の側で比べる（JS の Date はミリ秒までで、1 ms の中の 2 行が同じ値に見えて揺れる）
    const us = (
      await f.admin.query<{ us: string }>(
        "select (extract(epoch from created_at) * 1000000)::bigint::text as us from ticket_messages where id = any($1::uuid[]) order by created_at, id",
        [[a, b]],
      )
    ).rows.map((x) => BigInt(x.us));
    expect(us[1]! > us[0]!, "後に書いた行の時刻が後").toBe(true);
  });

  it("K1462-DB-024 守り × 本文の指定と証跡の中身：p_body を渡せばその字を本文に。証跡の payload に本文・値（from・to）の字を入れない（欄の名前だけ）", async () => {
    const w = await world(f, "K1462-024");
    const t = await mkTicket(f, w);
    await asPerson(f, w.boss, (c) =>
      log(c, t.id, [{ field: "no_spec_reason", from: null, to: "秘密の訳QWE" }], { body: "高本 が訳を書いた" }),
    );
    expect((await changeRows(f, t.id))[0]!.body).toBe("高本 が訳を書いた");
    expect(JSON.stringify((await ticketAudits(f, t.id))[0]!.payload)).not.toContain("秘密の訳QWE");
  });
  it("K1462-DB-025 操作の揺れ × 自動（p_auto）で書いた欄は控えに足さない：同じ取引で自動の状態の行の後も ticket_change_logged(stage) は false で、後から手で書く状態の行は外されずに書ける（行 2 つ）", async () => {
    const w = await world(f, "K1462-025");
    const t = await mkTicket(f, w);
    const r = await asPerson(f, w.boss, async (c) => {
      const auto = await log(c, t.id, STAGE("作業中", "実行中"), { auto: true });
      const after = await logged(c, t.id, "stage");
      const hand = await log(c, t.id, STAGE("実行中", "完了"));
      return { auto, after, hand };
    });
    expect(r.auto).not.toBeNull();
    expect(r.after).toBe(false);
    expect(r.hand).not.toBeNull();
    expect(await changeRows(f, t.id)).toHaveLength(2);
  });
});
