// K-1676「決めた履歴をチケットの id で絞る（listApprovalHistory の ticket_id）」の口の試験（本物の DB・本物の口）。
//   名前の頭の行 ID（K1676-API-…）は 11_tickets/K-1676.md の行の表と 1 対 1。土台は K-750 の試験と同じ（approve-complete.harness.ts・approval-more.kit.ts）。
//   起きていたこと：取り下げのボタンは「自分の承認の新しい 20 件」の中だけを探すので、承認が 20 件より古くなると出なかった。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import {
  setupApproveComplete,
  f,
  T,
  O,
  writer,
  json,
  approve,
  approved,
  delegated,
  giveBack,
  ticket,
} from "./approve-complete.harness.js";
import { history } from "./approval-more.kit.js";
import type { Person } from "../fixture.js";

setupApproveComplete();

interface H {
  id: string;
  ticket_id: string;
  can_withdraw: boolean;
}
const body = async (r: Response) =>
  (await json(r)) as unknown as { data: H[]; meta: { limit: number; cursor?: string; counts: Record<string, number> } };
const me = (name: string): Promise<Person> => f.person(T.tenantId, T.rootScope, { name, ticketAbility: "edit" });
const decidedAt = (id: string, iso: string) =>
  f.admin.query("update approvals set decided_at = $2 where id = $1", [id, iso]);
const ZERO = { total: 0, approve: 0, return: 0, stop: 0 };

/** 自分の承認を n 件（別々のチケット・min 分ずつ新しい）置く */
async function newerApprovals(who: Person, n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    const d = await delegated(await ticket({ assignee: who, title: `新しい ${i}` }));
    const r = await approve(who, d.approvalId);
    expect(r.status, await r.clone().text()).toBe(201);
    await decidedAt(d.approvalId, `2026-11-20T01:${String(i).padStart(2, "0")}:00.000Z`);
  }
}

describe("K-1676 決めた履歴をチケットで絞る", () => {
  it("K1676-API-001 自分の承認が新しい 20 件より古くても、ticket_id を付ければ取り下げられる印つきで出る。付けない新しい 20 件には入っていない", async () => {
    const who = await me("古い承認の人");
    const old = await approved(await ticket({ assignee: who, title: "古い承認" }));
    await decidedAt(old.approvalId, "2026-11-01T01:00:00.000Z");
    const ticketId = (
      await f.admin.query<{ ticket_id: string }>("select ticket_id from approvals where id = $1", [old.approvalId])
    ).rows[0]!.ticket_id;
    await newerApprovals(who, 21);
    const latest = await body(await history(who, "?decision=approve&limit=20"));
    expect(latest.data).toHaveLength(20);
    expect(latest.data.map((x) => x.id)).not.toContain(old.approvalId);
    const r = await history(who, `?decision=approve&limit=20&ticket_id=${ticketId}`);
    expect(r.status, await r.clone().text()).toBe(200);
    const j = await body(r);
    expect(j.data.map((x) => [x.id, x.ticket_id, x.can_withdraw])).toEqual([[old.approvalId, ticketId, true]]);
    expect(j.meta.cursor).toBeUndefined();
  }, 120_000);

  it("K1676-API-002 ticket_id はほかの絞り（決め・続きの鍵）と一緒に効き、counts はそのチケットの数。ticket_id を付けない・空の値は前と同じ答え", async () => {
    const who = await me("組み合わせの人");
    const t = await ticket({ assignee: writer, title: "組み合わせ" });
    const a = await delegated(await ticket({ assignee: who, title: "A" }));
    const b = await delegated(await ticket({ assignee: who, title: "B" }));
    expect((await approve(who, a.approvalId)).status).toBe(201);
    expect((await giveBack(who, b.approvalId, "直して")).status).toBe(201);
    const all = await body(await history(who));
    expect(all.meta.counts).toEqual({ total: 2, approve: 1, return: 1, stop: 0 });
    const idOf = (approvalId: string) => all.data.find((x) => x.id === approvalId)!.ticket_id;
    const onlyA = await body(await history(who, `?ticket_id=${idOf(a.approvalId)}`));
    expect(onlyA.data.map((x) => x.id)).toEqual([a.approvalId]);
    expect(onlyA.meta.counts).toEqual({ total: 1, approve: 1, return: 0, stop: 0 });
    const none = await body(await history(who, `?decision=approve&ticket_id=${idOf(b.approvalId)}`));
    expect(none.data).toEqual([]);
    expect(none.meta.counts).toEqual({ total: 1, approve: 0, return: 1, stop: 0 });
    expect(await body(await history(who, "?ticket_id="))).toEqual(all);
    const untouched = await body(await history(who, `?ticket_id=${t.id}`)); // 自分が何も決めていないチケット
    expect([untouched.data, untouched.meta.counts]).toEqual([[], ZERO]);
  });

  it("K1676-API-003 見える範囲は前のまま：ほかの人が決めた承認・消したチケット・別の会社の人・無い id は、ticket_id を付けても 200 の 0 件（在るかを漏らさない）。uuid でない値は 422（欄 ticket_id）", async () => {
    const who = await me("決めた人");
    const other = await me("同じ会社のほかの人");
    const outsider = await f.person(O.tenantId, O.rootScope, { name: "別の会社の人", ticketAbility: "edit" });
    const d = await delegated(await ticket({ assignee: who, title: "見える範囲" }));
    expect((await approve(who, d.approvalId)).status).toBe(201);
    const ticketId = (await body(await history(who))).data[0]!.ticket_id;
    for (const p of [other, outsider]) {
      const r = await history(p, `?ticket_id=${ticketId}`);
      expect(r.status).toBe(200);
      const j = await body(r);
      expect([j.data, j.meta.counts]).toEqual([[], ZERO]);
    }
    expect((await body(await history(who, `?ticket_id=${randomUUID()}`))).data).toEqual([]);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [ticketId]);
    expect((await body(await history(who, `?ticket_id=${ticketId}`))).data).toEqual([]);
    for (const bad of ["abc", "EG-1", `${randomUUID()},${randomUUID()}`]) {
      const r = await history(who, `?ticket_id=${encodeURIComponent(bad)}`);
      expect(r.status, bad).toBe(422);
      const j = (await json(r)) as unknown as { details: { field: string }[] };
      expect(j.details.map((x) => x.field)).toEqual(["ticket_id"]);
    }
  });
});
