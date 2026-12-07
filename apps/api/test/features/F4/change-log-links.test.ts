// K-1466「リンクの足し外しとゲストへの共有の足し外しを、どの道でも両方のチケットの更新の行と証跡に残す（引き金 ticket_links_change・ticket_guest_shares_change）」の単体の試験（本物の DB）。
//   行 ID（K1466-DB-…）は 11_tickets/K-1466.md の行の表に 1 対 1。土台は ./change-log.harness.ts。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（migration packages/db/migrations/20261202110400_ticket_change_links.sql）:
//   ticket_links_change：after insert or update of deleted_at on ticket_links・deferrable initially deferred
//     生きた（insert で deleted_at が null・update で null になった）：両方のチケットに { field: 'link', from: null, to: 相手の番号, raw_from: null, raw_to: 相手の id, note: 向き }
//     外した（update で null でなくなった）：{ field: 'link', from: 相手の番号, to: null, raw_from: 相手の id, raw_to: null, note: 向き }
//     向き：related は両方 'related'。derived_from は from の側（元を持つ側＝写し）が 'derived_from'、to の側（元）が 'derived_to'
//   ticket_guest_shares_change：after insert or update of deleted_at on ticket_guest_shares・deferrable initially deferred
//     { field: 'guest_share', from: null, to: グループの名前, raw_from: null, raw_to: グループの id }（外すと逆）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { joinOnCreate, makeFixture, type Fixture } from "../fixture.js";
import {
  asPerson,
  changeRows,
  entryOf,
  failInsert,
  fieldRows,
  mkTicket,
  ticketAudits,
  world,
  type World,
} from "./change-log.harness.js";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
  joinOnCreate(f);
}, 60_000);
afterAll(async () => {
  await f?.close();
});

const group = async (w: World, name: string): Promise<string> =>
  (
    await f.admin.query<{ id: string }>(
      "insert into guest_groups (tenant_id, name, request_scope_id) values ($1, $2, $3) returning id",
      [w.tenantId, name, w.root],
    )
  ).rows[0]!.id;
const linkAdd = (w: World, from: string, to: string, kind = "related") =>
  asPerson(
    f,
    w.boss,
    async (c) =>
      (
        await c.query<{ v: Record<string, unknown> }>("select app.ticket_link_add($1, $2::jsonb) as v", [
          from,
          JSON.stringify({ other_ticket_id: to, kind }),
        ])
      ).rows[0]!.v,
  );
const linkId = async (a: string, b: string) =>
  (
    await f.admin.query<{ id: string }>(
      "select id from ticket_links where (from_ticket_id = $1 and to_ticket_id = $2) or (from_ticket_id = $2 and to_ticket_id = $1) order by created_at desc limit 1",
      [a, b],
    )
  ).rows[0]!.id;

describe("K-1466 リンクとゲストへの共有を更新の行に残す", () => {
  it("K1466-DB-001 正常 × 関連のリンクを足す（app.ticket_link_add）：両方のチケットにリンクの行が 1 つずつ（相手の番号・raw は相手の id・note related・高本）と、チケットごとに証跡 ticket.change が 1 つ", async () => {
    const w = await world(f, "K1466-001");
    const a = await mkTicket(f, w);
    const b = await mkTicket(f, w);
    await linkAdd(w, a.id, b.id);
    for (const [me, other] of [
      [a, b],
      [b, a],
    ] as const) {
      const rows = await fieldRows(f, me.id, "link");
      expect(rows, me.number).toHaveLength(1);
      expect(entryOf(rows[0]!, "link")).toEqual({
        field: "link",
        from: null,
        to: other.number,
        raw_from: null,
        raw_to: other.id,
        note: "related",
      });
      expect(rows[0]!.author_member_id).toBe(w.boss.id);
      // リンクの口の証跡は的がリンク（ticket_links）なので、チケットごとに ticket.change が 1 つ
      expect(await ticketAudits(f, me.id), me.number).toHaveLength(1);
    }
  });

  it("K1466-DB-002 正常 × リンクを外す（app.ticket_link_remove）：両方に from 相手の番号 → to null の行", async () => {
    const w = await world(f, "K1466-002");
    const a = await mkTicket(f, w);
    const b = await mkTicket(f, w);
    await linkAdd(w, a.id, b.id);
    const id = await linkId(a.id, b.id);
    await asPerson(f, w.boss, (c) => c.query("select app.ticket_link_remove($1)", [id]));
    for (const [me, other] of [
      [a, b],
      [b, a],
    ] as const) {
      const last = (await fieldRows(f, me.id, "link")).at(-1)!;
      expect(entryOf(last, "link")).toMatchObject({ from: other.number, to: null, raw_from: other.id, raw_to: null });
    }
  });

  it("K1466-DB-003 入力 × 派生元のリンク（derived_from）：元を持つ側は note derived_from、元の側は note derived_to", async () => {
    const w = await world(f, "K1466-003");
    const copy = await mkTicket(f, w);
    const src = await mkTicket(f, w);
    await asPerson(f, w.boss, (c) =>
      c.query(
        "insert into ticket_links (tenant_id, from_ticket_id, to_ticket_id, kind, created_by) values ($1, $2, $3, 'derived_from', $4)",
        [w.tenantId, copy.id, src.id, w.boss.id],
      ),
    );
    expect(entryOf((await fieldRows(f, copy.id, "link"))[0]!, "link")).toMatchObject({
      to: src.number,
      note: "derived_from",
    });
    expect(entryOf((await fieldRows(f, src.id, "link"))[0]!, "link")).toMatchObject({
      to: copy.number,
      note: "derived_to",
    });
  });

  it("K1466-DB-004 時間の流れ × 外したリンクを足し直す（deleted_at を null に戻す update）：両方に足した行がもう 1 つ（同じ時刻の書き換えだけの update は 0 行）", async () => {
    const w = await world(f, "K1466-004");
    const a = await mkTicket(f, w);
    const b = await mkTicket(f, w);
    await linkAdd(w, a.id, b.id);
    const id = await linkId(a.id, b.id);
    await asPerson(f, w.boss, (c) => c.query("update ticket_links set deleted_at = now() where id = $1", [id]));
    await asPerson(f, w.boss, (c) => c.query("update ticket_links set deleted_at = now() where id = $1", [id]));
    await asPerson(f, w.boss, (c) => c.query("update ticket_links set deleted_at = null where id = $1", [id]));
    const rows = await fieldRows(f, a.id, "link");
    expect(rows.map((r) => [entryOf(r, "link")!.from, entryOf(r, "link")!.to])).toEqual([
      [null, b.number],
      [b.number, null],
      [null, b.number],
    ]);
  });

  it("K1466-DB-005 正常 × ゲストのグループに見せる・見せるのをやめる：チケットにゲストへの共有の行（グループの名前・raw は id）が足すと外すの 2 つ・証跡 ticket.change が 2", async () => {
    const w = await world(f, "K1466-005");
    const t = await mkTicket(f, w);
    const g = await group(w, "サンプル商事の窓口");
    const sid = await asPerson(
      f,
      w.boss,
      async (c) =>
        (
          await c.query<{ id: string }>(
            "insert into ticket_guest_shares (tenant_id, ticket_id, guest_group_id, shared_by, created_by) values ($1, $2, $3, $4, $4) returning id",
            [w.tenantId, t.id, g, w.boss.id],
          )
        ).rows[0]!.id,
    );
    await asPerson(f, w.boss, (c) => c.query("update ticket_guest_shares set deleted_at = now() where id = $1", [sid]));
    const rows = await fieldRows(f, t.id, "guest_share");
    expect(rows.map((r) => entryOf(r, "guest_share"))).toEqual([
      { field: "guest_share", from: null, to: "サンプル商事の窓口", raw_from: null, raw_to: g },
      { field: "guest_share", from: "サンプル商事の窓口", to: null, raw_from: g, raw_to: null },
    ]);
    expect(await ticketAudits(f, t.id)).toHaveLength(2);
  });

  it("K1466-DB-006 正常 × 見せる口（app.ticket_guest_shares_update）で 2 つのグループに見せる：グループごとに 1 行（2 行）・ticket.change は 0・ticket.guest_share_added は 2", async () => {
    const w = await world(f, "K1466-006");
    const t = await mkTicket(f, w);
    const g1 = await group(w, "窓口 1");
    const g2 = await group(w, "窓口 2");
    const v = await asPerson(
      f,
      w.boss,
      async (c) =>
        (
          await c.query<{ v: unknown }>("select app.ticket_guest_shares_update($1, $2::uuid[], null) as v", [
            t.id,
            [g1, g2],
          ])
        ).rows[0]!.v,
    );
    expect(v, JSON.stringify(v)).toBeTruthy();
    const rows = await fieldRows(f, t.id, "guest_share");
    expect(rows.map((r) => entryOf(r, "guest_share")!.raw_to).sort()).toEqual([g1, g2].sort());
    expect(await ticketAudits(f, t.id)).toHaveLength(0);
    expect(await ticketAudits(f, t.id, "ticket.guest_share_added")).toHaveLength(2);
  });

  it("K1466-DB-007 入口 × 文脈の無い素の insert（試験の準備）：リンクも共有も行は 0", async () => {
    const w = await world(f, "K1466-007");
    const a = await mkTicket(f, w);
    const b = await mkTicket(f, w);
    const g = await group(w, "窓口");
    await f.admin.query(
      "insert into ticket_links (tenant_id, from_ticket_id, to_ticket_id, kind) values ($1, $2, $3, 'related')",
      [w.tenantId, a.id, b.id],
    );
    await f.admin.query("insert into ticket_guest_shares (tenant_id, ticket_id, guest_group_id) values ($1, $2, $3)", [
      w.tenantId,
      a.id,
      g,
    ]);
    expect(await changeRows(f, a.id)).toHaveLength(0);
    expect(await changeRows(f, b.id)).toHaveLength(0);
  });

  it("K1466-DB-008 守り × 引き金の形：ticket_links_change と ticket_guest_shares_change が insert と deleted_at の update を見る・deferrable・initially deferred", async () => {
    const r = await f.admin.query<{
      rel: string;
      deferrable: boolean;
      deferred: boolean;
      ins: boolean;
      upd: boolean;
      cols: string[];
    }>(
      `select t.tgrelid::regclass::text as rel, t.tgdeferrable as deferrable, t.tginitdeferred as deferred,
              (t.tgtype & 4) <> 0 as ins, (t.tgtype & 16) <> 0 as upd,
              array(select a.attname::text from unnest(t.tgattr) k join pg_attribute a on a.attrelid = t.tgrelid and a.attnum = k order by 1) as cols
         from pg_trigger t where t.tgname in ('ticket_links_change', 'ticket_guest_shares_change') order by 1`,
    );
    expect(r.rows).toEqual([
      { rel: "ticket_guest_shares", deferrable: true, deferred: true, ins: true, upd: true, cols: ["deleted_at"] },
      { rel: "ticket_links", deferrable: true, deferred: true, ins: true, upd: true, cols: ["deleted_at"] },
    ]);
  });
  it("K1466-DB-009 失敗 × 取引の終わりに更新の行が書けない（ticket_messages の insert が落ちる）× リンクを足す：口の呼び出しが例外で、リンクの行も更新の行も証跡も残らない", async () => {
    const w = await world(f, "K1466-009");
    const a = await mkTicket(f, w);
    const b = await mkTicket(f, w);
    await failInsert(f, "ticket_messages", w.tenantId, async () => {
      await expect(linkAdd(w, a.id, b.id)).rejects.toThrow();
    });
    const links = await f.admin.query<{ n: string }>(
      "select count(*) as n from ticket_links where from_ticket_id = $1 or to_ticket_id = $1",
      [a.id],
    );
    expect(Number(links.rows[0]!.n)).toBe(0);
    for (const t of [a, b]) {
      expect(await changeRows(f, t.id)).toHaveLength(0);
      expect(await ticketAudits(f, t.id)).toHaveLength(0);
    }
  });

  it("K1466-DB-010 対象の状態 × 消したグループ・消したチケットの名前と番号を引く：グループを消すのと一緒に見せるのをやめた行の from はグループの名前。相手を消した後にリンクを外した行の from は相手の番号", async () => {
    const w = await world(f, "K1466-010");
    const t = await mkTicket(f, w);
    const g = await group(w, "消える窓口");
    await asPerson(f, w.boss, (c) =>
      c.query(
        "insert into ticket_guest_shares (tenant_id, ticket_id, guest_group_id, shared_by, created_by) values ($1, $2, $3, $4, $4)",
        [w.tenantId, t.id, g, w.boss.id],
      ),
    );
    await asPerson(f, w.boss, async (c) => {
      await c.query("update guest_groups set deleted_at = now() where id = $1", [g]);
      await c.query("update ticket_guest_shares set deleted_at = now() where ticket_id = $1 and guest_group_id = $2", [
        t.id,
        g,
      ]);
    });
    expect(entryOf((await fieldRows(f, t.id, "guest_share")).at(-1)!, "guest_share")).toMatchObject({
      from: "消える窓口",
      to: null,
    });
    const a = await mkTicket(f, w);
    const b = await mkTicket(f, w);
    await linkAdd(w, a.id, b.id);
    const id = await linkId(a.id, b.id);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [b.id]);
    await asPerson(f, w.boss, (c) => c.query("update ticket_links set deleted_at = now() where id = $1", [id]));
    expect(entryOf((await fieldRows(f, a.id, "link")).at(-1)!, "link")).toMatchObject({ from: b.number, to: null });
  });

  it("K1466-DB-011 入力 × 消えたまま入れる（insert で deleted_at が在る）リンクと共有：どちらのチケットにも行は 0", async () => {
    const w = await world(f, "K1466-011");
    const a = await mkTicket(f, w);
    const b = await mkTicket(f, w);
    const g = await group(w, "窓口");
    await asPerson(f, w.boss, async (c) => {
      await c.query(
        "insert into ticket_links (tenant_id, from_ticket_id, to_ticket_id, kind, deleted_at) values ($1, $2, $3, 'related', now())",
        [w.tenantId, a.id, b.id],
      );
      await c.query(
        "insert into ticket_guest_shares (tenant_id, ticket_id, guest_group_id, deleted_at) values ($1, $2, $3, now())",
        [w.tenantId, a.id, g],
      );
    });
    expect(await changeRows(f, a.id)).toHaveLength(0);
    expect(await changeRows(f, b.id)).toHaveLength(0);
  });
});
