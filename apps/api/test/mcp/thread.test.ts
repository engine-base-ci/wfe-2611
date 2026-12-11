// K-1528「MCP の道具（M3・8 個）：スレッドと決定」の試験（/mcp の本物の口・中で呼ぶ本物の API と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1528-API-…）は 11_tickets/K-1528.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 人とチケットは段 7 の土台 apps/api/test/features/F6/thread.harness.ts（高本 boss・佐藤 writer・鈴木 viewer〔閲覧のみ〕・田中 manager・伊藤 stranger〔見えない〕・別の会社の人 outsider）。
// MCP の口は K-1516 の形（apps/api/test/mcp/mcp-core.test.ts の world と同じ組み方）で、この試験の中で組む：
//   createApp（本物の op.ts）＋本物の口の hooks（F6 の 5 ファイル）＋ registerMcp(app, { tools: buildRegistry([この葉の tools]), … })。
//   OAuth の鍵の確かめ（K-1514）とプランの可否（K-1517）は港の形（verifyToken・planAllows）に偽を差す。記録は本物の recordAudit。
//   src の mcp は最初の呼び出しの前に 1 回だけ動的 import で読む（準備で読まない・answer=8f745003d023）。
// 道具の答え（K-1516 の toResult）：2xx は structuredContent が口の体そのまま。ほかは isError・structuredContent { status, code }・本文に訳と details の欄の名前。
//   入力が inputSchema に合わない・まとまりが閉じている、は口を呼ばずに isError（本文「入力を直してください：<欄>…」・「いまのプランでは使えません（<まとまり>）」）。
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createRepository } from "@kaname/db/repository";
import { createApp } from "../../src/app.js";
import type { Hook } from "../../src/contract/deps.js";
import type { HookDeps, HookModule } from "../../src/hooks/registry.js";
import { setupThread, type Person, type Ticket } from "../features/F6/thread.harness.js";

type Sc = Record<string, unknown> & {
  data?: unknown;
  meta?: Record<string, unknown>;
  status?: number;
  code?: string | null;
};
type Res = { isError?: boolean; structuredContent?: Sc; content?: { type: string; text: string }[] };
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..", "..", "src");
const WEB = "https://app.kaname.test";
const HOOK_FILES = [
  "ticket-timeline",
  "ticket-message-post",
  "ticket-message-edit",
  "ticket-decisions",
  "ticket-decision-update",
];
const OPS = [
  "listTicketTimeline",
  "createTicketMessage",
  "updateTicketMessage",
  "deleteTicketMessage",
  "starTicketMessage",
  "listTicketDecisions",
  "createTicketDecision",
  "updateTicketDecision",
];

const h = setupThread(HOOK_FILES);
/** 閉じたまとまり（"<会社>:<まとまり>"） */
const closed = new Set<string>();
const tokenOf = (p: Person) => `mcp.${p.tenantId}.${p.id}`;
let mcp: Promise<{ app: Any }> | null = null;

async function build(): Promise<{ app: Any }> {
  const route = await import(join(SRC, "mcp", "route.ts"));
  const gate = await import(join(SRC, "mcp", "gate.ts"));
  const thread = await import(join(SRC, "mcp", "tools", "thread.ts"));
  const hooks: Record<string, Hook> = {};
  for (const file of HOOK_FILES) {
    const m = (await import(join(SRC, "hooks", `${file}.ts`))) as { register: HookModule };
    Object.assign(hooks, m.register.make({ appPool: h.f.pool } as unknown as HookDeps));
  }
  const repo = await createRepository(h.f.pool);
  const app = createApp({
    version: "test",
    repo,
    resolve: route.withMcpCall(async () => null),
    contract: { hooks, limits: Object.fromEntries(OPS.map((o) => [o, 10_000])) },
  });
  // K-1514 の createOAuthTokenCheck と同じ形：頭を受けて人か null（鍵は「mcp.<会社>.<人>」）
  const verifyToken = async (hd: Headers) => {
    const m = /^Bearer mcp\.([0-9a-f-]{36})\.([0-9a-f-]{36})$/.exec(hd.get("authorization") ?? "");
    return m
      ? {
          resolved: {
            ctx: { tenantId: m[1]!, userId: m[2]!, role: "member", stepUpAt: null },
            sessionId: "",
            authUserId: "",
            termsPending: false,
            mfaPending: false,
          },
          clientId: "https://claude.ai/oauth/claude-code-client-metadata",
          clientName: "Claude",
        }
      : null;
  };
  route.registerMcp(app, {
    tools: gate.buildRegistry([thread.tools]),
    implemented: gate.implementedBy(hooks, repo),
    planAllows: async (p: Any, group: string) => !closed.has(`${p.resolved.ctx.tenantId}:${group}`),
    audit: gate.recordAudit(h.f.pool),
    verifyToken,
    loadCard: async () => null,
    webBaseUrl: WEB,
    // K-1516 の McpRouteOptions は apiBaseUrl と sendOut を必須にする（toolContext が要求ごとに読む・mcp.harness.ts と同じ）
    apiBaseUrl: "https://api.kaname.test",
    sendOut: async () => ({ status: 200, body: null }),
    resourceMetadataUrl: "https://api.kaname.test/.well-known/oauth-protected-resource/mcp",
    allowedOrigins: ["https://claude.ai", WEB],
    version: "test",
  });
  return { app };
}

let seq = 0;
async function rpc(p: Person, method: string, params?: unknown): Promise<Any> {
  const { app } = await (mcp ??= build());
  const r = await app.request("http://localhost/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${tokenOf(p)}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++seq, method, ...(params === undefined ? {} : { params }) }),
  });
  expect(r.status, `${method} の HTTP`).toBe(200);
  return (await r.json()) as Any;
}
const m = {
  list: async (p: Person) =>
    (await rpc(p, "tools/list")).result.tools as {
      name: string;
      annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
    }[],
  call: async (p: Person, name: string, args: Record<string, unknown>) =>
    (await rpc(p, "tools/call", { name, arguments: args })).result as Res,
};

const PLAN_CLOSED = "いまのプランでは使えません";
const sc = (r: Res): Sc => r.structuredContent ?? {};
const txt = (r: Res): string => (r.content ?? []).map((c) => c.text).join("");
const err = (r: Res) => ({ isError: r.isError === true, status: sc(r).status, code: sc(r).code });
/** 口を呼ばずに断った入力の誤り（K-1516 の checkInput）：isError・本文に「入力を直してください」と欄の名前 */
const inputRejected = (r: Res, field: string) => {
  expect(r.isError, field).toBe(true);
  expect(txt(r), field).toContain("入力を直してください");
  expect(txt(r), field).toContain(field);
};
/** まとまりが閉じて口を呼ばずに断った：isError・本文「いまのプランでは使えません（<まとまりの名前>）」 */
const planRejected = (r: Res, label: string, name = "") => {
  expect(r.isError, name).toBe(true);
  expect(txt(r), name).toContain(`${PLAN_CLOSED}（${label}）`);
  expect(sc(r).data, name).toBeUndefined();
};
const msgs = (t: Ticket) =>
  h.num("select count(*) as n from ticket_messages where ticket_id = $1 and kind = 'post'", [t.id]);
const msg = (id: string) =>
  h.one<{
    body: string;
    author_member_id: string;
    created_by: string;
    edited_at: Date | null;
    deleted_at: Date | null;
    reactions: Record<string, unknown>;
  }>("select body, author_member_id, created_by, edited_at, deleted_at, reactions from ticket_messages where id = $1", [
    id,
  ]);
const decisions = (t: Ticket) => h.num("select count(*) as n from ticket_decisions where ticket_id = $1", [t.id]);
const rest = async (p: Person, path: string) => h.json(await h.req(p, "GET", path));
const addDecision = async (p: Person, t: Ticket, text = "支払いは翌月末") => {
  const j = await h.json(await h.req(p, "POST", `/tickets/${t.id}/decisions`, { text }));
  return (j.data as { decision: { id: string } }).decision.id;
};
const stageOf = (t: Ticket) =>
  h.one<{ key: string }>("select s.key from tickets t join ticket_stages s on s.id = t.stage_id where t.id = $1", [
    t.id,
  ]);
const audits = (p: Person) =>
  h.f.admin
    .query<{ target_id: string; payload: Record<string, unknown> }>(
      "select target_id, payload from audit_events where action = 'mcp.tool_call' and actor_member_id = $1 order by occurred_at",
      [p.id],
    )
    .then((r) => r.rows);
const withClosed = async <R>(tenant: string, group: string, body: () => Promise<R>): Promise<R> => {
  closed.add(`${tenant}:${group}`);
  try {
    return await body();
  } finally {
    closed.delete(`${tenant}:${group}`);
  }
};

const TOOLS: [string, boolean, boolean][] = [
  ["list_ticket_timeline", true, false],
  ["post_ticket_message", false, false],
  ["update_ticket_message", false, false],
  ["delete_ticket_message", false, true],
  ["star_ticket_message", false, false],
  ["list_ticket_decisions", true, false],
  ["create_ticket_decision", false, false],
  ["update_ticket_decision", false, false],
];

describe("K-1528 道具の一覧", () => {
  it("K1528-API-001 tools/list に 8 個がちょうど出て、readOnlyHint・destructiveHint が表どおり", async () => {
    const list = await m.list(h.writer);
    expect(list.map((t) => t.name).sort()).toEqual(TOOLS.map((t) => t[0]).sort());
    for (const [name, ro, de] of TOOLS) {
      const t = list.find((x) => x.name === name)!;
      expect(t.annotations?.readOnlyHint, name).toBe(ro);
      expect(t.annotations?.destructiveHint, name).toBe(de);
    }
  });
});

describe("K-1528 やり取りを読む", () => {
  it("K1528-API-002 list_ticket_timeline の答えは、同じ人の REST（GET /tickets/:id/timeline）の体と同じ", async () => {
    const t = await h.ticket();
    await h.post(t, h.writer, { body: "1", at: 3 });
    await h.post(t, h.boss, { body: "2", at: 2 });
    await h.post(t, null, { kind: "system", body: "仕組みの行", at: 1 });
    const r = await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id });
    expect(r.isError === true).toBe(false);
    expect(sc(r)).toEqual(await rest(h.boss, `/tickets/${t.id}/timeline`));
    expect((sc(r).data as unknown[]).length).toBe(3);
  });

  it("K1528-API-003 絞り talk・limit 2 は REST の同じ問い合わせと同じ。仕組みの行は出ず 2 件", async () => {
    const t = await h.ticket();
    for (const [i, b] of ["a", "b", "c"].entries()) await h.post(t, h.writer, { body: b, at: 10 - i });
    await h.post(t, null, { kind: "system", body: "仕組みの行", at: 1 });
    const r = await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id, filter: "talk", limit: 2 });
    expect(sc(r)).toEqual(await rest(h.boss, `/tickets/${t.id}/timeline?filter=talk&limit=2`));
    expect((sc(r).data as { kind: string }[]).map((x) => x.kind)).toEqual(["post", "post"]);
  });

  it("K1528-API-004 入力：filter が決まった値でない・知らない欄は口を呼ばずに断る。limit 0・101 と ticket_id が uuid でないは 422・VALIDATION_ERROR。前後に空白の ticket_id は checkInput が外して空白の無い時と同じ答え（P5）", async () => {
    const t = await h.ticket();
    await h.post(t, h.writer, { body: "空白" });
    inputRejected(await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id, filter: "everything" }), "filter");
    inputRejected(await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id, cursor: "1" }), "cursor");
    for (const args of [{ ticket_id: t.id, limit: 0 }, { ticket_id: t.id, limit: 101 }, { ticket_id: "TL-1" }])
      expect(err(await m.call(h.boss, "list_ticket_timeline", args)), JSON.stringify(args)).toEqual({
        isError: true,
        status: 422,
        code: "VALIDATION_ERROR",
      });
    const plain = await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id });
    const spaced = await m.call(h.boss, "list_ticket_timeline", { ticket_id: `  ${t.id} ` });
    expect(spaced.isError === true).toBe(false);
    expect(sc(spaced)).toEqual(sc(plain));
  });

  it("K1528-API-005 id の表記ゆらぎ：大文字の uuid でも同じチケットを読む（答えは小文字の時と同じ）", async () => {
    const t = await h.ticket();
    await h.post(t, h.writer, { body: "大文字" });
    const lower = await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id });
    const upper = await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id.toUpperCase() });
    expect(upper.isError === true).toBe(false);
    expect(sc(upper)).toEqual(sc(lower));
  });

  it("K1528-API-006 守り：見えない人・別の会社の人・消したチケットは 404 で data も本文も返さない", async () => {
    const t = await h.ticket();
    await h.post(t, h.writer, { body: "見せない本文" });
    for (const p of [h.stranger, h.outsider]) {
      const r = await m.call(p, "list_ticket_timeline", { ticket_id: t.id });
      expect([r.isError, sc(r).status]).toEqual([true, 404]);
      expect(sc(r).data).toBeUndefined();
      expect(JSON.stringify(r)).not.toContain("見せない本文");
    }
    await h.f.admin.query("update tickets set deleted_at = now(), deleted_by = $2 where id = $1", [t.id, h.boss.id]);
    expect(sc(await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id })).status).toBe(404);
  });

  it("K1528-API-007 読むだけ：呼んでも最後に開いた時刻の行（app.ticket_thread_seen）も記録（mcp.tool_call）もできない", async () => {
    const t = await h.ticket();
    await h.post(t, h.writer, { body: "1" });
    const p = await h.person("読むだけの人");
    const before = (await audits(p)).length;
    await m.call(p, "list_ticket_timeline", { ticket_id: t.id });
    await m.call(p, "list_ticket_decisions", { ticket_id: t.id });
    expect(await h.num("select count(*) as n from app.ticket_thread_seen where ticket_id = $1", [t.id])).toBe(0);
    expect((await audits(p)).length).toBe(before);
  });
});

describe("K-1528 やり取りに書く", () => {
  it("K1528-API-008 閲覧のみの人も書ける：kind post の 1 件が返り、書いた人と作った人は本人の行が 1 つ・REST の読みに出る", async () => {
    const t = await h.ticket();
    const r = await m.call(h.viewer, "post_ticket_message", { ticket_id: t.id, body: "見積もりを確認しました" });
    expect(r.isError === true).toBe(false);
    const d = sc(r).data as { id: string; kind: string; message: { body: string } };
    expect([d.kind, d.message.body]).toEqual(["post", "見積もりを確認しました"]);
    const row = await msg(d.id);
    expect([row.author_member_id, row.created_by]).toEqual([h.viewer.id, h.viewer.id]);
    expect(await msgs(t)).toBe(1);
    const ids = ((await rest(h.boss, `/tickets/${t.id}/timeline`)).data as { id: string }[]).map((x) => x.id);
    expect(ids).toContain(d.id);
  });

  it("K1528-API-009 本文が空白だけ（半角・全角・改行）は口の 422・E-VAL-027 で本文に欄 body。行は 0", async () => {
    const t = await h.ticket();
    for (const body of ["   ", "　　", "\n\n"]) {
      const r = await m.call(h.writer, "post_ticket_message", { ticket_id: t.id, body });
      expect(err(r), JSON.stringify(body)).toEqual({ isError: true, status: 422, code: "E-VAL-027" });
      expect(txt(r)).toContain("body");
    }
    expect(await msgs(t)).toBe(0);
  });

  it("K1528-API-010 段の欄（stage_key）を渡すと口を呼ばずに断る（欄 stage_key）。行は 0・段は作業中のまま", async () => {
    const t = await h.ticket({ stage: "doing" });
    inputRejected(
      await m.call(h.boss, "post_ticket_message", { ticket_id: t.id, body: "保留にします", stage_key: "hold" }),
      "stage_key",
    );
    expect(await msgs(t)).toBe(0);
    expect((await stageOf(t)).key).toBe("doing");
  });

  it("K1528-API-011 @ に見えない人を入れると 404・E-PAGE-001。行も知らせも 0", async () => {
    const t = await h.ticket();
    const r = await m.call(h.writer, "post_ticket_message", {
      ticket_id: t.id,
      body: "@伊藤 見てください",
      mention_member_ids: [h.stranger.id],
    });
    expect(err(r)).toEqual({ isError: true, status: 404, code: "E-PAGE-001" });
    expect(await msgs(t)).toBe(0);
    expect(await h.num("select count(*) as n from notifications where member_id = $1", [h.stranger.id])).toBe(0);
  });

  it("K1528-API-012 同じ args で 2 回呼ぶと 2 行（冪等キーを付けない・REST のキー無しと同じ）", async () => {
    const t = await h.ticket();
    const a = await m.call(h.writer, "post_ticket_message", { ticket_id: t.id, body: "2 回送る" });
    const b = await m.call(h.writer, "post_ticket_message", { ticket_id: t.id, body: "2 回送る" });
    expect((sc(a).data as { id: string }).id).not.toBe((sc(b).data as { id: string }).id);
    expect(await msgs(t)).toBe(2);
  });

  it("K1528-API-013 守り：見えない人・別の会社の人・消したチケットに書くと 404。どれも行は 0", async () => {
    const t = await h.ticket();
    for (const p of [h.stranger, h.outsider])
      expect(sc(await m.call(p, "post_ticket_message", { ticket_id: t.id, body: "入る" })).status, p.id).toBe(404);
    await h.f.admin.query("update tickets set deleted_at = now(), deleted_by = $2 where id = $1", [t.id, h.boss.id]);
    expect(sc(await m.call(h.writer, "post_ticket_message", { ticket_id: t.id, body: "消した" })).status).toBe(404);
    expect(await msgs(t)).toBe(0);
  });

  it("K1528-API-034 記録「本人（Claude から）」：書く道具が通ると mcp.tool_call が本人で 1 行（target は道具の名前・via claude・口 createTicketMessage 201）。断られた書き込みは記録しない", async () => {
    const p = await h.person("記録を見る人");
    const t = await h.ticket();
    await m.call(p, "post_ticket_message", { ticket_id: t.id, body: "記録される" });
    await m.call(p, "post_ticket_message", { ticket_id: t.id, body: "  " });
    const rows = await audits(p);
    expect(rows.map((r) => r.target_id)).toEqual(["post_ticket_message"]);
    expect(rows[0]!.payload["via"]).toBe("claude");
    expect(rows[0]!.payload["operations"]).toEqual([{ operation_id: "createTicketMessage", status: 201 }]);
  });
});

describe("K-1528 書き込みを直す・消す・☆", () => {
  it("K1528-API-014 書いた本人が直す：本文が変わり edited_at が入る", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "見積もりは 10 万円" });
    const r = await m.call(h.writer, "update_ticket_message", { message_id: id, body: "見積もりは 12 万円" });
    expect((sc(r).data as { message: { body: string } }).message.body).toBe("見積もりは 12 万円");
    const row = await msg(id);
    expect(row.body).toBe("見積もりは 12 万円");
    expect(row.edited_at).not.toBeNull();
  });

  it("K1528-API-015 書いた本人でない人（マネージャー・書ける人）が直すと 403・FORBIDDEN。本文はそのまま", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "元の本文" });
    for (const p of [h.manager, h.boss])
      expect(err(await m.call(p, "update_ticket_message", { message_id: id, body: "上書き" })), p.id).toEqual({
        isError: true,
        status: 403,
        code: "FORBIDDEN",
      });
    expect((await msg(id)).body).toBe("元の本文");
  });

  it("K1528-API-016 書いた本人が消す：kind deleted の 1 件が返り、deleted_at が入る", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "消す" });
    const r = await m.call(h.writer, "delete_ticket_message", { message_id: id });
    expect((sc(r).data as { kind: string }).kind).toBe("deleted");
    expect((await msg(id)).deleted_at).not.toBeNull();
  });

  it("K1528-API-017 消す守り：本人でもマネージャーでもない人（書ける人・閲覧のみ）は 403 で消えない。マネージャーは消せて by_manager true", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "人の書き込み" });
    for (const p of [h.boss, h.viewer])
      expect(sc(await m.call(p, "delete_ticket_message", { message_id: id })).status, p.id).toBe(403);
    expect((await msg(id)).deleted_at).toBeNull();
    const r = await m.call(h.manager, "delete_ticket_message", { message_id: id });
    expect((sc(r).data as { deleted: { by_manager: boolean } }).deleted.by_manager).toBe(true);
  });

  it("K1528-API-018 もう消した書き込み（古い id）を消す・直す・☆ は 404", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "古い id" });
    await m.call(h.writer, "delete_ticket_message", { message_id: id });
    for (const [name, args] of [
      ["delete_ticket_message", { message_id: id }],
      ["update_ticket_message", { message_id: id, body: "x" }],
      ["star_ticket_message", { message_id: id }],
    ] as [string, Record<string, unknown>][]) {
      const r = await m.call(h.writer, name, args);
      expect([r.isError, sc(r).status], name).toEqual([true, 404]);
    }
  });

  it("K1528-API-019 ☆：押すと付き（starred true・stars 1）、もう一度押すと外れる（false・0）。閲覧のみの人も押せる", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "☆" });
    const a = sc(await m.call(h.viewer, "star_ticket_message", { message_id: id })).data as {
      starred: boolean;
      stars: number;
    };
    expect([a.starred, a.stars]).toEqual([true, 1]);
    const b = sc(await m.call(h.viewer, "star_ticket_message", { message_id: id })).data as {
      starred: boolean;
      stars: number;
    };
    expect([b.starred, b.stars]).toEqual([false, 0]);
  });

  it("K1528-API-020 ☆ の守り：見えない人・別の会社の人は 404。印は変わらない", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "☆ させない" });
    const before = (await msg(id)).reactions;
    for (const p of [h.stranger, h.outsider])
      expect(sc(await m.call(p, "star_ticket_message", { message_id: id })).status, p.id).toBe(404);
    expect((await msg(id)).reactions).toEqual(before);
  });
});

describe("K-1528 決定", () => {
  it("K1528-API-021 list_ticket_decisions：REST と同じ体。書ける人は meta.can_write true・閲覧のみは false", async () => {
    const t = await h.ticket();
    await addDecision(h.writer, t);
    const w = await m.call(h.writer, "list_ticket_decisions", { ticket_id: t.id });
    expect(sc(w)).toEqual(await rest(h.writer, `/tickets/${t.id}/decisions`));
    expect(sc(w).meta).toEqual({ can_write: true });
    expect((sc(w).data as unknown[]).length).toBe(1);
    expect(sc(await m.call(h.viewer, "list_ticket_decisions", { ticket_id: t.id })).meta).toEqual({ can_write: false });
  });

  it("K1528-API-022 list_ticket_decisions の守り：別の会社の人・見えない人は 404・NOT_FOUND（入口の行の確かめ）", async () => {
    const t = await h.ticket();
    // 見えないチケットは口の入口の行の確かめ（4.1）で止まる。番号は入口の共通の物（呼んだ口のまま・関数まで届かない）
    for (const p of [h.outsider, h.stranger])
      expect(err(await m.call(p, "list_ticket_decisions", { ticket_id: t.id })), p.id).toEqual({
        isError: true,
        status: 404,
        code: "NOT_FOUND",
      });
  });

  it("K1528-API-023 create_ticket_decision：書ける人が足すと決定の行 1・決めた人と作った人は本人・やり取りに 1 行", async () => {
    const t = await h.ticket();
    const before = await h.num("select count(*) as n from ticket_messages where ticket_id = $1", [t.id]);
    const r = await m.call(h.writer, "create_ticket_decision", {
      ticket_id: t.id,
      text: "支払いは翌月末",
      reason: "先方の締め日",
    });
    expect(r.isError === true).toBe(false);
    const d = (sc(r).data as { decision: { id: string } }).decision;
    const row = await h.one<{ text: string; decided_by: string; created_by: string }>(
      "select text, decided_by, created_by from ticket_decisions where id = $1",
      [d.id],
    );
    expect(row).toEqual({ text: "支払いは翌月末", decided_by: h.writer.id, created_by: h.writer.id });
    expect(await h.num("select count(*) as n from ticket_messages where ticket_id = $1", [t.id])).toBe(before + 1);
  });

  it("K1528-API-024 create_ticket_decision の守り：閲覧のみの人は 403・FORBIDDEN、別の会社の人は 404。行は 0", async () => {
    const t = await h.ticket();
    expect(err(await m.call(h.viewer, "create_ticket_decision", { ticket_id: t.id, text: "決めた" }))).toEqual({
      isError: true,
      status: 403,
      code: "FORBIDDEN",
    });
    expect(sc(await m.call(h.outsider, "create_ticket_decision", { ticket_id: t.id, text: "決めた" })).status).toBe(
      404,
    );
    expect(await decisions(t)).toBe(0);
  });

  it("K1528-API-025 create_ticket_decision の入力：決めたことが空白だけは 422・E-VAL-042（本文に欄 text）。決めた人が別の会社の人は 404・E-PAGE-001。行は 0", async () => {
    const t = await h.ticket();
    const a = await m.call(h.writer, "create_ticket_decision", { ticket_id: t.id, text: "　 " });
    expect(err(a)).toEqual({ isError: true, status: 422, code: "E-VAL-042" });
    expect(txt(a)).toContain("text");
    const b = await m.call(h.writer, "create_ticket_decision", {
      ticket_id: t.id,
      text: "決めた",
      decided_by_member_id: h.outsider.id,
    });
    expect(err(b)).toEqual({ isError: true, status: 404, code: "E-PAGE-001" });
    expect(await decisions(t)).toBe(0);
  });

  it("K1528-API-026 update_ticket_decision revise：新しい行ができ、古い行に改めた先の印。同じ古い id でもう一度改めると 409・E-CONF-031 で行は増えない", async () => {
    const t = await h.ticket();
    const old = await addDecision(h.writer, t);
    const r = await m.call(h.writer, "update_ticket_decision", {
      decision_id: old,
      action: "revise",
      text: "翌々月末",
      reason: "先方の都合",
    });
    const nu = (sc(r).data as { decision: { id: string } }).decision.id;
    expect(nu).not.toBe(old);
    expect(
      (await h.one<{ s: string | null }>("select superseded_by_id as s from ticket_decisions where id = $1", [old])).s,
    ).toBe(nu);
    expect(await decisions(t)).toBe(2);
    const again = await m.call(h.writer, "update_ticket_decision", {
      decision_id: old,
      action: "revise",
      text: "もう一度",
    });
    expect(err(again)).toEqual({ isError: true, status: 409, code: "E-CONF-031" });
    expect(await decisions(t)).toBe(2);
  });

  it("K1528-API-027 update_ticket_decision cancel：理由が空白だけは 422・E-VAL-045（本文に欄 reason）。理由つきなら取り消した時刻と理由が入る", async () => {
    const t = await h.ticket();
    const id = await addDecision(h.writer, t);
    const bad = await m.call(h.writer, "update_ticket_decision", { decision_id: id, action: "cancel", reason: "  " });
    expect(err(bad)).toEqual({ isError: true, status: 422, code: "E-VAL-045" });
    expect(txt(bad)).toContain("reason");
    const ok = await m.call(h.writer, "update_ticket_decision", {
      decision_id: id,
      action: "cancel",
      reason: "先方が撤回",
    });
    expect(ok.isError === true).toBe(false);
    expect(
      await h.one<{ r: string; c: boolean }>(
        "select cancel_reason as r, cancelled_at is not null as c from ticket_decisions where id = $1",
        [id],
      ),
    ).toEqual({ r: "先方が撤回", c: true });
  });

  it("K1528-API-028 update_ticket_decision の入力と守り：action が promote は口を呼ばずに断る（欄 action）。閲覧のみの人は 403。どれも決定は変わらない", async () => {
    const t = await h.ticket();
    const id = await addDecision(h.writer, t);
    inputRejected(await m.call(h.writer, "update_ticket_decision", { decision_id: id, action: "promote" }), "action");
    expect(
      sc(await m.call(h.viewer, "update_ticket_decision", { decision_id: id, action: "cancel", reason: "x" })).status,
    ).toBe(403);
    expect(
      await h.one<{ s: string | null; c: Date | null }>(
        "select superseded_by_id as s, cancelled_at as c from ticket_decisions where id = $1",
        [id],
      ),
    ).toEqual({ s: null, c: null });
  });
});

describe("K-1528 プランのまとまり", () => {
  it("K1528-API-029 話す（talk）が閉じた会社：書く・直す・消す・☆ は「いまのプランでは使えません（話す）」で何も変わらない。読む（view）は使える", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "閉じる前の書き込み" });
    await withClosed(h.T.tenantId, "talk", async () => {
      for (const [name, args] of [
        ["post_ticket_message", { ticket_id: t.id, body: "閉じた" }],
        ["update_ticket_message", { message_id: id, body: "閉じた" }],
        ["delete_ticket_message", { message_id: id }],
        ["star_ticket_message", { message_id: id }],
      ] as [string, Record<string, unknown>][])
        planRejected(await m.call(h.writer, name, args), "話す", name);
      expect((await m.call(h.writer, "list_ticket_timeline", { ticket_id: t.id })).isError === true).toBe(false);
    });
    const row = await msg(id);
    expect([row.body, row.deleted_at, row.reactions]).toEqual(["閉じる前の書き込み", null, {}]);
    expect(await msgs(t)).toBe(1);
  });

  it("K1528-API-030 作る（create）が閉じた会社：create_ticket_decision は「いまのプランでは使えません（作る）」・行 1 のまま。update_ticket_decision（更新）は使える", async () => {
    const t = await h.ticket();
    const id = await addDecision(h.writer, t);
    await withClosed(h.T.tenantId, "create", async () => {
      planRejected(await m.call(h.writer, "create_ticket_decision", { ticket_id: t.id, text: "閉じた" }), "作る");
      expect(await decisions(t)).toBe(1);
      expect(
        (await m.call(h.writer, "update_ticket_decision", { decision_id: id, action: "cancel", reason: "使える" }))
          .isError === true,
      ).toBe(false);
    });
  });

  it("K1528-API-031 更新（update）が閉じた会社：update_ticket_decision は「いまのプランでは使えません（更新）」で決定は変わらない", async () => {
    const t = await h.ticket();
    const id = await addDecision(h.writer, t);
    await withClosed(h.T.tenantId, "update", async () => {
      planRejected(
        await m.call(h.writer, "update_ticket_decision", { decision_id: id, action: "revise", text: "閉じた" }),
        "更新",
      );
    });
    expect(await decisions(t)).toBe(1);
    expect(
      (await h.one<{ s: string | null }>("select superseded_by_id as s from ticket_decisions where id = $1", [id])).s,
    ).toBeNull();
  });

  it("K1528-API-032 見る（view）が閉じた会社：読む 2 つは「いまのプランでは使えません（見る）」で data を返さない。別の会社（閉じていない）は読める", async () => {
    const t = await h.ticket();
    await h.post(t, h.writer, { body: "閉じた会社の書き込み" });
    await withClosed(h.T.tenantId, "view", async () => {
      for (const name of ["list_ticket_timeline", "list_ticket_decisions"])
        planRejected(await m.call(h.writer, name, { ticket_id: t.id }), "見る", name);
      const other = await h.ticket({
        tenant: h.O.tenantId,
        scope: h.O.rootScope,
        assignee: h.outsider,
        creator: h.outsider,
      });
      expect((await m.call(h.outsider, "list_ticket_timeline", { ticket_id: other.id })).isError === true).toBe(false);
    });
  });
});

describe("K-1528 失敗", () => {
  it("K1528-API-033 守りの判定（見えるか）で例外：list_ticket_timeline と post_ticket_message は 503・E-PAGE-003。行は 0・例外の文を返さない", async () => {
    const title = `守りを壊す ${Date.now()}`;
    const t = await h.ticket({ title });
    await h.breakVisible(title, async () => {
      for (const [name, args] of [
        ["list_ticket_timeline", { ticket_id: t.id }],
        ["post_ticket_message", { ticket_id: t.id, body: "落ちる" }],
      ] as [string, Record<string, unknown>][]) {
        const r = await m.call(h.writer, name, args);
        expect(err(r), name).toEqual({ isError: true, status: 503, code: "E-PAGE-003" });
        expect(JSON.stringify(r), name).not.toContain("守りを壊した");
      }
    });
    expect(await msgs(t)).toBe(0);
  });
});
