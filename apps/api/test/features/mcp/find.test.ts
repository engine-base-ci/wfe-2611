// K-1527「MCP の道具（M2・5 個）：探す・全体・メンバー・下書き」の単体の試験（道具の本体・本物の口の入口・本物の DB）。
//   名前の頭の行 ID（K1527-API-…）は 11_tickets/K-1527.md の行の表と 1 対 1。
// 道具のファイル：apps/api/src/mcp/tools/find.ts の `export const tools: readonly McpTool[]`（型は土台 K-1516 の apps/api/src/mcp/types.ts）。
//   道具 1 つは { name, title, description, operationIds, readOnly, destructive, group, card, inputSchema, run(input, api, ctx) }。
//   run は API を中で呼ぶだけ（api(operationId, { params, query, body }) → { status, body }）で、答えは K-1516 の toResult の形
//   （2xx → structuredContent は口の体・本文はその JSON／2xx でない → isError・structuredContent { status, code }）。役割・権限・行の守り・上限は API の入口（op.ts）が決める。
//   入力の形の確かめ（inputSchema）・プランの可否（group のトグル）・記録の「本人（Claude から）」・例外の文は土台 K-1516 の server.ts が全部の道具の前後で見る（この試験は持たない）。
// 試験の api は K-1516 の callApi と同じく契約の目録（ENDPOINTS）で operationId を道に直し、本物の口の入口（fixture の f.req）をその人のログインで叩く。
// K-1516 の型はファイルから読まない（この試験の中に同じ形を置く）。
// 道具のファイルは最初の行の中で 1 回だけ読む（準備で読まない＝切る段の smoke で、まだ無いファイルを準備ごと落とさない・answer=8f745003d023）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { endpointOf } from "../../harness.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { leafHooks } from "../F3/leaf-hooks.js";
import { makeTicket, makeWorld, outsideGroup, setupSearch, type SearchKit, type World } from "../F7/search.harness.js";
import type { Fixture, Person } from "../fixture.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIND = join(HERE, "..", "..", "..", "src", "mcp", "tools", "find.ts");

/** 道具の結果（MCP の CallToolResult の形） */
interface ToolResult {
  content: { type: string; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}
interface CallOpts {
  params?: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
}
type CallApi = (operationId: string, o?: CallOpts) => Promise<{ status: number; body: unknown }>;
interface ToolContext {
  tenantId: string;
  memberId: string;
  clientName: string;
  openLink: (path: string) => string;
}
interface Tool {
  name: string;
  title: string;
  description: string;
  operationIds: readonly string[];
  readOnly: boolean;
  destructive: boolean;
  group: string;
  card: string | null;
  inputSchema: {
    type: string;
    properties: Record<string, unknown>;
    required?: readonly string[];
    additionalProperties?: boolean;
  };
  run: (input: Record<string, unknown>, api: CallApi, ctx: ToolContext) => Promise<ToolResult>;
}
/** 道具に渡す api と ctx の組 */
interface Ctx {
  api: CallApi;
  ctx: ToolContext;
}
const WEB = "https://kaname.test";
interface Recorded extends CallOpts {
  op: string;
}

let k: SearchKit;
const f = (): Fixture => k.f;
let loaded: Promise<Tool[]> | null = null;
/** 道具の並び（最初の呼びで 1 回だけ読む） */
const tools = (): Promise<Tool[]> => (loaded ??= (async () => ((await import(FIND)) as { tools: Tool[] }).tools)());
const tool = async (name: string): Promise<Tool> => {
  const t = (await tools()).find((x) => x.name === name);
  expect(t, `道具 ${name} が find.ts に無い`).toBeDefined();
  return t!;
};

/** その人のログインで本物の口を叩く api と ctx。calls に呼んだ口を順に残す。headers はログインの頭を差し替える（同意し直しの印など） */
function ctxFor(who: Person, calls: Recorded[] = [], headers: Record<string, string> = {}): Ctx {
  return {
    ctx: { tenantId: who.tenantId, memberId: who.id, clientName: "Claude", openLink: (path) => `${WEB}${path}` },
    api: async (op, o = {}) => {
      calls.push(JSON.parse(JSON.stringify({ op, ...o })) as Recorded);
      const e = endpointOf(op);
      let path = e.path.replace(/^\/api\/v1/, "");
      for (const [key, v] of Object.entries(o.params ?? {})) path = path.replace(`:${key}`, encodeURIComponent(v));
      const q = new URLSearchParams(o.query ?? {}).toString();
      const r = await f().req(e.method, q ? `${path}?${q}` : path, {
        headers: { ...who.auth, ...headers },
        ...(o.body === undefined ? {} : { body: o.body }),
      });
      const text = await r.text();
      return { status: r.status, body: text ? (JSON.parse(text) as unknown) : null };
    },
  };
}
/** 道具を呼び、結果の形（content の 1 つ目は空でない text）を確かめて返す */
async function runTool(name: string, input: Record<string, unknown>, c: Ctx): Promise<ToolResult> {
  const r = await (await tool(name)).run(input, c.api, c.ctx);
  expect(r.content[0]?.type).toBe("text");
  expect(r.content[0]!.text.length).toBeGreaterThan(0);
  return r;
}
/** 通った結果：本文は structuredContent の JSON（toResult の形） */
async function ok(name: string, input: Record<string, unknown>, c: Ctx): Promise<Record<string, unknown>> {
  const r = await runTool(name, input, c);
  expect(r.isError ?? false, JSON.stringify(r.structuredContent)).toBe(false);
  expect(JSON.parse(r.content[0]!.text)).toEqual(r.structuredContent);
  return r.structuredContent!;
}
/** 断った結果：structuredContent はちょうど { status, code } */
async function bad(
  name: string,
  input: Record<string, unknown>,
  c: Ctx,
): Promise<{ status: number; code: string | null }> {
  const r = await runTool(name, input, c);
  expect(r.isError).toBe(true);
  expect(Object.keys(r.structuredContent ?? {}).sort()).toEqual(["code", "status"]);
  return r.structuredContent as { status: number; code: string | null };
}
/** 口を直に叩いた答えの体（道具の答えと比べる） */
async function apiBody(who: Person, path: string): Promise<unknown> {
  const r = await f().req("GET", path, { headers: who.auth });
  expect(r.status, await r.clone().text()).toBe(200);
  return r.json();
}
const draftRow = async (who: Person, id: string) =>
  (
    await f().admin.query<{ body: unknown }>(
      "select body from app.ticket_drafts where member_id = $1 and draft_id = $2",
      [who.id, id],
    )
  ).rows[0];
const draftCount = async (who: Person) =>
  Number(
    (await f().admin.query<{ n: string }>("select count(*) as n from app.ticket_drafts where member_id = $1", [who.id]))
      .rows[0]!.n,
  );
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const world = (prefix = "MC"): Promise<World> => makeWorld(f(), prefix);
const ids = (xs: unknown) => (xs as { id: string }[]).map((x) => x.id);
const draftIds = (xs: unknown) => (xs as { draft_id: string }[]).map((x) => x.draft_id);
const data = (s: Record<string, unknown>) => s["data"] as Record<string, unknown>;

beforeAll(async () => {
  k = await setupSearch();
  leafHooks(k.f, ["scope-overview"]);
  for (const op of ["getScopeOverview", "listMembers", "listMyTicketDrafts", "saveMyTicketDraft"])
    k.f.limits[op] = 10_000;
}, 60_000);
afterAll(async () => {
  await k?.f.close();
});

describe("K-1527 MCP の道具（M2）：道具の並びと形", () => {
  it("K1527-API-001 道具は 5 つ（search・get_scope_overview・list_members・list_my_ticket_drafts・save_ticket_draft の順）。題名・読むだけ／戻せない・まとまり・カード・呼ぶ口・入力の形がチケットの表のとおり", async () => {
    const all = await tools();
    expect(all.map((t) => t.name)).toEqual([
      "search",
      "get_scope_overview",
      "list_members",
      "list_my_ticket_drafts",
      "save_ticket_draft",
    ]);
    type Want = Pick<Tool, "title" | "readOnly" | "destructive" | "group" | "card" | "operationIds"> & {
      props: string[];
      required: string[];
    };
    const want: Record<string, Want> = {
      search: {
        title: "Kaname を探す",
        readOnly: true,
        destructive: false,
        group: "view",
        card: null,
        operationIds: ["search"],
        props: ["kinds", "limit", "q"],
        required: ["q"],
      },
      get_scope_overview: {
        title: "グループの全体を見る",
        readOnly: true,
        destructive: false,
        group: "view",
        card: null, // K-1606：読むだけの道具はカードを出さない（前は list）
        operationIds: ["getScopeOverview"],
        props: ["scope_id"],
        required: ["scope_id"],
      },
      list_members: {
        title: "会社の人を見る",
        readOnly: true,
        destructive: false,
        group: "view",
        card: null,
        operationIds: ["listMembers"],
        props: ["cursor", "limit", "scope_id"],
        required: [],
      },
      list_my_ticket_drafts: {
        title: "自分のチケットの下書きを見る",
        readOnly: true,
        destructive: false,
        group: "create",
        card: null,
        operationIds: ["listMyTicketDrafts"],
        props: [],
        required: [],
      },
      save_ticket_draft: {
        title: "チケットの下書きを残す",
        readOnly: false,
        destructive: false,
        group: "create",
        card: null,
        operationIds: ["saveMyTicketDraft"],
        props: ["assignee_member_id", "body_text", "draft_id", "due_on", "kind_id", "scope_id", "title"],
        required: [],
      },
    };
    for (const t of all) {
      const w = want[t.name]!;
      expect(t.title, t.name).toBe(w.title);
      expect([t.readOnly, t.destructive], t.name).toEqual([w.readOnly, w.destructive]);
      expect(t.group, t.name).toBe(w.group);
      expect(t.card, t.name).toBe(w.card);
      expect([...t.operationIds], t.name).toEqual(w.operationIds);
      expect(t.inputSchema.type, t.name).toBe("object");
      expect(t.inputSchema.additionalProperties, t.name).toBe(false);
      expect(Object.keys(t.inputSchema.properties).sort(), t.name).toEqual(w.props);
      expect([...(t.inputSchema.required ?? [])].sort(), t.name).toEqual(w.required);
      expect(t.description.length, t.name).toBeGreaterThan(0);
      // 識別子の欄（_id で終わる欄）は checkInput に任せる印として description に「uuid」（PM の決め P13 の足し）
      for (const [k, v] of Object.entries(t.inputSchema.properties).filter(([k]) => k.endsWith("_id"))) {
        expect(String((v as { description?: unknown }).description ?? ""), `${t.name}.${k}`).toMatch(/uuid/i);
      }
    }
    expect(all.find((t) => t.name === "search")!.description).toContain("見られる物だけ");
    expect(all.find((t) => t.name === "save_ticket_draft")!.description).toContain("チケットは作りません");
  });
});

describe("K-1527 search（探す）", () => {
  it("K1527-API-002 題名の一部で当たる：structuredContent は口を直に叩いた体と同じ（{ data: 2 件 }・並びも同じ）・呼んだ口は search 1 回で問い合わせは q だけ", async () => {
    const w = await world();
    await makeTicket(f(), w, { title: "セイコー様 請求書" });
    await makeTicket(f(), w, { title: "請求書を送る" });
    await makeTicket(f(), w, { title: "別の件" });
    const calls: Recorded[] = [];
    const s = await ok("search", { q: "請求書" }, ctxFor(w.me, calls));
    expect(s).toEqual(await apiBody(w.me, `/search?q=${encodeURIComponent("請求書")}`));
    expect((s["data"] as unknown[]).length).toBe(2);
    expect(calls).toEqual([{ op: "search", query: { q: "請求書" } }]);
  });

  it('K1527-API-003 種類と数：kinds は口の kinds にコンマでつないで渡す（["decision"] ならチケットは当たらない）・limit 1 なら 1 件（問い合わせの値は字）', async () => {
    const w = await world();
    await makeTicket(f(), w, { title: "見積の件 1" });
    await makeTicket(f(), w, { title: "見積の件 2" });
    const calls: Recorded[] = [];
    const onlyDecision = await ok("search", { q: "見積", kinds: ["decision"] }, ctxFor(w.me, calls));
    expect((onlyDecision["data"] as { kind: string }[]).filter((h) => h.kind === "ticket")).toEqual([]);
    const one = await ok("search", { q: "見積", kinds: ["ticket", "knowledge"], limit: 1 }, ctxFor(w.me, calls));
    expect((one["data"] as unknown[]).length).toBe(1);
    expect(calls).toEqual([
      { op: "search", query: { q: "見積", kinds: "decision" } },
      { op: "search", query: { q: "見積", kinds: "ticket,knowledge", limit: "1" } },
    ]);
  });

  it("K1527-API-004 入力の外は口が断り、道具は isError で口の code を写す（q が 101 字は { status: 422, code: E-SRC-001 }・limit が 6 は { status: 422, code: VALIDATION_ERROR }・知らない種類は { status: 422, code: E-SRC-002 }）", async () => {
    const w = await world();
    const cases: [Record<string, unknown>, string][] = [
      [{ q: "あ".repeat(101) }, "E-SRC-001"],
      [{ q: "見積", limit: 6 }, "VALIDATION_ERROR"],
      [{ q: "見積", kinds: ["ticket", "mail"] }, "E-SRC-002"],
    ];
    for (const [input, code] of cases)
      expect(await bad("search", input, ctxFor(w.me)), JSON.stringify(input)).toEqual({ status: 422, code });
  });

  it("K1527-API-005 表記ゆらぎ：全角の「ＡＰＩ」と半角の「api」で同じ 1 件が当たる（そろえは口がする）", async () => {
    const w = await world();
    const t = await makeTicket(f(), w, { title: "API の件" });
    for (const q of ["ＡＰＩ", "api"])
      expect(ids((await ok("search", { q }, ctxFor(w.me)))["data"]), q).toEqual([t.id]);
  });

  it("K1527-API-006 見えない物は当たらない：席の木の外のグループのチケットは、そのグループに席の無い人の結果に出ない（そのグループの人には出る）", async () => {
    const w = await world();
    const g = await outsideGroup(f(), w, "経理", "KR");
    const keiri = await f().person(w.tenantId, g, { name: "経理の人", ticketAbility: "edit" });
    const t = await makeTicket(f(), w, { title: "経理だけの請求", by: keiri, assignee: keiri, scope: g });
    expect(ids((await ok("search", { q: "経理だけの請求" }, ctxFor(w.me)))["data"])).toEqual([]);
    expect(ids((await ok("search", { q: "経理だけの請求" }, ctxFor(keiri)))["data"])).toEqual([t.id]);
  });
});

describe("K-1527 get_scope_overview（グループの全体）", () => {
  it("K1527-API-007 見えるグループ：structuredContent は口の体と同じ（{ data: { by_stage, milestones, recent, total } }）・total 2・by_stage の数の和 2・params は { id }", async () => {
    const w = await world();
    await makeTicket(f(), w, { title: "全体の 1" });
    await makeTicket(f(), w, { title: "全体の 2" });
    const calls: Recorded[] = [];
    const s = await ok("get_scope_overview", { scope_id: w.root }, ctxFor(w.me, calls));
    expect(s).toEqual(await apiBody(w.me, `/scopes/${w.root}/overview`));
    expect(data(s)["total"]).toBe(2);
    expect((data(s)["by_stage"] as { count: number }[]).reduce((a, x) => a + x.count, 0)).toBe(2);
    expect(calls).toEqual([{ op: "getScopeOverview", params: { id: w.root } }]);
  });

  it("K1527-API-008 見えないグループ：別の会社のグループは isError で { status: 404, code: NOT_FOUND }・uuid でない scope_id は { status: 422, code: VALIDATION_ERROR }", async () => {
    const w = await world();
    const other = await world("OT");
    expect(await bad("get_scope_overview", { scope_id: other.root }, ctxFor(w.me))).toEqual({
      status: 404,
      code: "NOT_FOUND",
    });
    expect(await bad("get_scope_overview", { scope_id: "not-a-uuid" }, ctxFor(w.me))).toEqual({
      status: 422,
      code: "VALIDATION_ERROR",
    });
  });
});

describe("K-1527 list_members（会社の人）", () => {
  it("K1527-API-009 会社の人を読む：structuredContent は口の体と同じ・data は自分の会社の 2 人だけ（別の会社の人は出ない）・全部入れば meta に cursor が無い", async () => {
    const w = await world();
    const other = await world("OT");
    const s = await ok("list_members", {}, ctxFor(w.me));
    expect(s).toEqual(await apiBody(w.me, "/members"));
    expect(ids(s["data"]).sort()).toEqual([w.me.id, w.mate.id].sort());
    expect(ids(s["data"])).not.toContain(other.me.id);
    expect(s["meta"]).not.toHaveProperty("cursor");
  });

  it("K1527-API-010 続きとグループ：limit 1 なら 1 人と meta.cursor（字）・その cursor で次の 1 人（前と違う人）／scope_id で絞るとそのグループの人だけ", async () => {
    const w = await world();
    const calls: Recorded[] = [];
    const p1 = await ok("list_members", { limit: 1 }, ctxFor(w.me, calls));
    expect(ids(p1["data"])).toHaveLength(1);
    const cursor = (p1["meta"] as { cursor?: unknown }).cursor;
    expect(typeof cursor).toBe("string");
    const p2 = await ok("list_members", { limit: 1, cursor }, ctxFor(w.me, calls));
    expect(ids(p2["data"])).toHaveLength(1);
    expect(ids(p2["data"])[0]).not.toBe(ids(p1["data"])[0]);
    expect(calls).toEqual([
      { op: "listMembers", query: { limit: "1" } },
      { op: "listMembers", query: { limit: "1", cursor } },
    ]);
    const g = (
      await f().admin.query<{ id: string }>(
        "insert into scopes (tenant_id, parent_id, name, ticket_prefix) values ($1, $2, '開発', 'DV') returning id",
        [w.tenantId, w.root],
      )
    ).rows[0]!.id;
    const dev = await f().person(w.tenantId, g, { name: "開発の人", ticketAbility: "edit" });
    expect(ids((await ok("list_members", { scope_id: g }, ctxFor(w.me)))["data"])).toEqual([dev.id]);
  });

  it("K1527-API-011 入力の外：limit 0 と uuid でない scope_id は isError で { status: 422, code: VALIDATION_ERROR }", async () => {
    const w = await world();
    for (const input of [{ limit: 0 }, { scope_id: "x" }])
      expect(await bad("list_members", input, ctxFor(w.me)), JSON.stringify(input)).toEqual({
        status: 422,
        code: "VALIDATION_ERROR",
      });
  });
});

describe("K-1527 list_my_ticket_drafts・save_ticket_draft（下書き）", () => {
  it("K1527-API-012 新しく残す：draft_id を渡さなければ道具が uuid を作る・data は { draft_id, body, saved_at, open_url }・送った体と DB の body は渡した欄だけ（本文は行ごとの段落・空の行は中身の無い段落）・一覧の 1 件も同じ形", async () => {
    const w = await world();
    const calls: Recorded[] = [];
    const s = await ok(
      "save_ticket_draft",
      { title: "請求書を送る", body_text: "1 行目\r\n\n3 行目", scope_id: w.root, due_on: "2026-12-10" },
      ctxFor(w.me, calls),
    );
    const d = data(s);
    expect(Object.keys(d).sort()).toEqual(["body", "draft_id", "open_url", "saved_at"]);
    const id = d["draft_id"] as string;
    expect(id).toMatch(UUID);
    expect(Number.isNaN(Date.parse(d["saved_at"] as string))).toBe(false);
    expect(d["open_url"]).toBe(`${WEB}/tickets?new=1&draft=${id}`);
    const body = {
      title: "請求書を送る",
      scope_id: w.root,
      due_on: "2026-12-10",
      body: {
        doc: {
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "1 行目" }] },
            { type: "paragraph" },
            { type: "paragraph", content: [{ type: "text", text: "3 行目" }] },
          ],
        },
        edited: true,
        dismissed: true,
      },
    };
    expect(d["body"]).toEqual(body);
    expect(calls).toEqual([{ op: "saveMyTicketDraft", body: { draft_id: id, body } }]);
    expect((await draftRow(w.me, id))?.body).toEqual(body);
    const list = await ok("list_my_ticket_drafts", {}, ctxFor(w.me));
    expect(list["data"]).toEqual([
      { draft_id: id, body, saved_at: d["saved_at"], open_url: `${WEB}/tickets?new=1&draft=${id}` },
    ]);
  });

  it("K1527-API-013 同じ draft_id で 2 回：上書き（数は 1 のまま・body は 2 回目・saved_at は 1 回目より前でない）", async () => {
    const w = await world();
    const a = data(await ok("save_ticket_draft", { title: "1 回目" }, ctxFor(w.me)));
    const id = a["draft_id"] as string;
    const b = data(await ok("save_ticket_draft", { draft_id: id, title: "2 回目" }, ctxFor(w.me)));
    expect(b["draft_id"]).toBe(id);
    expect(await draftCount(w.me)).toBe(1);
    expect((await draftRow(w.me, id))?.body).toEqual({ title: "2 回目" });
    expect(Date.parse(b["saved_at"] as string)).toBeGreaterThanOrEqual(Date.parse(a["saved_at"] as string));
  });

  it("K1527-API-014 題名も本文も無い：isError で { status: 422, code: VALIDATION_ERROR }・本文は「題名か本文のどちらかを入れてください」・口を呼ばない・下書きは増えない", async () => {
    const w = await world();
    const calls: Recorded[] = [];
    for (const input of [{}, { title: "  " }, { body_text: "\n \n" }, { scope_id: w.root }]) {
      const r = await runTool("save_ticket_draft", input, ctxFor(w.me, calls));
      expect(r.isError, JSON.stringify(input)).toBe(true);
      expect(r.structuredContent, JSON.stringify(input)).toEqual({ status: 422, code: "VALIDATION_ERROR" });
      expect(r.content[0]!.text).toBe("題名か本文のどちらかを入れてください");
    }
    expect(calls).toEqual([]);
    expect(await draftCount(w.me)).toBe(0);
  });

  it("K1527-API-015 本人の物だけ：同じ会社の別の人・別の会社の人の一覧に出ない", async () => {
    const w = await world();
    const other = await world("OT");
    const id = data(await ok("save_ticket_draft", { title: "わたしの" }, ctxFor(w.me)))["draft_id"] as string;
    expect(draftIds((await ok("list_my_ticket_drafts", {}, ctxFor(w.mate)))["data"])).not.toContain(id);
    expect(draftIds((await ok("list_my_ticket_drafts", {}, ctxFor(other.me)))["data"])).not.toContain(id);
    expect(draftIds((await ok("list_my_ticket_drafts", {}, ctxFor(w.me)))["data"])).toEqual([id]);
  });

  it("K1527-API-016 チケットになった下書き：作る口（draft_id つき）で作ると一覧から消え、同じ id に残すと isError で { status: 409, code: DRAFT_USED }・下書きは戻らない", async () => {
    const w = await world();
    const id = data(await ok("save_ticket_draft", { title: "作る前" }, ctxFor(w.me)))["draft_id"] as string;
    // 作る口は期限を必須にする（F4/create-ticket/input.ts「期限を入れてください」・今日以降）：30 日先の日を渡す
    const due_on = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const r = await f().req("POST", "/tickets", {
      body: {
        scope_id: w.root,
        kind_id: w.task.id,
        title: "作った",
        assignee_member_id: w.me.id,
        draft_id: id,
        due_on,
      },
      headers: w.me.auth,
    });
    expect(r.status, await r.clone().text()).toBe(201);
    expect(draftIds((await ok("list_my_ticket_drafts", {}, ctxFor(w.me)))["data"])).not.toContain(id);
    const used = await runTool("save_ticket_draft", { draft_id: id, title: "作った後に残す" }, ctxFor(w.me));
    expect(used.isError).toBe(true);
    expect(used.structuredContent).toEqual({ status: 409, code: "DRAFT_USED" });
    expect(used.content[0]!.text).toBe(
      "この下書きはもうチケットになっています。新しく残すときは draft_id を付けずに呼んでください",
    );
    expect(await draftRow(w.me, id)).toBeUndefined();
  });

  it("K1527-API-017 20 件まで：21 回残すと一覧は 20 件・一番古い 1 件が消える・並びは新しい順", async () => {
    const w = await world();
    const made: string[] = [];
    for (let i = 1; i <= 21; i++)
      made.push(data(await ok("save_ticket_draft", { title: `下書き ${i}` }, ctxFor(w.me)))["draft_id"] as string);
    const list = draftIds((await ok("list_my_ticket_drafts", {}, ctxFor(w.me)))["data"]);
    expect(list).toHaveLength(20);
    expect(list).not.toContain(made[0]);
    expect(list).toEqual([...made.slice(1)].reverse());
  }, 60_000);

  it("K1527-API-018 形の外と大きすぎ：uuid でない draft_id は { status: 422, code: VALIDATION_ERROR }・1MB を超える本文は { status: 413, code: PAYLOAD_TOO_LARGE }・どちらも下書きは増えない", async () => {
    const w = await world();
    expect(await bad("save_ticket_draft", { draft_id: "abc", title: "x" }, ctxFor(w.me))).toEqual({
      status: 422,
      code: "VALIDATION_ERROR",
    });
    expect(await bad("save_ticket_draft", { title: "大きい", body_text: "あ".repeat(400_000) }, ctxFor(w.me))).toEqual({
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
    });
    expect(await draftCount(w.me)).toBe(0);
  });
});

describe("K-1527 5 つに共通（利用者の状態・上限・失敗）", () => {
  it("K1527-API-019 同意し直しが要るログイン：5 つとも isError で { status: 403, code: E-AUTH-010 }・下書きは増えない", async () => {
    const w = await world();
    const pend = ctxFor(w.me, [], f().pending(w.me));
    const inputs: Record<string, Record<string, unknown>> = {
      search: { q: "請求" },
      get_scope_overview: { scope_id: w.root },
      list_members: {},
      list_my_ticket_drafts: {},
      save_ticket_draft: { title: "同意の前" },
    };
    for (const [name, input] of Object.entries(inputs))
      expect(await bad(name, input, pend), name).toEqual({ status: 403, code: "E-AUTH-010" });
    expect(await draftCount(w.me)).toBe(0);
  });

  it("K1527-API-020 上限：search は 1 分 1 回にした 2 回目、save_ticket_draft も 2 回目が isError で { status: 429, code: RATE_LIMITED }（2 回目の下書きは増えない）", async () => {
    const w = await world();
    f().limits["search"] = 1;
    f().limits["saveMyTicketDraft"] = 1;
    try {
      await ok("search", { q: "上限" }, ctxFor(w.me));
      expect(await bad("search", { q: "上限" }, ctxFor(w.me))).toEqual({ status: 429, code: "RATE_LIMITED" });
      await ok("save_ticket_draft", { title: "1 回目" }, ctxFor(w.me));
      expect(await bad("save_ticket_draft", { title: "2 回目" }, ctxFor(w.me))).toEqual({
        status: 429,
        code: "RATE_LIMITED",
      });
      expect(await draftCount(w.me)).toBe(1);
    } finally {
      f().limits["search"] = 10_000;
      f().limits["saveMyTicketDraft"] = 10_000;
    }
  });

  it("K1527-API-021 口を呼ぶ所が投げた：5 つとも run は同じ例外で落ちる（成功や空の結果にしない＝飲み込まない）", async () => {
    const w = await world();
    const boom = new Error("つなぎが切れた");
    const broken: Ctx = { ...ctxFor(w.me), api: () => Promise.reject(boom) };
    const inputs: Record<string, Record<string, unknown>> = {
      search: { q: "請求" },
      get_scope_overview: { scope_id: w.root },
      list_members: {},
      list_my_ticket_drafts: {},
      save_ticket_draft: { title: "落ちる" },
    };
    for (const [name, input] of Object.entries(inputs))
      await expect((await tool(name)).run(input, broken.api, broken.ctx), name).rejects.toBe(boom);
  });

  it("K1527-API-022 見るだけの人（チケットの権限 view）：5 つとも isError でなく通る（読む口は read・下書きは self）", async () => {
    const w = await world();
    const viewer = await f().person(w.tenantId, w.root, { name: "見るだけの人", ticketAbility: "view" });
    await ok("search", { q: "請求" }, ctxFor(viewer));
    await ok("get_scope_overview", { scope_id: w.root }, ctxFor(viewer));
    await ok("list_members", {}, ctxFor(viewer));
    const id = data(await ok("save_ticket_draft", { title: "見るだけの人の下書き" }, ctxFor(viewer)))[
      "draft_id"
    ] as string;
    expect(draftIds((await ok("list_my_ticket_drafts", {}, ctxFor(viewer)))["data"])).toEqual([id]);
  });
});
