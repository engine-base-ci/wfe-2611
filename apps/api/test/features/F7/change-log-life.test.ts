// K-1465「作成・複製・削除・復元と、削除で子の親が変わることを、どの道でも更新の行と証跡に残す（引き金 tickets_change_created・tickets_change_life）」の単体の試験（本物の DB）。
//   行 ID（K1465-DB-…）は 11_tickets/K-1465.md の行の表に 1 対 1。土台は ../F4/change-log.harness.ts。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（migration packages/db/migrations/20261202110300_ticket_change_life.sql）:
//   tickets_change_created：after insert on tickets・deferrable initially deferred → [{ field: 'created', from: null, to: 番号 }]
//     取引の終わりに、そのチケットを的にした証跡 ticket.duplicate（複製の口が書く）が在り、かつ生きている派生元のリンク（kind derived_from）があれば note「〈元の番号〉 を複製して作った」
//     （派生元のリンクだけでは付けない・複製の子は証跡の的でないので付けない）
//   tickets_change_life：after update of deleted_at, parent_ticket_id・deferrable initially deferred → 並びの順は deleted → parent
//     deleted { from: false, to: true }（消した）／{ from: true, to: false }（戻した）・parent { from: 前の親の番号, to: 後の親の番号, raw_from, raw_to: id }
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { joinOnCreate, makeFixture, type Fixture } from "../fixture.js";
import {
  changeRows,
  entryOf,
  failInsert,
  fieldRows,
  asPerson,
  mkTicket,
  ticketAudits,
  world,
  type World,
} from "../F4/change-log.harness.js";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
  joinOnCreate(f);
}, 60_000);
afterAll(async () => {
  await f?.close();
});

type Json = Record<string, unknown>;
const create = (w: World, title = "作るチケット"): Promise<Json> =>
  asPerson(
    f,
    w.boss,
    async (c) =>
      (
        await c.query<{ v: Json }>("select app.ticket_create($1::jsonb) as v", [
          JSON.stringify({ scope_id: w.root, kind_id: w.kindId, title, assignee_member_id: w.boss.id }),
        ])
      ).rows[0]!.v,
  );
const idOf = (v: Json): string => String((v["ticket"] as Json | undefined)?.["id"] ?? v["id"] ?? v["ticket_id"]);
const del = (w: World, id: string, children: string | null = null, parent: string | null = null): Promise<Json> =>
  asPerson(
    f,
    w.boss,
    async (c) =>
      (await c.query<{ v: Json }>("select app.ticket_delete($1, $2, $3, null) as v", [id, children, parent])).rows[0]!
        .v,
  );
const numberOf = async (id: string) =>
  (await f.admin.query<{ n: string }>("select number as n from tickets where id = $1", [id])).rows[0]!.n;

describe("K-1465 作成・複製・削除・復元・子の親を更新の行に残す", () => {
  it("K1465-DB-001 正常 × 人が作る（app.ticket_create）：作成の行が 1 つ（{ created, from null, to 番号 }・作った高本・member）と証跡 ticket.change 1 つ", async () => {
    const w = await world(f, "K1465-001");
    const id = idOf(await create(w));
    const rows = await fieldRows(f, id, "created");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.changes).toEqual([{ field: "created", from: null, to: await numberOf(id) }]);
    expect(rows[0]).toMatchObject({ author_member_id: w.boss.id, actor_kind: "member" });
    expect(await ticketAudits(f, id)).toHaveLength(1);
  });

  it("K1465-DB-002 正常 × 複製で作る（同じ取引でチケット・派生元のリンク・証跡 ticket.duplicate を置く＝app.ticket_duplicate_apply の形）：作成の行の note が「〈元の番号〉 を複製して作った」", async () => {
    const w = await world(f, "K1465-002");
    const src = await mkTicket(f, w);
    const made = await asPerson(f, w.boss, async (c) => {
      const t = (
        await c.query<{ id: string }>(
          `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id)
           select $1, $2, 'pending', $3, (select id from ticket_stages where tenant_id = $1 and key = 'todo'), '写し', $4 returning id`,
          [w.tenantId, w.root, w.kindId, w.boss.id],
        )
      ).rows[0]!.id;
      await c.query(
        "insert into ticket_links (tenant_id, from_ticket_id, to_ticket_id, kind, created_by) values ($1, $2, $3, 'derived_from', $4)",
        [w.tenantId, t, src.id, w.boss.id],
      );
      // 複製の口（app.ticket_duplicate_apply）が同じ取引の終わりに書く証跡（ticket.duplicate・的は新しいチケット）
      await c.query(
        "insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, choke_point_id, payload, created_by) values ($1, $2, 'member', 'ticket.duplicate', 'tickets', $3, 'C2', '{}', $2)",
        [w.tenantId, w.boss.id, t],
      );
      return t;
    });
    const e = entryOf((await fieldRows(f, made, "created"))[0]!, "created");
    expect(e).toMatchObject({ from: null, to: await numberOf(made), note: `${src.number} を複製して作った` });
  });

  it("K1465-DB-003 正常 × 消す（app.ticket_delete・子なし）：消したチケットに削除の行（false → true・高本）", async () => {
    const w = await world(f, "K1465-003");
    const t = await mkTicket(f, w);
    expect((await del(w, t.id))["ok"]).not.toBe(false);
    const rows = await fieldRows(f, t.id, "deleted");
    expect(rows).toHaveLength(1);
    expect(entryOf(rows[0]!, "deleted")).toEqual({ field: "deleted", from: false, to: true });
    expect(rows[0]!.author_member_id).toBe(w.boss.id);
  });

  it("K1465-DB-004 正常 × 戻す（app.ticket_restore）：削除の行が 2 つ目に true → false", async () => {
    const w = await world(f, "K1465-004");
    const t = await mkTicket(f, w);
    await del(w, t.id);
    await asPerson(f, w.boss, (c) => c.query("select app.ticket_restore($1)", [t.id]));
    const rows = await fieldRows(f, t.id, "deleted");
    expect(rows.map((r) => entryOf(r, "deleted"))).toEqual([
      { field: "deleted", from: false, to: true },
      { field: "deleted", from: true, to: false },
    ]);
  });

  it("K1465-DB-005 時間の流れ × 子のある親を消す・子は外す（detach）：子の側に親 〈親の番号〉 → 空 の行（raw は id と null）", async () => {
    const w = await world(f, "K1465-005");
    const p = await mkTicket(f, w);
    const c1 = await mkTicket(f, w, { parent: p.id });
    await del(w, p.id, "detach");
    const rows = await fieldRows(f, c1.id, "parent");
    expect(rows).toHaveLength(1);
    expect(entryOf(rows[0]!, "parent")).toEqual({
      field: "parent",
      from: p.number,
      to: null,
      raw_from: p.id,
      raw_to: null,
    });
  });

  it("K1465-DB-006 時間の流れ × 子のある親を消す・子は別の親へ（move）：子の側に親 〈前〉 → 〈後〉 の行", async () => {
    const w = await world(f, "K1465-006");
    const p = await mkTicket(f, w);
    const q = await mkTicket(f, w);
    const c1 = await mkTicket(f, w, { parent: p.id });
    await del(w, p.id, "move", q.id);
    expect(entryOf((await fieldRows(f, c1.id, "parent"))[0]!, "parent")).toEqual({
      field: "parent",
      from: p.number,
      to: q.number,
      raw_from: p.id,
      raw_to: q.id,
    });
  });

  it("K1465-DB-007 時間の流れ × 子のある親を消す・子も一緒に（cascade）：親と子のそれぞれに削除の行（子の親は変わらないので親の行は無い）", async () => {
    const w = await world(f, "K1465-007");
    const p = await mkTicket(f, w);
    const c1 = await mkTicket(f, w, { parent: p.id });
    await del(w, p.id, "cascade");
    for (const id of [p.id, c1.id]) expect(await fieldRows(f, id, "deleted"), id).toHaveLength(1);
    expect(await fieldRows(f, c1.id, "parent")).toHaveLength(0);
  });

  it("K1465-DB-008 入口 × 文脈の無い素の insert・update（試験の準備・移行）：作成・削除・親の行は 0", async () => {
    const w = await world(f, "K1465-008");
    const t = await mkTicket(f, w);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [t.id]);
    expect(await changeRows(f, t.id)).toHaveLength(0);
  });

  it("K1465-DB-009 失敗 × 作る取引の終わりに証跡が書けない：commit が失敗し、チケットも作成の行も残らない", async () => {
    const w = await world(f, "K1465-009");
    await failInsert(f, "audit_events", w.tenantId, async () => {
      await expect(create(w, "残らないチケット")).rejects.toThrow();
    });
    const n = await f.admin.query<{ n: string }>(
      "select count(*) as n from tickets where tenant_id = $1 and title = '残らないチケット'",
      [w.tenantId],
    );
    expect(Number(n.rows[0]!.n)).toBe(0);
  });

  it("K1465-DB-010 守り × 引き金の形：tickets_change_created は insert・tickets_change_life は deleted_at と parent_ticket_id。どちらも deferrable・initially deferred", async () => {
    const r = await f.admin.query<{
      name: string;
      deferrable: boolean;
      deferred: boolean;
      ins: boolean;
      cols: string[];
    }>(
      `select t.tgname as name, t.tgdeferrable as deferrable, t.tginitdeferred as deferred, (t.tgtype & 4) <> 0 as ins,
              array(select a.attname::text from unnest(t.tgattr) k join pg_attribute a on a.attrelid = t.tgrelid and a.attnum = k order by 1) as cols
         from pg_trigger t where t.tgrelid = 'public.tickets'::regclass and t.tgname in ('tickets_change_created', 'tickets_change_life') order by 1`,
    );
    expect(r.rows).toEqual([
      { name: "tickets_change_created", deferrable: true, deferred: true, ins: true, cols: [] },
      {
        name: "tickets_change_life",
        deferrable: true,
        deferred: true,
        ins: false,
        cols: ["deleted_at", "parent_ticket_id"],
      },
    ]);
  });
  it("K1465-DB-011 入力 × 手で作って派生元を付けただけ（作る口の links に derived_from・複製の証跡は無い）：作成の行に note は付かない（複製と言わない）", async () => {
    const w = await world(f, "K1465-011");
    const src = await mkTicket(f, w);
    const made = await asPerson(f, w.boss, async (c) => {
      const t = (
        await c.query<{ id: string }>(
          `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id)
           select $1, $2, 'pending', $3, (select id from ticket_stages where tenant_id = $1 and key = 'todo'), '派生だけ', $4 returning id`,
          [w.tenantId, w.root, w.kindId, w.boss.id],
        )
      ).rows[0]!.id;
      await c.query(
        "insert into ticket_links (tenant_id, from_ticket_id, to_ticket_id, kind, created_by) values ($1, $2, $3, 'derived_from', $4)",
        [w.tenantId, t, src.id, w.boss.id],
      );
      return t;
    });
    const e = entryOf((await fieldRows(f, made, "created"))[0]!, "created");
    expect(e).toEqual({ field: "created", from: null, to: await numberOf(made) });
  });

  it("K1465-DB-012 入力 × 値の変わらない update（文脈の在る取引）：消したチケットの deleted_at を別の時刻に・親を同じ値で書く：削除の行も親の行も 0", async () => {
    const w = await world(f, "K1465-012");
    const p = await mkTicket(f, w);
    const t = await mkTicket(f, w, { parent: p.id });
    await f.admin.query("update tickets set deleted_at = now() - interval '1 hour' where id = $1", [t.id]);
    await asPerson(f, w.boss, (c) =>
      c.query("update tickets set deleted_at = now(), parent_ticket_id = $2 where id = $1", [t.id, p.id]),
    );
    expect(await changeRows(f, t.id)).toHaveLength(0);
  });
});
