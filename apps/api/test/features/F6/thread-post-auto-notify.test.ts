// K-1710「やり取りのお知らせを自動とメンションにまとめる（T-58）」の試験（口と DB・本物の Postgres）。
//   持ち主の決め（2026-12-25 高本さん）：「知らせる人」は選ばない。担当者と承認する人には自動でベルに届き、@ した人にも届く。
//   両方に当たる人は @ のお知らせ 1 つだけ。自分が書いた分は自分に届かない・1 つの書き込みで 1 人 1 通は変えない（K-385）。
//   担当者だけの行・抜けた担当者の行は thread-post.test.ts（K385-API-003・004・007）が見る。ここは承認する人を見る
import { describe, expect, it } from "vitest";
import { setupThread, type Item, type Person, type Ticket } from "./thread.harness.js";

const h = setupThread(["ticket-message-post", "ticket-timeline"]);

const send = (p: Person, t: Ticket, body: unknown) => h.req(p, "POST", `/tickets/${t.id}/messages`, body);
/** やり取りのお知らせ（承認を置いた時の approval.requested は、この決めの外なので数えない） */
const inbox = (t: Ticket) =>
  h.f.admin
    .query<{ member_id: string; event_kind_id: string }>(
      "select member_id, event_kind_id from notifications where payload->>'ticket_id' = $1 and event_kind_id in ('ticket.message', 'ticket.mentioned')",
      [t.id],
    )
    .then((r) => r.rows.map((x) => [x.member_id, x.event_kind_id]).sort());
/** 承認を 1 つ置く（決まっていない物。settled なら取り下げた物） */
const approval = (t: Ticket, approver: Person, settled = false) =>
  h.f.admin.query(
    `insert into approvals (tenant_id, scope_id, kind, ticket_id, approver_member_id, requested_by, status_id, created_by, withdrawn_at)
     values ($1, $2, 'artifact', $3, $4, $5, 'pending', $5, case when $6 then now() end)`,
    [t.tenant, t.scope, t.id, approver.id, h.writer.id, settled],
  );

describe("K-1710 担当者と承認する人に自動で知らせる", () => {
  it("K1710-API-001 @ しなくても、担当者と承認する人に 1 通ずつ（ticket.message）届く。書き込みに残る知らせた人は担当者・承認する人の順", async () => {
    const t = await h.ticket({ assignee: h.boss });
    await approval(t, h.manager);
    const r = await send(h.writer, t, { body: "確認お願いします" });
    expect(r.status, await r.clone().text()).toBe(201);
    const d = (await h.json(r)).data as Item;
    expect(d.message!.notified.map((x) => x.member_id)).toEqual([h.boss.id, h.manager.id]);
    expect(await inbox(t)).toEqual(
      [
        [h.boss.id, "ticket.message"],
        [h.manager.id, "ticket.message"],
      ].sort(),
    );
  });

  it("K1710-API-002 担当者と承認する人が同じ人でも 1 通。承認する人を @ したら @ のお知らせ（ticket.mentioned）1 通だけ", async () => {
    const same = await h.ticket({ assignee: h.boss });
    await approval(same, h.boss);
    expect((await send(h.writer, same, { body: "同じ人" })).status).toBe(201);
    expect(await inbox(same)).toEqual([[h.boss.id, "ticket.message"]]);
    const t = await h.ticket({ assignee: h.boss });
    await approval(t, h.manager);
    expect((await send(h.writer, t, { body: "@田中", mention_member_ids: [h.manager.id] })).status).toBe(201);
    expect(await inbox(t)).toEqual(
      [
        [h.boss.id, "ticket.message"],
        [h.manager.id, "ticket.mentioned"],
      ].sort(),
    );
  });

  it("K1710-API-003 承認する人が書いたら自分には届かず、担当者にだけ届く。取り下げた承認の承認する人には届かない", async () => {
    const t = await h.ticket({ assignee: h.boss });
    await approval(t, h.manager);
    expect((await send(h.manager, t, { body: "見ました" })).status).toBe(201);
    expect(await inbox(t)).toEqual([[h.boss.id, "ticket.message"]]);
    const old = await h.ticket({ assignee: h.boss });
    await approval(old, h.manager, true);
    expect((await send(h.writer, old, { body: "取り下げた後" })).status).toBe(201);
    expect(await inbox(old)).toEqual([[h.boss.id, "ticket.message"]]);
  });
});
