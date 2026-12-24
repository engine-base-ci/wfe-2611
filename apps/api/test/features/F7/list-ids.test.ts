// v1.0.7 K-1592「ガントを絞り込みの全件・開始から期限までの期間で出し、外れた親を薄く残す」のうち、一覧の口 listTickets に足す ids の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1592-API-…）は 11_tickets/K-1592.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。土台は K-472 の list.harness.ts（K-1449 の list-multi.test.ts と同じ形）。
//
// 試験が決める形：
//   GET /api/v1/tickets?ids=<uuid>[,<uuid>…]：チケットの id をコンマでつなぐ（1〜100 個・空白なし）。頼んだ id のチケットだけ（答えの形は一覧の行と同じ・fields も効く）。
//     ほかの欄とは AND。uuid でない要素・空の要素は 422（欄 ids・理由 uuid）。届いた要素が 101 個以上なら 422（重なりをまとめる前に数える）。
//     100 個までの同じ uuid の重なり・大文字小文字の違いは 1 つにまとめる。空の値（ids=）は指定なし。
//     無い・消した・見えないグループ・別の会社の id は 422 にせず出さない（在るかを漏らさない）。数の札（view=mine の 1 回目）は ids を見ない
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  fieldsOf,
  ids,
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

beforeAll(async () => {
  f = await setupList();
}, 60_000);
afterAll(async () => {
  await f?.close();
});

describe("チケットの id を並べて引く（ids）", () => {
  it("K1592-API-001 頼んだ id のチケットだけ：3 件のうち 2 件の id を並べると、その 2 件だけ（並べた順でなく一覧の並び）・1 個なら 1 件。答えの行の形は一覧と同じ（parent_ticket_id・depth・fields=start_on の start_on）", async () => {
    const w = await world();
    const parent = await make(w, { title: "新料金プランの公開" });
    const a = await make(w, { parent: parent.id });
    const b = await make(w);
    await setCols(f, parent.id, { start_on: "2026-11-02" });
    expect(set(ids(await L(w, `view=all&ids=${a.id},${parent.id}`)))).toEqual(set([a.id, parent.id]));
    expect(ids(await L(w, `view=all&ids=${b.id}`))).toEqual([b.id]);
    const p = await L(w, `view=all&ids=${parent.id},${a.id}&fields=start_on&sort=due_on`);
    const row = p.data.find((x) => x.id === a.id)!;
    expect(row.parent_ticket_id).toBe(parent.id);
    expect(row.depth).toBe(2);
    expect((p.data.find((x) => x.id === parent.id) as unknown as Record<string, unknown>)["start_on"]).toBe(
      "2026-11-02",
    );
  });

  it("K1592-API-002 ほかの欄とは AND：ids に 2 件を並べ、done=false を付けると完了の分は出ない・q を付けると題名が合う分だけ・view=mine なら自分に関わる分だけ", async () => {
    const w = await world();
    const mine = await make(w, { title: "請求書の様式" });
    const mates = await make(w, { title: "料金表の文言", assignee: w.mate });
    const done = await make(w, { title: "請求書の項目" });
    await setStage(f, done.id, "done");
    const all = `${mine.id},${mates.id},${done.id}`;
    expect(set(ids(await L(w, `view=all&ids=${all}&done=false`)))).toEqual(set([mine.id, mates.id]));
    expect(set(ids(await L(w, `view=all&ids=${all}&q=${encodeURIComponent("請求書")}`)))).toEqual(
      set([mine.id, done.id]),
    );
    expect(ids(await L(w, `view=mine&ids=${mates.id}`))).toEqual([]);
  });

  it("K1592-API-003 形：101 個は 422（欄 ids・届いた要素の数で数える＝同じ uuid を 101 並べても 422）・100 個は 200・100 個までの重なりと大文字小文字の違いは 1 つ（答えは 1 個と同じ）・uuid でない要素と空の要素は 422（欄 ids）・空の値は指定なし", async () => {
    const w = await world();
    const t = await make(w);
    const many = (n: number) => [t.id, ...Array.from({ length: n - 1 }, () => randomUUID())].join(",");
    const over = await list(f, w.me, `view=all&ids=${many(101)}`);
    expect(over.status, "101 個").toBe(422);
    expect(await fieldsOf(over), "101 個").toContain("ids");
    expect(ids(await L(w, `view=all&ids=${many(100)}`)), "100 個").toEqual([t.id]);
    const sameOver = await list(f, w.me, `view=all&ids=${Array.from({ length: 101 }, () => t.id).join(",")}`);
    expect(sameOver.status, "同じ uuid を 101").toBe(422);
    expect(await fieldsOf(sameOver), "同じ uuid を 101").toContain("ids");
    expect(ids(await L(w, `view=all&ids=${t.id},${t.id}`))).toEqual([t.id]);
    expect(ids(await L(w, `view=all&ids=${t.id.toUpperCase()},${t.id}`))).toEqual([t.id]);
    for (const bad of [`${t.id},not-a-uuid`, `${t.id},,${t.id}`, "EG-1"]) {
      const r = await list(f, w.me, `view=all&ids=${bad}`);
      expect(r.status, `ids=${bad}`).toBe(422);
      expect(await fieldsOf(r), `ids=${bad}`).toContain("ids");
    }
    expect(ids(await L(w, "view=all&ids=")), "ids=（空）").toEqual([t.id]);
  });

  it("K1592-API-004 守り：無い id・消した id・別の会社の id・見えないグループの id は 422 にせず出さない（在るかを漏らさない）。見えないグループの id はそのグループの人からは出る", async () => {
    const w = await world();
    const o = await world("OT");
    const mine = await make(w);
    const gone = await make(w);
    await setCols(f, gone.id, { deleted_at: new Date() });
    const theirs = await make(o);
    const grp = await outsideGroup(f, w);
    const acct = await f.person(w.tenantId, grp, { name: "経理の人", ticketAbility: "edit" });
    const hidden = await make({ ...w, me: acct }, { scope: grp, assignee: acct, title: "見えない親" });
    const p = await L(w, `view=all&ids=${mine.id},${randomUUID()},${gone.id},${theirs.id},${hidden.id}`);
    expect(ids(p)).toEqual([mine.id]);
    expect(p.meta.next_cursor).toBeNull();
    expect(ids(await listOk(f, acct, `view=all&ids=${hidden.id}`))).toEqual([hidden.id]);
    expect(ids(await listOk(f, o.me, `view=all&ids=${theirs.id},${mine.id}`))).toEqual([theirs.id]);
  });

  it("K1592-API-005 続きの鍵で読んでも同じ集まり：5 件の id を並べ limit=2 で最後まで読むと 5 件・重なりも抜けも無い。数の札（view=mine の 1 回目）は ids を見ない", async () => {
    const w = await world();
    const want = [await make(w), await make(w), await make(w), await make(w), await make(w)];
    await make(w);
    const got = await readAll(f, w.me, `view=all&ids=${want.map((x) => x.id).join(",")}`, 2);
    expect(got.length).toBe(5);
    expect(set(got)).toEqual(set(want.map((x) => x.id)));
    const plain = (await L(w, "view=mine")).meta.counts;
    expect(plain).toBeTruthy();
    expect((await L(w, `view=mine&ids=${want[0]!.id}`)).meta.counts).toEqual(plain);
  });
});
