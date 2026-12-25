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
  expectUnreadableCursor,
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

describe("K-1592 一覧の並び：期限の新しい順（sort=due_on_desc）", () => {
  /** 期限 due（null は期限なし）・更新の時刻 at のチケットを 1 件作る */
  const dated = async (w: World, due: string | null, at: string): Promise<string> => {
    const t = await make(w);
    // 作る口は開始日に登録日を入れる（K-1605）。決まった日の期限を直に置く準備では開始日も空にする（表の check start_on <= due_on）
    await setCols(f, t.id, { due_on: due, start_on: null, updated_at: at });
    return t.id;
  };

  it("K1592-API-006 sort=due_on_desc：期限の新しい順・期限の無いものは最後・同じ期限は更新の新しい順 → id。ほかの欄とは AND（done=true を付けると完了の分だけが同じ順）。sort=due_on（近い順）は変わらない", async () => {
    const w = await world();
    const a = await dated(w, "2026-12-05", "2026-11-01T00:00:00Z");
    const b = await dated(w, "2026-12-01", "2026-11-02T00:00:00Z");
    const c = await dated(w, null, "2026-11-09T00:00:00Z");
    const d = await dated(w, "2026-12-05", "2026-11-05T00:00:00Z");
    const e = await dated(w, "2026-12-20", "2026-11-03T00:00:00Z");
    expect(ids(await L(w, "view=all&sort=due_on_desc"))).toEqual([e, d, a, b, c]);
    expect(ids(await L(w, "view=mine&sort=due_on_desc"))).toEqual([e, d, a, b, c]);
    expect(ids(await L(w, "view=all&sort=due_on"))).toEqual([b, d, a, e, c]);
    await setStage(f, a, "done");
    await setStage(f, b, "done");
    await setStage(f, c, "done");
    // 段を替えると更新の時刻が動くので、並びは期限の違う物と期限の無い物で見る（a・b・c）
    expect(ids(await L(w, "view=all&sort=due_on_desc&done=true"))).toEqual([a, b, c]);
    expect(ids(await L(w, "view=all&sort=due_on_desc&done=false"))).toEqual([e, d]);
  });

  it("K1592-API-007 sort=due_on_desc の続きの鍵：同じ期限が続く 3 件・違う期限 2 件・期限の無い 2 件を limit=2 で最後まで読むと 7 件・重なりも抜けも無く、1 回で読んだ順と同じ。sort=due_on の鍵を sort=due_on_desc に付けると 409・E-LST-001（逆も）", async () => {
    const w = await world();
    const at = "2026-11-05T00:00:00.123456Z";
    const same = [await dated(w, "2026-12-30", at), await dated(w, "2026-12-30", at), await dated(w, "2026-12-30", at)];
    const other = [await dated(w, "2027-01-10", at), await dated(w, "2026-12-01", at)];
    const blank = [await dated(w, null, at), await dated(w, null, at)];
    const q = "view=all&sort=due_on_desc";
    const paged = await readAll(f, w.me, q, 2);
    expect(paged).toHaveLength(7);
    expect(set(paged)).toEqual(set([...same, ...other, ...blank]));
    expect(paged).toEqual(ids(await L(w, `${q}&limit=100`)));
    expect(paged[0]).toBe(other[0]);
    expect(set(paged.slice(1, 4))).toEqual(set(same));
    expect(paged[4]).toBe(other[1]);
    expect(set(paged.slice(5))).toEqual(set(blank));
    const desc = encodeURIComponent((await L(w, `${q}&limit=2`)).meta.next_cursor!);
    const asc = encodeURIComponent((await L(w, "view=all&sort=due_on&limit=2")).meta.next_cursor!);
    for (const bad of [
      `view=all&sort=due_on_desc&limit=2&cursor=${asc}`,
      `view=all&sort=due_on&limit=2&cursor=${desc}`,
    ])
      await expectUnreadableCursor(await list(f, w.me, bad), bad);
  });

  it("K1592-API-008 並び due_on_desc の索引：tickets_list_due_desc_idx が在り、式は並びと同じ（tenant_id・coalesce(due_on, -infinity) の降順・updated_at の降順・id、消した行は入れない）", async () => {
    const r = await f.admin.query<{ indexdef: string }>(
      "select indexdef from pg_indexes where schemaname = 'public' and tablename = 'tickets' and indexname = 'tickets_list_due_desc_idx'",
    );
    expect(r.rows).toHaveLength(1);
    const def = r.rows[0]!.indexdef.replace(/\s+/g, " ").toLowerCase();
    expect(def).toContain("(tenant_id, coalesce(due_on, '-infinity'::date) desc, updated_at desc, id)");
    expect(def).toContain("where (deleted_at is null)");
  });
});
