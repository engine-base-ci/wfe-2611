// K-1679「カレンダーの月を、日ごとの先の 2 件と正しい件数だけで先に出す」のうち、一覧の口 listTickets に足す days_from の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1679-API-…）は 11_tickets/K-1679.md の表の行に 1 対 1 で結ぶ。土台は K-472 の list.harness.ts。
//
// 試験が決める形：
//   GET /api/v1/tickets?days_from=<日>：その日から 42 日の間に期限のある行を、日ごとに先の 2 件まで返し、meta.days に [{ due_on, count }]（近い日から・0 件の日なし）。
//     件数は見える行だけ。ほかの欄・言葉・グループとは AND。日の中の並びは sort のとおり。limit は見ない・next_cursor はいつも null。
//     cursor と一緒なら 409・E-LST-001。暦に無い日は 422（欄 days_from）。付けなければ答えは変わらず、days の鍵も無い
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
  type Page,
  type World,
} from "./list.harness.js";

let f: Fixture;
const L = (w: World, query: string) => listOk(f, w.me, query);
const daysOf = (p: Page) => (p.meta as { days?: { due_on: string; count: number }[] }).days;
const FROM = "2027-02-01";
/** 期限と更新の時刻を決めて 1 件作る（更新は秒の数だけ新しい）。開始日は作る口の既定に当たらないよう空にする */
async function at(w: World, due: string | null, sec: number, o: Parameters<typeof makeT>[2] = {}): Promise<string> {
  const t = await makeT(f, w, o);
  await setCols(f, t.id, {
    due_on: due,
    start_on: null,
    updated_at: new Date(Date.UTC(2026, 10, 1, 0, 0, sec)).toISOString(),
  });
  return t.id;
}

beforeAll(async () => {
  f = await setupList();
}, 60_000);
afterAll(async () => {
  await f?.close();
});

describe("日ごとの先の 2 件と件数（days_from）", () => {
  it("K1679-API-001 日ごとに先の 2 件と全部の件数：5 件の日は更新の新しい 2 件と count 5・1 件の日は 1 件と count 1・0 件の日は days に無い。days は近い日から・続きの鍵は null・limit=1 を付けても同じ", async () => {
    const w = await makeWorld(f);
    const five: string[] = [];
    for (let i = 0; i < 5; i += 1) five.push(await at(w, "2027-02-10", i));
    const one = await at(w, "2027-02-03", 9);
    for (const extra of ["", "&limit=1"]) {
      const p = await L(w, `view=all&sort=due_on&days_from=${FROM}${extra}`);
      expect(ids(p)).toEqual([one, five[4], five[3]]);
      expect(daysOf(p)).toEqual([
        { due_on: "2027-02-03", count: 1 },
        { due_on: "2027-02-10", count: 5 },
      ]);
      expect(p.meta.next_cursor).toBeNull();
    }
  });

  it("K1679-API-002 先の 2 件は、その日だけを読む今までの読み（due_from＝due_to＝その日・sort=due_on）の頭の 2 件と同じ（更新が同じ時刻なら id の順）", async () => {
    const w = await makeWorld(f);
    for (let i = 0; i < 4; i += 1) await at(w, "2027-02-10", 5);
    const p = await L(w, `view=all&sort=due_on&days_from=${FROM}`);
    const day = await readAll(f, w.me, "view=all&sort=due_on&due_from=2027-02-10&due_to=2027-02-10", 3);
    expect(day).toHaveLength(4);
    expect(ids(p)).toEqual(day.slice(0, 2));
  });

  it("K1679-API-003 期間の端：days_from の日と 41 日後は入り、前の日・42 日後・期限の無い物は入らない。due_to を付けるとその日まで", async () => {
    const w = await makeWorld(f);
    await at(w, "2027-01-31", 1);
    const first = await at(w, FROM, 1);
    const last = await at(w, "2027-03-14", 1);
    await at(w, "2027-03-15", 1);
    await at(w, null, 1);
    const p = await L(w, `view=all&sort=due_on&days_from=${FROM}`);
    expect(ids(p)).toEqual([first, last]);
    expect(daysOf(p)?.map((d) => d.due_on)).toEqual([FROM, "2027-03-14"]);
    expect(ids(await L(w, `view=all&sort=due_on&days_from=${FROM}&due_to=2027-03-13`))).toEqual([first]);
  });

  it("K1679-API-004 件数にもほかの欄・言葉・グループが効く（AND）：done=false は完了を、q は題名の合わない物を、assignee_ids は別の担当を、scope_id は別のグループを数えない", async () => {
    const w = await makeWorld(f);
    const side = (
      await f.admin.query<{ id: string }>(
        "insert into scopes (tenant_id, name, ticket_prefix, parent_id) values ($1, '営業', 'SL', $2) returning id",
        [w.tenantId, w.root],
      )
    ).rows[0]!.id;
    const day = "2027-02-10";
    await at(w, day, 1, { title: "請求書の様式" });
    await at(w, day, 2, { title: "請求書の項目", assignee: w.mate });
    await at(w, day, 3, { title: "料金表の文言", scope: side });
    await setStage(f, await at(w, day, 4, { title: "請求書の宛名" }), "done");
    const count = async (extra: string) => daysOf(await L(w, `view=all&days_from=${FROM}${extra}`))?.[0]?.count;
    expect(await count("")).toBe(4);
    expect(await count("&done=false")).toBe(3);
    expect(await count(`&q=${encodeURIComponent("請求書")}`)).toBe(3);
    expect(await count(`&assignee_ids=${w.mate.id}`)).toBe(1);
    expect(await count(`&scope_id=${side}`)).toBe(1);
    expect(await count(`&done=false&q=${encodeURIComponent("請求書")}&assignee_ids=${w.me.id}`)).toBe(1);
  });

  it("K1679-API-005 見えない物は行にも件数にも入らない：見えないグループ・消したチケット・別の会社", async () => {
    const w = await makeWorld(f);
    const other = await makeWorld(f, "OT");
    const day = "2027-02-10";
    const seen = await at(w, day, 1);
    const hidden = await at(w, day, 2, { assignee: w.mate });
    await setCols(f, hidden, { scope_id: await outsideGroup(f, w) });
    await setCols(f, await at(w, day, 3), { deleted_at: "2026-11-01T00:00:00Z" });
    await at(other, day, 4);
    const p = await L(w, `view=all&days_from=${FROM}`);
    expect(ids(p)).toEqual([seen]);
    expect(daysOf(p)).toEqual([{ due_on: day, count: 1 }]);
  });

  it("K1679-API-006 1 件も無い期間は、行も days も空の並び。view=mine でも同じで、数の札（counts）は付いたまま", async () => {
    const w = await makeWorld(f);
    const all = await L(w, `view=all&days_from=${FROM}`);
    expect(all.data).toEqual([]);
    expect(all.meta).toEqual({ next_cursor: null, days: [] });
    const mine = await L(w, `view=mine&days_from=${FROM}`);
    expect(mine.data).toEqual([]);
    expect(daysOf(mine)).toEqual([]);
    expect(mine.meta.counts).toEqual({ overdue: 0, today: 0, assigned: 0, ai: 0, approve: 0 });
  });

  it("K1679-API-007 断り：続きの鍵と一緒なら 409・E-LST-001（今までの読みで返った正しい鍵でも）・暦に無い日は 422 で欄は days_from", async () => {
    const w = await makeWorld(f);
    for (let i = 0; i < 2; i += 1) await at(w, "2027-02-10", i);
    const next = (await L(w, "view=all&sort=due_on&limit=1")).meta.next_cursor;
    expect(next).not.toBeNull();
    const q = `view=all&sort=due_on&days_from=${FROM}&cursor=${encodeURIComponent(next ?? "")}`;
    await expectUnreadableCursor(await list(f, w.me, q), "正しい鍵");
    const bad = await list(f, w.me, "view=all&days_from=2027-02-30");
    expect(bad.status).toBe(422);
    expect(await fieldsOf(bad)).toEqual(["days_from"]);
  });

  it("K1679-API-008 付けなければ今までの答えのまま：全部の行を返し、meta に days の鍵が無い。空の値（days_from=）も付けないのと同じ", async () => {
    const w = await makeWorld(f);
    for (let i = 0; i < 3; i += 1) await at(w, "2027-02-10", i);
    for (const q of ["view=all&sort=due_on", "view=all&sort=due_on&days_from="]) {
      const p = await L(w, q);
      expect(p.data, q).toHaveLength(3);
      expect(p.meta, q).toEqual({ next_cursor: null });
    }
  });
});
