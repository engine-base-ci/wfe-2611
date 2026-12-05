// K-1535「MCP の道具（M10・5 個）：会話（読む・整理）」の試験（本物の DB・本物の口の入口・MCP の口 /mcp を JSON-RPC で叩く）。
//   名前の頭の行 ID（K1535-MCP-…）は 11_tickets/K-1535.md の行の表と 1 対 1。土台は K-757 の F5/talk.harness.ts（会話・行を DB に直に入れる）。
// 道具：list_conversations・get_conversation・list_conversation_messages・update_conversation・delete_conversation
//   （apps/api/src/mcp/tools/conversations.ts の `export const tools`。型・口・答えの形は K-1516 の土台）。
// 道具は今の API の口（listConversations・getConversation・listConversationMessages・updateConversation・deleteConversation）を中で
//   呼ぶだけ。答えは「API の本体を structuredContent に・2xx 以外は isError: true と structuredContent に { status, code }」（K-1516）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   道具のファイルは試験の中で読む（準備で読まない：切る段の smoke で、まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { setupTalk, type Person, type World } from "../F5/talk.harness.js";

const OPS = ["listConversations", "getConversation", "listConversationMessages", "updateConversation", "deleteConversation"];
const h = setupTalk(["talk-read", "agent"], OPS);

/** f.req は道の頭に /api/v1 を付ける。URL の正規化（../）で http://localhost/mcp（K-1516 の MCP の口）に着く */
const MCP = "/../../mcp";
const NAMES = [
  "list_conversations",
  "get_conversation",
  "list_conversation_messages",
  "update_conversation",
  "delete_conversation",
] as const;

type Row = Record<string, unknown>;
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

let rpcSeq = 0;
/** 答えが JSON でも SSE（text/event-stream）でも、最後の JSON-RPC の答えを読む */
async function parse(r: Response): Promise<Row> {
  const text = await r.text();
  if ((r.headers.get("content-type") ?? "").includes("text/event-stream")) {
    const last = text
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .filter(Boolean)
      .at(-1);
    return JSON.parse(last ?? "{}") as Row;
  }
  return JSON.parse(text) as Row;
}
const BASE_HEADERS = { accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" };
/** initialize の後に 1 つの要求を送る（session id が返れば付ける）。who が null なら鍵なし */
async function rpc(who: Person | Record<string, string> | null, method: string, params: Row): Promise<Response> {
  const auth = who === null ? null : "auth" in who ? (who as Person) : null;
  const extra = who !== null && !("auth" in who) ? (who as Record<string, string>) : {};
  const init = await h.call(auth, "POST", MCP, {
    headers: { ...BASE_HEADERS, ...extra },
    body: {
      jsonrpc: "2.0",
      id: ++rpcSeq,
      method: "initialize",
      params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "k1535-test", version: "1" } },
    },
  });
  if (init.status !== 200) return init;
  const sid = init.headers.get("mcp-session-id");
  await init.text();
  return h.call(auth, "POST", MCP, {
    headers: { ...BASE_HEADERS, ...extra, ...(sid ? { "mcp-session-id": sid } : {}) },
    body: { jsonrpc: "2.0", id: ++rpcSeq, method, params },
  });
}
async function tool(who: Person | Record<string, string>, name: string, args: Row): Promise<ToolResult> {
  const r = await rpc(who, "tools/call", { name, arguments: args });
  expect(r.status, `${name} の HTTP`).toBe(200);
  const m = await parse(r);
  expect(m["error"], `${name} の JSON-RPC の誤り`).toBeUndefined();
  return m["result"] as ToolResult;
}
async function listed(who: Person): Promise<ListedTool[]> {
  const r = await rpc(who, "tools/list", {});
  expect(r.status).toBe(200);
  const m = await parse(r);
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
  convs: await h.count(
    "select count(*) as n from conversations where tenant_id = $1 and deleted_at is null",
    [w.tenantId],
  ),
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

  it("K1535-MCP-002 入力の形（inputSchema）：5 つとも object・知らない欄を受けない（additionalProperties false）。欄はちょうど決めた物（ticket_id は無い）・id は要る", async () => {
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
    expect(schema("list_conversations").properties!["limit"]).toMatchObject({ type: "integer", minimum: 1, maximum: 100 });
    expect(schema("list_conversation_messages").properties!["limit"]).toMatchObject({
      type: "integer",
      minimum: 1,
      maximum: 200,
    });
    expect(schema("update_conversation").properties!["starred"]).toMatchObject({ type: "boolean" });
    expect(schema("update_conversation").properties!["incognito"]).toMatchObject({ type: "boolean" });
    expect(schema("update_conversation").properties!["title"]).toMatchObject({ type: "string", minLength: 1 });
  });

  it("K1535-MCP-003 道具の定め（tools の並び）：5 つとも まとまり「会話」・perm は self・カードは無し・呼ぶ口は 1 つずつ決めた operationId", async () => {
    const mod = (await import("../../../src/mcp/tools/conversations.js")) as { tools: Row[] };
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
      expect(byName[n]!["group"], n).toBe("会話");
      expect(byName[n]!["perm"], n).toBe("self");
      expect(byName[n]!["card"] ?? null, n).toBeNull();
      expect(byName[n]!["op"], n).toBe(ops[n]);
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
    for (const id of [others, far]) failed(await tool(w.me, "update_conversation", { id, title: "乗っ取り", starred: true }), 404);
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
    const client = h.f.as(w.me, "client");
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
    const res = await tool(h.f.pending(w.me), "update_conversation", { id: c, title: "同意の後" });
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

  it("K1535-MCP-026 上限（1 分に 121 回）：get_conversation の 121 回目は isError の 429 と retry_after_sec（1〜60 の整数）", async () => {
    const w = await h.world("k1535-026");
    const c = await h.conversation(w, w.me);
    const saved = h.f.limits["getConversation"];
    delete h.f.limits["getConversation"];
    try {
      let last: ToolResult | null = null;
      for (let i = 0; i < 121; i++) last = await tool(w.me, "get_conversation", { id: c });
      const body = failed(last!, 429);
      const sec = Number(body["retry_after_sec"]);
      expect(Number.isInteger(sec) && sec >= 1 && sec <= 60).toBe(true);
    } finally {
      if (saved !== undefined) h.f.limits["getConversation"] = saved;
    }
  });
});
