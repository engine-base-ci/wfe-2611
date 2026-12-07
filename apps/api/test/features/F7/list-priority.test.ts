// v1.0.4 K-1429「チケットの一覧の口 listTickets に優先度の絞り込み priority= を足す（一覧・カレンダー・ガントが同じ口で絞る）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1429-API-…）は 11_tickets/K-1429.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。土台は K-472 の list.harness.ts。
//
// 試験が決める形（代表の答え answer=bdc9822bb780・D-150.62。表 ticket_priorities は K-1422）:
//   GET /api/v1/tickets?priority=<key>[,<key>…]：会社の優先度のマスタの key をコンマでつなぐ（1〜8 個・各 ^[a-z0-9-]{1,40}$・空白なし）。
//     並べた key のどれか（OR）・ほかの絞り込みとは AND。無い key・消した段の key・別の会社の key は 422 にせず何にも当たらない（在るかを漏らさない）。
//     形の外（大文字・空の要素・9 個以上・空白・41 字）は 422（欄 priority）。空の値（priority=）はほかの欄と同じく指定なし。続きの鍵（cursor）で続けて読んでも同じ集まり
//   段の名前は見ない（key で絞る）。行の守り（見えるグループ）はそのまま
// チケットの priority は管理の接続で直に入れる（setCols は引き金を止めて書く）。会社の段は DB に直に足す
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
/** チケットの優先度を直に入れる。入れる前に、その key が会社の生きた段に在ることを確かめる（優先度のマスタ〔K-1422〕が前提。
 *  表が無い木〔実装の前〕では、この確かめが試験の本体で落ちる＝準備の誤りにしない。低などの新しい key を tickets の古い check に当てない） */
async function prio(id: string, priority: string, reason: string | null = null): Promise<void> {
  const live = await f.admin.query(
    "select 1 from ticket_priorities p join tickets t on t.tenant_id = p.tenant_id where t.id = $1 and p.key = $2 and p.deleted_at is null",
    [id, priority],
  );
  expect(live.rowCount, `会社に段 ${priority} が在る`).toBe(1);
  await setCols(f, id, { priority, priority_reason: reason });
}
const addPrio = (w: World, key: string, name: string, deleted = false) =>
  f.admin.query(
    `insert into ticket_priorities (tenant_id, key, name, color_key, dir, reason_required, position, deleted_at)
     values ($1, $2, $3, 'plum', 'up2', false, 40, $4)`,
    [w.tenantId, key, name, deleted ? new Date().toISOString() : null],
  );

beforeAll(async () => {
  f = await setupList();
}, 60_000);
afterAll(async () => {
  await f?.close();
});

describe("優先度で絞る（priority=）", () => {
  it("K1429-API-001 1 つの key：priority=low は低のチケットだけ・priority=mid は中だけ（作ったまま＝中も入る）・答えの形は前と同じ", async () => {
    const w = await world();
    const low = await make(w, { title: "低い" });
    const high = await make(w, { title: "高い" });
    const mid = await make(w, { title: "普通" });
    await prio(low.id, "low");
    await prio(high.id, "high", "先方の締め");
    expect(ids(await L(w, "view=all&priority=low"))).toEqual([low.id]);
    expect(ids(await L(w, "view=all&priority=mid"))).toEqual([mid.id]);
    const one = (await L(w, "view=all&priority=high")).data;
    expect(one.map((x) => x.id)).toEqual([high.id]);
    expect(Object.keys(one[0]!).sort()).toEqual(Object.keys((await L(w, "view=all")).data[0]!).sort());
  });
  it("K1429-API-002 並べた key は OR・ほかの絞り込みとは AND：priority=high,low は高と低・stage_id（作業中）と一緒なら作業中の高と低だけ・足した段の key（p-top）でも絞れる", async () => {
    const w = await world();
    await addPrio(w, "p-top", "最優先");
    const [a, b, c, d] = [await make(w), await make(w), await make(w), await make(w)];
    await prio(a.id, "high", "急ぎ");
    await prio(b.id, "low");
    await prio(d.id, "p-top");
    expect(set(ids(await L(w, "view=all&priority=high,low")))).toEqual(set([a.id, b.id]));
    const doing = await setStage(f, b.id, "doing");
    await setStage(f, c.id, "doing");
    expect(ids(await L(w, `view=all&priority=high,low&stage_id=${doing}`))).toEqual([b.id]);
    expect(ids(await L(w, "view=all&priority=p-top"))).toEqual([d.id]);
  });
  it("K1429-API-003 カレンダー（view=all・due_from・due_to・sort=due_on）とガント（fields=start_on）の形と一緒に使える：範囲の中の低だけ・ガントの欄も付く", async () => {
    const w = await world();
    const inLow = await make(w, { due: jst(5) });
    const inMid = await make(w, { due: jst(6) });
    const outLow = await make(w, { due: jst(40) });
    await prio(inLow.id, "low");
    await prio(outLow.id, "low");
    const cal = await L(w, `view=all&priority=low&due_from=${jst(1)}&due_to=${jst(10)}&sort=due_on`);
    expect(ids(cal)).toEqual([inLow.id]);
    expect(ids(cal)).not.toContain(inMid.id);
    const gantt = await L(w, `view=all&priority=low&due_from=${jst(1)}&fields=start_on&sort=due_on`);
    expect(ids(gantt)).toEqual([inLow.id, outLow.id]);
    expect("start_on" in gantt.data[0]!).toBe(true);
  });
  it("K1429-API-004 形の外は 422（欄 priority）・何も返さない：大文字・空の要素・9 個・空白・41 字（空の値は指定なしで 200・8 個は 200）", async () => {
    const w = await world();
    const t = await make(w);
    expect(ids(await L(w, "view=all&priority="))).toEqual([t.id]); // 空の値はほかの絞り込みと同じく「指定なし」
    for (const v of [
      "HIGH",
      "high,,low",
      Array.from({ length: 9 }, (_, i) => `p-${i}`).join(","),
      "high,%20low",
      "a".repeat(41),
    ]) {
      const r = await list(f, w.me, `view=all&priority=${v}`);
      expect(r.status, v).toBe(422);
      expect(await fieldsOf(r), v).toContain("priority");
    }
    expect(
      (await list(f, w.me, `view=all&priority=${Array.from({ length: 8 }, (_, i) => `p-${i}`).join(",")}`)).status,
    ).toBe(200);
  });
  it("K1429-API-005 無い key・消した段の key・別の会社だけに在る key（その会社の人からは出る）は 422 にせず 0 件（在るかを漏らさない）・段の名前（低）では絞らない（形の外で 422）", async () => {
    const w = await world();
    const o = await world("OT");
    await addPrio(w, "p-gone", "消した段", true);
    await addPrio(o, "only-o", "他社だけ");
    const theirs = await make(o, { title: "他社の段のチケット" });
    await prio(theirs.id, "only-o");
    const t = await make(w);
    await prio(t.id, "low");
    expect(ids(await listOk(f, o.me, "view=all&priority=only-o"))).toEqual([theirs.id]); // その会社の人からは出る
    for (const key of ["zzz", "p-gone", "only-o"]) {
      const p = await L(w, `view=all&priority=${key}`);
      expect(ids(p), key).toEqual([]);
      expect(p.meta.next_cursor, key).toBeNull();
    }
    const byName = await list(f, w.me, `view=all&priority=${encodeURIComponent("低")}`);
    expect(byName.status).toBe(422); // 段の名前は形の外（key だけで絞る）
    expect(await fieldsOf(byName)).toContain("priority");
  });
  it("K1429-API-006 続きの鍵で読んでも同じ集まり：低 3 件と中 2 件で priority=low・limit=1 を最後まで読むと低の 3 件だけ・重なりも抜けも無い", async () => {
    const w = await world();
    const lows = [await make(w), await make(w), await make(w)];
    await make(w);
    await make(w);
    for (const x of lows) await prio(x.id, "low");
    const got = await readAll(f, w.me, "view=all&priority=low", 1);
    expect(got.length).toBe(3);
    expect(set(got)).toEqual(set(lows.map((x) => x.id)));
  });
  it("K1429-API-007 守り：見えないグループのチケットは優先度で絞っても出ない（見られる人には出る）・自分に関わるもの（view=mine）と一緒でも自分の分だけ・数の札は priority を見ない", async () => {
    const w = await world();
    const grp = await outsideGroup(f, w);
    const acct = await f.person(w.tenantId, grp, { name: "経理の人", ticketAbility: "edit" });
    const hidden = await make({ ...w, me: acct }, { scope: grp, assignee: acct, title: "見えない" });
    const mine = await make(w, { title: "自分の" });
    const mates = await make(w, { title: "山田の", assignee: w.mate });
    for (const x of [hidden, mine, mates]) await prio(x.id, "low");
    expect(set(ids(await L(w, "view=all&priority=low")))).toEqual(set([mine.id, mates.id]));
    expect(ids(await L(w, "view=mine&priority=low"))).toEqual([mine.id]);
    // 見られる人（経理の人）には出る
    expect(ids(await listOk(f, acct, "view=all&priority=low"))).toContain(hidden.id);
    // 数の札（自分に関わるものの 1 回目）は priority を見ない：priority なしの view=mine と同じ
    const plain = (await L(w, "view=mine")).meta.counts;
    expect(plain).toBeTruthy();
    expect((await L(w, "view=mine&priority=high")).meta.counts).toEqual(plain);
  });
});
