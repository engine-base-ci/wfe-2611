// K-1631「依頼を受けてチケットにする道でも、開始日が空なら登録日」の試験（口と DB・本物の Postgres）。
// 名前の頭の行 ID（K1631-API-001〜003・K1631-DB-001）は 11_tickets/K-1631.md の表のマスに 1 対 1 で結ぶ。複製の子の行（004・005）は apps/api/test/features/F4/k1631-duplicate-children-start.test.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   「今日」は口が受けた時の todayJst()（D-128.130・K-1605 と同じ）。試験の中で日本の 0 時をまたいでも落ちないよう、口を呼ぶ前と後の todayJst() のどちらかに合えばよい。
//   道具は requests-world.ts（K-892）。口の振る舞いは apps/api/src/hooks/client-requests-accept.ts の register（K-894 の試験と同じ土台）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { todayJst } from "../../../src/features/F4/create-ticket/input.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";
import { jstDay } from "../../jst-clock.js";
import { asJson, guest, n, request, useHooks, world, type Json, type RW } from "./requests-world.js";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture([]);
  await useHooks(f, "client-requests-accept");
}, 60_000);
afterAll(async () => {
  await f?.close();
});

const accept = (id: string, body: unknown, p: Person) =>
  f.req("POST", `/client_requests/${id}/accept`, { body, headers: f.as(p, "member") });
const okBody = (w: RW, o: Json = {}): Json => ({
  assignee_member_id: w.staff.id,
  due_on: jstDay(5),
  scope_id: w.reqScope,
  ...o,
});
const tickets = (w: RW) => n(f, "select count(*) as n from tickets where tenant_id = $1", [w.tenantId]);
const datesOf = async (id: unknown) =>
  (
    await f.admin.query<{ start_on: string | null; due_on: string | null }>(
      "select start_on::text as start_on, due_on::text as due_on from tickets where id = $1",
      [id],
    )
  ).rows[0]!;
const fieldsOf = (j: Json) => ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
async function setup(tag: string): Promise<{ w: RW; rid: string }> {
  const w = await world(f, `K1631 ${tag}`);
  const a = await guest(f, w, "山田", w.gA);
  const rid = await request(f, w, w.gA, a, { title: "見積もりの依頼", body: "見積もりをください" });
  return { w, rid };
}
/** 口を呼び、呼ぶ前と後の日本の暦の今日を一緒に返す（0 時をまたいだ時はどちらかに合えばよい） */
async function acceptAround(rid: string, body: Json, p: Person): Promise<{ id: unknown; days: string[] }> {
  const before = todayJst();
  const r = await accept(rid, body, p);
  const after = todayJst();
  expect(r.status, await r.clone().text()).toBe(201);
  return { id: ((await asJson(r)).data as Json)["ticket_id"], days: [before, after] };
}

describe("K-1631 依頼を受ける道の開始日（acceptClientRequest）", () => {
  it("K1631-API-001 受けてできたチケットの開始日は日本の暦の今日（登録日）・期限は送った日のまま", async () => {
    const { w, rid } = await setup("001");
    const made = await acceptAround(rid, okBody(w), w.boss);
    const d = await datesOf(made.id);
    expect(made.days).toContain(d.start_on);
    expect(d.due_on).toBe(jstDay(5));
  });

  it("K1631-API-002 期限が今日より前でも 201 のまま・開始日は空（期限より後にしない）。期限が今日ちょうどなら開始日は今日", async () => {
    const past = await setup("002 past");
    // 2 日前：試験の途中で日本の 0 時をまたいでも、必ず今日より前
    const made = await acceptAround(past.rid, okBody(past.w, { due_on: jstDay(-2) }), past.w.boss);
    expect(await datesOf(made.id)).toEqual({ start_on: null, due_on: jstDay(-2) });

    const same = await setup("002 today");
    const before = todayJst();
    const r = await accept(same.rid, okBody(same.w, { due_on: before }), same.w.boss);
    expect(r.status, await r.clone().text()).toBe(201);
    const d = await datesOf(((await asJson(r)).data as Json)["ticket_id"]);
    expect(d.due_on).toBe(before);
    // 口が受けた時に日付が変わっていれば（0 時またぎ）期限が今日より前になり空。そうでなければ今日
    expect([before, null]).toContain(d.start_on);
    if (todayJst() === before) expect(d.start_on).toBe(before);
  });

  it("K1631-API-003 期限なし・担当なしは今までどおり 422（欄 due_on・assignee_member_id）で何も作られない。体に start_on を送ると 422（知らない欄）", async () => {
    const { w, rid } = await setup("003");
    const before = await tickets(w);
    const noDue = await accept(rid, { assignee_member_id: w.staff.id, scope_id: w.reqScope }, w.boss);
    expect(noDue.status).toBe(422);
    expect(fieldsOf(await asJson(noDue))).toContain("due_on");
    const noAssignee = await accept(rid, { due_on: jstDay(5), scope_id: w.reqScope }, w.boss);
    expect(noAssignee.status).toBe(422);
    expect(fieldsOf(await asJson(noAssignee))).toContain("assignee_member_id");
    expect((await accept(rid, okBody(w, { start_on: jstDay(1) }), w.boss)).status).toBe(422);
    expect(await tickets(w)).toBe(before);
    const state = await f.admin.query<{ s: string }>("select state as s from client_requests where id = $1", [rid]);
    expect(state.rows[0]!.s).toBe("new");
  });

  it("K1631-DB-001 app.client_request_accept：体の start_on をそのままチケットに書く。鍵が無ければ空（DB は今日を作らない）", async () => {
    const call = async (w: RW, rid: string, p: Json) => {
      const ctx: TenantContext = { tenantId: w.tenantId, userId: w.boss.id, role: "member", stepUpAt: null };
      const v = await withTenant(
        f.pool,
        ctx,
        async (cl) =>
          (
            await cl.query<{ v: Json }>("select app.client_request_accept($1, $2::jsonb) as v", [
              rid,
              JSON.stringify(p),
            ])
          ).rows[0]!.v,
      );
      expect(v["ok"], JSON.stringify(v)).toBe(true);
      return v["ticket_id"];
    };
    const sent = await setup("DB-001 sent");
    const withStart = await call(sent.w, sent.rid, okBody(sent.w, { due_on: jstDay(9), start_on: jstDay(3) }));
    expect(await datesOf(withStart)).toEqual({ start_on: jstDay(3), due_on: jstDay(9) });
    const none = await setup("DB-001 none");
    const without = await call(none.w, none.rid, okBody(none.w, { due_on: jstDay(9) }));
    expect(await datesOf(without)).toEqual({ start_on: null, due_on: jstDay(9) });
  });
});
