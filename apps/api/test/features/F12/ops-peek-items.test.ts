// K-1934 運営が 1 社の中を見ている間に、その会社の物を見るだけで読む
//   listOpsPeekItems（GET /api/v1/ops/workspaces/:id/peek_items?kind=）・getOpsPeekItem（GET /api/v1/ops/peek_items/:id）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   決め D-192.17：読めるのは、その会社をいま開いている運営の人だけ。一覧は 7 欄、1 件は本文まで。読むたびに運営の記録と会社の記録に残す。
//   許可は土台（ops-act.harness.ts の grant）で DB に直に置く（openPeek は K-969 の試験が見る）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { startOpsAct, type OpsAct } from "./ops-act.harness.js";
import { isFlat, type Json, type Ws } from "./ops-ws.harness.js";
import type { Person } from "../fixture.js";

let t: OpsAct;
let opsAll: Person;
let opsOther: Person;
let opsNoPeek: Person;
let w: Ws;
let other: Ws;
let ticketId: string;
/** 番号は DB の引き金が振る（入れた字は使われない）ので、入れた後に読む */
let ticketRef: string;
let goneTicket: string;
let approvalId: string;
let decidedApproval: string;
let runId: string;
let otherTicket: string;

const ROW_KEYS = ["at", "id", "kind", "person", "ref", "state", "title"];
const ITEM_KEYS = [...ROW_KEYS, "note", "sections", "workspace_id"].sort();
const DOC = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "送付先を経理に変える" }] }],
};

const one = async (sql: string, p: unknown[]): Promise<string> =>
  String((await t.f.admin.query<{ id: string }>(sql, p)).rows[0]!.id);

async function ticket(ws: Ws, number: string, title: string, o: { deleted?: boolean } = {}): Promise<string> {
  const kind = await one(
    "select id from ticket_kinds where tenant_id = $1 and deleted_at is null order by id limit 1",
    [ws.tenantId],
  );
  const stage = await one(
    "select id from ticket_stages where tenant_id = $1 and deleted_at is null order by position, id limit 1",
    [ws.tenantId],
  );
  return one(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, created_by, deleted_at)
     values ($1, $2, $3, $4, $5, $6, $7, $7, $8) returning id`,
    [ws.tenantId, ws.rootScope, number, kind, stage, title, ws.admin.id, o.deleted ? new Date() : null],
  );
}

beforeAll(async () => {
  t = await startOpsAct("k1934", ["ops-peek-items"]);
  opsAll = await t.ops("高本");
  opsOther = await t.ops("佐野");
  opsNoPeek = await t.ops("お金だけ", ["money"]);
  w = await t.ws("ミナト企画");
  other = await t.ws("ハル工房");
  ticketId = await ticket(w, "MN-41", "請求書の送付先を変えて送る");
  ticketRef = await one("select number as id from tickets where id = $1", [ticketId]);
  goneTicket = await ticket(w, "MN-40", "消したチケット", { deleted: true });
  otherTicket = await ticket(other, "HK-1", "別の会社のチケット");
  await t.f.admin.query(
    "insert into ticket_sections (tenant_id, ticket_id, section_key, position, body) values ($1, $2, 'body', 0, $3::jsonb)",
    [w.tenantId, ticketId, JSON.stringify({ doc: DOC, text: "送付先を経理に変える" })],
  );
  approvalId = await one(
    "insert into approvals (tenant_id, scope_id, ticket_id, requested_by, approver_member_id, note) values ($1, $2, $3, $4, $4, '送付先を確かめてください') returning id",
    [w.tenantId, w.rootScope, ticketId, w.admin.id],
  );
  decidedApproval = await one(
    "insert into approvals (tenant_id, scope_id, ticket_id, approver_member_id, decision, decided_at) values ($1, $2, $3, $4, 'approve', now()) returning id",
    [w.tenantId, w.rootScope, ticketId, w.admin.id],
  );
  runId = await one(
    `insert into action_runs (tenant_id, scope_id, ticket_id, status_id, phase, started_at, error_summary, created_by)
     values ($1, $2, $3, 'stopped', 'execute', now() - interval '1 hour', '送る先の画面が開けなかった', $4) returning id`,
    [w.tenantId, w.rootScope, ticketId, w.admin.id],
  );
});
afterAll(async () => {
  await t.close();
});

const list = async (wsId: string, kind: string | null, who: Person | null = opsAll) => {
  const r = await t.act(who, "GET", `/ops/workspaces/${wsId}/peek_items${kind === null ? "" : `?kind=${kind}`}`);
  return { r, b: await t.json(r) };
};
const item = async (id: string, who: Person | null = opsAll) => {
  const r = await t.act(who, "GET", `/ops/peek_items/${id}`);
  return { r, b: await t.json(r) };
};
const opsLog = (tenant: string, action: string) =>
  t.n("select count(*) as n from ops_audit_events where target_tenant_id = $1 and action = $2", [tenant, action]);
const wsLog = (tenant: string, action: string) =>
  t.n("select count(*) as n from audit_events where tenant_id = $1 and action = $2 and actor_role = 'ops'", [
    tenant,
    action,
  ]);
const closeAll = (tenant: string) =>
  t.f.admin.query("update support_access_grants set closed_at = now() where tenant_id = $1 and closed_at is null", [
    tenant,
  ]);
const rowsOf = (b: Json): Json[] => b.data as Json[];

describe("K-1934 中を見ている間の一覧（listOpsPeekItems）", () => {
  it("K1934-API-001 チケット：開いている人は 200。1 行はちょうど 7 欄で、番号・題・状態の名前・担当の名前・時刻（末尾 Z）。消したチケットと別の会社のチケットは出ない", async () => {
    await t.grant(w.tenantId, opsAll);
    const { r, b } = await list(w.tenantId, "tickets");
    expect(r.status, JSON.stringify(b)).toBe(200);
    const rows = rowsOf(b);
    for (const x of rows) expect(Object.keys(x).sort()).toEqual(ROW_KEYS);
    const ids = rows.map((x) => x["id"]);
    expect(ids).toContain(ticketId);
    expect(ids).not.toContain(goneTicket);
    expect(ids).not.toContain(otherTicket);
    const x = rows.find((v) => v["id"] === ticketId)!;
    expect([x["kind"], x["ref"], x["title"]]).toEqual(["tickets", ticketRef, "請求書の送付先を変えて送る"]);
    expect(typeof x["state"]).toBe("string");
    expect(String(x["at"])).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    await closeAll(w.tenantId);
  });

  it("K1934-API-002 承認待ち：決めていない承認だけ（決めた承認は出ない）。状態は waiting・題と番号は付いたチケット・人は頼んだ人", async () => {
    await t.grant(w.tenantId, opsAll);
    const { r, b } = await list(w.tenantId, "approvals");
    expect(r.status).toBe(200);
    const ids = rowsOf(b).map((x) => x["id"]);
    expect(ids).toContain(approvalId);
    expect(ids).not.toContain(decidedApproval);
    const x = rowsOf(b).find((v) => v["id"] === approvalId)!;
    expect([x["kind"], x["ref"], x["title"], x["state"]]).toEqual([
      "approvals",
      ticketRef,
      "請求書の送付先を変えて送る",
      "waiting",
    ]);
    await closeAll(w.tenantId);
  });

  it("K1934-API-003 分身の実行の記録：状態は status_id の鍵のまま（stopped）。実行の中身（claude_events など）の欄は無い", async () => {
    await t.grant(w.tenantId, opsAll);
    const { r, b } = await list(w.tenantId, "runs");
    expect(r.status).toBe(200);
    const x = rowsOf(b).find((v) => v["id"] === runId)!;
    expect([x["kind"], x["state"], x["ref"]]).toEqual(["runs", "stopped", ticketRef]);
    expect(Object.keys(x).sort()).toEqual(ROW_KEYS);
    await closeAll(w.tenantId);
  });

  it("K1934-API-004 記録：一覧を読むと運営の記録と会社の記録に peek.list が 1 行ずつ。grant_id は開いた許可・payload に kind と target_label（会社名）", async () => {
    const g = await t.grant(w.tenantId, opsAll);
    const [o0, w0] = [await opsLog(w.tenantId, "peek.list"), await wsLog(w.tenantId, "peek.list")];
    expect((await list(w.tenantId, "approvals")).r.status).toBe(200);
    expect([await opsLog(w.tenantId, "peek.list"), await wsLog(w.tenantId, "peek.list")]).toEqual([o0 + 1, w0 + 1]);
    const e = (await t.row<{ gid: string; p: Json }>(
      "select grant_id as gid, payload as p from ops_audit_events where target_tenant_id = $1 and action = 'peek.list' order by occurred_at desc limit 1",
      [w.tenantId],
    ))!;
    expect([e.gid, e.p["kind"], e.p["target_label"]]).toEqual([g, "approvals", w.name]);
    await closeAll(w.tenantId);
  });

  it("K1934-API-005 開いていない：許可が無い・閉じた・期限が切れた・ほかの運営の人が開いた、はどれも 409 E-OPS-002（欄なし）。会社の物を返さず記録も増えない", async () => {
    const o0 = await opsLog(w.tenantId, "peek.list");
    const none = await list(w.tenantId, "tickets");
    expect([none.r.status, none.b["code"], isFlat(none.b)]).toEqual([409, "E-OPS-002", true]);
    await t.grant(w.tenantId, opsAll, { closed: true });
    expect((await list(w.tenantId, "tickets")).r.status).toBe(409);
    await t.grant(w.tenantId, opsAll, { minutesLeft: -1 });
    expect((await list(w.tenantId, "tickets")).r.status).toBe(409);
    await t.grant(w.tenantId, opsOther);
    const mine = await list(w.tenantId, "tickets");
    expect([mine.r.status, mine.b.data]).toEqual([409, undefined]);
    expect(await opsLog(w.tenantId, "peek.list")).toBe(o0);
    await closeAll(w.tenantId);
  });

  it("K1934-API-006 入口：ログインなし 401・「中を見る」を持たない運営の人 403・顧客の人 403・無い会社 404（欄なし）・kind の知らない値／知らない問い合わせは 422。kind を省くとチケットの一覧（200）", async () => {
    await t.grant(w.tenantId, opsAll);
    expect((await list(w.tenantId, "tickets", null)).r.status).toBe(401);
    expect((await list(w.tenantId, "tickets", opsNoPeek)).r.status).toBe(403);
    expect((await list(w.tenantId, "tickets", w.admin)).r.status).toBe(403);
    const gone = await list(randomUUID(), "tickets");
    expect([gone.r.status, isFlat(gone.b)]).toEqual([404, true]);
    const none = await list(w.tenantId, null);
    expect(none.r.status, JSON.stringify(none.b)).toBe(200);
    expect(none.b["data"]).toEqual((await list(w.tenantId, "tickets")).b["data"]);
    expect((await list(w.tenantId, "members")).r.status).toBe(422);
    expect((await t.act(opsAll, "GET", `/ops/workspaces/${w.tenantId}/peek_items?kind=tickets&q=x`)).status).toBe(422);
    await closeAll(w.tenantId);
  });
});

describe("K-1934 中を見ている間の 1 件（getOpsPeekItem）", () => {
  it("K1934-API-010 チケット：200。一覧の 7 欄に workspace_id・sections・note。sections は本文の区画（key と body）で、body は入れた本文のまま", async () => {
    await t.grant(w.tenantId, opsAll);
    const { r, b } = await item(ticketId);
    expect(r.status, JSON.stringify(b)).toBe(200);
    const d = b.data as Json;
    expect(Object.keys(d).sort()).toEqual(ITEM_KEYS);
    expect([d["kind"], d["ref"], d["workspace_id"], d["note"]]).toEqual(["tickets", ticketRef, w.tenantId, null]);
    expect(d["sections"]).toEqual([{ key: "body", body: DOC }]);
    await closeAll(w.tenantId);
  });

  it("K1934-API-011 承認と実行：承認は note にひとこと・実行は note に止まった訳。sections は空の並び", async () => {
    await t.grant(w.tenantId, opsAll);
    const a = (await item(approvalId)).b.data as Json;
    expect([a["kind"], a["note"], a["sections"]]).toEqual(["approvals", "送付先を確かめてください", []]);
    const x = (await item(runId)).b.data as Json;
    expect([x["kind"], x["state"], x["note"], x["sections"]]).toEqual([
      "runs",
      "stopped",
      "送る先の画面が開けなかった",
      [],
    ]);
    await closeAll(w.tenantId);
  });

  it("K1934-API-012 記録：1 件を開くと運営の記録と会社の記録に peek.read が 1 行ずつ。対象はその表（tickets）と物の id・grant_id は開いた許可", async () => {
    const g = await t.grant(w.tenantId, opsAll);
    const [o0, w0] = [await opsLog(w.tenantId, "peek.read"), await wsLog(w.tenantId, "peek.read")];
    expect((await item(ticketId)).r.status).toBe(200);
    expect([await opsLog(w.tenantId, "peek.read"), await wsLog(w.tenantId, "peek.read")]).toEqual([o0 + 1, w0 + 1]);
    const e = (await t.row<{ ty: string; tid: string; gid: string }>(
      "select target_type as ty, target_id as tid, grant_id as gid from ops_audit_events where target_tenant_id = $1 and action = 'peek.read' order by occurred_at desc limit 1",
      [w.tenantId],
    ))!;
    expect([e.ty, e.tid, e.gid]).toEqual(["tickets", ticketId, g]);
    await closeAll(w.tenantId);
  });

  it("K1934-API-013 守り：開いていない会社の物は 409 E-OPS-002（開いているのが別の会社でも）。無い id・消したチケット・決めた承認は 404（欄なし）。どれも記録は増えない", async () => {
    await t.grant(w.tenantId, opsAll);
    const o0 = (await opsLog(other.tenantId, "peek.read")) + (await opsLog(w.tenantId, "peek.read"));
    const x = await item(otherTicket);
    expect([x.r.status, x.b["code"], x.b.data]).toEqual([409, "E-OPS-002", undefined]);
    for (const id of [randomUUID(), goneTicket, decidedApproval]) {
      const y = await item(id);
      expect([y.r.status, isFlat(y.b)], id).toEqual([404, true]);
    }
    expect((await opsLog(other.tenantId, "peek.read")) + (await opsLog(w.tenantId, "peek.read"))).toBe(o0);
    await closeAll(w.tenantId);
  });

  it("K1934-API-014 入口：ログインなし 401・「中を見る」を持たない運営の人 403（物が在るかを漏らさない）・顧客の人 403・uuid でない id は 422", async () => {
    await t.grant(w.tenantId, opsAll);
    expect((await item(ticketId, null)).r.status).toBe(401);
    expect((await item(ticketId, opsNoPeek)).r.status).toBe(403);
    expect((await item(randomUUID(), opsNoPeek)).r.status).toBe(403);
    expect((await item(ticketId, w.admin)).r.status).toBe(403);
    expect((await item("abc")).r.status).toBe(422);
    await closeAll(w.tenantId);
  });
});
