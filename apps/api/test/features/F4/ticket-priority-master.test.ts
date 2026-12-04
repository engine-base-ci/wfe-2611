// v1.0.4 K-1424「チケットの優先度を、会社の優先度のマスタで作る・変える（段の在る・理由の必須・名前を表から読む・契約の mid・high を外す）」の単体の試験
//   （口と DB・本物の Postgres）。テストの名前の頭の行 ID（K1424-API-… / K1424-DB-…）は 11_tickets/K-1424.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。
//
// 試験が決める形（代表の答え answer=08ef99a9aba9・D-150.62。表 ticket_priorities は K-1422・書く口は K-1423）:
//   createTicket（POST /tickets）・updateTicket（PATCH /tickets/:id の組 ticketSort）の priority は会社の消していない段の key（空・送らないは既定の mid）。
//     マスタ（DB）で決まる断りは 404・409（欄・details・detail を付けない・D-150.34・D-150.51・決める人の答え answer=7089daddfb52）：
//     無い・消した・別の会社の key は 404 E-PAGE-001。理由が必須の段で理由が空なら 409 E-CONF-041。理由が必須でない段で理由を送ったら 409 E-CONF-042。
//     422 は契約に書ける形の誤りだけ（大文字・使えない字・41 字以上は欄 priority）。
//   複製で写す子（app.ticket_duplicate_apply）：子の段が今は理由の必須で理由が空なら既定の中（mid）で写す・必須でない段の子は理由を写さない（複製は止めない）。
//   やり取りの変更の 1 行は今の段の名前で書く（「優先度を 中 → 最優先 に変えた」・理由が必須の段は「（理由：…）」）。changes は { field, from, to, from_key, to_key, note? }
//   DB の関数 app.ticket_sort_set（20261202100200_ticket_priority_use.sql で作り直す）も同じ決まり（bad_priority・reason_required・reason_not_allowed）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { jstDay } from "../../jst-clock.js";
import { startSettings, type Json, type Settings, type World } from "../F9/settings.harness.js";

let s: Settings;
let B: World;
beforeAll(async () => {
  s = await startSettings(["ticket-priorities", "ticket-update"]);
  B = await s.world("優先度を使う B");
});
afterAll(async () => {
  await s.close();
});
const fresh = (): Promise<World> => s.world("優先度を使う 一時");
const SHAPE_MSG = "優先度は、チケットの設定にある段から選んでください";
const GONE = "E-PAGE-001"; // 段が無い・消した・別の会社（404）
const MISSING = "E-CONF-041"; // 理由が必須の段で理由が無い（409）
const ONLY = "E-CONF-042"; // 理由が必須でない段に理由（409）
/** 段を DB に直に足す（K-1423 の口を使わない） */
const addPrio = (w: World, key: string, name: string, o: { reason?: boolean; deleted?: boolean } = {}) =>
  s.one(
    `insert into ticket_priorities (tenant_id, key, name, color_key, dir, reason_required, position, deleted_at)
     values ($1, $2, $3, 'plum', 'up2', $4, 40, $5) returning id`,
    [w.tenantId, key, name, o.reason ?? false, o.deleted ? new Date().toISOString() : null],
  );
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
const patch = (w: World, id: string, b: unknown) => s.call(w.member, "PATCH", `/tickets/${id}`, b);
const row = async (id: string) =>
  (
    await s.f.admin.query<{ priority: string; priority_reason: string | null }>(
      "select priority, priority_reason from tickets where id = $1",
      [id],
    )
  ).rows[0]!;
const lines = async (id: string) =>
  (
    await s.f.admin.query<{ body: string; changes: Json[] }>(
      // K-1465：作る口で作ると作成の行（欄 created）が足るので、作成・リンク・ゲストへの共有の自動の行を除いて読む（create-ticket-defaults と同じ数え方）
      "select body, changes from ticket_messages where ticket_id = $1 and kind = 'change' and coalesce(changes->0->>'field', '') not in ('created', 'link', 'guest_share') order by created_at, id",
      [id],
    )
  ).rows;
const details = async (r: Response): Promise<{ field: string; message: string }[]> =>
  ((await s.json(r))["details"] ?? []) as { field: string; message: string }[];
/** 404・409 の断り：番号だけ・欄・details・detail を付けない（在るかを漏らさない・D-150.34） */
const refused = async (r: Response, code: string, label = ""): Promise<void> => {
  const text = await r.clone().text();
  expect(r.status, `${label}: ${text}`).toBe(code === GONE ? 404 : 409);
  const j = await s.json(r);
  expect(j["code"], label).toBe(code);
  for (const k of ["field", "details", "detail"]) expect(Object.keys(j), `${label}: ${k} を付けない`).not.toContain(k);
};
const madeId = async (r: Response): Promise<string> => {
  expect(r.status, await r.clone().text()).toBe(201);
  return ((await s.json(r))["data"] as Json)["id"] as string;
};
const ctxOf = (w: World): TenantContext => ({
  tenantId: w.tenantId,
  userId: w.member.id,
  role: "member",
  stepUpAt: null,
});

describe("作る（createTicket）", () => {
  it("K1424-API-001 会社の段で作れる：低（low）・足した段の key で 201・列に key・優先度を送らない／空は既定の中（mid）・中の名前を直しても既定は mid", async () => {
    const w = await fresh();
    await addPrio(w, "p-top", "最優先");
    expect((await row(await madeId(await create(w, { priority: "low" })))).priority).toBe("low");
    expect((await row(await madeId(await create(w, { priority: "p-top" })))).priority).toBe("p-top");
    expect((await row(await madeId(await create(w)))).priority).toBe("mid");
    await s.f.admin.query("update ticket_priorities set name = '普通' where tenant_id = $1 and key = 'mid'", [
      w.tenantId,
    ]);
    expect((await row(await madeId(await create(w, { priority: "" })))).priority).toBe("mid");
  });
  it("K1424-API-002 無い・消した・別の会社の key は 404 E-PAGE-001（欄なし）・形の外（大文字）は 422（欄 priority）・チケットは増えない・題名も空なら形の 422 だけ（段は引かない）", async () => {
    const w = await fresh();
    await addPrio(w, "p-gone", "消した段", { deleted: true });
    await addPrio(B, "only-b", "B だけ");
    const n0 = await s.n("select count(*) n from tickets where tenant_id = $1", [w.tenantId]);
    for (const priority of ["urgent", "p-gone", "only-b"]) await refused(await create(w, { priority }), GONE, priority);
    const upper = await create(w, { priority: "HIGH" });
    expect(upper.status).toBe(422);
    expect(await details(upper)).toContainEqual({ field: "priority", message: SHAPE_MSG });
    // 形の誤り（題名が空）があるときは段を引かず、形の 422 だけを返す（直して送り直すと段の 422）
    const both = await create(w, { title: "", priority: "urgent" });
    expect(both.status).toBe(422);
    expect((await details(both)).map((d) => d.field)).toEqual(["title"]);
    expect(await s.n("select count(*) n from tickets where tenant_id = $1", [w.tenantId])).toBe(n0);
  });
  it("K1424-API-003 理由：必須の段（高・足した必須の段）で理由が無い・空白だけは 409 E-CONF-041（欄なし）・理由つきは 201・必須でない段（中・低）に理由を送ると 409 E-CONF-042（欄なし）", async () => {
    const w = await fresh();
    await addPrio(w, "p-must", "要確認", { reason: true });
    const cases: [Record<string, unknown>, string][] = [
      [{ priority: "high" }, MISSING],
      [{ priority: "high", priority_reason: "　 " }, MISSING],
      [{ priority: "p-must" }, MISSING],
      [{ priority: "low", priority_reason: "急ぎ" }, ONLY],
      [{ priority_reason: "理由だけ" }, ONLY],
    ];
    for (const [extra, code] of cases) await refused(await create(w, extra), code, JSON.stringify(extra));
    const id = await madeId(await create(w, { priority: "p-must", priority_reason: "先方の確認が要る" }));
    expect(await row(id)).toEqual({ priority: "p-must", priority_reason: "先方の確認が要る" });
  });
  it("K1424-API-004 マスタで高の「理由を必須にする」を外すと、高は理由なしで作れ、理由を送ると 409 E-CONF-042（欄なし）", async () => {
    const w = await fresh();
    await s.f.admin.query(
      "update ticket_priorities set reason_required = false where tenant_id = $1 and key = 'high'",
      [w.tenantId],
    );
    expect(await row(await madeId(await create(w, { priority: "high" })))).toEqual({
      priority: "high",
      priority_reason: null,
    });
    await refused(await create(w, { priority: "high", priority_reason: "急ぎ" }), ONLY);
  });
});

describe("変える（updateTicket の組 ticketSort）", () => {
  it("K1424-API-005 足した段へ変える：200・列が key・変更の 1 行「<名前> が優先度を 中 → 最優先 に変えた」・changes に名前と key", async () => {
    const w = await fresh();
    await addPrio(w, "p-top", "最優先");
    const id = await madeId(await create(w));
    const r = await patch(w, id, { priority: "p-top" });
    expect(r.status, await r.clone().text()).toBe(200);
    expect(await row(id)).toEqual({ priority: "p-top", priority_reason: null });
    const ls = await lines(id);
    expect(ls.length).toBe(1);
    expect(ls[0]!.body).toBe("メンバー が優先度を 中 → 最優先 に変えた");
    expect(ls[0]!.changes).toEqual([{ field: "priority", from: "中", to: "最優先", from_key: "mid", to_key: "p-top" }]);
  });
  it("K1424-API-006 理由が必須の足した段へ：理由なしは 409 E-CONF-041（欄なし）・理由つきで 200・行に「（理由：…）」と note", async () => {
    const w = await fresh();
    await addPrio(w, "p-must", "要確認", { reason: true });
    const id = await madeId(await create(w));
    await refused(await patch(w, id, { priority: "p-must" }), MISSING);
    expect((await patch(w, id, { priority: "p-must", priority_reason: "先方の確認" })).status).toBe(200);
    const ls = await lines(id);
    expect(ls.length).toBe(1);
    expect(ls[0]!.body).toBe("メンバー が優先度を 中 → 要確認 に変えた（理由：先方の確認）");
    expect(ls[0]!.changes).toEqual([
      { field: "priority", from: "中", to: "要確認", from_key: "mid", to_key: "p-must", note: "先方の確認" },
    ]);
  });
  it("K1424-API-007 必須の段から必須でない段へ：200・理由の列は空・行は「高 → 低」。必須でない段に理由を一緒に送ると 409 E-CONF-042（欄なし）・何も変わらない", async () => {
    const w = await fresh();
    const id = await madeId(await create(w, { priority: "high", priority_reason: "最初の理由" }));
    await refused(await patch(w, id, { priority: "low", priority_reason: "要らない理由" }), ONLY);
    expect(await row(id)).toEqual({ priority: "high", priority_reason: "最初の理由" });
    expect((await patch(w, id, { priority: "low" })).status).toBe(200);
    expect(await row(id)).toEqual({ priority: "low", priority_reason: null });
    expect((await lines(id))[0]!.body).toBe("メンバー が優先度を 高 → 低 に変えた");
  });
  it("K1424-API-008 無い・消した・別の会社の key へ変えると 404 E-PAGE-001（欄なし）・何も変わらない・行も増えない", async () => {
    const w = await fresh();
    await addPrio(w, "p-gone", "消した段", { deleted: true });
    await addPrio(B, "only-b2", "B だけ 2");
    const id = await madeId(await create(w));
    for (const priority of ["urgent", "p-gone", "only-b2"])
      await refused(await patch(w, id, { priority }), GONE, priority);
    expect(await row(id)).toEqual({ priority: "mid", priority_reason: null });
    expect((await lines(id)).length).toBe(0);
  });
  it("K1424-API-009 段の名前を直した後の変更の行は今の名前（中を「普通」・高を「急ぎ」に直す → 「普通 → 急ぎ」）・key は変わらない", async () => {
    const w = await fresh();
    await s.f.admin.query(
      "update ticket_priorities set name = case key when 'mid' then '普通' when 'high' then '急ぎ' else name end where tenant_id = $1",
      [w.tenantId],
    );
    const id = await madeId(await create(w));
    expect((await patch(w, id, { priority: "high", priority_reason: "先方の締め" })).status).toBe(200);
    const ls = await lines(id);
    expect(ls[0]!.body).toBe("メンバー が優先度を 普通 → 急ぎ に変えた（理由：先方の締め）");
    expect(ls[0]!.changes[0]).toMatchObject({ from: "普通", to: "急ぎ", from_key: "mid", to_key: "high" });
  });
  it("K1424-API-010 理由だけ直す：理由が必須の段のまま理由を直すと 200・行「優先度の理由を直した（理由：…）」／必須でない段で理由だけ送ると 409 E-CONF-042（欄なし）", async () => {
    const w = await fresh();
    const id = await madeId(await create(w, { priority: "high", priority_reason: "最初" }));
    expect((await patch(w, id, { priority_reason: "直した" })).status).toBe(200);
    expect((await lines(id))[0]!.body).toBe("メンバー が優先度の理由を直した（理由：直した）");
    const id2 = await madeId(await create(w, { priority: "low" }));
    await refused(await patch(w, id2, { priority_reason: "要らない" }), ONLY);
  });
});

describe("理由を送ったかと複製", () => {
  it("K1424-API-011 理由を「送った」は前後の空白と制御文字を落として字が残るときだけ：中で priority_reason が null・空・空白だけなら 201（理由は空）", async () => {
    const w = await fresh();
    for (const priority_reason of [null, "", "　 \t"]) {
      const r = await create(w, { priority: "mid", priority_reason });
      expect(await row(await madeId(r)), JSON.stringify(priority_reason)).toEqual({
        priority: "mid",
        priority_reason: null,
      });
    }
  });
  it("K1424-API-012 複製（項目を写す）：段が今は理由の必須でなければ理由は写さず 201（高の必須を外した会社の高の元）・段が後から理由の必須になり元の理由が空なら 409 E-CONF-041（欄なし）", async () => {
    const w = await fresh();
    const src = await madeId(await create(w, { priority: "high", priority_reason: "元の理由" }));
    await s.f.admin.query(
      "update ticket_priorities set reason_required = false where tenant_id = $1 and key = 'high'",
      [w.tenantId],
    );
    const dup = await create(w, { duplicate_of: src, copy: ["fields"] });
    expect(await row(await madeId(dup))).toEqual({ priority: "high", priority_reason: null });
    const low = await madeId(await create(w, { priority: "low" }));
    await s.f.admin.query("update ticket_priorities set reason_required = true where tenant_id = $1 and key = 'low'", [
      w.tenantId,
    ]);
    await refused(await create(w, { duplicate_of: low, copy: ["fields"] }), MISSING);
  });
  it("K1424-API-013 変える：今と同じ必須の段を理由なしで送ると今の理由のまま（200・changed false・行は増えない）／必須の段から別の必須の段へ理由なしは 409 E-CONF-041（欄なし）", async () => {
    const w = await fresh();
    await addPrio(w, "p-must", "要確認", { reason: true });
    const id = await madeId(await create(w, { priority: "high", priority_reason: "最初の理由" }));
    const same = await patch(w, id, { priority: "high" });
    expect(same.status).toBe(200);
    expect(((await s.json(same))["data"] as Json)["changed"]).toBe(false);
    expect(await row(id)).toEqual({ priority: "high", priority_reason: "最初の理由" });
    await refused(await patch(w, id, { priority: "p-must" }), MISSING);
    expect((await lines(id)).length).toBe(0);
  });
  it("K1424-API-014 複製で子を写す：子の段が後から理由の必須になり子の理由が空なら、その子は既定の中（mid・理由なし）で写す（複製は止めず 201・503 にしない）／子の段が理由の必須でなくなったら子の理由は写さない・元の子は変わらない", async () => {
    const w = await fresh();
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
    expect(await row(lowKid)).toEqual({ priority: "low", priority_reason: null });
    expect(await row(highKid)).toEqual({ priority: "high", priority_reason: "子の理由" });
  });
});

describe("DB の関数", () => {
  it("K1424-DB-001 app.ticket_sort_set を直に叩く：無い・消した key は bad_priority（欄 priority）・必須の段で理由なしは reason_required・必須でない段に理由は reason_not_allowed（欄 priority_reason）・どれも何も書かない", async () => {
    const w = await fresh();
    await addPrio(w, "p-gone", "消した段", { deleted: true });
    const id = await madeId(await create(w));
    const call = (p: Record<string, unknown>) =>
      withTenant(
        s.f.pool,
        ctxOf(w),
        async (c) =>
          (await c.query("select app.ticket_sort_set($1, $2::jsonb) r", [id, JSON.stringify(p)])).rows[0]!.r as Json,
      );
    expect(await call({ priority: "urgent" })).toMatchObject({ error: "bad_priority", field: "priority" });
    expect(await call({ priority: "p-gone" })).toMatchObject({ error: "bad_priority", field: "priority" });
    expect(await call({ priority: "high" })).toMatchObject({ error: "reason_required", field: "priority_reason" });
    expect(await call({ priority: "low", priority_reason: "x" })).toMatchObject({
      error: "reason_not_allowed",
      field: "priority_reason",
    });
    expect(await row(id)).toEqual({ priority: "mid", priority_reason: null });
    expect((await lines(id)).length).toBe(0);
  });
});
