// K-1464「担当・グループ・題名・種別の変更を、どの道でも更新の行と証跡に残す（引き金 tickets_change_people）」の単体の試験（口・本物の DB）。
//   行 ID（K1464-DB-…）は 11_tickets/K-1464.md の行の表に 1 対 1。土台は ./handover.harness.ts（渡しの道）と ../F4/change-log.harness.ts（行の読み）。
//   メンバーを外したときの一括の移しは ../F10/change-log-member-remove.test.ts（K1464-DB-012・013）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（migration packages/db/migrations/20261202110200_ticket_change_people.sql）:
//   引き金 tickets_change_people：after update of assignee_member_id, scope_id, title, kind_id on tickets・deferrable initially deferred・for each row
//     → app.ticket_change_log(id, 並び, null, 'ticket.change', true)。並びの順は assignee → scope → title → kind
//     assignee { from: 前の人の名前, to: 後の人の名前, raw_from: 前の id, raw_to: 後の id }（名前は display_name・空白だけか人が無ければ null）
//     scope { from: グループの名前, to, raw_from, raw_to }・title { from, to }・kind { from: 種別の名前, to, raw_from, raw_to }
import { describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { setupHandover, type World } from "./handover.harness.js";
import { changeRows, entryOf, fieldRows, inCtx, ticketAudits } from "../F4/change-log.harness.js";

const h = setupHandover("K1464");
const SW = (o: Partial<{ children: boolean; links: boolean; group: boolean }>) => ({
  children: false,
  links: false,
  group: false,
  axes: [],
  ...o,
});
const nameOf = async (id: string) =>
  (await h.one<{ n: string }>("select display_name as n from members where id = $1", [id])).n;
const scopeName = async (id: string) =>
  (await h.one<{ n: string }>("select name as n from scopes where id = $1", [id])).n;
const asWho = <R>(w: World, who: { id: string }, fn: (c: PoolClient) => Promise<R>) =>
  inCtx(h.f, { tenantId: w.co.tenantId, userId: who.id }, fn);

describe("K-1464 担当・グループ・題名・種別の変更を更新の行に残す", () => {
  it("K1464-DB-001 正常 × 引き継いでもらう（渡し pass）を相手が受ける（口 answerTicketHandover）：担当 高本 → 佐藤 の行が 1 つ（受けた佐藤・member・raw は人の id）。そのチケットを的にした佐藤の証跡が 1 つ以上（受ける口の証跡か ticket.change）", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const hid = await h.waiting(w, { ticketId: t.id, to: w.sato });
    const r = await h.answer(w.sato, hid, { decision: "accept" });
    expect(r.status, await r.clone().text()).toBeLessThan(300);
    const rows = await fieldRows(h.f, t.id, "assignee");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ author_member_id: w.sato.id, actor_kind: "member" });
    expect(entryOf(rows[0]!, "assignee")).toEqual({
      field: "assignee",
      from: await nameOf(w.boss.id),
      to: await nameOf(w.sato.id),
      raw_from: w.boss.id,
      raw_to: w.sato.id,
    });
    // 証跡：受ける口がそのチケットを的にした証跡を同じ取引で書いていれば ticket.change は足さない（K-1462 の控え）。どちらでも、そのチケットを的にした佐藤の証跡が 1 つ以上
    const a = await ticketAudits(h.f, t.id, null);
    expect(a.some((x) => x.actor_member_id === w.sato.id)).toBe(true);
  });

  it("K1464-DB-002 正常 × 受けたときに子も切り替える（app.handover_apply_switch の children）：移った子と孫のそれぞれに担当の行（佐藤）。ほかの人の子・移らない子には行が無い", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const c1 = await h.ticket(w, { parent: t.id });
    const g1 = await h.ticket(w, { parent: c1.id });
    const cs = await h.ticket(w, { parent: t.id, assignee: w.suzuki });
    const hid = await h.waiting(w, { ticketId: t.id, to: w.sato, switch: SW({ children: true }) });
    await h.asOwnerCommit(w.sato, "select app.handover_apply_switch($1, $2, $3)", [hid, w.boss.id, w.sato.id]);
    for (const id of [c1.id, g1.id]) {
      const rows = await fieldRows(h.f, id, "assignee");
      expect(rows, id).toHaveLength(1);
      expect(entryOf(rows[0]!, "assignee")).toMatchObject({ raw_from: w.boss.id, raw_to: w.sato.id });
      expect(rows[0]!.author_member_id).toBe(w.sato.id);
    }
    expect(await changeRows(h.f, cs.id)).toHaveLength(0);
  });

  it("K1464-DB-003 正常 × 受けたときにリンク先も切り替える（links）：移ったリンク先のチケットに担当の行が 1 つ", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const other = await h.ticket(w);
    await h.link(w, t.id, other.id, "related");
    const hid = await h.waiting(w, { ticketId: t.id, to: w.sato, switch: SW({ links: true }) });
    await h.asOwnerCommit(w.sato, "select app.handover_apply_switch($1, $2, $3)", [hid, w.boss.id, w.sato.id]);
    const rows = await fieldRows(h.f, other.id, "assignee");
    expect(rows).toHaveLength(1);
    expect(entryOf(rows[0]!, "assignee")).toMatchObject({ raw_to: w.sato.id });
  });

  it("K1464-DB-004 正常 × 受けたときにグループも切り替える（group・相手が別のグループ）：グループ 営業 → 受託開発 の行（raw はグループの id）", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const hid = await h.waiting(w, { ticketId: t.id, to: w.jdMember, switch: SW({ group: true }) });
    await h.asOwnerCommit(w.jdMember, "select app.handover_apply_switch($1, $2, $3)", [hid, w.boss.id, w.jdMember.id]);
    const rows = await fieldRows(h.f, t.id, "scope");
    expect(rows).toHaveLength(1);
    expect(entryOf(rows[0]!, "scope")).toEqual({
      field: "scope",
      from: await scopeName(w.co.eg),
      to: await scopeName(w.co.jd),
      raw_from: w.co.eg,
      raw_to: w.co.jd,
    });
  });

  it("K1464-DB-005 入力 × 担当を空にする・空から入れる（会社の文脈の update・どの関数でも）：from／to の空は null（raw も null）", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.ticket(w);
    await asWho(w, w.mgr, (c) => c.query("update tickets set assignee_member_id = null where id = $1", [t.id]));
    await asWho(w, w.mgr, (c) =>
      c.query("update tickets set assignee_member_id = $2 where id = $1", [t.id, w.sato.id]),
    );
    const rows = await fieldRows(h.f, t.id, "assignee");
    expect(rows.map((r) => entryOf(r, "assignee"))).toEqual([
      { field: "assignee", from: await nameOf(w.boss.id), to: null, raw_from: w.boss.id, raw_to: null },
      { field: "assignee", from: null, to: await nameOf(w.sato.id), raw_from: null, raw_to: w.sato.id },
    ]);
  });

  it("K1464-DB-006 入力 × 題名と種別を 1 つの update で変える（前の種別は消した物）：1 行に title（字のまま）と kind（消した種別も名前を引く・raw は id）がこの順", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.ticket(w, { title: "前の題名" });
    const prev = await h.one<{ id: string; name: string }>(
      "select k.id, k.name from tickets t join ticket_kinds k on k.id = t.kind_id where t.id = $1",
      [t.id],
    );
    const next = await h.one<{ id: string; name: string }>(
      "select id, name from ticket_kinds where tenant_id = $1 and deleted_at is null and id <> $2 order by name limit 1",
      [w.co.tenantId, prev.id],
    );
    const before = prev.id;
    const prevName = prev.name;
    // 前の種別を消す：引き金は ticket_kinds.deleted_at で絞らず、消した種別の名前も引く
    await h.f.admin.query("update ticket_kinds set deleted_at = now() where id = $1", [prev.id]);
    await asWho(w, w.boss, (c) =>
      c.query("update tickets set title = '後の題名', kind_id = $2 where id = $1", [t.id, next.id]),
    );
    const rows = await changeRows(h.f, t.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.changes).toEqual([
      { field: "title", from: "前の題名", to: "後の題名" },
      { field: "kind", from: prevName, to: next.name, raw_from: before, raw_to: next.id },
    ]);
  });

  it("K1464-DB-007 操作の揺れ × 同じ取引で手で題名の行を残した（app.ticket_change_log・CS-E の口の形）：引き金は題名を二重に書かない（題名の行は 1 つ）", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.ticket(w, { title: "前" });
    await asWho(w, w.boss, async (c) => {
      await c.query("update tickets set title = '後' where id = $1", [t.id]);
      await c.query("select app.ticket_change_log($1, $2::jsonb)", [
        t.id,
        JSON.stringify([{ field: "title", from: "前", to: "後" }]),
      ]);
    });
    expect(await fieldRows(h.f, t.id, "title")).toHaveLength(1);
  });

  it("K1464-DB-008 操作の揺れ × 1 つの update で 3 つのチケットの担当を移す：チケットごとに 1 行（3 行）・証跡もチケットごと", async () => {
    await h.ready();
    const w = await h.world();
    const ts = [await h.ticket(w), await h.ticket(w), await h.ticket(w)];
    await asWho(w, w.mgr, (c) =>
      c.query("update tickets set assignee_member_id = $2 where id = any($1::uuid[])", [
        ts.map((t) => t.id),
        w.sato.id,
      ]),
    );
    for (const t of ts) {
      expect(await fieldRows(h.f, t.id, "assignee"), t.id).toHaveLength(1);
      expect(await ticketAudits(h.f, t.id), t.id).toHaveLength(1);
    }
  });

  it("K1464-DB-009 入口 × 文脈の無い素の update（移行・試験の準備）：行も証跡も 0", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.ticket(w);
    await h.f.admin.query("update tickets set assignee_member_id = $2, title = '直に' where id = $1", [
      t.id,
      w.sato.id,
    ]);
    expect(await changeRows(h.f, t.id)).toHaveLength(0);
  });

  it("K1464-DB-010 対象の状態 × 抜けた人・止めた人・名前が空白だけの人：抜けた人と止めた人の名前はそのまま出す（deleted_at・suspended_at で絞らない・D-128.96）・半角の空白だけの名前は null（raw は id・btrim と同じ決め）", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.ticket(w, { assignee: w.left });
    await h.f.admin.query("update members set display_name = '   ' where id = $1", [w.sato.id]);
    await asWho(w, w.mgr, (c) =>
      c.query("update tickets set assignee_member_id = $2 where id = $1", [t.id, w.sato.id]),
    );
    expect(entryOf((await fieldRows(h.f, t.id, "assignee"))[0]!, "assignee")).toEqual({
      field: "assignee",
      from: await nameOf(w.left.id),
      to: null,
      raw_from: w.left.id,
      raw_to: w.sato.id,
    });
    // 止めた人（田中 美咲・suspended_at あり）が担当のチケットを鈴木へ移す：from は止めた人の名前のまま
    const t2 = await h.ticket(w, { assignee: w.stopped });
    await asWho(w, w.mgr, (c) =>
      c.query("update tickets set assignee_member_id = $2 where id = $1", [t2.id, w.suzuki.id]),
    );
    expect(entryOf((await fieldRows(h.f, t2.id, "assignee"))[0]!, "assignee")).toEqual({
      field: "assignee",
      from: await nameOf(w.stopped.id),
      to: await nameOf(w.suzuki.id),
      raw_from: w.stopped.id,
      raw_to: w.suzuki.id,
    });
  });

  it("K1464-DB-011 守り × 引き金の形：deferrable・initially deferred・tickets の assignee_member_id・kind_id・scope_id・title の 4 つを見る", async () => {
    const r = (
      await h.f.admin.query<{ deferrable: boolean; deferred: boolean; cols: string[] }>(
        `select t.tgdeferrable as deferrable, t.tginitdeferred as deferred,
                array(select a.attname::text from unnest(t.tgattr) k join pg_attribute a on a.attrelid = t.tgrelid and a.attnum = k order by 1) as cols
           from pg_trigger t where t.tgrelid = 'public.tickets'::regclass and t.tgname = 'tickets_change_people'`,
      )
    ).rows[0];
    expect(r).toBeTruthy();
    expect(r).toMatchObject({
      deferrable: true,
      deferred: true,
      cols: ["assignee_member_id", "kind_id", "scope_id", "title"],
    });
  });
  it("K1464-DB-014 入口 × 申し出（offer）を担当者が受ける（口 answerTicketHandover）：担当 高本 → 佐藤（申し出た人）の行が 1 つ・書いたのは受けた高本", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const hid = await h.waiting(w, { ticketId: t.id, kind: "offer", from: w.sato, to: w.boss });
    const r = await h.answer(w.boss, hid, { decision: "accept" });
    expect(r.status, await r.clone().text()).toBeLessThan(300);
    expect(await h.assigneeOf(t.id)).toBe(w.sato.id);
    const rows = await fieldRows(h.f, t.id, "assignee");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.author_member_id).toBe(w.boss.id);
    expect(entryOf(rows[0]!, "assignee")).toMatchObject({ raw_from: w.boss.id, raw_to: w.sato.id });
  });

  it("K1464-DB-015 入口 × グループも切り替える渡しを口で受ける（担当とグループが 2 つの update に分かれる）：担当の行 1 つとグループの行 1 つ（どちらも受けた人）", async () => {
    await h.ready();
    const w = await h.world();
    const t = await h.ticket(w);
    const hid = await h.waiting(w, { ticketId: t.id, to: w.jdMember, switch: SW({ group: true }) });
    const r = await h.answer(w.jdMember, hid, { decision: "accept" });
    expect(r.status, await r.clone().text()).toBeLessThan(300);
    const a = await fieldRows(h.f, t.id, "assignee");
    const g = await fieldRows(h.f, t.id, "scope");
    expect(a).toHaveLength(1);
    expect(g).toHaveLength(1);
    expect(entryOf(g[0]!, "scope")).toMatchObject({ raw_from: w.co.eg, raw_to: w.co.jd });
    for (const x of [a[0]!, g[0]!]) expect(x.author_member_id).toBe(w.jdMember.id);
  });
});
