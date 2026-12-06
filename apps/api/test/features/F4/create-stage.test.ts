// v1.0.4 K-1488「チケットを作る口（createTicket）が状態（会社の状態のマスタ ticket_stages の段の id）を受け取り、その状態で作る」の単体の試験
//   （口と DB・本物の Postgres）。テストの名前の頭の行 ID（K1488-API-… / K1488-DB-…）は 11_tickets/K-1488.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（決め D-128.198・決める人の答え answer=64c4dc682019）:
//   createTicket（POST /tickets）の stage_id は会社の状態のマスタの段の id（uuid）。送らなければマスタの先頭の段（position の小さい順・同じなら id）。
//   作るときに選べるのは、消していない段のうち、仕組みの段（is_fixed：確認中・承認待ち・実行中）・完了（key done）・保留（key hold）でない段
//     （手で状態を移す口 updateTicket の組 progress の決まり〔20261120130500_ticket_reopen.sql：仕組みの段と完了は移せない・保留は理由と条件が要る〕に合わせ、
//      作る口は保留の理由と条件を受けないので保留も選べない）。選べない段は 409 E-CONF-040（欄なし・何も作らない）
//   無い・消した・別の会社の段は 404 E-PAGE-001（欄なし・在るかを漏らさない・選べない選び先と同じ）。形の外（uuid でない・null・空の字）は入口の 422（欄 stage_id）
//   DB の関数 app.ticket_create（20261202125000_ticket_create_stage.sql で作り直す）も同じ決まり（言葉 STAGE_GONE・STAGE_NOT_CREATABLE）
//   複製で写す子（app.ticket_duplicate_apply を同じ migration で作り直す・決める人の答え answer=7089daddfb52 の F2・answer=2f87b365b4b7 で K-1424 から移した）：
//     子の段が今は理由の必須で理由が空なら既定の中（mid・理由 null）で写す・必須でない段の子は理由を写さない（複製は止めない）。子の状態は前のまま未着手（todo）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { jstDay } from "../../jst-clock.js";
import { startSettings, type Json, type Settings, type World } from "../F9/settings.harness.js";

let s: Settings;
let B: World;
beforeAll(async () => {
  s = await startSettings(["ticket-priorities", "ticket-update"]);
  B = await s.world("状態で作る B");
});
afterAll(async () => {
  await s.close();
});
const fresh = (): Promise<World> => s.world("状態で作る 一時");
const NOT_CREATABLE = "E-CONF-040";
const body = async (w: World, extra: Record<string, unknown> = {}) => ({
  scope_id: w.rootScope,
  kind_id: await s.kindId(w, "タスク"),
  title: "請求書を送る",
  assignee_member_id: w.member.id,
  due_on: jstDay(3),
  ...extra,
});
const create = async (w: World, extra: Record<string, unknown> = {}) =>
  s.call(w.member, "POST", "/tickets", await body(w, extra));
const madeId = async (r: Response): Promise<string> => {
  expect(r.status, await r.clone().text()).toBe(201);
  return ((await s.json(r))["data"] as Json)["id"] as string;
};
const stageOf = async (id: string): Promise<string> => s.one("select stage_id as id from tickets where id = $1", [id]);
const count = (w: World) => s.n("select count(*) as n from tickets where tenant_id = $1", [w.tenantId]);
/** 段を DB に直に足す（F9 の口を使わない）。key は null（会社が足した段） */
const addStage = (w: World, name: string, o: { position?: number; deleted?: boolean } = {}) =>
  s.one(
    `insert into ticket_stages (tenant_id, key, name, position, is_fixed, deleted_at)
     values ($1, null, $2, $3, false, $4) returning id`,
    [w.tenantId, name, o.position ?? 3, o.deleted ? new Date().toISOString() : null],
  );
/** 断りの体（error・code だけ。field・details・detail を付けない） */
const refused = async (r: Response, status: number, code: string) => {
  expect(r.status, await r.clone().text()).toBe(status);
  const b = await s.json(r);
  expect(b["code"]).toBe(code);
  for (const k of ["field", "details", "detail"]) expect(b, k).not.toHaveProperty(k);
};
const ctxOf = (w: World): TenantContext => ({
  tenantId: w.tenantId,
  userId: w.member.id,
  role: "member",
  stepUpAt: null,
});

describe("作る（createTicket）の状態", () => {
  it("K1488-API-001 状態を送らない：マスタの先頭の段（今の会社の既定では未着手 todo）で作る（前の決め打ちの todo と同じ段）", async () => {
    const w = await fresh();
    const first = await s.one(
      "select id from ticket_stages where tenant_id = $1 and deleted_at is null order by position, id limit 1",
      [w.tenantId],
    );
    const id = await madeId(await create(w));
    expect(await stageOf(id)).toBe(first);
    expect(first).toBe(await s.stageId(w, "todo"));
  });

  it("K1488-API-002 作業中（doing）の段の id で 201・列 stage_id は作業中", async () => {
    const w = await fresh();
    const doing = await s.stageId(w, "doing");
    const r = await create(w, { stage_id: doing });
    const id = await madeId(r);
    expect(await stageOf(id)).toBe(doing);
  });

  it("K1488-API-003 会社が足した段（key なし・仕組みでない）の id で 201・列はその段", async () => {
    const w = await fresh();
    const mine = await addStage(w, "見積り中");
    expect(await stageOf(await madeId(await create(w, { stage_id: mine })))).toBe(mine);
  });

  it("K1488-API-004 仕組みの段（確認中 checking・承認待ち awaiting_approval・実行中 running）は 409 E-CONF-040（欄なし）・チケットは増えない", async () => {
    const w = await fresh();
    const before = await count(w);
    for (const key of ["checking", "awaiting_approval", "running"])
      await refused(await create(w, { stage_id: await s.stageId(w, key) }), 409, NOT_CREATABLE);
    expect(await count(w)).toBe(before);
  });

  it("K1488-API-005 完了（done）と保留（hold）も 409 E-CONF-040・チケットは増えない（完了は「完了にする」から・保留は理由と条件が要るので作った後に移す）", async () => {
    const w = await fresh();
    const before = await count(w);
    for (const key of ["done", "hold"])
      await refused(await create(w, { stage_id: await s.stageId(w, key) }), 409, NOT_CREATABLE);
    expect(await count(w)).toBe(before);
  });

  it("K1488-API-006 無い・消した・別の会社の段の id は 404 E-PAGE-001（欄なし）・チケットは増えない", async () => {
    const w = await fresh();
    const gone = await addStage(w, "消した段", { deleted: true });
    const other = await s.stageId(B, "doing");
    const before = await count(w);
    for (const id of ["3fa85f64-5717-4562-b3fc-2c963f66afa6", gone, other])
      await refused(await create(w, { stage_id: id }), 404, "E-PAGE-001");
    expect(await count(w)).toBe(before);
  });

  it("K1488-API-007 形の外（uuid でない字・空の字・null・数）は 422（欄 stage_id）・チケットは増えない", async () => {
    const w = await fresh();
    const before = await count(w);
    for (const v of ["abc", "", null, 12]) {
      const r = await create(w, { stage_id: v });
      expect(r.status, `${JSON.stringify(v)} ${await r.clone().text()}`).toBe(422);
      const fields = (((await s.json(r))["details"] ?? []) as { field: string }[]).map((d) => d.field);
      expect(fields, JSON.stringify(v)).toContain("stage_id");
    }
    expect(await count(w)).toBe(before);
  });

  it("K1488-API-008 先頭の段の前に会社の段を並べた会社でも、送らなければ position の一番小さい段で作る", async () => {
    const w = await fresh();
    const top = await addStage(w, "受付", { position: -1 });
    expect(await stageOf(await madeId(await create(w)))).toBe(top);
  });

  it("K1488-API-009 複製（duplicate_of）：状態は元から写さない。送らなければ先頭の段・作業中を送れば作業中", async () => {
    const w = await fresh();
    const doing = await s.stageId(w, "doing");
    const src = await madeId(await create(w, { stage_id: doing }));
    expect(await stageOf(await madeId(await create(w, { duplicate_of: src })))).toBe(await s.stageId(w, "todo"));
    expect(await stageOf(await madeId(await create(w, { duplicate_of: src, stage_id: doing })))).toBe(doing);
  });
  it("K1488-API-010 複製で子を写す（app.ticket_duplicate_apply）：子の段が後から理由の必須になり子の理由が空なら、その子は既定の中（mid・理由なし）で写す（複製は止めず 201・503 にしない）／子の段が理由の必須でなくなったら子の理由は写さない・元の子は変わらない", async () => {
    const w = await fresh();
    const prio = async (id: string) =>
      (
        await s.f.admin.query<{ priority: string; priority_reason: string | null }>(
          "select priority, priority_reason from tickets where id = $1",
          [id],
        )
      ).rows[0]!;
    const parent = await madeId(await create(w, { title: "親" }));
    const lowKid = await madeId(await create(w, { title: "低の子", priority: "low", parent_ticket_id: parent }));
    const highKid = await madeId(
      await create(w, { title: "高の子", priority: "high", priority_reason: "子の理由", parent_ticket_id: parent }),
    );
    await s.f.admin.query(
      "update ticket_priorities set reason_required = (key = 'low') where tenant_id = $1 and key in ('low', 'high')",
      [w.tenantId],
    );
    const dup = await madeId(await create(w, { duplicate_of: parent, copy: ["children"] }));
    const kids = (
      await s.f.admin.query<{ title: string; priority: string; priority_reason: string | null }>(
        "select title, priority, priority_reason from tickets where parent_ticket_id = $1 and deleted_at is null order by priority",
        [dup],
      )
    ).rows;
    expect(kids).toEqual([
      { title: "高の子", priority: "high", priority_reason: null },
      { title: "低の子", priority: "mid", priority_reason: null },
    ]);
    expect(await prio(lowKid)).toEqual({ priority: "low", priority_reason: null });
    expect(await prio(highKid)).toEqual({ priority: "high", priority_reason: "子の理由" });
  });
});

describe("DB の関数 app.ticket_create", () => {
  it("K1488-DB-001 関数を直に：stage_id なしは先頭の段（列 stage_id を見る）・選べない段は STAGE_NOT_CREATABLE（409）・無い段は STAGE_GONE（404）・断りでは何も書かない", async () => {
    const w = await fresh();
    const base = await body(w);
    const call = (p: Record<string, unknown>) =>
      withTenant(
        s.f.pool,
        ctxOf(w),
        async (cl) =>
          (await cl.query<{ v: Json }>("select app.ticket_create($1::jsonb) as v", [JSON.stringify(p)])).rows[0]!.v,
      );
    const before = await count(w);
    const fixed = await call({ ...base, stage_id: await s.stageId(w, "running") });
    expect([fixed["ok"], fixed["status"], fixed["code"]]).toEqual([false, 409, "STAGE_NOT_CREATABLE"]);
    const gone = await call({ ...base, stage_id: await s.stageId(B, "doing") });
    expect([gone["ok"], gone["status"], gone["code"]]).toEqual([false, 404, "STAGE_GONE"]);
    expect(await count(w)).toBe(before);
    const made = await call(base);
    expect(made["ok"]).toBe(true);
    expect(await count(w)).toBe(before + 1);
    // stage_id なしは関数を直に呼ぶ道（先方の依頼から作る client_request_accept が通る道）でも先頭の段
    const first = await s.one(
      "select id from ticket_stages where tenant_id = $1 and deleted_at is null order by position, id limit 1",
      [w.tenantId],
    );
    expect(await stageOf(made["id"] as string)).toBe(first);
  });

  it("K1488-DB-002 作るのと段を消すのが重なる：作る取引が会社の段を選んで確定する前は、その段を消す関数は段の行を押さえられず待つ（lock_timeout 300ms で 55P03）。作る取引を確定した後に消すと in_use（ticket_count 1）で消えない", async () => {
    const w = await fresh();
    const mine = await addStage(w, "見積り中");
    const base = await body(w, { stage_id: mine });
    const setCtx =
      "select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', $3, true)";
    const a = await s.f.pool.connect();
    const b = await s.f.pool.connect();
    try {
      await a.query("begin");
      await a.query(setCtx, [w.tenantId, w.member.id, "member"]);
      const made = (await a.query<{ v: Json }>("select app.ticket_create($1::jsonb) as v", [JSON.stringify(base)]))
        .rows[0]!.v;
      expect(made["ok"]).toBe(true);
      await b.query("begin");
      await b.query(setCtx, [w.tenantId, w.admin.id, "admin"]);
      await b.query("set local lock_timeout = '300ms'");
      await expect(b.query("select app.ticket_stage_delete($1) as v", [mine])).rejects.toMatchObject({ code: "55P03" });
      await b.query("rollback");
      await a.query("commit");
      await b.query("begin");
      await b.query(setCtx, [w.tenantId, w.admin.id, "admin"]);
      const del = (await b.query<{ v: Json }>("select app.ticket_stage_delete($1) as v", [mine])).rows[0]!.v;
      await b.query("commit");
      expect(del).toMatchObject({ error: "in_use", ticket_count: 1 });
    } finally {
      await a.query("rollback").catch(() => undefined);
      await b.query("rollback").catch(() => undefined);
      a.release();
      b.release();
    }
  });

  it("K1488-DB-003 消すのが先で作るのが重なる：消す取引が会社の段を消した（data・未確定）間に作る関数を投げると、作る側は段の行で待ち、消す取引の確定の後に {ok:false, status:404, code:'STAGE_GONE'} を返す。作る取引を確定してもチケットは増えない（消した段にチケットができない）", async () => {
    const w = await fresh();
    const mine = await addStage(w, "見積り中");
    const base = await body(w, { stage_id: mine });
    const setCtx =
      "select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', $3, true)";
    const before = await count(w);
    const a = await s.f.pool.connect();
    const b = await s.f.pool.connect();
    try {
      await b.query("begin");
      await b.query(setCtx, [w.tenantId, w.admin.id, "admin"]);
      const del = (await b.query<{ v: Json }>("select app.ticket_stage_delete($1) as v", [mine])).rows[0]!.v;
      expect(del).toMatchObject({ data: { id: mine } });
      const pid = (await a.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]!.pid;
      await a.query("begin");
      await a.query(setCtx, [w.tenantId, w.member.id, "member"]);
      const pending = a.query<{ v: Json }>("select app.ticket_create($1::jsonb) as v", [JSON.stringify(base)]);
      // 作る側が段の行の錠で待っているのを見てから消す取引を確定する（待たずに確定すると順が試せない）
      let waiting = false;
      for (let i = 0; i < 100 && !waiting; i += 1) {
        const r = await s.f.pool.query<{ w: string | null }>(
          "select wait_event_type as w from pg_stat_activity where pid = $1",
          [pid],
        );
        waiting = r.rows[0]?.w === "Lock";
        if (!waiting) await new Promise((res) => setTimeout(res, 50));
      }
      expect(waiting).toBe(true);
      await b.query("commit");
      const made = (await pending).rows[0]!.v;
      expect([made["ok"], made["status"], made["code"]]).toEqual([false, 404, "STAGE_GONE"]);
      await a.query("commit");
      expect(await count(w)).toBe(before);
      expect(await s.n("select count(*) as n from tickets where stage_id = $1", [mine])).toBe(0);
    } finally {
      await a.query("rollback").catch(() => undefined);
      await b.query("rollback").catch(() => undefined);
      a.release();
      b.release();
    }
  });
});
