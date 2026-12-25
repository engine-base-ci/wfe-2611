// K-1702（T-67）：getMember に足した物の口の試験（本物の DB・本物の行の守り・土台 admin.harness.ts）。
//   件数は、開いた人がチケットの一覧をその人で絞ったときの数と同じ。見えない分は hidden（件数だけ）。写真（photo_url）と会社そのもののグループ（company_scope_id）は、ある人・ある会社だけ
import { describe, expect, it } from "vitest";
import { setupAdmin, type Person, type World } from "./admin.harness.js";

const h = setupAdmin();
const TODAY = "(now() at time zone 'Asia/Tokyo')::date";
type D = { member: Record<string, unknown>; assigned: Record<string, number>; groups: { id: string }[] };

const read = async (p: Person, id: string): Promise<D> => {
  const r = await h.call(p, "GET", `/members/${id}`);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await h.json(r)).data as unknown as D;
};
/** チケットの一覧を、画面のボタンと同じ条件で読んだ数 */
const listed = async (p: Person, id: string, extra = ""): Promise<number> => {
  const r = await h.call(p, "GET", `/tickets?view=all&assignee_ids=${id}&done=false${extra}`);
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await r.json()) as { data: unknown[] }).data.length;
};
async function tickets(w: World): Promise<void> {
  await h.ticket(w, { assignee: w.member, scope: w.jd, dueSql: `${TODAY} + 3` });
  await h.ticket(w, { assignee: w.member, scope: w.jd, dueSql: `${TODAY} - 1` });
  await h.ticket(w, { assignee: w.member, scope: w.jd, dueSql: `${TODAY} - 9`, completed: true });
  await h.ticket(w, { assignee: w.member, scope: w.ac, dueSql: `${TODAY} - 2` });
  await h.ticket(w, { assignee: w.mgr, scope: w.jd, dueSql: `${TODAY} - 2` });
}

describe("K-1702 メンバーの 1 人の画面に足した物（getMember）", () => {
  it("K1702-API-001 担当と期限切れの数は、開いた人の一覧の数と同じ。全部見える管理者には hidden が付かない", async () => {
    await h.ready();
    const w = await h.world();
    await tickets(w);
    const { assigned } = await read(w.admin, w.member.id);
    expect(assigned).toEqual({ tickets: 3, overdue: 2, stuck: 0, handing: 0 });
    expect(assigned["tickets"]).toBe(await listed(w.admin, w.member.id));
    expect(assigned["overdue"]).toBe(await listed(w.admin, w.member.id, "&overdue=true"));
  });

  it("K1702-API-002 受託開発にいる管理者（経理が見えない）：数は自分の一覧と同じ 2・1 で、見えない分は hidden 1（件数だけ・題名もグループの名前も返さない）", async () => {
    await h.ready();
    const w = await h.world();
    await tickets(w);
    const jdAdmin = await h.make(w, "jd-admin", "受託の管理者", { role: "admin", scope: w.jd });
    const d = await read(jdAdmin, w.member.id);
    expect(d.assigned).toEqual({ tickets: 2, overdue: 1, stuck: 0, handing: 0, hidden: 1 });
    expect(d.assigned["tickets"]).toBe(await listed(jdAdmin, w.member.id));
    expect(d.assigned["overdue"]).toBe(await listed(jdAdmin, w.member.id, "&overdue=true"));
    expect(JSON.stringify(d.assigned)).not.toMatch(/試験のチケット|経理/);
  });

  it("K1702-API-003 会社そのもののグループ（親も番号の頭も無い）がある会社だけ member.company_scope_id が付き、所属の行の id と一致する。無い会社には鍵が無い", async () => {
    await h.ready();
    const w = await h.world();
    expect((await read(w.admin, w.member.id)).member).not.toHaveProperty("company_scope_id");
    const top = (
      await h.one<{ id: string }>("insert into scopes (tenant_id, name) values ($1, '会社') returning id", [w.tenantId])
    ).id;
    const p = await h.make(w, "company-only", "会社だけの人", { scope: top, groupRole: "viewer" });
    const d = await read(w.admin, p.id);
    expect(d.member["company_scope_id"]).toBe(top);
    expect(d.groups.map((x) => x.id)).toEqual([top]);
  });

  it("K1702-API-004 見る権限の無い人（メンバー）には前と同じ 403 で、数も写真も返らない。別の会社の人は 404", async () => {
    await h.ready();
    const w = await h.world();
    await tickets(w);
    const denied = await h.call(w.mgr, "GET", `/members/${w.member.id}`);
    expect(denied.status).toBe(403);
    expect(await denied.text()).not.toMatch(/tickets|hidden|photo_url/);
    expect((await h.call(w.admin, "GET", `/members/${w.outsider.id}`)).status).toBe(404);
  });
});
