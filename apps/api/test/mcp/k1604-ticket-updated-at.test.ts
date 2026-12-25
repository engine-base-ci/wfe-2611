// K-1604「チケットの更新日時」の試験（本物の Postgres・本物の口・MCP の道具は口を中で呼ぶ・migration 20261224080400_ticket_updated_at_touch.sql）。
// 行 ID（K1604-API-…）は 11_tickets/K-1604.md の表に 1 対 1。土台は ./k1526.kit.ts（チケットの道具と口の hooks）に、やり取りの口の hooks と
//   やり取りの道具（apps/api/src/mcp/tools/thread.ts）を足す。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 決まり：更新日時（tickets.updated_at）は、チケットの行を書いた（状態・担当・期限…）・本文（区画）を書いた・書き込み（kind post）を足した・直した・消したときに今になる。
//   読む（詳細・一覧・やり取り）・開く（最後に開いた時刻）・☆ では変わらない。
//   更新の行・仕組みの行（kind change・system）だけを足しても変わらない（ほかの変更の写し・複製やリンクの相手のチケットを動かさない）。
//   文脈の無い書き込み（会社の文脈も誰がも無い＝管理者の接続の素の書き込み・migration）でも変わらない。
// 確かめ方：引き金を通さずに（session_replication_role = replica）更新日時を過去の時刻 PAST にしてから操作し、PAST より後になったか・PAST のままかを読む。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { HookDeps, HookModule } from "../../src/hooks/registry.js";
import { asPerson, mkTicket, stageId, world, type World } from "../features/F4/change-log.harness.js";
import { quietWrite, type Person } from "../features/fixture.js";
import {
  apiOf,
  fx,
  nextDay,
  ready,
  run,
  sc,
  setupKit,
  tokenOf,
  tool,
  type CallReq,
  type Json,
  type Result,
  type Tool,
} from "./k1526.kit.js";

setupKit();

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src");
/** やり取りの口（読む・開く・書く・直す・消す・☆）と、本番の詳細の口（delegate が getTicket を差し替える） */
const EXTRA_HOOKS = [
  "ticket-timeline",
  "ticket-timeline-seen",
  "ticket-message-post",
  "ticket-message-edit",
  "delegate",
];
const PAST = "2026-01-01T00:00:00.000Z";

let threadTools: readonly Tool[] = [];
let extraLoaded = false;
/** k1526 の土台の準備に、やり取りの口とやり取りの道具を足す（1 回だけ） */
async function readyAll(): Promise<void> {
  await ready();
  if (extraLoaded) return;
  const d = {
    appPool: fx().pool,
    config: { env: "test", webBaseUrl: "https://app.kaname.test" },
  } as unknown as HookDeps;
  for (const name of EXTRA_HOOKS) {
    const m = (await import(join(SRC, "hooks", `${name}.ts`))) as { register: HookModule };
    Object.assign(fx().hooks, m.register.make(d));
  }
  threadTools = ((await import(join(SRC, "mcp", "tools", "thread.ts"))) as { tools: readonly Tool[] }).tools;
  extraLoaded = true;
}
const threadTool = (name: string): Tool => {
  const t = threadTools.find((x) => x.name === name);
  if (!t) throw new Error(`道具が無い：${name}`);
  return t;
};

/** 引き金を通さずに更新日時を PAST にする */
const setPast = (id: string): Promise<void> =>
  quietWrite(fx(), "update tickets set updated_at = $2 where id = $1", [id, PAST]);
/** 今の更新日時（ISO） */
const stamp = async (id: string): Promise<string> =>
  (
    await fx().admin.query<{ u: Date }>("select updated_at as u from tickets where id = $1", [id])
  ).rows[0]!.u.toISOString();
const changed = async (id: string): Promise<boolean> => (await stamp(id)) > PAST;

/** 口を叩く（画面と同じ道：契約の口・その人のログイン） */
async function call(p: Person, op: string, req: CallReq = {}): Promise<{ status: number; body: Json }> {
  const r = await apiOf(p)(op, req);
  return { status: r.status, body: (r.body ?? {}) as Json };
}
const ok = (r: Result): Result => {
  expect(r.isError ?? false, JSON.stringify(r.structuredContent)).toBe(false);
  return r;
};
const DOC = (text: string): Json => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
/** 書き込みを 1 つ置く（画面の口・置いた後に更新日時を PAST に戻す） */
async function postOne(w: World, ticketId: string, body = "確認お願いします"): Promise<string> {
  const r = await call(w.boss, "createTicketMessage", { params: { id: ticketId }, body: { body } });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  await setPast(ticketId);
  return String((r.body["data"] as Json)["id"]);
}
const messageCount = async (id: string): Promise<number> =>
  (await fx().admin.query<{ n: number }>("select count(*)::int as n from ticket_messages where ticket_id = $1", [id]))
    .rows[0]!.n;

describe("K-1604 変わる：本文・書き込み・状態・担当・期限", () => {
  it("K1604-API-001 本文を書く（画面の口 updateTicketBody）：更新日時が今になる", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-001");
    const t = await mkTicket(fx(), w);
    await setPast(t.id);
    const r = await call(w.boss, "updateTicketBody", { params: { id: t.id }, body: { version: 0, doc: DOC("本文") } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await changed(t.id)).toBe(true);
  });

  it("K1604-API-002 本文を書く（MCP の update_ticket_body・下書き → 押す）：下書きでは変わらず、押すと今になる", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-002");
    const t = await mkTicket(fx(), w);
    await setPast(t.id);
    const input = { ticket_id: t.id, version: 0, doc: DOC("Claude が書いた本文") };
    const d = ok(await run(tool("update_ticket_body"), w.boss, input));
    expect(sc(d)["draft"]).toBeDefined();
    expect(await stamp(t.id)).toBe(PAST);
    ok(await run(tool("update_ticket_body"), w.boss, { ...input, direct: true, draft_token: tokenOf(d) }));
    expect(await changed(t.id)).toBe(true);
  });

  it("K1604-API-003 書き込む（画面の口 createTicketMessage・MCP の post_ticket_message）：どちらも今になる。足した行は書き込みの 1 行だけ（更新日時のための行は増えない）", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-003");
    const t = await mkTicket(fx(), w);
    await setPast(t.id);
    const before = await messageCount(t.id);
    const r = await call(w.boss, "createTicketMessage", { params: { id: t.id }, body: { body: "画面から" } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(await changed(t.id)).toBe(true);
    expect(await messageCount(t.id)).toBe(before + 1);
    await setPast(t.id);
    ok(await run(threadTool("post_ticket_message"), w.sato, { ticket_id: t.id, body: "MCP から" }));
    expect(await changed(t.id)).toBe(true);
    expect(await messageCount(t.id)).toBe(before + 2);
  });

  it("K1604-API-004 閲覧のみの人が書き込む（チケットを直す権限は無い）：書き込みは通り、更新日時も今になる", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-004");
    const t = await mkTicket(fx(), w);
    const v = await fx().person(w.tenantId, w.root, { name: "見るだけの人", ticketAbility: "view" });
    await setPast(t.id);
    const r = await call(v, "createTicketMessage", { params: { id: t.id }, body: { body: "見るだけの人から" } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(await changed(t.id)).toBe(true);
  });

  it("K1604-API-005 書き込みを直す・消す（画面の口 updateTicketMessage・deleteTicketMessage）：どちらも今になる", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-005");
    const t = await mkTicket(fx(), w);
    const m = await postOne(w, t.id);
    const e = await call(w.boss, "updateTicketMessage", { params: { id: m }, body: { body: "直した" } });
    expect(e.status, JSON.stringify(e.body)).toBe(200);
    expect(await changed(t.id)).toBe(true);
    await setPast(t.id);
    const d = await call(w.boss, "deleteTicketMessage", { params: { id: m } });
    expect(d.status, JSON.stringify(d.body)).toBeLessThan(300);
    expect(await changed(t.id)).toBe(true);
  });

  it("K1604-API-006 状態を変える（画面の口 updateTicket の stage_id・作業中 → 未着手）：今になる", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-006");
    const t = await mkTicket(fx(), w, { stage: "doing" });
    await setPast(t.id);
    const todo = await stageId(fx(), w.tenantId, "todo");
    const r = await call(w.boss, "updateTicket", { params: { id: t.id }, body: { stage_id: todo } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await changed(t.id)).toBe(true);
  });

  it("K1604-API-007 期限を変える（画面の口 updateTicket の due_on）：今になる", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-007");
    const t = await mkTicket(fx(), w);
    await setPast(t.id);
    const r = await call(w.boss, "updateTicket", {
      params: { id: t.id },
      body: { due_on: nextDay(7), due_reason: "先方の都合" },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await changed(t.id)).toBe(true);
  });

  it("K1604-API-008 担当を変える（渡す関数と同じ tickets の行の書き換え・その人の会社の文脈）：今になる", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-008");
    const t = await mkTicket(fx(), w);
    await setPast(t.id);
    await asPerson(fx(), w.boss, (c) =>
      c.query("update tickets set assignee_member_id = $2, updated_by = $3 where id = $1", [
        t.id,
        w.sato.id,
        w.boss.id,
      ]),
    );
    expect(await changed(t.id)).toBe(true);
  });
});

describe("K-1604 変わらない：読む・開く・一覧・☆・変わらない書き・更新の行だけ・文脈の無い書き込み", () => {
  it("K1604-API-010 画面の口で読む（詳細 getTicket・一覧 listTickets・やり取り listTicketTimeline）と開く（markTicketTimelineSeen）：PAST のまま", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-010");
    const t = await mkTicket(fx(), w);
    await postOne(w, t.id);
    for (const [op, req, status] of [
      ["getTicket", { params: { id: t.id } }, 200],
      ["listTickets", { query: { view: "all" } }, 200],
      ["listTicketTimeline", { params: { id: t.id } }, 200],
      ["markTicketTimelineSeen", { params: { id: t.id }, body: {} }, 201],
    ] as const) {
      const r = await call(w.boss, op, req);
      expect(r.status, `${op} ${JSON.stringify(r.body)}`).toBe(status);
      expect(await stamp(t.id), op).toBe(PAST);
    }
  });

  it("K1604-API-011 MCP で読む（get_ticket・list_tickets・list_ticket_timeline）：PAST のまま", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-011");
    const t = await mkTicket(fx(), w);
    await postOne(w, t.id);
    ok(await run(tool("get_ticket"), w.boss, { ticket_id: t.id }));
    expect(await stamp(t.id), "get_ticket").toBe(PAST);
    ok(await run(tool("list_tickets"), w.boss, {}));
    expect(await stamp(t.id), "list_tickets").toBe(PAST);
    ok(await run(threadTool("list_ticket_timeline"), w.boss, { ticket_id: t.id }));
    expect(await stamp(t.id), "list_ticket_timeline").toBe(PAST);
  });

  it("K1604-API-012 ☆ を付ける・外す（starTicketMessage）：PAST のまま（書き込みの直した時刻も変えない・K-386）", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-012");
    const t = await mkTicket(fx(), w);
    const m = await postOne(w, t.id);
    for (let i = 0; i < 2; i += 1) {
      const r = await call(w.sato, "starTicketMessage", { params: { id: m }, body: {} });
      expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
      expect(await stamp(t.id)).toBe(PAST);
    }
  });

  it("K1604-API-013 同じ状態・同じ本文を送る（変わらない書き）：PAST のまま", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-013");
    const t = await mkTicket(fx(), w, { stage: "doing" });
    const b = await call(w.boss, "updateTicketBody", {
      params: { id: t.id },
      body: { version: 0, doc: DOC("同じ本文") },
    });
    expect(b.status, JSON.stringify(b.body)).toBe(200);
    await setPast(t.id);
    const same = await call(w.boss, "updateTicketBody", {
      params: { id: t.id },
      body: { version: 1, doc: DOC("同じ本文") },
    });
    expect(same.status, JSON.stringify(same.body)).toBe(200);
    expect((same.body["data"] as Json)["changed"]).toBe(false);
    expect(await stamp(t.id)).toBe(PAST);
    const doing = await stageId(fx(), w.tenantId, "doing");
    const st = await call(w.boss, "updateTicket", { params: { id: t.id }, body: { stage_id: doing } });
    expect(st.status, JSON.stringify(st.body)).toBe(200);
    expect((st.body["data"] as Json)["changed"]).toBe(false);
    expect(await stamp(t.id)).toBe(PAST);
  });

  it("K1604-API-014 更新の行（kind change）だけを足す（その人の会社の文脈・DB に直に）：PAST のまま。同じ文脈で書き込みの行（kind post）を足すと今になる", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-014");
    const t = await mkTicket(fx(), w);
    await setPast(t.id);
    const line = (kind: string, body: string, changes: string | null): Promise<unknown> =>
      asPerson(fx(), w.boss, (c) =>
        c.query(
          "insert into ticket_messages (tenant_id, ticket_id, kind, author_member_id, body, changes, created_by, updated_by) values ($1, $2, $3, $4, $5, $6::jsonb, $4, $4)",
          [w.tenantId, t.id, kind, w.boss.id, body, changes],
        ),
      );
    await line("change", "項目を変えました", JSON.stringify([{ field: "memo", from: null, to: "メモ" }]));
    expect(await stamp(t.id)).toBe(PAST);
    await line("post", "直に入れた書き込み", null);
    expect(await changed(t.id)).toBe(true);
  });

  it("K1604-API-015 文脈の無い書き込み（管理者の接続の素の insert・書き込みの行と本文の区画の行）：PAST のまま", async () => {
    await readyAll();
    const w = await world(fx(), "K1604-015");
    const t = await mkTicket(fx(), w);
    await setPast(t.id);
    await fx().admin.query(
      "insert into ticket_messages (tenant_id, ticket_id, author_member_id, body) values ($1, $2, $3, '文脈の無い書き込み')",
      [w.tenantId, t.id, w.boss.id],
    );
    expect(await stamp(t.id)).toBe(PAST);
    await fx().admin.query(
      `insert into ticket_sections (tenant_id, ticket_id, section_key, position, body, version, created_by, updated_by)
       values ($1, $2, 'body', 0, '{"doc": {"type": "doc", "content": []}, "text": ""}'::jsonb, 1, $3, $3)`,
      [w.tenantId, t.id, w.boss.id],
    );
    expect(await stamp(t.id)).toBe(PAST);
  });
});
