// v1.0.4 K-1494「チケットの一覧の口 listTickets に節目の絞り込み milestone_id=<uuid> を足す（一覧・カレンダー・ガントが同じ口で節目を絞る）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1494-API-…）は 11_tickets/K-1494.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。土台は K-472 の list.harness.ts。
//
// 試験が決める形（決める人の答え answer=64c4dc682019・D-128.212。表 ticket_milestones と tickets.milestone_id は K-1490）:
//   GET /api/v1/tickets?milestone_id=<uuid>：その節目のチケットだけ（1 つ）。ほかの絞り込みとは AND。
//     無い id・消した節目の id・別の会社の節目の id は 422 にせず何にも当たらない（在るかを漏らさない）。uuid でない値は入口の 422（欄 milestone_id）。
//     空の値（milestone_id=）はほかの欄と同じく指定なし。続きの鍵（cursor）で続けて読んでも同じ集まり。行の守り（見えるグループ）はそのまま
// チケットの節目は管理の接続で直に入れる（setCols は引き金を止めて書く）。節目の行は試験の本体の中で DB に直に足す
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  fieldsOf,
  ids,
  jst,
  list,
  listOk,
  make as makeT,
  makeWorld,
  outsideGroup,
  readAll,
  setCols,
  setStage,
  setupList,
  type Fixture,
  type World,
} from "./list.harness.js";

let f: Fixture;
const world = (prefix = "EG") => makeWorld(f, prefix);
const make = (w: World, o: Parameters<typeof makeT>[2] = {}) => makeT(f, w, o);
const L = (w: World, query: string) => listOk(f, w.me, query);
const set = (s: string[]) => new Set(s);
/** 節目を DB に直に足す（K-1491 の口を使わない） */
const addMile = async (w: World, name: string, deleted = false): Promise<string> =>
  (
    await f.admin.query<{ id: string }>(
      `insert into ticket_milestones (tenant_id, name, due_on, position, deleted_at)
       values ($1, $2, '2026-12-25', 10, $3) returning id`,
      [w.tenantId, name, deleted ? new Date().toISOString() : null],
    )
  ).rows[0]!.id;
const mile = (id: string, milestone: string) => setCols(f, id, { milestone_id: milestone });

beforeAll(async () => {
  f = await setupList();
}, 60_000);
afterAll(async () => {
  await f?.close();
});

describe("節目で絞る（milestone_id=）", () => {
  it("K1494-API-001 1 つの節目：milestone_id=<12 月の締め> はその節目のチケットだけ（別の節目・節目なしは出ない）・答えの形は前と同じ", async () => {
    const w = await world();
    const a = await addMile(w, "12 月の締め");
    const b = await addMile(w, "保守契約の更新");
    const inA = await make(w, { title: "締めの分" });
    const inB = await make(w, { title: "更新の分" });
    await make(w, { title: "マイルストーンなし" });
    await mile(inA.id, a);
    await mile(inB.id, b);
    const p = await L(w, `view=all&milestone_id=${a}`);
    expect(ids(p)).toEqual([inA.id]);
    expect(Object.keys(p.data[0]!).sort()).toEqual(Object.keys((await L(w, "view=all")).data[0]!).sort());
    expect(ids(await L(w, `view=all&milestone_id=${b}`))).toEqual([inB.id]);
  });
  it("K1494-API-002 ほかの絞り込みとは AND：段（作業中）と一緒なら作業中のその節目だけ・優先度（高）と一緒なら高のその節目だけ", async () => {
    const w = await world();
    const a = await addMile(w, "12 月の締め");
    const [x, y, z] = [await make(w), await make(w), await make(w)];
    for (const t of [x, y]) await mile(t.id, a);
    const doing = await setStage(f, y.id, "doing");
    await setStage(f, z.id, "doing");
    expect(ids(await L(w, `view=all&milestone_id=${a}&stage_id=${doing}`))).toEqual([y.id]);
    await setCols(f, x.id, { priority: "high", priority_reason: "先方の締め" });
    expect(ids(await L(w, `view=all&milestone_id=${a}&priority=high`))).toEqual([x.id]);
  });
  it("K1494-API-003 カレンダー（due_from・due_to・sort=due_on）とガント（fields=start_on）の形と一緒に使える：範囲の中のその節目だけ・ガントの欄も付く", async () => {
    const w = await world();
    const a = await addMile(w, "12 月の締め");
    const inA = await make(w, { due: jst(5) });
    const inOther = await make(w, { due: jst(6) });
    const outA = await make(w, { due: jst(40) });
    await mile(inA.id, a);
    await mile(outA.id, a);
    const cal = await L(w, `view=all&milestone_id=${a}&due_from=${jst(1)}&due_to=${jst(10)}&sort=due_on`);
    expect(ids(cal)).toEqual([inA.id]);
    expect(ids(cal)).not.toContain(inOther.id);
    const gantt = await L(w, `view=all&milestone_id=${a}&due_from=${jst(1)}&fields=start_on&sort=due_on`);
    expect(ids(gantt)).toEqual([inA.id, outA.id]);
    expect("start_on" in gantt.data[0]!).toBe(true);
  });
  it("K1494-API-004 形の外は 422（欄 milestone_id）・何も返さない：節目の名前・数・コンマで 2 つ（空の値は指定なしで 200）", async () => {
    const w = await world();
    const t = await make(w);
    expect(ids(await L(w, "view=all&milestone_id="))).toEqual([t.id]);
    for (const v of [encodeURIComponent("12 月の締め"), "5", `${randomUUID()},${randomUUID()}`]) {
      const r = await list(f, w.me, `view=all&milestone_id=${v}`);
      expect(r.status, v).toBe(422);
      expect(await fieldsOf(r), v).toContain("milestone_id");
    }
  });
  it("K1494-API-005 無い id・消した節目の id・別の会社の節目の id（その会社の人からは出る）は 422 にせず 0 件（在るかを漏らさない）", async () => {
    const w = await world();
    const o = await world("OT");
    const gone = await addMile(w, "消したマイルストーン", true);
    const theirs = await addMile(o, "他社のマイルストーン");
    const t = await make(o, { title: "他社のマイルストーンのチケット" });
    await mile(t.id, theirs);
    await make(w);
    expect(ids(await listOk(f, o.me, `view=all&milestone_id=${theirs}`))).toEqual([t.id]);
    for (const id of [randomUUID(), gone, theirs]) {
      const p = await L(w, `view=all&milestone_id=${id}`);
      expect(ids(p), id).toEqual([]);
      expect(p.meta.next_cursor, id).toBeNull();
    }
  });
  it("K1494-API-006 続きの鍵で読んでも同じ集まり：その節目 3 件と節目なし 2 件で limit=1 を最後まで読むと節目の 3 件だけ・重なりも抜けも無い", async () => {
    const w = await world();
    const a = await addMile(w, "12 月の締め");
    const inA = [await make(w), await make(w), await make(w)];
    await make(w);
    await make(w);
    for (const x of inA) await mile(x.id, a);
    const got = await readAll(f, w.me, `view=all&milestone_id=${a}`, 1);
    expect(got.length).toBe(3);
    expect(set(got)).toEqual(set(inA.map((x) => x.id)));
  });
  it("K1494-API-007 守り：見えないグループのチケットは節目で絞っても出ない（見られる人には出る）・自分に関わるもの（view=mine）と一緒でも自分の分だけ・数の札は milestone_id を見ない", async () => {
    const w = await world();
    const a = await addMile(w, "12 月の締め");
    const grp = await outsideGroup(f, w);
    const acct = await f.person(w.tenantId, grp, { name: "経理の人", ticketAbility: "edit" });
    const hidden = await make({ ...w, me: acct }, { scope: grp, assignee: acct, title: "見えない" });
    const mine = await make(w, { title: "自分の" });
    const mates = await make(w, { title: "山田の", assignee: w.mate });
    for (const x of [hidden, mine, mates]) await mile(x.id, a);
    expect(set(ids(await L(w, `view=all&milestone_id=${a}`)))).toEqual(set([mine.id, mates.id]));
    expect(ids(await L(w, `view=mine&milestone_id=${a}`))).toEqual([mine.id]);
    expect(ids(await listOk(f, acct, `view=all&milestone_id=${a}`))).toContain(hidden.id);
    const plain = (await L(w, "view=mine")).meta.counts;
    expect(plain).toBeTruthy();
    expect((await L(w, `view=mine&milestone_id=${a}`)).meta.counts).toEqual(plain);
  });
  it("K1494-API-008 カレンダーとガントの「期限が決まっていない」の読み（due=none・done=false）と一緒：その節目の期限なしだけ（別の節目の期限なし・その節目の期限あり・節目なしの期限なしは出ない）", async () => {
    const w = await world();
    const a = await addMile(w, "12 月の締め");
    const b = await addMile(w, "保守契約の更新");
    const aNone = await make(w, { title: "締めの期限なし" });
    const bNone = await make(w, { title: "更新の期限なし" });
    const aDue = await make(w, { title: "締めの期限あり", due: jst(5) });
    const plainNone = await make(w, { title: "マイルストーンなしの期限なし" });
    await setCols(f, aNone.id, { milestone_id: a, due_on: null });
    await setCols(f, bNone.id, { milestone_id: b, due_on: null });
    await mile(aDue.id, a);
    await setCols(f, plainNone.id, { due_on: null });
    expect(ids(await L(w, `view=all&milestone_id=${a}&due=none&done=false`))).toEqual([aNone.id]);
  });
});
