// v1.0.4 K-1491「節目を足す・直す（名前・期日・説明）・並べる・消す（使っている節目は別の節目へ移すか、節目を外してから）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1491-API-… / K1491-DB-…）は 11_tickets/K-1491.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。
//
// 試験が決める口の形（決める人の答え answer=64c4dc682019・D-128.210。読む口と答えの形 TicketMilestoneSetting は K-1490）:
//   createTicketMilestone    POST   /api/v1/ticket_milestones        { name, due_on, description? }     201 { data: TicketMilestoneSetting }
//   updateTicketMilestone    PATCH  /api/v1/ticket_milestones/:id    { name?, due_on?, description? }   200 { data: TicketMilestoneSetting }
//   reorderTicketMilestones  POST   /api/v1/ticket_milestones/order  { milestone_ids: uuid[] }          200 { data: TicketMilestoneSetting[] }
//   deleteTicketMilestone    DELETE /api/v1/ticket_milestones/:id?move_to=<uuid> か ?clear=true      200 { data: { id, moved } }
//   足した節目は最後に入る（並びは 10 刻みで振り直す）。1 社 200 まで（消した節目は数えない）。権限は ticket_milestones の edit
//   消す：使っているチケット（消したチケットも）が在れば move_to（別の生きた節目へ移す）か clear=true（節目を外す）のどちらかが要る。
//     移したり外したりした消していないチケットに、取引の終わりの引き金（K-1490）が 1 枚 1 行の更新の行（欄 milestone）を残す。受け箱の知らせは出さない
//   断る：形の誤り 422／無い・見えない 404 E-PAGE-001／同じ名前 409 E-MIL-001／201 個目 409 E-MIL-002／並びが今と合わない 409 E-MIL-003／
//         使っていてどうするかが無い 409 E-MIL-004（detail.ticket_count）／移す先が使えない 409 E-MIL-005／
//         権限なし 403／ログインなし 401／上限 429／DB の失敗 503 E-PAGE-003
// DB（migration 20261202130100_ticket_milestone_write.sql）: app.ticket_milestone_create / update / delete / reorder（security definer・答えは jsonb。断りは { error: <言葉> }）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { isFlat, startSettings, type Settings, type World } from "./settings.harness.js";

const KEYS = ["color_key", "description", "due_on", "id", "name", "position", "ticket_count"];
interface Mile {
  id: string;
  name: string;
  due_on: string;
  description: string | null;
  position: number;
  ticket_count: number | null;
}
let s: Settings;
let B: World;
beforeAll(async () => {
  s = await startSettings(["ticket-milestones"]);
  B = await s.world("設定 マイルストーンを書く B");
});
afterAll(async () => {
  await s.close();
});
const fresh = (): Promise<World> => s.world("設定 マイルストーンを書く 一時");
const create = (w: World, body: unknown, who = w.admin) => s.call(who, "POST", "/ticket_milestones", body);
const update = (w: World, id: string, body: unknown, who = w.admin) =>
  s.call(who, "PATCH", `/ticket_milestones/${id}`, body);
const del = (w: World, id: string, q = "", who = w.admin) =>
  s.call(who, "DELETE", `/ticket_milestones/${id}${q ? `?${q}` : ""}`);
const order = (w: World, ids: string[], who = w.admin) =>
  s.call(who, "POST", "/ticket_milestones/order", { milestone_ids: ids });
const list = async (w: World): Promise<Mile[]> =>
  ((await s.json(await s.call(w.admin, "GET", "/ticket_milestones"))).data ?? []) as Mile[];
const made = async (r: Response): Promise<Mile> => ((await s.json(r)).data ?? {}) as Mile;
const code = async (r: Response): Promise<unknown> => (await s.json(r))["code"];
const ok = { name: "12 月の締め", due_on: "2026-12-25" };
const ctxOf = (w: World, p = w.admin): TenantContext => ({
  tenantId: w.tenantId,
  userId: p.id,
  role: "member",
  stepUpAt: null,
});
/** 節目を足して id を返す（口を通す） */
const add = async (w: World, name: string, due = "2026-12-25"): Promise<string> =>
  (await made(await create(w, { name, due_on: due }))).id;
const ticket = (w: World, o: { milestone?: string | null; deleted?: boolean } = {}) =>
  s.one(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, created_by, updated_by, milestone_id, deleted_at)
     values ($1, $2, '', (select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null limit 1),
             (select id from ticket_stages where tenant_id = $1 and key = 'todo' and deleted_at is null), '請求書を送る', $3, $3, $3, $4, $5) returning id`,
    [w.tenantId, w.rootScope, w.member.id, o.milestone ?? null, o.deleted ? new Date().toISOString() : null],
  );
const mileOf = async (id: string): Promise<string | null> =>
  (await s.f.admin.query<{ m: string | null }>("select milestone_id as m from tickets where id = $1", [id])).rows[0]!.m;
const changeRows = (ticketId: string) =>
  s.n(
    "select count(*) n from ticket_messages where ticket_id = $1 and kind = 'change' and changes @> '[{\"field\":\"milestone\"}]'::jsonb",
    [ticketId],
  );

describe("節目を足す", () => {
  it("K1491-API-001 足す：201・鍵ちょうど 7（color_key は K-1621）・最後に入り並びは 10 刻み・説明を送らなければ null・使っている数 0・読み直すと出る", async () => {
    const w = await fresh();
    const r = await create(w, ok);
    expect(r.status).toBe(201);
    const d = await made(r);
    expect(Object.keys(d).sort()).toEqual(KEYS);
    expect(d).toMatchObject({ name: "12 月の締め", due_on: "2026-12-25", description: null, ticket_count: 0 });
    const d2 = await made(
      await create(w, { name: "保守契約の更新", due_on: "2027-01-15", description: "更新の連絡を送る" }),
    );
    expect(d2.description).toBe("更新の連絡を送る");
    const rows = await list(w);
    expect(rows.map((x) => x.name)).toEqual(["12 月の締め", "保守契約の更新"]);
    expect(rows.map((x) => x.position)).toEqual([10, 20]);
  });
  it("K1491-API-002 名前の形：前後の空白（半角・全角・タブ・改行）は落として入る・空白だけ・41 字・NUL・字でないは 422（欄 name）・40 字は通る・名前が無いは 422", async () => {
    const w = await fresh();
    expect((await made(await create(w, { ...ok, name: "　 締め\t\n" }))).name).toBe("締め");
    for (const name of ["　 \t", "あ".repeat(41), "締\u0000め", 5, null]) {
      const r = await create(w, { ...ok, name });
      expect(r.status, String(name)).toBe(422);
      expect(JSON.stringify(await s.json(r)), String(name)).toContain("name");
    }
    expect((await create(w, { ...ok, name: "い".repeat(40) })).status).toBe(201);
    expect((await create(w, { due_on: "2026-12-25" })).status).toBe(422);
  });
  it("K1491-API-003 期日と説明の形：期日が無い・日付でない（2026-02-30・12/25・字でない）は 422（欄 due_on）・説明の 501 字と字でないは 422（欄 description）・500 字は通る・空白だけの説明は null で入る・知らない欄（position・ticket_count）は 422", async () => {
    const w = await fresh();
    for (const due_on of [undefined, "2026-02-30", "12/25", 20261225]) {
      const r = await create(w, { name: `期日 ${String(due_on)}`, ...(due_on === undefined ? {} : { due_on }) });
      expect(r.status, String(due_on)).toBe(422);
      expect(JSON.stringify(await s.json(r))).toContain("due_on");
    }
    expect((await create(w, { ...ok, name: "長い説明", description: "う".repeat(501) })).status).toBe(422);
    expect((await create(w, { ...ok, name: "数の説明", description: 3 })).status).toBe(422);
    expect((await create(w, { ...ok, name: "ちょうど", description: "う".repeat(500) })).status).toBe(201);
    expect((await made(await create(w, { ...ok, name: "空の説明", description: "　 " }))).description).toBeNull();
    expect((await create(w, { ...ok, name: "並び付き", position: 1 })).status).toBe(422);
    expect((await create(w, { ...ok, name: "数付き", ticket_count: 1 })).status).toBe(422);
  });
  it("K1491-API-004 同じ名前は 409 E-MIL-001（体に欄も details も無い）・前後に空白を付けた同じ名前も 409 E-MIL-001（503 でない）・消した節目の名前は使い回せる・別の会社の同じ名前は混ざらない", async () => {
    const w = await fresh();
    const id = await add(w, "12 月の締め");
    const r = await create(w, ok);
    expect(r.status).toBe(409);
    const b = await s.json(r);
    expect(b["code"]).toBe("E-MIL-001");
    expect(isFlat(b)).toBe(true);
    const padded = await create(w, { ...ok, name: "　12 月の締め\t" });
    expect(padded.status).toBe(409);
    expect(await code(padded)).toBe("E-MIL-001");
    expect((await create(B, ok)).status).toBe(201);
    expect((await del(w, id)).status).toBe(200);
    expect((await create(w, ok)).status).toBe(201);
  });
  it("K1491-API-005 1 社 200 まで：201 個目は 409 E-MIL-002・消した節目は数えない", async () => {
    const w = await fresh();
    await s.f.admin.query(
      `insert into ticket_milestones (tenant_id, name, due_on, position)
       select $1, 'マイルストーン ' || g, date '2026-12-01' + g, g * 10 from generate_series(1, 199) g`,
      [w.tenantId],
    );
    expect((await create(w, { name: "200 個目", due_on: "2027-06-30" })).status).toBe(201);
    const r = await create(w, { name: "201 個目", due_on: "2027-06-30" });
    expect(r.status).toBe(409);
    expect(await code(r)).toBe("E-MIL-002");
    await s.f.admin.query(
      "update ticket_milestones set deleted_at = now() where tenant_id = $1 and name = 'マイルストーン 1'",
      [w.tenantId],
    );
    expect((await create(w, { name: "201 個目", due_on: "2027-06-30" })).status).toBe(201);
  });
});

describe("節目を直す・並べる", () => {
  it("K1491-API-006 直す：送った欄だけ変わる（並びは変わらない）・説明に null で消せる・名前の前後の空白（全角・タブ）は落として入る・名前の空白だけ・41 字・NUL・期日 2026-02-30・説明 501 字は 422（欄つき）で節目は前のまま・空の体と知らない欄は 422・ほかの節目と同じ名前は 409 E-MIL-001・自分と同じ名前の送り直しは通る", async () => {
    const w = await fresh();
    const id = (await made(await create(w, { ...ok, description: "前の説明" }))).id;
    await add(w, "保守契約の更新");
    const r = await update(w, id, { due_on: "2026-12-26" });
    expect(r.status).toBe(200);
    expect(await made(r)).toMatchObject({
      name: "12 月の締め",
      due_on: "2026-12-26",
      description: "前の説明",
      position: 10,
    });
    expect((await made(await update(w, id, { description: null }))).description).toBeNull();
    expect((await update(w, id, {})).status).toBe(422);
    expect((await update(w, id, { position: 5 })).status).toBe(422);
    const bad: [Record<string, unknown>, string][] = [
      [{ name: "　 \t" }, "name"],
      [{ name: "え".repeat(41) }, "name"],
      [{ name: "締\u0000め" }, "name"],
      [{ due_on: "2026-02-30" }, "due_on"],
      [{ description: "う".repeat(501) }, "description"],
    ];
    for (const [body, field] of bad) {
      const r422 = await update(w, id, body);
      expect(r422.status, field).toBe(422);
      expect(JSON.stringify(await s.json(r422)), field).toContain(field);
    }
    expect((await list(w)).find((x) => x.id === id)).toMatchObject({
      name: "12 月の締め",
      due_on: "2026-12-26",
      description: null,
    });
    expect((await made(await update(w, id, { name: "　\t締め 改\t　" }))).name).toBe("締め 改");
    await update(w, id, { name: "12 月の締め" });
    const dup = await update(w, id, { name: "保守契約の更新" });
    expect(dup.status).toBe(409);
    expect(await code(dup)).toBe("E-MIL-001");
    expect((await update(w, id, { name: "12 月の締め" })).status).toBe(200);
  });
  it("K1491-API-007 無い・消した・別の会社の節目は直す・消すとも 404 E-PAGE-001（欄・details なし）・道の id が uuid でないは 422", async () => {
    const w = await fresh();
    const gone = await add(w, "消すマイルストーン");
    await del(w, gone);
    const other = await add(B, `B のマイルストーン ${Math.random()}`);
    for (const id of [gone, other, "00000000-0000-4000-8000-000000000000"]) {
      for (const r of [await update(w, id, { name: "直す" }), await del(w, id)]) {
        expect(r.status, id).toBe(404);
        const b = await s.json(r);
        expect(b["code"]).toBe("E-PAGE-001");
        expect(isFlat(b)).toBe(true);
      }
    }
    expect((await update(w, "not-uuid", { name: "直す" })).status).toBe(422);
    expect((await del(w, "not-uuid")).status).toBe(422);
  });
  it("K1491-API-008 並べる：渡した順になり並びは 10 刻み・答えは全部の節目を並びの順・読み直しも同じ", async () => {
    const w = await fresh();
    const [a, b, c] = [await add(w, "一"), await add(w, "二"), await add(w, "三")];
    const r = await order(w, [c, a, b]);
    expect(r.status).toBe(200);
    const rows = ((await s.json(r)).data ?? []) as Mile[];
    expect(rows.map((x) => [x.id, x.position])).toEqual([
      [c, 10],
      [a, 20],
      [b, 30],
    ]);
    expect((await list(w)).map((x) => x.id)).toEqual([c, a, b]);
  });
  it("K1491-API-009 並びが今と合わない（足りない・余る・重なる・消した節目・別の会社の節目）は 409 E-MIL-003・何も変わらない／空・uuid でない要素は 422", async () => {
    const w = await fresh();
    const [a, b] = [await add(w, "一"), await add(w, "二")];
    const gone = await add(w, "消す");
    await del(w, gone);
    const other = await add(B, `B ${Math.random()}`);
    for (const ids of [[a], [a, b, gone], [a, a, b], [a, b, other]]) {
      const r = await order(w, ids);
      expect(r.status, ids.join()).toBe(409);
      expect(await code(r)).toBe("E-MIL-003");
    }
    expect((await list(w)).map((x) => x.id)).toEqual([a, b]);
    expect((await order(w, [])).status).toBe(422);
    expect((await order(w, ["x"])).status).toBe(422);
  });
});

describe("節目を消す", () => {
  it("K1491-API-010 使っていない節目は消せる：200 { id, moved: 0 }・一覧から消え、並びが 10 刻みに振り直る・行は消した印だけ", async () => {
    const w = await fresh();
    const [a, b] = [await add(w, "一"), await add(w, "二")];
    const r = await del(w, a);
    expect(r.status).toBe(200);
    expect((await s.json(r)).data).toEqual({ id: a, moved: 0 });
    expect((await list(w)).map((x) => [x.id, x.position])).toEqual([[b, 10]]);
    expect(await s.n("select count(*) n from ticket_milestones where id = $1 and deleted_at is not null", [a])).toBe(1);
  });
  it("K1491-API-011 使っていて、どうするか（move_to か clear）が無い：409 E-MIL-004・detail.ticket_count は消していないチケットの数・消したチケットだけが使っていても要る・何も変わらない", async () => {
    const w = await fresh();
    const a = await add(w, "一");
    const t1 = await ticket(w, { milestone: a });
    await ticket(w, { milestone: a });
    await ticket(w, { milestone: a, deleted: true });
    const r = await del(w, a);
    expect(r.status).toBe(409);
    const b = await s.json(r);
    expect(b["code"]).toBe("E-MIL-004");
    expect(b["detail"]).toEqual({ ticket_count: 2 });
    expect(await mileOf(t1)).toBe(a);
    const only = await add(w, "消したチケットだけ");
    await ticket(w, { milestone: only, deleted: true });
    const r2 = await del(w, only);
    expect(r2.status).toBe(409);
    expect((await s.json(r2))["detail"]).toEqual({ ticket_count: 0 });
  });
  it("K1491-API-012 別の節目へ移して消す：200 { id, moved: 消していない枚数 }・消したチケットも移る・移したチケットの updated_by は操作した人・消していないチケットに 1 枚 1 行の更新の行（from は消す節目・to は移す先の名前）・消したチケットには行なし・受け箱は増えない", async () => {
    const w = await fresh();
    const [a, b] = [await add(w, "12 月の締め"), await add(w, "保守契約の更新")];
    const t1 = await ticket(w, { milestone: a });
    const t2 = await ticket(w, { milestone: a });
    const dead = await ticket(w, { milestone: a, deleted: true });
    const inbox0 = await s.n("select count(*) n from notifications where tenant_id = $1", [w.tenantId]);
    const r = await del(w, a, `move_to=${b}`);
    expect(r.status).toBe(200);
    expect((await s.json(r)).data).toEqual({ id: a, moved: 2 });
    expect([await mileOf(t1), await mileOf(t2), await mileOf(dead)]).toEqual([b, b, b]);
    expect(await s.n("select count(*) n from tickets where id = $1 and updated_by = $2", [t1, w.admin.id])).toBe(1);
    expect([await changeRows(t1), await changeRows(t2), await changeRows(dead)]).toEqual([1, 1, 0]);
    const line = (
      await s.f.admin.query<{ changes: unknown[] }>(
        "select changes from ticket_messages where ticket_id = $1 and kind = 'change' order by created_at desc limit 1",
        [t1],
      )
    ).rows[0]!;
    expect(line.changes).toEqual([
      { field: "milestone", from: "12 月の締め", to: "保守契約の更新", raw_from: a, raw_to: b },
    ]);
    expect(await s.n("select count(*) n from notifications where tenant_id = $1", [w.tenantId])).toBe(inbox0);
  });
  it("K1491-API-013 節目を外して消す（clear=true）：200 { id, moved }・チケットの節目は null（消したチケットも）・更新の行の to は null", async () => {
    const w = await fresh();
    const a = await add(w, "12 月の締め");
    const t1 = await ticket(w, { milestone: a });
    const dead = await ticket(w, { milestone: a, deleted: true });
    const r = await del(w, a, "clear=true");
    expect(r.status).toBe(200);
    expect((await s.json(r)).data).toEqual({ id: a, moved: 1 });
    expect([await mileOf(t1), await mileOf(dead)]).toEqual([null, null]);
    const line = (
      await s.f.admin.query<{ changes: { to: unknown }[] }>(
        "select changes from ticket_messages where ticket_id = $1 and kind = 'change' order by created_at desc limit 1",
        [t1],
      )
    ).rows[0]!;
    expect(line.changes[0]!.to).toBeNull();
  });
  it("K1491-API-014 移す先が使えない（自分・消した節目・別の会社の節目・無い id）は 409 E-MIL-005・使っていない節目でも同じ・move_to と clear を両方・move_to が uuid でない・clear が true でないは 422・どれも何も変わらない", async () => {
    const w = await fresh();
    const a = await add(w, "一");
    const unused = await add(w, "使っていない");
    const gone = await add(w, "消した");
    await del(w, gone);
    const other = await add(B, `B ${Math.random()}`);
    const t = await ticket(w, { milestone: a });
    for (const to of [a, gone, other, "00000000-0000-4000-8000-000000000000"]) {
      const r = await del(w, a, `move_to=${to}`);
      expect(r.status, to).toBe(409);
      expect(await code(r)).toBe("E-MIL-005");
    }
    const r2 = await del(w, unused, `move_to=${gone}`);
    expect(r2.status).toBe(409);
    expect(await code(r2)).toBe("E-MIL-005");
    expect((await del(w, a, `move_to=${unused}&clear=true`)).status).toBe(422);
    expect((await del(w, a, "move_to=x")).status).toBe(422);
    expect((await del(w, a, "clear=yes")).status).toBe(422);
    expect(await mileOf(t)).toBe(a);
    expect((await list(w)).map((x) => x.id)).toEqual([a, unused]);
  });
});

describe("守り・記録・失敗", () => {
  it("K1491-API-015 権限が無い人（チケットは書ける）は 4 つとも 403・何も変わらない／ログインなしは 401", async () => {
    const w = await fresh();
    const a = await add(w, "一");
    const before = JSON.stringify(await list(w));
    const rs = [
      await create(w, { ...ok, name: "勝手" }, w.member),
      await update(w, a, { name: "勝手" }, w.member),
      await order(w, [a], w.member),
      await del(w, a, "", w.member),
    ];
    expect(rs.map((r) => r.status)).toEqual([403, 403, 403, 403]);
    expect(JSON.stringify(await list(w))).toBe(before);
    expect((await s.call(null, "POST", "/ticket_milestones", ok)).status).toBe(401);
  });
  it("K1491-API-016 1 分あたりの上限（30/分/人）を超えた書きは 429・retry_after_sec が数", async () => {
    const w = await fresh();
    const a = await add(w, "一");
    let last: Response | null = null;
    for (let i = 0; i < 40; i += 1) {
      last = await update(w, a, { due_on: i % 2 ? "2026-12-25" : "2026-12-26" });
      if (last.status === 429) break;
    }
    expect(last!.status).toBe(429);
    expect(typeof (await s.json(last!))["retry_after_sec"]).toBe("number");
  });
  it("K1491-API-017 証跡：書くたびに 1 行（ticket_milestone.create・.update・.reorder・.delete・会社・操作した人・C2）・消すの payload に移した数と移す先と外したか・失敗した書きには残らない", async () => {
    const w = await fresh();
    const a = await add(w, "一");
    const b = await add(w, "二");
    await update(w, a, { name: "一 改" });
    await order(w, [b, a]);
    await ticket(w, { milestone: a });
    await del(w, a, `move_to=${b}`);
    await create(w, { ...ok, name: "二" });
    const rows = (
      await s.f.admin.query<{
        action: string;
        actor_member_id: string;
        choke_point_id: string;
        payload: Record<string, unknown>;
      }>(
        "select action, actor_member_id, choke_point_id, payload from audit_events where tenant_id = $1 and action like 'ticket_milestone.%' order by occurred_at, id",
        [w.tenantId],
      )
    ).rows;
    expect(rows.map((r) => r.action)).toEqual([
      "ticket_milestone.create",
      "ticket_milestone.create",
      "ticket_milestone.update",
      "ticket_milestone.reorder",
      "ticket_milestone.delete",
    ]);
    expect(rows.every((r) => r.actor_member_id === w.admin.id && r.choke_point_id === "C2")).toBe(true);
    expect(rows[4]!.payload).toMatchObject({ milestone_id: a, moved: 1, move_to: b, clear: false });
  });
  it("K1491-API-018 失敗（手順 1）：節目の行を書く所で DB が落ちる → 足す・並べる・使っていない節目を消すのどれも 503 E-PAGE-003・節目と並びは前のまま・証跡も増えない", async () => {
    const w = await fresh();
    const [a, b] = [await add(w, "一"), await add(w, "二")];
    const before = JSON.stringify(await list(w));
    const a0 = await s.n("select count(*) n from audit_events where tenant_id = $1", [w.tenantId]);
    const fix = await s.breakWrites("ticket_milestones");
    try {
      for (const r of [await create(w, { ...ok, name: "三" }), await order(w, [b, a]), await del(w, a)]) {
        expect(r.status).toBe(503);
        expect(await code(r)).toBe("E-PAGE-003");
      }
    } finally {
      await fix();
    }
    expect(JSON.stringify(await list(w))).toBe(before);
    expect(await s.n("select count(*) n from audit_events where tenant_id = $1", [w.tenantId])).toBe(a0);
  });
  it("K1491-API-019 失敗（手順 2・3）：チケットを移す所・取引の終わりに更新の行を書く所で DB が落ちる → 503 E-PAGE-003・チケットは元の節目・節目も消えない・更新の行も証跡も増えない", async () => {
    for (const table of ["tickets", "ticket_messages"]) {
      const w = await fresh();
      const [a, b] = [await add(w, "一"), await add(w, "二")];
      const t = await ticket(w, { milestone: a });
      const a0 = await s.n("select count(*) n from audit_events where tenant_id = $1", [w.tenantId]);
      const fix = await s.breakWrites(table);
      try {
        const r = await del(w, a, `move_to=${b}`);
        expect(r.status, table).toBe(503);
        expect(await code(r)).toBe("E-PAGE-003");
      } finally {
        await fix();
      }
      expect(await mileOf(t), table).toBe(a);
      expect(
        (await list(w)).some((x) => x.id === a),
        table,
      ).toBe(true);
      expect(await s.n("select count(*) n from audit_events where tenant_id = $1", [w.tenantId]), table).toBe(a0);
      expect(await changeRows(t), table).toBe(0);
    }
  });
  it("K1491-API-020 失敗（手順 4）：証跡を書く所で DB が落ちる → 503 E-PAGE-003・節目の行は前のまま（名前・期日が戻る）", async () => {
    const w = await fresh();
    const a = await add(w, "一");
    const fix = await s.breakWrites("audit_events");
    try {
      const r = await update(w, a, { name: "証跡で落ちる", due_on: "2027-03-31" });
      expect(r.status).toBe(503);
      expect(await code(r)).toBe("E-PAGE-003");
    } finally {
      await fix();
    }
    expect(
      await s.n("select count(*) n from ticket_milestones where id = $1 and name = '一' and due_on = '2026-12-25'", [
        a,
      ]),
    ).toBe(1);
  });
  it("K1491-DB-001 関数は 4 本とも edit の権限が無い人には { error: forbidden } で何も書かない（足す・直す・消す・並べる）・持つ人は書ける", async () => {
    const w = await fresh();
    const a = await add(w, "一");
    const before = JSON.stringify(await list(w));
    const fn = (p: typeof w.member, sql: string, args: unknown[]) =>
      withTenant(
        s.f.pool,
        ctxOf(w, p),
        async (c) => (await c.query(`select ${sql} r`, args)).rows[0]!.r as { error?: string },
      );
    const calls: [string, unknown[]][] = [
      ["app.ticket_milestone_create($1, $2::date, $3)", ["関数で足す", "2026-12-25", null]],
      ["app.ticket_milestone_update($1::uuid, $2::jsonb)", [a, JSON.stringify({ name: "関数で直す" })]],
      ["app.ticket_milestone_delete($1::uuid, $2::uuid, $3)", [a, null, false]],
      ["app.ticket_milestone_reorder($1::uuid[])", [[a]]],
    ];
    for (const [sql, args] of calls) expect(await fn(w.member, sql, args), sql).toMatchObject({ error: "forbidden" });
    expect(JSON.stringify(await list(w))).toBe(before);
    expect((await fn(w.admin, calls[0]![0], calls[0]![1])).error).toBeUndefined();
    expect((await list(w)).length).toBe(2);
  });
  it("K1491-API-021 同時に書く（会社ごとの錠）：A を B へ・B を A へ移して消すを同時に流すと、片方は 200・もう片方は 409 E-MIL-005 で、チケットはどれも生きた節目を指す", async () => {
    const w = await fresh();
    const [a, b] = [await add(w, "一"), await add(w, "二")];
    const ta = await ticket(w, { milestone: a });
    const tb = await ticket(w, { milestone: b });
    const [r1, r2] = await Promise.all([del(w, a, `move_to=${b}`), del(w, b, `move_to=${a}`)]);
    expect([r1.status, r2.status].filter((x) => x === 200).length).toBe(1);
    const loser = r1.status === 200 ? r2 : r1;
    expect(loser.status).toBe(409);
    expect(await code(loser)).toBe("E-MIL-005");
    const alive = await s.n(
      `select count(*) n from tickets t join ticket_milestones m on m.id = t.milestone_id
        where t.id = any($1::uuid[]) and m.deleted_at is null`,
      [[ta, tb]],
    );
    expect(alive).toBe(2);
  });
  it("K1491-API-022 同時に書く（会社ごとの錠）：同じ名前を同時に 2 回足すと 201 と 409 E-MIL-001（503 でない）", async () => {
    const w = await fresh();
    const [n1, n2] = await Promise.all([
      create(w, { ...ok, name: "同時の名前" }),
      create(w, { ...ok, name: "同時の名前" }),
    ]);
    expect([n1.status, n2.status].sort()).toEqual([201, 409]);
    const loser = n1.status === 409 ? n1 : n2;
    expect(await code(loser)).toBe("E-MIL-001");
  });
  it("K1491-API-023 同時に書く（会社ごとの錠）：節目が 199 個の会社で同時に 2 つ足すと 201 と 409 E-MIL-002・生きた節目は 200（200 を超えない）", async () => {
    const v = await fresh();
    await s.f.admin.query(
      `insert into ticket_milestones (tenant_id, name, due_on, position)
       select $1, 'マイルストーン ' || g, date '2026-12-01' + g, g * 10 from generate_series(1, 199) g`,
      [v.tenantId],
    );
    const [c1, c2] = await Promise.all([
      create(v, { name: "同時 1", due_on: "2027-06-30" }),
      create(v, { name: "同時 2", due_on: "2027-06-30" }),
    ]);
    expect([c1.status, c2.status].sort()).toEqual([201, 409]);
    expect(await code(c1.status === 409 ? c1 : c2)).toBe("E-MIL-002");
    expect(
      await s.n("select count(*) n from ticket_milestones where tenant_id = $1 and deleted_at is null", [v.tenantId]),
    ).toBe(200);
  });
});
