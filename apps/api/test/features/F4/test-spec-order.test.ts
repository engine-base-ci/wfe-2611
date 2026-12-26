// K-1945「確認項目を並べ替える口（reorderTestSpecs）」の単体の試験（口と DB・本物の Postgres）。土台は K-434 の test-spec.harness.ts。
// テストの名前の頭の行 ID（K1945-API-…）は 11_tickets/K-1945.md の表の行に 1 対 1 で結ぶ。
//
// 試験が決める口の形（契約は 05_flow/screen_api.d/K-1945.py で作る）:
//   reorderTestSpecs  POST /api/v1/tickets/:id/test-specs/order  体 { spec_ids: 今の消していない行の全部の id を新しい順に }（strict・1〜500 個）
//     200 { data: SpecItem[]（並びの順・position は 1 から） }。文・チェック・版は変えない。やり取りに行を足さない。証跡 test_spec.reorder（相手はチケット・payload { count }）
//     並びは test_specs.sort_no（1 から）。後から足した行（sort_no が無い行）は最後に、作った順。読む口・1 行の形・承認の検査のまとめも同じ並び（AI に渡す文・複製なども DB の関数で同じ並びにそろえる）
//     集まりが今と合わない（足りない・余る・重なる・外した行・ほかのチケットの行）→ 409・E-SPEC-020（体は error と code だけ・並びは変わらない）
//     完了した後 409・E-SPEC-001／読むだけ 403／見えない・別の会社・無い・消されたチケット 404／ログインなし 401／形の誤り 422／DB が落ちた 503・E-PAGE-003
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { BARE, bareKeys, setupSpecs, type Json, type Person, type World } from "./test-spec.harness.js";

const h = setupSpecs(["test-specs-create", "test-specs-edit", "test-specs-order"]);

const KEYS = ["checked", "id", "position", "source", "source_page", "title", "version"];
interface Item {
  id: string;
  title: string;
  checked: boolean;
  position: number;
  source: string;
  version: number;
}

let w: World; // 会社 A
let wb: World; // 会社 B（別の会社）
const order = (who: Person | null, ticketId: string, body: unknown) =>
  h.call(who, "POST", `/tickets/${ticketId}/test-specs/order`, { body });
const list = async (who: Person, ticketId: string) =>
  (await h.json(await h.call(who, "GET", `/tickets/${ticketId}/test-specs`))).data as Item[];
const idsOf = (xs: readonly Item[]) => xs.map((x) => x.id);
const fieldsOf = (j: Json): string[] => ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
const sortNos = async (ticketId: string) =>
  (
    await h.f.admin.query<{ id: string; sort_no: number | null }>(
      "select id, sort_no from test_specs where ticket_id = $1 order by created_at, id",
      [ticketId],
    )
  ).rows.map((r) => r.sort_no);
const audits = (ticketId: string) => h.audits(w.tenantId, "test_spec.reorder", ticketId);
const ctxOf = (p: Person): TenantContext => ({ tenantId: p.tenantId, userId: p.id, role: "member" });
/** DB の関数を、その人の会社の文脈で呼ぶ */
const fn = <R>(p: Person, sql: string, args: unknown[]): Promise<R> =>
  withTenant(h.f.pool, ctxOf(p), async (cl) => (await cl.query<{ v: R }>(sql, args)).rows[0]!.v);

/** チケットと確認項目 3 行（作った順に A・B・C。B はチェック済み） */
async function three(): Promise<{ t: { id: string }; a: string; b: string; c: string }> {
  const t = await h.ticket(w);
  const a = await h.seed(t.id, { title: "A の行" });
  const b = await h.seed(t.id, { title: "B の行", checked: "member" });
  const c = await h.seed(t.id, { title: "C の行" });
  return { t, a: a.id, b: b.id, c: c.id };
}

beforeAll(async () => {
  w = await h.world("K1945 会社 A");
  wb = await h.world("K1945 会社 B");
  h.limit("reorderTestSpecs", 100_000);
}, 60_000);

describe("K-1945 確認項目を並べ替える（reorderTestSpecs）", () => {
  it("K1945-API-001 並べ替える：200・渡した順に並び position が 1 から・鍵はちょうど 7・読む口も同じ並び・文とチェックと版は変わらない・やり取りに行は増えない・証跡 1（相手はチケット）", async () => {
    const { t, a, b, c } = await three();
    const before = await h.rows(t.id);
    const r = await order(w.writer, t.id, { spec_ids: [c, a, b] });
    expect(r.status, await r.clone().text()).toBe(200);
    const d = (await h.json(r)).data as Item[];
    expect(d.map((x) => [x.id, x.position])).toEqual([
      [c, 1],
      [a, 2],
      [b, 3],
    ]);
    for (const x of d) expect(Object.keys(x).sort()).toEqual(KEYS);
    expect(d.map((x) => [x.title, x.checked])).toEqual([
      ["C の行", false],
      ["A の行", false],
      ["B の行", true],
    ]);
    expect((await list(w.writer, t.id)).map((x) => [x.id, x.position])).toEqual([
      [c, 1],
      [a, 2],
      [b, 3],
    ]);
    expect(await sortNos(t.id)).toEqual([2, 3, 1]);
    const after = await h.rows(t.id);
    expect(after.map((x) => [x.id, x.title, x.version, x.checked_at, x.deleted_at])).toEqual(
      before.map((x) => [x.id, x.title, x.version, x.checked_at, x.deleted_at]),
    );
    expect((await h.messages(t.id)).length).toBe(0);
    expect(await audits(t.id)).toBe(1);
  });

  it("K1945-API-002 並べ替えた後に足す・外す：足した行は最後（position 4）・真ん中を外すと番号が詰まる・今の全部でもう一度並べ替えられる・同じ並びをもう一度送っても 200", async () => {
    const { t, a, b, c } = await three();
    expect((await order(w.writer, t.id, { spec_ids: [c, b, a] })).status).toBe(200);
    const made = await h.call(w.writer, "POST", `/tickets/${t.id}/test-specs`, { body: { title: "後から足した行" } });
    expect(made.status, await made.clone().text()).toBe(201);
    const n = ((await h.json(made)).data as Item).id;
    expect(((await h.json(made.clone())).data as Item).position).toBe(4);
    expect(idsOf(await list(w.writer, t.id))).toEqual([c, b, a, n]);
    expect((await h.call(w.writer, "DELETE", `/test_specs/${a}`)).status).toBe(200);
    expect((await list(w.writer, t.id)).map((x) => [x.id, x.position])).toEqual([
      [c, 1],
      [b, 2],
      [n, 3],
    ]);
    const r = await order(w.writer, t.id, { spec_ids: [n, c, b] });
    expect(r.status, await r.clone().text()).toBe(200);
    expect(idsOf(await list(w.writer, t.id))).toEqual([n, c, b]);
    const same = await order(w.writer, t.id, { spec_ids: [n, c, b] });
    expect(same.status).toBe(200);
    expect(idsOf((await h.json(same)).data as Item[])).toEqual([n, c, b]);
  });

  it("K1945-API-003 集まりが今と合わない：足りない・余る（ほかのチケットの行・無い id）・重なる・外した行は 409・E-SPEC-020（体は error と code だけ）・並びも証跡も変わらない", async () => {
    const { t, a, b, c } = await three();
    const elsewhere = await three();
    const gone = await h.seed(t.id, { title: "外した行", deleted: true });
    expect((await order(w.writer, t.id, { spec_ids: [b, a, c] })).status).toBe(200);
    const bad: [string, string[]][] = [
      ["足りない", [a, b]],
      ["余る（ほかのチケットの行）", [a, b, c, elsewhere.a]],
      ["入れ替わる（ほかのチケットの行）", [a, b, elsewhere.c]],
      ["無い id", [a, b, randomUUID()]],
      ["重なる", [a, b, b]],
      ["外した行", [a, b, c, gone.id]],
    ];
    for (const [label, ids] of bad) {
      const r = await order(w.writer, t.id, { spec_ids: ids });
      expect(r.status, label).toBe(409);
      const j = await h.json(r);
      expect(j["code"], label).toBe("E-SPEC-020");
      expect(bareKeys(j), label).toEqual(BARE);
    }
    expect(idsOf(await list(w.writer, t.id))).toEqual([b, a, c]);
    expect(await audits(t.id)).toBe(1);
  });

  it("K1945-API-004 並べ替えられない人と状態：読むだけ 403・見えない 404・別の会社 404・ログインなし 401・無いチケット 404・消されたチケット 404・完了した後 409・E-SPEC-001。並びも証跡も変わらない", async () => {
    const { t, a, b, c } = await three();
    const body = { spec_ids: [c, b, a] };
    for (const [who, status, label] of [
      [w.viewer, 403, "読むだけ"],
      [w.stranger, 404, "見えない"],
      [wb.writer, 404, "別の会社"],
      [null, 401, "ログインなし"],
    ] as const) {
      expect((await order(who, t.id, body)).status, label).toBe(status);
    }
    for (const who of [w.stranger, wb.writer])
      expect(bareKeys(await h.json(await order(who, t.id, body)))).toEqual(BARE);
    expect((await order(w.writer, randomUUID(), body)).status).toBe(404);
    expect(idsOf(await list(w.writer, t.id))).toEqual([a, b, c]);
    expect(await sortNos(t.id)).toEqual([null, null, null]);

    const done = await three();
    await h.finish(done.t.id);
    const r = await order(w.writer, done.t.id, { spec_ids: [done.c, done.b, done.a] });
    expect(r.status).toBe(409);
    const j = await h.json(r);
    expect(j["code"]).toBe("E-SPEC-001");
    expect(bareKeys(j)).toEqual(BARE);
    expect(await sortNos(done.t.id)).toEqual([null, null, null]);

    const removed = await three();
    await h.removeTicket(removed.t.id);
    expect((await order(w.writer, removed.t.id, { spec_ids: [removed.c, removed.b, removed.a] })).status).toBe(404);
    expect(await sortNos(removed.t.id)).toEqual([null, null, null]);
    expect(await audits(t.id)).toBe(0);
    expect(await audits(done.t.id)).toBe(0);
  });

  it("K1945-API-005 入力の形：spec_ids が無い・空・並びでない・uuid でない要素・501 個・知らない欄・:id が uuid でない は 422（欄つき）。並びは変わらない", async () => {
    const { t, a, b, c } = await three();
    const many = Array.from({ length: 501 }, () => randomUUID());
    const bad: [string, unknown][] = [
      ["無い", {}],
      ["空", { spec_ids: [] }],
      ["並びでない", { spec_ids: a }],
      ["uuid でない要素", { spec_ids: [a, b, "x"] }],
      ["501 個", { spec_ids: many }],
    ];
    for (const [label, body] of bad) {
      const r = await order(w.writer, t.id, body);
      expect(r.status, label).toBe(422);
      expect(
        fieldsOf(await h.json(r)).some((f) => f.startsWith("spec_ids")),
        label,
      ).toBe(true);
    }
    const unknown = await order(w.writer, t.id, { spec_ids: [c, b, a], position: 1 });
    expect(unknown.status).toBe(422);
    expect((await order(w.writer, "not-a-uuid", { spec_ids: [c, b, a] })).status).toBe(422);
    expect(await sortNos(t.id)).toEqual([null, null, null]);
    expect(await audits(t.id)).toBe(0);
  });

  it("K1945-API-006 証跡を書く所で落ちる：503・E-PAGE-003・並びは前のまま（1 つの取引）・証跡も無い", async () => {
    const { t, a, b, c } = await three();
    const undo = await h.breakAudit(w.tenantId, "test_spec.reorder");
    try {
      const r = await order(w.writer, t.id, { spec_ids: [c, b, a] });
      expect(r.status).toBe(503);
      expect((await h.json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      await undo();
    }
    expect(await sortNos(t.id)).toEqual([null, null, null]);
    expect(idsOf(await list(w.writer, t.id))).toEqual([a, b, c]);
    expect(await audits(t.id)).toBe(0);
  });

  it("K1945-API-007 上限：1 分あたりの上限を超えた並べ替えは 429・retry_after_sec が付き、並びは 2 回目のまま", async () => {
    const { t, a, b, c } = await three();
    const me = await h.f.person(w.tenantId, w.rootScope, { name: "数える人 1945", ticketAbility: "edit" });
    h.limit("reorderTestSpecs", 2);
    try {
      expect((await order(me, t.id, { spec_ids: [b, a, c] })).status).toBe(200);
      expect((await order(me, t.id, { spec_ids: [c, a, b] })).status).toBe(200);
      const r = await order(me, t.id, { spec_ids: [a, b, c] });
      expect(r.status).toBe(429);
      expect(typeof (await h.json(r))["retry_after_sec"]).toBe("number");
    } finally {
      h.limit("reorderTestSpecs", 100_000);
    }
    expect(idsOf(await list(w.writer, t.id))).toEqual([c, a, b]);
  });

  it("K1945-API-008 ほかの読み手も同じ並び：承認の検査のまとめ（app.approval_check_summary の rows）が並べ替えた順になり、後から足した行は最後に出る", async () => {
    const { t, a, b, c } = await three();
    expect((await order(w.writer, t.id, { spec_ids: [c, a, b] })).status).toBe(200);
    const n = await h.seed(t.id, { title: "後から足した行" });
    const sum = await fn<{ rows: { id: string }[] }>(
      w.writer,
      "select app.approval_check_summary($1::uuid, true) as v",
      [t.id],
    );
    expect(sum.rows.map((x) => x.id)).toEqual([c, a, b, n.id]);
  });

  it("K1945-API-009 同時に 2 本並べ替える：どちらも 200 で、後に確定した方の並びが残る（行の錠で順に進む・番号は 1 から 3 がちょうど 1 つずつ）", async () => {
    const { t, a, b, c } = await three();
    const [r1, r2] = await Promise.all([
      order(w.writer, t.id, { spec_ids: [c, b, a] }),
      order(w.writer, t.id, { spec_ids: [b, c, a] }),
    ]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    const now = idsOf(await list(w.writer, t.id));
    expect([
      [c, b, a],
      [b, c, a],
    ]).toContainEqual(now);
    expect([...(await sortNos(t.id))].sort()).toEqual([1, 2, 3]);
    expect(await audits(t.id)).toBe(2);
  });
});
