// v1.0.4 K-1449「チケットの一覧の口 listTickets に、種別と担当者を複数で絞る kind_ids・assignee_ids を足す（検索条件の帯の複数選び・D-128.195・D-128.196）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1449-API-…）は 11_tickets/K-1449.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。土台は K-472 の list.harness.ts。
//
// 試験が決める形：
//   GET /api/v1/tickets?kind_ids=<uuid>[,<uuid>…]・assignee_ids=<uuid>[,<uuid>…]：uuid をコンマでつなぐ（1〜8 個・空白なし）。
//     欄の中は どれか（OR）・欄どうしとほかの絞り込みは AND。1 個のときは前の kind_id・assignee_id と同じ答え。前の kind_id・assignee_id は 1 個のまま残る（一緒に付けたら AND）。
//     uuid でない要素・空の要素は入口が 422（欄 kind_ids・理由 uuid）。届いた要素が 9 個以上なら 422（重なりをまとめる前に数える）。8 個までの同じ uuid の重なり・大文字小文字の違いは 1 つにまとめる。空の値（kind_ids=）は指定なし。
//     無い・別の会社の uuid は 422 にせず何にも当たらない。行の守り（見えるグループ）・数の札は前のまま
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
/** タスクでない種別を 2 つ（種の会社は 3 つ以上の種別を持つ） */
const others = (w: World) => w.kinds.filter((k) => k.id !== w.task.id);

beforeAll(async () => {
  f = await setupList();
}, 60_000);
afterAll(async () => {
  await f?.close();
});

describe("種別と担当者を複数で絞る（kind_ids・assignee_ids）", () => {
  it("K1449-API-001 1 個：kind_ids=<タスク> は kind_id=<タスク> と同じ答え（並びも）・assignee_ids=<山田> は assignee_id=<山田> と同じ答え", async () => {
    const w = await world();
    const [other] = others(w);
    expect(other, "種別が 2 つ以上ある会社の種").toBeTruthy();
    const a = await make(w);
    const b = await make(w, { assignee: w.mate });
    await setCols(f, b.id, { kind_id: other!.id });
    expect(ids(await L(w, `view=all&kind_ids=${w.task.id}`))).toEqual(ids(await L(w, `view=all&kind_id=${w.task.id}`)));
    expect(ids(await L(w, `view=all&kind_ids=${w.task.id}`))).toEqual([a.id]);
    expect(ids(await L(w, `view=all&assignee_ids=${w.mate.id}`))).toEqual(
      ids(await L(w, `view=all&assignee_id=${w.mate.id}`)),
    );
    expect(ids(await L(w, `view=all&assignee_ids=${w.mate.id}`))).toEqual([b.id]);
  });

  it("K1449-API-002 並べた種別は OR・ほかの絞り込みとは AND：kind_ids=<タスク>,<2 つ目> は 2 つの種別のチケット（3 つ目の種別は出ない）・stage_id（作業中）と一緒なら作業中の分だけ", async () => {
    const w = await world();
    const [k2, k3] = others(w);
    expect(k3, "種別が 3 つ以上ある会社の種").toBeTruthy();
    const [a, b, c, d] = [await make(w), await make(w), await make(w), await make(w)];
    await setCols(f, b.id, { kind_id: k2!.id });
    await setCols(f, c.id, { kind_id: k3!.id });
    await setCols(f, d.id, { kind_id: k2!.id });
    expect(set(ids(await L(w, `view=all&kind_ids=${w.task.id},${k2!.id}`)))).toEqual(set([a.id, b.id, d.id]));
    const doing = await setStage(f, b.id, "doing");
    await setStage(f, c.id, "doing");
    expect(ids(await L(w, `view=all&kind_ids=${w.task.id},${k2!.id}&stage_id=${doing}`))).toEqual([b.id]);
  });

  it("K1449-API-003 並べた担当者は OR：assignee_ids=<高本>,<山田> は 2 人の分（3 人目の分は出ない）・自分に関わるもの（view=mine）と一緒なら自分に関わる分だけ", async () => {
    const w = await world();
    const third = await f.person(w.tenantId, w.root, { name: "鈴木", ticketAbility: "edit" });
    const mine = await make(w);
    const mates = await make(w, { assignee: w.mate });
    const thirds = await make(w, { assignee: third });
    expect(set(ids(await L(w, `view=all&assignee_ids=${w.me.id},${w.mate.id}`)))).toEqual(set([mine.id, mates.id]));
    expect(ids(await L(w, `view=all&assignee_ids=${w.me.id},${w.mate.id}`))).not.toContain(thirds.id);
    expect(ids(await L(w, `view=mine&assignee_ids=${w.me.id},${w.mate.id}`))).toEqual([mine.id]);
  });

  it("K1449-API-004 欄どうしは AND：kind_ids=<タスク>,<2 つ目> と assignee_ids=<山田> を一緒に付けると、2 つの種別のうち山田の分だけ。前の kind_id と kind_ids を一緒に付けたら両方に合う分だけ", async () => {
    const w = await world();
    const [k2] = others(w);
    const a = await make(w);
    const b = await make(w, { assignee: w.mate });
    const c = await make(w, { assignee: w.mate });
    await setCols(f, c.id, { kind_id: k2!.id });
    expect(set(ids(await L(w, `view=all&kind_ids=${w.task.id},${k2!.id}&assignee_ids=${w.mate.id}`)))).toEqual(
      set([b.id, c.id]),
    );
    expect(ids(await L(w, `view=all&kind_id=${k2!.id}&kind_ids=${w.task.id},${k2!.id}`))).toEqual([c.id]);
    expect(ids(await L(w, `view=all&assignee_id=${w.me.id}&assignee_ids=${w.mate.id}`))).toEqual([]);
    expect(ids(await L(w, `view=all&kind_ids=${w.task.id}`))).toContain(a.id);
  });

  it("K1449-API-005 形：9 個は 422（欄 kind_ids・assignee_ids・届いた要素の数で数える＝同じ uuid を 9 つ並べても 422）・8 個は 200・8 個までの同じ uuid の重なりと大文字小文字の違いは 1 つ（答えは 1 個と同じ）・uuid でない要素と空の要素は 422（理由 uuid）・空の値は指定なし", async () => {
    const w = await world();
    const t = await make(w);
    const nine = Array.from({ length: 9 }, () => randomUUID()).join(",");
    const eight = [w.task.id, ...Array.from({ length: 7 }, () => randomUUID())].join(",");
    for (const name of ["kind_ids", "assignee_ids"]) {
      const r = await list(f, w.me, `view=all&${name}=${nine}`);
      expect(r.status, `${name} 9 個`).toBe(422);
      expect(await fieldsOf(r), `${name} 9 個`).toContain(name);
      for (const bad of [`${w.task.id},not-a-uuid`, `${w.task.id},,${w.me.id}`]) {
        const b = await list(f, w.me, `view=all&${name}=${bad}`);
        expect(b.status, `${name}=${bad}`).toBe(422);
        expect(await fieldsOf(b), `${name}=${bad}`).toContain(name);
      }
      expect(ids(await L(w, `view=all&${name}=`)), `${name}=（空）`).toEqual([t.id]);
    }
    expect(ids(await L(w, `view=all&kind_ids=${eight}`))).toEqual([t.id]);
    const one = ids(await L(w, `view=all&assignee_ids=${w.me.id}`));
    expect(ids(await L(w, `view=all&assignee_ids=${w.me.id},${w.me.id}`))).toEqual(one);
    expect(ids(await L(w, `view=all&assignee_ids=${w.me.id.toUpperCase()},${w.me.id}`))).toEqual(one);
    const sameNine = await list(f, w.me, `view=all&assignee_ids=${Array.from({ length: 9 }, () => w.me.id).join(",")}`);
    expect(sameNine.status, "同じ uuid を 9 つ").toBe(422);
    expect(await fieldsOf(sameNine), "同じ uuid を 9 つ").toContain("assignee_ids");
  });

  it("K1449-API-006 無い uuid・別の会社の種別と人は 422 にせず 0 件（在るかを漏らさない）・その会社の人からは出る", async () => {
    const w = await world();
    const o = await world("OT");
    await make(w);
    const theirs = await make(o);
    for (const q of [
      `kind_ids=${randomUUID()}`,
      `kind_ids=${o.task.id}`,
      `assignee_ids=${o.me.id}`,
      `assignee_ids=${randomUUID()},${o.mate.id}`,
    ]) {
      const p = await L(w, `view=all&${q}`);
      expect(ids(p), q).toEqual([]);
      expect(p.meta.next_cursor, q).toBeNull();
    }
    expect(ids(await listOk(f, o.me, `view=all&kind_ids=${o.task.id}&assignee_ids=${o.me.id}`))).toEqual([theirs.id]);
  });

  it("K1449-API-007 続きの鍵で読んでも同じ集まり：2 人の担当 3 件と 3 人目の 2 件で assignee_ids=<高本>,<山田>・limit=1 を最後まで読むと 3 件だけ・重なりも抜けも無い", async () => {
    const w = await world();
    const third = await f.person(w.tenantId, w.root, { name: "鈴木", ticketAbility: "edit" });
    const want = [await make(w), await make(w, { assignee: w.mate }), await make(w)];
    await make(w, { assignee: third });
    await make(w, { assignee: third });
    const got = await readAll(f, w.me, `view=all&assignee_ids=${w.me.id},${w.mate.id}`, 1);
    expect(got.length).toBe(3);
    expect(set(got)).toEqual(set(want.map((x) => x.id)));
  });

  it("K1449-API-008 カレンダーとガントの形と一緒に使える：期限の範囲と並び（due_from・due_to・sort=due_on）・ガントの欄（fields=start_on）・期限なし（due=none・done=false）のどれでも、並べた担当者で絞れる", async () => {
    const w = await world();
    const inMe = await make(w, { due: jst(5) });
    const inMate = await make(w, { due: jst(6), assignee: w.mate });
    const third = await f.person(w.tenantId, w.root, { name: "鈴木", ticketAbility: "edit" });
    await make(w, { due: jst(5), assignee: third });
    const who = `assignee_ids=${w.me.id},${w.mate.id}`;
    const cal = await L(w, `view=all&${who}&due_from=${jst(1)}&due_to=${jst(10)}&sort=due_on`);
    expect(ids(cal)).toEqual([inMe.id, inMate.id]);
    const gantt = await L(w, `view=all&${who}&kind_ids=${w.task.id}&due_from=${jst(1)}&fields=start_on&sort=due_on`);
    expect(ids(gantt)).toEqual([inMe.id, inMate.id]);
    expect("start_on" in gantt.data[0]!).toBe(true);
    const none = await make(w, { assignee: w.mate });
    await setCols(f, none.id, { due_on: null });
    const noneThird = await make(w, { assignee: third });
    await setCols(f, noneThird.id, { due_on: null });
    expect(ids(await L(w, `view=all&${who}&due=none&done=false`))).toEqual([none.id]);
  });

  it("K1449-API-009 守り：見えないグループのチケットは並べた担当者で絞っても出ない（見られる人には出る）・数の札（view=mine の 1 回目）は kind_ids・assignee_ids を見ない", async () => {
    const w = await world();
    const grp = await outsideGroup(f, w);
    const acct = await f.person(w.tenantId, grp, { name: "経理の人", ticketAbility: "edit" });
    const hidden = await make({ ...w, me: acct }, { scope: grp, assignee: acct, title: "見えない" });
    const mine = await make(w);
    expect(ids(await L(w, `view=all&assignee_ids=${w.me.id},${acct.id}`))).toEqual([mine.id]);
    expect(ids(await listOk(f, acct, `view=all&assignee_ids=${w.me.id},${acct.id}`))).toContain(hidden.id);
    const plain = (await L(w, "view=mine")).meta.counts;
    expect(plain).toBeTruthy();
    expect((await L(w, `view=mine&kind_ids=${w.task.id}&assignee_ids=${w.mate.id}`)).meta.counts).toEqual(plain);
  });
});
