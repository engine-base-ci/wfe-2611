// K-1464 の続き「メンバーを外したときの担当の一括の移し（口 removeMember・app.member_remove）を、チケットごとに更新の行と証跡に残す」の単体の試験（口・本物の DB）。
//   行 ID（K1464-DB-012・013）は 11_tickets/K-1464.md の行の表に 1 対 1。土台は ./admin.harness.ts と ../F4/change-log.harness.ts。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { setupAdmin, type P, type World } from "./admin.harness.js";
import { changeRows, entryOf, fieldRows, ticketAudits } from "../F4/change-log.harness.js";

const h = setupAdmin();
const nameOf = async (id: string) =>
  (await h.one<{ n: string }>("select display_name as n from members where id = $1", [id])).n;
const remove = (p: P, id: string, body: Record<string, unknown>) =>
  h.call(p, "POST", `/members/${id}/remove`, { body, su: h.suNow() });
let seq = 0;
async function ticket(w: World, assignee: P, o: { done?: boolean } = {}) {
  const kind = await h.one<{ id: string }>(
    "select id from ticket_kinds where tenant_id = $1 and deleted_at is null limit 1",
    [w.tenantId],
  );
  const stage = await h.one<{ id: string }>("select id from ticket_stages where tenant_id = $1 and key = 'doing'", [
    w.tenantId,
  ]);
  return (
    await h.one<{ id: string }>(
      `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, created_by, completed_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
      [
        w.tenantId,
        w.eg,
        `RM-${(seq += 1)}`,
        kind.id,
        stage.id,
        "外す人の仕事",
        assignee.id,
        w.admin.id,
        o.done ? new Date() : null,
      ],
    )
  ).id;
}

describe("K-1464 メンバーを外したときの一括の移しを更新の行に残す", () => {
  it("K1464-DB-012 正常 × 全部を同じ人に移して外す（transfer_to_member_id）：移った 3 件のチケットごとに担当 鈴木 → マネージャー の行が 1 つ（名前は外した人も引く・外した管理者・member）と証跡 ticket.change が 1 つ。完了したチケット（移らない）には行が無い", async () => {
    await h.ready();
    const w = await h.world();
    const ts = [await ticket(w, w.member), await ticket(w, w.member), await ticket(w, w.member)];
    const done = await ticket(w, w.member, { done: true });
    const r = await remove(w.admin, w.member.id, { transfer_to_member_id: w.mgr.id });
    expect(r.status, await r.clone().text()).toBe(200);
    for (const id of ts) {
      const rows = await fieldRows(h.f, id, "assignee");
      expect(rows, id).toHaveLength(1);
      expect(rows[0]).toMatchObject({ author_member_id: w.admin.id, actor_kind: "member" });
      // 外す人は同じ取引で消した印（members.deleted_at）が付くが、名前は消した印で絞らずに引く（D-128.96）
      expect(entryOf(rows[0]!, "assignee")).toEqual({
        field: "assignee",
        from: await nameOf(w.member.id),
        to: await nameOf(w.mgr.id),
        raw_from: w.member.id,
        raw_to: w.mgr.id,
      });
      const a = await ticketAudits(h.f, id);
      expect(
        a.filter((x) => (x.payload["fields"] as string[]).includes("assignee")),
        id,
      ).toHaveLength(1);
    }
    expect(await changeRows(h.f, done)).toHaveLength(0);
  });

  it("K1464-DB-013 正常 × チケットごとに引き継ぎ先を選んで外す（transfers・1 件ずつの道）：2 件のチケットのそれぞれに、選んだ引き継ぎ先（マネージャー）への担当の行が 1 つずつ（外した管理者）", async () => {
    await h.ready();
    const w = await h.world();
    const a = await ticket(w, w.member);
    const b = await ticket(w, w.member);
    const r = await remove(w.admin, w.member.id, {
      transfers: [
        { ticket_id: a, to_member_id: w.mgr.id },
        { ticket_id: b, to_member_id: w.mgr.id },
      ],
    });
    expect(r.status, await r.clone().text()).toBe(200);
    for (const id of [a, b]) {
      const rows = await fieldRows(h.f, id, "assignee");
      expect(rows, id).toHaveLength(1);
      expect(rows[0]!.author_member_id).toBe(w.admin.id);
      expect(entryOf(rows[0]!, "assignee")).toMatchObject({ raw_from: w.member.id, raw_to: w.mgr.id });
    }
  });
});
