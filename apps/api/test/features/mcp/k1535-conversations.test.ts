// K-1535「MCP の道具（M10・5 個）：会話（読む・整理）」の試験（本物の DB・本物の口の入口・MCP の口 POST /mcp を JSON-RPC で叩く）。
//   名前の頭の行 ID（K1535-MCP-…）は 11_tickets/K-1535.md の行の表と 1 対 1。会話・行は K-757 の F5/talk.harness.ts で DB に直に入れる。
// 道具：list_conversations・get_conversation・list_conversation_messages・update_conversation・delete_conversation
//   （apps/api/src/mcp/tools/conversations.ts の `export const tools: readonly McpTool[]`）。土台は K-1516（11_tickets/K-1516.md）：
//   route.ts registerMcp(app, McpRouteOptions)・withMcpCall(resolver)／gate.ts buildRegistry・implementedBy・recordAudit・toResult／
//   types.ts McpTool（name・title・description・operationIds・readOnly・destructive・group・card・inputSchema・run）。
//   道具は今の会話の口を K-1516 の CallApi で中で呼ぶ。答えは toResult（2xx は口の体・2xx 以外は isError と { status, code }）。
//   鍵の確かめ（K-1514）とプランの可否（K-1517）は K-1516 の試験と同じく偽の港を差す。口の振る舞いは本物の hooks（talk-read・agent）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   src の mcp のモジュールは試験の中で動的 import で読む（準備で読まない：切る段の smoke で、まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createRepository } from "@kaname/db/repository";
import { createApp } from "../../../src/app.js";
import { setupTalk, type Person, type World } from "../F5/talk.harness.js";

const OPS = [
  "listConversations",
  "getConversation",
  "listConversationMessages",
  "updateConversation",
  "deleteConversation",
];
const h = setupTalk(["talk-read", "agent"], OPS);

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "src", "mcp");
const WEB = "https://app.kaname.test";
const PRM = "https://api.kaname.test/.well-known/oauth-protected-resource/mcp";
const NAMES = [
  "list_conversations",
  "get_conversation",
  "list_conversation_messages",
  "update_conversation",
  "delete_conversation",
] as const;

type Row = Record<string, unknown>;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
interface ToolResult {
  content: { type: string; text?: string }[];
  structuredContent?: Row;
  isError?: boolean;
}
interface ListedTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema: { type: string; properties?: Record<string, Row>; required?: string[]; additionalProperties?: unknown };
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; title?: string };
}
type Who = { p: Person; role?: "member" | "client"; terms?: boolean };

const principals = new Map<string, unknown>();
const plan = { closed: new Set<string>() };
/** 鍵（偽の港 verifyToken が解く）。役と「同意し直しが要る」を持つ */
function tokenOf(w: Who): string {
  const role = w.role ?? "member";
  const t = `mcp-k1535-${role}-${w.terms ? "pending" : "ok"}-${w.p.id}`;
  principals.set(t, {
    resolved: {
      ctx: { tenantId: w.p.tenantId, userId: w.p.id, role, stepUpAt: null },
      sessionId: "",
      authUserId: "",
      termsPending: w.terms === true,
      mfaPending: false,
    },
    clientId: "https://claude.ai/oauth/claude-code-client-metadata",
    clientName: "Claude",
  });
  return t;
}

let built: Promise<Any> | null = null;
/** MCP の口を付けたアプリ（1 回だけ作る）。中の口は試験の土台と同じ hooks・上限の表・DB */
function mcpApp(): Promise<Any> {
  built ??= (async () => {
    await h.call(null, "GET", "/conversations"); // 土台に口の hooks（talk-read・agent）を読ませる（401 が返るだけ）
    const route = await import(join(SRC, "route.ts"));
    const gate = await import(join(SRC, "gate.ts"));
    const conv = await import(join(SRC, "tools", "conversations.ts"));
    const repo = await createRepository(h.f.pool);
    const app = createApp({
      version: "test",
      repo,
      resolve: route.withMcpCall(async () => null),
      contract: { hooks: h.f.hooks, limits: h.f.limits },
    });
    route.registerMcp(app, {
      tools: gate.buildRegistry([conv.tools]),
      implemented: gate.implementedBy(h.f.hooks, repo),
      planAllows: async (_principal: unknown, group: string) => !plan.closed.has(group),
      audit: gate.recordAudit(h.f.pool),
      // K-1516 の港 McpTokenVerifier と同じ形：頭（Headers）を受けて人か null（mcp.harness.ts の verify と同じ取り出し方）
      verifyToken: async (hd: Headers) =>
        principals.get((hd.get("authorization") ?? "").replace(/^Bearer /, "")) ?? null,
      loadCard: async () => null,
      webBaseUrl: WEB,
      // K-1516 の McpRouteOptions は apiBaseUrl と sendOut を必須にする（toolContext が要求ごとに読む・mcp.harness.ts と同じ）
      apiBaseUrl: "https://api.kaname.test",
      sendOut: async () => ({ status: 200, body: null }),
      resourceMetadataUrl: PRM,
      allowedOrigins: ["https://claude.ai", WEB],
      version: "test",
    });
    return app;
  })();
  return built;
}

let rpcSeq = 0;
/** POST /mcp に JSON-RPC を 1 つ。who が null なら鍵なし */
async function rpc(who: Who | null, method: string, params: Row): Promise<Response> {
  const app = await mcpApp();
  return app.request("http://localhost/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(who ? { authorization: `Bearer ${tokenOf(who)}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcSeq, method, params }),
  }) as Promise<Response>;
}
const me = (p: Person): Who => ({ p });
async function tool(who: Who | Person, name: string, args: Row): Promise<ToolResult> {
  const w = "p" in who ? who : me(who);
  const r = await rpc(w, "tools/call", { name, arguments: args });
  expect(r.status, `${name} の HTTP`).toBe(200);
  const m = (await r.json()) as Row;
  expect(m["error"], `${name} の JSON-RPC の誤り`).toBeUndefined();
  return m["result"] as ToolResult;
}
async function listed(p: Person): Promise<ListedTool[]> {
  const r = await rpc(me(p), "tools/list", {});
  expect(r.status).toBe(200);
  const m = (await r.json()) as Row;
  return ((m["result"] as Row)["tools"] as ListedTool[]) ?? [];
}
const ok = (res: ToolResult): Row => {
  expect(res.isError ?? false, JSON.stringify(res)).toBe(false);
  expect(res.structuredContent).toBeDefined();
  return res.structuredContent!;
};
const failed = (res: ToolResult, status?: number): Row => {
  expect(res.isError, JSON.stringify(res)).toBe(true);
  expect((res.content[0]?.text ?? "").length).toBeGreaterThan(0);
  if (status !== undefined) expect(res.structuredContent?.["status"], JSON.stringify(res)).toBe(status);
  return res.structuredContent ?? {};
};
const errText = (res: ToolResult) => res.content.map((c) => c.text ?? "").join("\n");
const api = async (who: Person, method: string, path: string, body?: unknown) => {
  const r = await h.call(who, method, path, body === undefined ? {} : { body });
  return { status: r.status, body: (await h.json(r)) as Row };
};
const convRow = async (id: string) =>
  (
    await h.f.admin.query<Row>(
      "select title, title_auto, starred_at, incognito, ticket_id, deleted_at, updated_at from conversations where id = $1",
      [id],
    )
  ).rows[0]!;
const shot = async (w: World) => ({
  convs: await h.count("select count(*) as n from conversations where tenant_id = $1 and deleted_at is null", [
    w.tenantId,
  ]),
  msgs: await h.count("select count(*) as n from messages where tenant_id = $1", [w.tenantId]),
  rows: (
    await h.f.admin.query<Row>(
      "select id, title, starred_at, incognito, deleted_at from conversations where tenant_id = $1 order by id",
      [w.tenantId],
    )
  ).rows,
});

describe("K-1535 道具の一覧と形", () => {
  it("K1535-MCP-001 tools/list：会話の 5 つの道具が出る。題と説明は空でない・読む 3 つは readOnlyHint true・update は false・delete だけ destructiveHint true", async () => {
    const w = await h.world("k1535-001");
    const tools = await listed(w.me);
    const mine = NAMES.map((n) => tools.find((t) => t.name === n));
    for (const [i, t] of mine.entries()) {
      expect(t, NAMES[i]).toBeDefined();
      expect((t!.title ?? t!.annotations?.title ?? "").length, NAMES[i]).toBeGreaterThan(0);
      expect((t!.description ?? "").length, NAMES[i]).toBeGreaterThan(10);
    }
    const hint = (n: string) => tools.find((t) => t.name === n)!.annotations ?? {};
    for (const n of ["list_conversations", "get_conversation", "list_conversation_messages"]) {
      expect(hint(n).readOnlyHint, n).toBe(true);
      expect(hint(n).destructiveHint ?? false, n).toBe(false);
    }
    expect(hint("update_conversation").readOnlyHint ?? false).toBe(false);
    expect(hint("update_conversation").destructiveHint ?? false).toBe(false);
    expect(hint("delete_conversation").readOnlyHint ?? false).toBe(false);
    expect(hint("delete_conversation").destructiveHint).toBe(true);
  });

  it("K1535-MCP-002 入力の形（inputSchema）：5 つとも object・知らない欄を受けない（additionalProperties false）。欄はちょうど決めた物（ticket_id は無い）・id は要る・型は表のとおり・id の description に「uuid」（P13 の足し）", async () => {
    const w = await h.world("k1535-002");
    const tools = await listed(w.me);
    const schema = (n: string) => tools.find((t) => t.name === n)!.inputSchema;
    const want: Record<string, { props: string[]; required: string[] }> = {
      list_conversations: { props: ["cursor", "limit"], required: [] },
      get_conversation: { props: ["id"], required: ["id"] },
      list_conversation_messages: { props: ["cursor", "id", "limit"], required: ["id"] },
      update_conversation: { props: ["id", "incognito", "starred", "title"], required: ["id"] },
      delete_conversation: { props: ["id"], required: ["id"] },
    };
    for (const [n, x] of Object.entries(want)) {
      const s = schema(n);
      expect(s.type, n).toBe("object");
      expect(s.additionalProperties, n).toBe(false);
      expect(Object.keys(s.properties ?? {}).sort(), n).toEqual(x.props);
      expect([...(s.required ?? [])].sort(), n).toEqual(x.required);
    }
    for (const n of ["list_conversations", "list_conversation_messages"]) {
      expect(schema(n).properties!["limit"], n).toMatchObject({ type: "integer" });
      expect(schema(n).properties!["cursor"], n).toMatchObject({ type: "string" });
    }
    for (const n of ["get_conversation", "list_conversation_messages", "update_conversation", "delete_conversation"])
      expect(schema(n).properties!["id"], n).toMatchObject({
        type: "string",
        description: expect.stringMatching(/uuid/i),
      });
    expect(schema("update_conversation").properties!["starred"]).toMatchObject({ type: "boolean" });
    expect(schema("update_conversation").properties!["incognito"]).toMatchObject({ type: "boolean" });
    expect(schema("update_conversation").properties!["title"]).toMatchObject({ type: "string" });
  });

  it("K1535-MCP-003 道具の定め（tools の並び）：5 つとも まとまり conversations（会話）・カードは無し・呼ぶ口はちょうど 1 つ・readOnly は読む 3 つ・destructive は delete だけ", async () => {
    const mod = (await import(join(SRC, "tools", "conversations.ts"))) as { tools: Row[] };
    const byName = Object.fromEntries(mod.tools.map((t) => [String(t["name"]), t]));
    expect(Object.keys(byName).sort()).toEqual([...NAMES].sort());
    const ops: Record<string, string> = {
      list_conversations: "listConversations",
      get_conversation: "getConversation",
      list_conversation_messages: "listConversationMessages",
      update_conversation: "updateConversation",
      delete_conversation: "deleteConversation",
    };
    for (const n of NAMES) {
      expect(byName[n]!["group"], n).toBe("conversation");
      expect(byName[n]!["card"] ?? null, n).toBeNull();
      expect(byName[n]!["operationIds"], n).toEqual([ops[n]]);
      expect(byName[n]!["readOnly"], n).toBe(n.startsWith("list_") || n.startsWith("get_"));
      expect(byName[n]!["destructive"], n).toBe(n === "delete_conversation");
    }
  });
});

describe("K-1535 読む 3 つ", () => {
  it("K1535-MCP-004 list_conversations：答えの本体は同じ人の GET /conversations と同じ（並び・鍵 4 つ・題の無い会話は「新しい会話」）", async () => {
    const w = await h.world("k1535-004");
    const older = await h.conversation(w, w.me, { title: "請求書の相談", updatedMinAgo: 30 });
    const newer = await h.conversation(w, w.me, { title: null, updatedMinAgo: 1 });
    await h.message(older, { who: "ai", text: "合計は 1,716,000 円です", minAgo: 30 });
    const got = ok(await tool(w.me, "list_conversations", {}));
    const direct = await api(w.me, "GET", "/conversations");
    expect(direct.status).toBe(200);
    expect(got).toEqual(direct.body);
    const rows = got["data"] as Row[];
    expect(rows.map((x) => x["id"])).toEqual([newer, older]);
    expect(rows[0]).toMatchObject({ title: "新しい会話", last_text: null });
    expect(rows[1]).toMatchObject({ title: "請求書の相談", last_text: "合計は 1,716,000 円です" });
  });

  it("K1535-MCP-005 list_conversations の続き：limit 2 で 5 つを 2・2・1 の 3 回（重ならず抜けない）。最後の cursor は null", async () => {
    const w = await h.world("k1535-005");
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await h.conversation(w, w.me, { title: `会話 ${i}`, updatedMinAgo: i + 1 }));
    const seen: string[] = [];
    const sizes: number[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 3; i++) {
      const body = ok(await tool(w.me, "list_conversations", { limit: 2, ...(cursor ? { cursor } : {}) }));
      const rows = body["data"] as Row[];
      sizes.push(rows.length);
      seen.push(...rows.map((x) => String(x["id"])));
      cursor = ((body["meta"] as Row)["cursor"] as string | null) ?? null;
    }
    expect(sizes).toEqual([2, 2, 1]);
    expect(seen).toEqual(ids);
    expect(cursor).toBeNull();
  });

  it("K1535-MCP-006 list_conversations の形の誤り：limit 0・101・「2」の字、壊れた cursor は isError（欄の名前が文に出る）。何も変わらない", async () => {
    const w = await h.world("k1535-006");
    await h.conversation(w, w.me, { title: "残る" });
    const before = await shot(w);
    for (const limit of [0, 101, "2"]) {
      const res = await tool(w.me, "list_conversations", { limit });
      failed(res);
      expect(errText(res), String(limit)).toContain("limit");
    }
    const bad = await tool(w.me, "list_conversations", { cursor: "壊れた鍵" });
    failed(bad);
    expect(errText(bad)).toContain("cursor");
    expect(await shot(w)).toEqual(before);
  });

  it("K1535-MCP-007 一覧に出ない物：チケットの会話・作る画面の会話・消した会話・同じグループの別の人・別の会社の会話。1 つも無い人は空の並び", async () => {
    const w = await h.world("k1535-007");
    const t = await h.ticket(w);
    const mine = await h.conversation(w, w.me, { title: "出る" });
    await h.conversation(w, w.me, { kind: "ticket", ticket: t.id });
    await h.conversation(w, w.me, { kind: "draft" });
    await h.conversation(w, w.me, { title: "消した", deleted: true });
    await h.conversation(w, w.other, { title: "同じグループの別の人" });
    const foreign = await h.world("k1535-007-別の会社");
    await h.conversation(foreign, foreign.me, { title: "別の会社" });
    expect((ok(await tool(w.me, "list_conversations", {}))["data"] as Row[]).map((x) => x["id"])).toEqual([mine]);
    expect(ok(await tool(w.outsider, "list_conversations", {}))["data"]).toEqual([]);
  });

  it("K1535-MCP-008 get_conversation：自分の会話は GET /conversations/:id と同じ本体（conversation.id が合う・行は古い順）。大文字の id でも同じ答え", async () => {
    const w = await h.world("k1535-008");
    const c = await h.conversation(w, w.me, { title: "見積の相談" });
    await h.message(c, { who: "me", text: "見積を確かめて", minAgo: 3 });
    await h.message(c, { who: "ai", text: "確かめました", minAgo: 2 });
    const got = ok(await tool(w.me, "get_conversation", { id: c }));
    const direct = await api(w.me, "GET", `/conversations/${c}`);
    expect(direct.status).toBe(200);
    expect(got).toEqual(direct.body);
    const data = got["data"] as Row;
    expect((data["conversation"] as Row)["id"]).toBe(c);
    expect((data["messages"] as Row[]).map((m) => m["text"])).toEqual(["見積を確かめて", "確かめました"]);
    expect(ok(await tool(w.me, "get_conversation", { id: c.toUpperCase() }))).toEqual(got);
  });

  it("K1535-MCP-009 get_conversation で見えない物：同じグループの別の人・消した・別の会社・無い id は 4 つとも isError の 404。題名は答えにもログにも出ない", async () => {
    const w = await h.world("k1535-009");
    const others = await h.conversation(w, w.other, { title: "佐藤の内緒の相談" });
    const gone = await h.conversation(w, w.me, { title: "消した相談", deleted: true });
    const foreign = await h.world("k1535-009-別の会社");
    const far = await h.conversation(foreign, foreign.me, { title: "別の会社の相談" });
    let texts = "";
    const logs = await h.captureLogs(async () => {
      for (const id of [others, gone, far, randomUUID()]) {
        const res = await tool(w.me, "get_conversation", { id });
        failed(res, 404);
        texts += JSON.stringify(res);
      }
    });
    for (const t of ["佐藤の内緒の相談", "消した相談", "別の会社の相談"]) {
      expect(texts).not.toContain(t);
      expect(logs).not.toContain(t);
    }
  });

  it("K1535-MCP-010 get_conversation の id が uuid でない（「abc」・空の字）：isError で欄 id が文に出る。会話は変わらない", async () => {
    const w = await h.world("k1535-010");
    await h.conversation(w, w.me, { title: "残る" });
    const before = await shot(w);
    for (const id of ["abc", ""]) {
      const res = await tool(w.me, "get_conversation", { id });
      failed(res);
      expect(errText(res), JSON.stringify(id)).toContain("id");
    }
    expect(await shot(w)).toEqual(before);
  });

  it("K1535-MCP-011 list_conversation_messages：GET /conversations/:id/messages と同じ本体。limit 3 で 8 行を 3・3・2（古い側へ続く・重ならず抜けない）", async () => {
    const w = await h.world("k1535-011");
    const c = await h.conversation(w, w.me, { title: "長い相談" });
    const ids: string[] = [];
    for (let i = 8; i >= 1; i--) ids.push(await h.message(c, { who: i % 2 ? "me" : "ai", text: `行 ${i}`, minAgo: i }));
    const first = ok(await tool(w.me, "list_conversation_messages", { id: c, limit: 3 }));
    const direct = await api(w.me, "GET", `/conversations/${c}/messages?limit=3`);
    expect(first).toEqual(direct.body);
    const seen: string[] = [...(first["data"] as Row[]).map((m) => String(m["id"]))];
    const sizes = [(first["data"] as Row[]).length];
    let cursor = ((first["meta"] as Row)["cursor"] as string | null) ?? null;
    for (let i = 0; i < 2; i++) {
      const body = ok(await tool(w.me, "list_conversation_messages", { id: c, limit: 3, cursor: cursor! }));
      const rows = body["data"] as Row[];
      sizes.push(rows.length);
      seen.unshift(...rows.map((m) => String(m["id"])));
      cursor = ((body["meta"] as Row)["cursor"] as string | null) ?? null;
    }
    expect(sizes).toEqual([3, 3, 2]);
    expect(seen).toEqual(ids);
    expect(cursor).toBeNull();
  });

  it("K1535-MCP-012 list_conversation_messages の誤り：他人の会話は isError の 404（行の字は出ない）・limit 201 は isError で欄 limit", async () => {
    const w = await h.world("k1535-012");
    const others = await h.conversation(w, w.other, { title: "佐藤の相談" });
    await h.message(others, { who: "me", text: "給与の話", minAgo: 1 });
    const res = await tool(w.me, "list_conversation_messages", { id: others });
    failed(res, 404);
    expect(JSON.stringify(res)).not.toContain("給与の話");
    const mine = await h.conversation(w, w.me);
    const big = await tool(w.me, "list_conversation_messages", { id: mine, limit: 201 });
    failed(big);
    expect(errText(big)).toContain("limit");
  });
});

describe("K-1535 整理する 2 つ（直す・消す）", () => {
  it("K1535-MCP-013 update_conversation で題名を直す：前後の空白（半角・全角・改行）を落として入る・title_auto は false。get_conversation で読み直すと新しい題名", async () => {
    const w = await h.world("k1535-013");
    const c = await h.conversation(w, w.me, { title: null });
    const res = ok(await tool(w.me, "update_conversation", { id: c, title: "　見積の相談 \n" }));
    expect(res["data"]).toEqual({ id: c, ok: true });
    expect(await convRow(c)).toMatchObject({ title: "見積の相談", title_auto: false });
    const again = ok(await tool(w.me, "get_conversation", { id: c }));
    expect(((again["data"] as Row)["conversation"] as Row)["title"]).toBe("見積の相談");
  });

  it("K1535-MCP-014 update_conversation の題名が空白だけ（「　 」）：isError の 422・欄 title。題名・title_auto は前のまま", async () => {
    const w = await h.world("k1535-014");
    const c = await h.conversation(w, w.me, { title: "前の題名" });
    const before = await convRow(c);
    const res = await tool(w.me, "update_conversation", { id: c, title: "　 " });
    failed(res, 422);
    expect(errText(res)).toContain("title");
    expect(await convRow(c)).toEqual(before);
  });

  it("K1535-MCP-015 星：starred true で starred_at が入り、もう 1 度 true でも時刻は前のまま。false で null に戻る", async () => {
    const w = await h.world("k1535-015");
    const c = await h.conversation(w, w.me, { title: "星を付ける" });
    ok(await tool(w.me, "update_conversation", { id: c, starred: true }));
    const first = (await convRow(c))["starred_at"];
    expect(first).not.toBeNull();
    ok(await tool(w.me, "update_conversation", { id: c, starred: true }));
    expect((await convRow(c))["starred_at"]).toEqual(first);
    ok(await tool(w.me, "update_conversation", { id: c, starred: false }));
    expect((await convRow(c))["starred_at"]).toBeNull();
  });

  it("K1535-MCP-016 記憶に使わない：incognito true で true・false で false。題名と星は変わらない", async () => {
    const w = await h.world("k1535-016");
    const c = await h.conversation(w, w.me, { title: "内緒" });
    ok(await tool(w.me, "update_conversation", { id: c, incognito: true }));
    expect(await convRow(c)).toMatchObject({ incognito: true, title: "内緒", starred_at: null });
    ok(await tool(w.me, "update_conversation", { id: c, incognito: false }));
    expect(await convRow(c)).toMatchObject({ incognito: false, title: "内緒", starred_at: null });
  });

  it("K1535-MCP-017 直す物が無い（id だけ）・知らない欄（ticket_id）：isError。文に title か ticket_id が出る。会話の行は 1 字も変わらない（updated_at も）", async () => {
    const w = await h.world("k1535-017");
    const t = await h.ticket(w);
    const c = await h.conversation(w, w.me, { title: "結ばない" });
    const before = await convRow(c);
    const none = await tool(w.me, "update_conversation", { id: c });
    failed(none);
    expect(errText(none)).toContain("title");
    const extra = await tool(w.me, "update_conversation", { id: c, title: "結ぶ", ticket_id: t.id });
    failed(extra);
    expect(errText(extra)).toContain("ticket_id");
    expect(await convRow(c)).toEqual(before);
  });

  it("K1535-MCP-018 他人の会話・別の会社の会話を直す：isError の 404。相手の題名・星は前のまま", async () => {
    const w = await h.world("k1535-018");
    const others = await h.conversation(w, w.other, { title: "佐藤の題名" });
    const foreign = await h.world("k1535-018-別の会社");
    const far = await h.conversation(foreign, foreign.me, { title: "別の会社の題名" });
    const b1 = await convRow(others);
    const b2 = await convRow(far);
    for (const id of [others, far])
      failed(await tool(w.me, "update_conversation", { id, title: "乗っ取り", starred: true }), 404);
    expect(await convRow(others)).toEqual(b1);
    expect(await convRow(far)).toEqual(b2);
  });

  it("K1535-MCP-019 delete_conversation：自分の会話は deleted_at が入る・答えは { id }。list_conversations に出ず、get_conversation は isError の 404。行（messages）は消えない", async () => {
    const w = await h.world("k1535-019");
    const keep = await h.conversation(w, w.me, { title: "残す", updatedMinAgo: 5 });
    const c = await h.conversation(w, w.me, { title: "消す" });
    await h.message(c, { who: "me", text: "消す会話の行", minAgo: 1 });
    const msgs = await h.count("select count(*) as n from messages where conversation_id = $1", [c]);
    const res = ok(await tool(w.me, "delete_conversation", { id: c }));
    expect(res["data"]).toEqual({ id: c });
    expect((await convRow(c))["deleted_at"]).not.toBeNull();
    expect((ok(await tool(w.me, "list_conversations", {}))["data"] as Row[]).map((x) => x["id"])).toEqual([keep]);
    failed(await tool(w.me, "get_conversation", { id: c }), 404);
    expect(await h.count("select count(*) as n from messages where conversation_id = $1", [c])).toBe(msgs);
  });

  it("K1535-MCP-020 2 回押し：消した会話をもう 1 度消すと isError の 404。deleted_at は 1 回目の時刻のまま", async () => {
    const w = await h.world("k1535-020");
    const c = await h.conversation(w, w.me, { title: "2 回消す" });
    ok(await tool(w.me, "delete_conversation", { id: c }));
    const first = (await convRow(c))["deleted_at"];
    failed(await tool(w.me, "delete_conversation", { id: c }), 404);
    expect((await convRow(c))["deleted_at"]).toEqual(first);
  });

  it("K1535-MCP-021 他人の会話・別の会社の会話を消す：isError の 404。相手の会話は消えない", async () => {
    const w = await h.world("k1535-021");
    const others = await h.conversation(w, w.other, { title: "佐藤の会話" });
    const foreign = await h.world("k1535-021-別の会社");
    const far = await h.conversation(foreign, foreign.me, { title: "別の会社の会話" });
    for (const id of [others, far]) failed(await tool(w.me, "delete_conversation", { id }), 404);
    expect((await convRow(others))["deleted_at"]).toBeNull();
    expect((await convRow(far))["deleted_at"]).toBeNull();
  });
});

describe("K-1535 入口の守りが道具でも同じに効く", () => {
  it("K1535-MCP-022 鍵なしで /mcp を叩く：HTTP 401 と WWW-Authenticate（Bearer）。会話は変わらない", async () => {
    const w = await h.world("k1535-022");
    const c = await h.conversation(w, w.me, { title: "鍵なし" });
    const before = await shot(w);
    const r = await rpc(null, "tools/call", { name: "delete_conversation", arguments: { id: c } });
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate") ?? "").toMatch(/^Bearer/);
    expect(await shot(w)).toEqual(before);
  });

  it("K1535-MCP-023 依頼主（client）の鍵：5 つの道具とも isError の 403・何も変わらない", async () => {
    const w = await h.world("k1535-023");
    const c = await h.conversation(w, w.me, { title: "依頼主に見せない" });
    const before = await shot(w);
    const client: Who = { p: w.me, role: "client" };
    const calls: [string, Row][] = [
      ["list_conversations", {}],
      ["get_conversation", { id: c }],
      ["list_conversation_messages", { id: c }],
      ["update_conversation", { id: c, title: "変える" }],
      ["delete_conversation", { id: c }],
    ];
    for (const [n, args] of calls) {
      const res = await tool(client, n, args);
      failed(res, 403);
      expect(JSON.stringify(res), n).not.toContain("依頼主に見せない");
    }
    expect(await shot(w)).toEqual(before);
  });

  it("K1535-MCP-024 同意し直しが要るセッション：update_conversation は isError の 403・code E-AUTH-010。題名は変わらない", async () => {
    const w = await h.world("k1535-024");
    const c = await h.conversation(w, w.me, { title: "同意の前" });
    const before = await convRow(c);
    const res = await tool({ p: w.me, terms: true }, "update_conversation", { id: c, title: "同意の後" });
    expect(failed(res, 403)["code"]).toBe("E-AUTH-010");
    expect(await convRow(c)).toEqual(before);
  });

  it("K1535-MCP-025 読む関数が使えない（DB の失敗）：読む 3 つとも isError の 503・code E-PAGE-003。ログに会話の題名を出さない・何も変わらない", async () => {
    const w = await h.world("k1535-025");
    const c = await h.conversation(w, w.me, { title: "落ちた時の題名" });
    const before = await shot(w);
    const cases: [string, string, Row][] = [
      ["app.conversation_list(uuid, integer, timestamptz, uuid)", "list_conversations", {}],
      ["app.conversation_view(uuid, uuid)", "get_conversation", { id: c }],
      ["app.conversation_messages(uuid, uuid, timestamptz, uuid, integer)", "list_conversation_messages", { id: c }],
    ];
    for (const [fn, name, args] of cases) {
      await h.f.admin.query(`revoke execute on function ${fn} from kaname_app`);
      try {
        let res: ToolResult | null = null;
        const logs = await h.captureLogs(async () => {
          res = await tool(w.me, name, args);
        });
        expect(failed(res!, 503)["code"], name).toBe("E-PAGE-003");
        expect(logs, name).not.toContain("落ちた時の題名");
      } finally {
        await h.f.admin.query(`grant execute on function ${fn} to kaname_app`);
      }
    }
    expect(await shot(w)).toEqual(before);
  });

  it("K1535-MCP-026 上限（1 分に 121 回）：get_conversation の 121 回目は isError の 429（文は「混み合っています」で始まる）", async () => {
    const w = await h.world("k1535-026");
    const c = await h.conversation(w, w.me);
    const saved = h.f.limits["getConversation"];
    delete h.f.limits["getConversation"];
    try {
      let last: ToolResult | null = null;
      for (let i = 0; i < 121; i++) last = await tool(w.me, "get_conversation", { id: c });
      failed(last!, 429);
      expect(errText(last!)).toMatch(/^混み合っています/);
    } finally {
      if (saved !== undefined) h.f.limits["getConversation"] = saved;
    }
  });

  it("K1535-MCP-027 プランでまとまり「会話」が閉じている：5 つとも isError「いまのプランでは使えません（会話）」・口を呼ばない（題名・消しは前のまま）・一覧には出る", async () => {
    const w = await h.world("k1535-027");
    const c = await h.conversation(w, w.me, { title: "閉じた時の題名" });
    const before = await shot(w);
    plan.closed.add("conversation");
    try {
      for (const [n, args] of [
        ["list_conversations", {}],
        ["get_conversation", { id: c }],
        ["list_conversation_messages", { id: c }],
        ["update_conversation", { id: c, title: "変える" }],
        ["delete_conversation", { id: c }],
      ] as [string, Row][]) {
        const res = await tool(w.me, n, args);
        expect(res.isError, n).toBe(true);
        expect(errText(res), n).toBe("いまのプランでは使えません（会話）");
      }
      expect((await listed(w.me)).map((t) => t.name)).toEqual(expect.arrayContaining([...NAMES]));
    } finally {
      plan.closed.delete("conversation");
    }
    expect(await shot(w)).toEqual(before);
  });

  it("K1535-MCP-028 記録：update・delete は口が 2xx なら mcp.tool_call が 1 つずつ（本人・道具の名前・呼んだ口と状態）。読む 3 つと isError の呼びは記録しない", async () => {
    const w = await h.world("k1535-028");
    const c = await h.conversation(w, w.me, { title: "記録する" });
    const audits = async () =>
      (
        await h.f.admin.query<Row>(
          "select actor_member_id, target_id, payload from audit_events where action = 'mcp.tool_call' and tenant_id = $1 order by occurred_at",
          [w.tenantId],
        )
      ).rows;
    ok(await tool(w.me, "list_conversations", {}));
    ok(await tool(w.me, "get_conversation", { id: c }));
    ok(await tool(w.me, "list_conversation_messages", { id: c }));
    failed(await tool(w.me, "update_conversation", { id: randomUUID(), title: "無い" }), 404);
    expect(await audits()).toEqual([]);
    ok(await tool(w.me, "update_conversation", { id: c, title: "直した" }));
    ok(await tool(w.me, "delete_conversation", { id: c }));
    const rows = await audits();
    expect(rows.map((a) => [a["actor_member_id"], a["target_id"]])).toEqual([
      [w.me.id, "update_conversation"],
      [w.me.id, "delete_conversation"],
    ]);
    expect((rows[0]!["payload"] as Row)["operations"]).toEqual([{ operation_id: "updateConversation", status: 200 }]);
    expect((rows[1]!["payload"] as Row)["operations"]).toEqual([{ operation_id: "deleteConversation", status: 200 }]);
    expect(JSON.stringify(rows)).not.toContain("直した");
  });
});
