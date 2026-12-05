// K-1527「MCP の道具（M2・5 個）：探す・全体・メンバー・下書き」の単体の試験（道具の本体・本物の口の入口・本物の DB）。
//   名前の頭の行 ID（K1527-API-…）は 11_tickets/K-1527.md の行の表と 1 対 1。
// 道具のファイル：apps/api/src/mcp/tools/find.ts の `export const tools`（土台 K-1516 が空の形で置き、この葉が中身を書く）。
//   道具 1 つは { name, title, description, annotations: { readOnlyHint, destructiveHint }, group, card, operationIds, inputSchema, run(input, ctx) }。
//   run は API を中で呼ぶだけ（ctx.call(operationId, { params, query, body }) → { status, body }）。役割・権限・行の守り・上限は API の入口（op.ts）が決める。
//   プランの可否（group のトグル）と記録の「本人（Claude から）」は土台 K-1516 の gate.ts が全部の道具の前で見る（この試験は持たない）。
// 試験の ctx は契約の目録（ENDPOINTS）で operationId を道に直し、本物の口の入口（fixture の f.req）をその人のログインで叩く。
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
  query?: Record<string, string | number | undefined>;
  body?: unknown;
}
interface ToolCtx {
  call: (operationId: string, o?: CallOpts) => Promise<{ status: number; body: unknown }>;
}
interface Tool {
  name: string;
  title: string;
  description: string;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean };
  group: string;
  card: string | null;
  operationIds: readonly string[];
  inputSchema: { type: string; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };
  run: (input: Record<string, unknown>, ctx: ToolCtx) => Promise<ToolResult>;
}
interface Recorded extends CallOpts {
  op: string;
}

let k: SearchKit;
const f = (): Fixture => k.f;
let loaded: Promise<Tool[]> | null = null;
/** 道具の並び（最初の呼びで 1 回だけ読む） */
const tools = (): Promise<Tool[]> =>
  (loaded ??= (async () => ((await import(FIND)) as { tools: Tool[] }).tools)());
const tool = async (name: string): Promise<Tool> => {
  const t = (await tools()).find((x) => x.name === name);
  expect(t, `道具 ${name} が find.ts に無い`).toBeDefined();
  return t!;
};

/** その人のログインで本物の口を叩く ctx。calls に呼んだ口を順に残す。headers はログインの頭を差し替える（同意し直しの印など） */
function ctxFor(who: Person, calls: Recorded[] = [], headers: Record<string, string> = {}): ToolCtx {
  return {
    call: async (op, o = {}) => {
      calls.push(JSON.parse(JSON.stringify({ op, ...o })) as Recorded);
      const e = endpointOf(op);
      let path = e.path.replace(/^\/api\/v1/, "");
      for (const [key, v] of Object.entries(o.params ?? {})) path = path.replace(`:${key}`, encodeURIComponent(v));
      const q = new URLSearchParams(
        Object.entries(o.query ?? {})
          .filter(([, v]) => v !== undefined)
          .map(([key, v]) => [key, String(v)]),
      ).toString();
      const r = await f().req(e.method, q ? `${path}?${q}` : path, {
        headers: { ...who.auth, ...headers },
        ...(o.body === undefined ? {} : { body: o.body }),
      });
      const text = await r.text();
      return { status: r.status, body: text ? (JSON.parse(text) as unknown) : null };
    },
  };
}
/** 道具を呼び、結果の形（content の 1 つ目は text・JSON にすると structuredContent と同じ）を確かめて返す */
async function runTool(name: string, input: Record<string, unknown>, ctx: ToolCtx): Promise<ToolResult> {
  const r = await (await tool(name)).run(input, ctx);
  expect(r.content[0]?.type).toBe("text");
  expect(JSON.parse(r.content[0]!.text)).toEqual(r.structuredContent);
  return r;
}
async function ok(name: string, input: Record<string, unknown>, ctx: ToolCtx): Promise<Record<string, unknown>> {
  const r = await runTool(name, input, ctx);
  expect(r.isError ?? false, JSON.stringify(r.structuredContent)).toBe(false);
  return r.structuredContent!;
}
async function bad(name: string, input: Record<string, unknown>, ctx: ToolCtx): Promise<{ status?: number; code: string }> {
  const r = await runTool(name, input, ctx);
  expect(r.isError).toBe(true);
  return r.structuredContent as { status?: number; code: string };
}
/** 口を直に叩いた答えの data（道具の答えと比べる） */
async function apiData(who: Person, path: string): Promise<unknown> {
  const r = await f().req("GET", path, { headers: who.auth });
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await r.json()) as { data: unknown }).data;
}
const draftRow = async (who: Person, id: string) =>
  (
    await f().admin.query<{ body: unknown }>("select body from app.ticket_drafts where member_id = $1 and draft_id = $2", [
      who.id,
      id,
    ])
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

beforeAll(async () => {
  k = await setupSearch();
  leafHooks(k.f, ["scope-overview"]);
  for (const op of ["getScopeOverview", "listMembers", "listMyTicketDrafts", "saveMyTicketDraft"]) k.f.limits[op] = 10_000;
}, 60_000);
afterAll(async () => {
  await k?.f.close();
});

describe("K-1527 MCP の道具（M2）：道具の並びと形", () => {
  it("K1527-API-001 道具は 5 つ（search・get_scope_overview・list_members・list_my_ticket_drafts・save_ticket_draft の順）。題名・読むだけ／戻せない・トグルのまとまり・カード・呼ぶ口・入力の形がチケットの表のとおり", async () => {
    const all = await tools();
    expect(all.map((t) => t.name)).toEqual([
      "search",
      "get_scope_overview",
      "list_members",
      "list_my_ticket_drafts",
      "save_ticket_draft",
    ]);
    const want: Record<string, Omit<Tool, "name" | "description" | "run" | "inputSchema"> & { props: string[]; required: string[] }> = {
      search: {
        title: "Kaname を探す",
        annotations: { readOnlyHint: true, destructiveHint: false },
        group: "見る",
        card: null,
        operationIds: ["search"],
        props: ["kinds", "limit", "q"],
        required: ["q"],
      },
      get_scope_overview: {
        title: "グループの全体を見る",
        annotations: { readOnlyHint: true, destructiveHint: false },
        group: "見る",
        card: "一覧",
        operationIds: ["getScopeOverview"],
        props: ["scope_id"],
        required: ["scope_id"],
      },
      list_members: {
        title: "会社の人を見る",
        annotations: { readOnlyHint: true, destructiveHint: false },
        group: "見る",
        card: null,
        operationIds: ["listMembers"],
        props: ["cursor", "limit", "scope_id"],
        required: [],
      },
      list_my_ticket_drafts: {
        title: "自分のチケットの下書きを見る",
        annotations: { readOnlyHint: true, destructiveHint: false },
        group: "作る",
        card: null,
        operationIds: ["listMyTicketDrafts"],
        props: [],
        required: [],
      },
      save_ticket_draft: {
        title: "チケットの下書きを残す",
        annotations: { readOnlyHint: false, destructiveHint: false },
        group: "作る",
        card: null,
        operationIds: ["saveMyTicketDraft"],
        props: ["assignee_member_id", "body_text", "draft_id", "due_on", "kind_id", "scope_id", "title"],
        required: [],
      },
    };
    for (const t of all) {
      const w = want[t.name]!;
      expect(t.title, t.name).toBe(w.title);
      expect(t.annotations, t.name).toEqual(w.annotations);
      expect(t.group, t.name).toBe(w.group);
      expect(t.card, t.name).toBe(w.card);
      expect([...t.operationIds], t.name).toEqual(w.operationIds);
      expect(t.inputSchema.type, t.name).toBe("object");
      expect(t.inputSchema.additionalProperties, t.name).toBe(false);
      expect(Object.keys(t.inputSchema.properties).sort(), t.name).toEqual(w.props);
      expect([...(t.inputSchema.required ?? [])].sort(), t.name).toEqual(w.required);
      expect(t.description.length, t.name).toBeGreaterThan(0);
    }
    expect(all.find((t) => t.name === "search")!.description).toContain("見られる物だけ");
    expect(all.find((t) => t.name === "save_ticket_draft")!.description).toContain("チケットは作りません");
  });
});

describe("K-1527 search（探す）", () => {
  it("K1527-API-002 題名の一部で当たる：結果の hits は口を直に叩いた data と同じ（並びも同じ）・呼んだ口は search 1 回で問い合わせは q だけ", async () => {
    const w = await world();
    await makeTicket(f(), w, { title: "セイコー様 請求書" });
    await makeTicket(f(), w, { title: "請求書を送る" });
    await makeTicket(f(), w, { title: "別の件" });
    const calls: Recorded[] = [];
    const s = await ok("search", { q: "請求書" }, ctxFor(w.me, calls));
    expect(Object.keys(s)).toEqual(["hits"]);
    expect(s["hits"]).toEqual(await apiData(w.me, `/search?q=${encodeURIComponent("請求書")}`));
    expect((s["hits"] as unknown[]).length).toBe(2);
    expect(calls).toEqual([{ op: "search", query: { q: "請求書" } }]);
  });

  it("K1527-API-003 種類と数：kinds は口の kinds にコンマでつないで渡す（[\"decision\"] ならチケットは当たらない）・limit 1 なら 1 件", async () => {
    const w = await world();
    await makeTicket(f(), w, { title: "見積の件 1" });
    await makeTicket(f(), w, { title: "見積の件 2" });
    const calls: Recorded[] = [];
    const onlyDecision = await ok("search", { q: "見積", kinds: ["decision"] }, ctxFor(w.me, calls));
    expect((onlyDecision["hits"] as { kind: string }[]).filter((h) => h.kind === "ticket")).toEqual([]);
    const two = await ok("search", { q: "見積", kinds: ["ticket", "knowledge"], limit: 1 }, ctxFor(w.me, calls));
    expect((two["hits"] as unknown[]).length).toBe(1);
    expect(calls).toEqual([
      { op: "search", query: { q: "見積", kinds: "decision" } },
      { op: "search", query: { q: "見積", kinds: "ticket,knowledge", limit: 1 } },
    ]);
  });

  it("K1527-API-004 入力の外は口が断り、道具は isError で 422 VALIDATION_ERROR を返す（q が 101 字・limit が 6・知らない種類）", async () => {
    const w = await world();
    for (const input of [{ q: "あ".repeat(101) }, { q: "見積", limit: 6 }, { q: "見積", kinds: ["ticket", "mail"] }]) {
      const e = await bad("search", input, ctxFor(w.me));
      expect(e.status, JSON.stringify(input)).toBe(422);
      expect(e.code, JSON.stringify(input)).toBe("VALIDATION_ERROR");
    }
  });

  it("K1527-API-005 表記ゆらぎ：全角の「ＡＰＩ」と半角の「api」で同じ 1 件が当たる（そろえは口がする）", async () => {
    const w = await world();
    const t = await makeTicket(f(), w, { title: "API の件" });
    for (const q of ["ＡＰＩ", "api"]) expect(ids((await ok("search", { q }, ctxFor(w.me)))["hits"]), q).toEqual([t.id]);
  });

  it("K1527-API-006 見えない物は当たらない：席の木の外のグループのチケットは、そのグループに席の無い人の hits に出ない（そのグループの人には出る）", async () => {
    const w = await world();
    const g = await outsideGroup(f(), w, "経理", "KR");
    const keiri = await f().person(w.tenantId, g, { name: "経理の人", ticketAbility: "edit" });
    const t = await makeTicket(f(), w, { title: "経理だけの請求", by: keiri, assignee: keiri, scope: g });
    expect(ids((await ok("search", { q: "経理だけの請求" }, ctxFor(w.me)))["hits"])).toEqual([]);
    expect(ids((await ok("search", { q: "経理だけの請求" }, ctxFor(keiri)))["hits"])).toEqual([t.id]);
  });
});

describe("K-1527 get_scope_overview（グループの全体）", () => {
  it("K1527-API-007 見えるグループ：結果は { scope_id, ...口の data }（by_stage・milestones・recent・total）・total は見えるチケットの数 2・by_stage の数の和も 2", async () => {
    const w = await world();
    await makeTicket(f(), w, { title: "全体の 1" });
    await makeTicket(f(), w, { title: "全体の 2" });
    const calls: Recorded[] = [];
    const s = await ok("get_scope_overview", { scope_id: w.root }, ctxFor(w.me, calls));
    expect(s).toEqual({ scope_id: w.root, ...((await apiData(w.me, `/scopes/${w.root}/overview`)) as object) });
    expect(s["total"]).toBe(2);
    expect((s["by_stage"] as { count: number }[]).reduce((a, x) => a + x.count, 0)).toBe(2);
    expect(calls).toEqual([{ op: "getScopeOverview", params: { id: w.root } }]);
  });

  it("K1527-API-008 見えないグループ：別の会社のグループは isError で 404 NOT_FOUND・uuid でない scope_id は 422 VALIDATION_ERROR", async () => {
    const w = await world();
    const other = await world("OT");
    const e = await bad("get_scope_overview", { scope_id: other.root }, ctxFor(w.me));
    expect(e).toMatchObject({ status: 404, code: "NOT_FOUND" });
    const v = await bad("get_scope_overview", { scope_id: "not-a-uuid" }, ctxFor(w.me));
    expect(v).toMatchObject({ status: 422, code: "VALIDATION_ERROR" });
  });
});

describe("K-1527 list_members（会社の人）", () => {
  it("K1527-API-009 会社の人を読む：members は口の data と同じ・自分の会社の 2 人だけ（別の会社の人は出ない）・全部入れば next_cursor は null", async () => {
    const w = await world();
    const other = await world("OT");
    const s = await ok("list_members", {}, ctxFor(w.me));
    expect(s["members"]).toEqual(await apiData(w.me, "/members"));
    expect(ids(s["members"]).sort()).toEqual([w.me.id, w.mate.id].sort());
    expect(ids(s["members"])).not.toContain(other.me.id);
    expect(s["next_cursor"]).toBeNull();
  });

  it("K1527-API-010 続きとグループ：limit 1 なら 1 人と next_cursor（文字）・その cursor で次の 1 人（前と違う人）／scope_id で絞るとそのグループの人だけ", async () => {
    const w = await world();
    const calls: Recorded[] = [];
    const p1 = await ok("list_members", { limit: 1 }, ctxFor(w.me, calls));
    expect(ids(p1["members"])).toHaveLength(1);
    expect(typeof p1["next_cursor"]).toBe("string");
    const p2 = await ok("list_members", { limit: 1, cursor: p1["next_cursor"] }, ctxFor(w.me, calls));
    expect(ids(p2["members"])).toHaveLength(1);
    expect(ids(p2["members"])[0]).not.toBe(ids(p1["members"])[0]);
    expect(calls[1]).toEqual({ op: "listMembers", query: { limit: 1, cursor: p1["next_cursor"] } });
    const g = (
      await f().admin.query<{ id: string }>(
        "insert into scopes (tenant_id, parent_id, name, ticket_prefix) values ($1, $2, '開発', 'DV') returning id",
        [w.tenantId, w.root],
      )
    ).rows[0]!.id;
    const dev = await f().person(w.tenantId, g, { name: "開発の人", ticketAbility: "edit" });
    expect(ids((await ok("list_members", { scope_id: g }, ctxFor(w.me)))["members"])).toEqual([dev.id]);
  });

  it("K1527-API-011 入力の外：limit 0 と uuid でない scope_id は isError で 422 VALIDATION_ERROR", async () => {
    const w = await world();
    for (const input of [{ limit: 0 }, { scope_id: "x" }])
      expect(await bad("list_members", input, ctxFor(w.me)), JSON.stringify(input)).toMatchObject({
        status: 422,
        code: "VALIDATION_ERROR",
      });
  });
});

describe("K-1527 list_my_ticket_drafts・save_ticket_draft（下書き）", () => {
  it("K1527-API-012 新しく残す：draft_id を渡さなければ道具が uuid を作る・結果は { draft_id, saved_at, open_path }・DB の body は渡した欄だけ（本文は行ごとの段落・空の行は中身の無い段落）・一覧に題名つきで出る", async () => {
    const w = await world();
    const calls: Recorded[] = [];
    const s = await ok(
      "save_ticket_draft",
      { title: "請求書を送る", body_text: "1 行目\r\n\n3 行目", scope_id: w.root, due_on: "2026-12-10" },
      ctxFor(w.me, calls),
    );
    expect(Object.keys(s).sort()).toEqual(["draft_id", "open_path", "saved_at"]);
    const id = s["draft_id"] as string;
    expect(id).toMatch(UUID);
    expect(Number.isNaN(Date.parse(s["saved_at"] as string))).toBe(false);
    expect(s["open_path"]).toBe(`/tickets?new=1&draft=${id}`);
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
    expect(calls).toEqual([{ op: "saveMyTicketDraft", body: { draft_id: id, body } }]);
    expect((await draftRow(w.me, id))?.body).toEqual(body);
    const list = await ok("list_my_ticket_drafts", {}, ctxFor(w.me));
    expect(list["drafts"]).toEqual([
      { draft_id: id, title: "請求書を送る", saved_at: s["saved_at"], open_path: `/tickets?new=1&draft=${id}`, body },
    ]);
  });

  it("K1527-API-013 同じ draft_id で 2 回：上書き（数は 1 のまま・body は 2 回目・saved_at は 1 回目より前でない）", async () => {
    const w = await world();
    const a = await ok("save_ticket_draft", { title: "1 回目" }, ctxFor(w.me));
    const id = a["draft_id"] as string;
    const b = await ok("save_ticket_draft", { draft_id: id, title: "2 回目" }, ctxFor(w.me));
    expect(b["draft_id"]).toBe(id);
    expect(await draftCount(w.me)).toBe(1);
    expect((await draftRow(w.me, id))?.body).toEqual({ title: "2 回目" });
    expect(Date.parse(b["saved_at"] as string)).toBeGreaterThanOrEqual(Date.parse(a["saved_at"] as string));
  });

  it("K1527-API-014 題名も本文も無い：isError で code VALIDATION_ERROR（status は無い）・口を呼ばない・下書きは増えない", async () => {
    const w = await world();
    const calls: Recorded[] = [];
    for (const input of [{}, { title: "  " }, { body_text: "\n \n" }, { scope_id: w.root }]) {
      const e = await bad("save_ticket_draft", input, ctxFor(w.me, calls));
      expect(e.code, JSON.stringify(input)).toBe("VALIDATION_ERROR");
      expect(e.status, JSON.stringify(input)).toBeUndefined();
    }
    expect(calls).toEqual([]);
    expect(await draftCount(w.me)).toBe(0);
  });

  it("K1527-API-015 本人の物だけ：同じ会社の別の人・別の会社の人の一覧に出ない", async () => {
    const w = await world();
    const other = await world("OT");
    const id = (await ok("save_ticket_draft", { title: "わたしの" }, ctxFor(w.me)))["draft_id"] as string;
    expect(draftIds((await ok("list_my_ticket_drafts", {}, ctxFor(w.mate)))["drafts"])).not.toContain(id);
    expect(draftIds((await ok("list_my_ticket_drafts", {}, ctxFor(other.me)))["drafts"])).not.toContain(id);
    expect(draftIds((await ok("list_my_ticket_drafts", {}, ctxFor(w.me)))["drafts"])).toEqual([id]);
  });

  it("K1527-API-016 チケットになった下書き：作る口（draft_id つき）で作ると一覧から消え、同じ id に残すと isError で code DRAFT_USED・下書きは戻らない", async () => {
    const w = await world();
    const id = (await ok("save_ticket_draft", { title: "作る前" }, ctxFor(w.me)))["draft_id"] as string;
    const r = await f().req("POST", "/tickets", {
      body: { scope_id: w.root, kind_id: w.task.id, title: "作った", assignee_member_id: w.me.id, draft_id: id },
      headers: w.me.auth,
    });
    expect(r.status, await r.clone().text()).toBe(201);
    expect(draftIds((await ok("list_my_ticket_drafts", {}, ctxFor(w.me)))["drafts"])).not.toContain(id);
    const e = await bad("save_ticket_draft", { draft_id: id, title: "作った後に残す" }, ctxFor(w.me));
    expect(e.code).toBe("DRAFT_USED");
    expect(await draftRow(w.me, id)).toBeUndefined();
  });

  it("K1527-API-017 20 件まで：21 回残すと一覧は 20 件・一番古い 1 件が消える・並びは新しい順", async () => {
    const w = await world();
    const made: string[] = [];
    for (let i = 1; i <= 21; i++)
      made.push((await ok("save_ticket_draft", { title: `下書き ${i}` }, ctxFor(w.me)))["draft_id"] as string);
    const list = draftIds((await ok("list_my_ticket_drafts", {}, ctxFor(w.me)))["drafts"]);
    expect(list).toHaveLength(20);
    expect(list).not.toContain(made[0]);
    expect(list).toEqual([...made.slice(1)].reverse());
  }, 60_000);

  it("K1527-API-018 形の外と大きすぎ：uuid でない draft_id は isError で 422 VALIDATION_ERROR・1MB を超える本文は 413 PAYLOAD_TOO_LARGE・どちらも下書きは増えない", async () => {
    const w = await world();
    expect(await bad("save_ticket_draft", { draft_id: "abc", title: "x" }, ctxFor(w.me))).toMatchObject({
      status: 422,
      code: "VALIDATION_ERROR",
    });
    expect(await bad("save_ticket_draft", { title: "大きい", body_text: "あ".repeat(400_000) }, ctxFor(w.me))).toMatchObject({
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
    });
    expect(await draftCount(w.me)).toBe(0);
  });
});

describe("K-1527 5 つに共通（利用者の状態・上限・失敗）", () => {
  it("K1527-API-019 同意し直しが要るログイン：5 つとも isError で 403 E-AUTH-010・下書きは増えない", async () => {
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
      expect(await bad(name, input, pend), name).toMatchObject({ status: 403, code: "E-AUTH-010" });
    expect(await draftCount(w.me)).toBe(0);
  });

  it("K1527-API-020 上限：search は 1 分 1 回にした 2 回目、save_ticket_draft も 2 回目が isError で 429 RATE_LIMITED（2 回目の下書きは増えない）", async () => {
    const w = await world();
    f().limits["search"] = 1;
    f().limits["saveMyTicketDraft"] = 1;
    try {
      await ok("search", { q: "上限" }, ctxFor(w.me));
      expect(await bad("search", { q: "上限" }, ctxFor(w.me))).toMatchObject({ status: 429, code: "RATE_LIMITED" });
      await ok("save_ticket_draft", { title: "1 回目" }, ctxFor(w.me));
      expect(await bad("save_ticket_draft", { title: "2 回目" }, ctxFor(w.me))).toMatchObject({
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
    const broken: ToolCtx = { call: () => Promise.reject(boom) };
    const inputs: Record<string, Record<string, unknown>> = {
      search: { q: "請求" },
      get_scope_overview: { scope_id: w.root },
      list_members: {},
      list_my_ticket_drafts: {},
      save_ticket_draft: { title: "落ちる" },
    };
    for (const [name, input] of Object.entries(inputs))
      await expect((await tool(name)).run(input, broken), name).rejects.toBe(boom);
  });

  it("K1527-API-022 見るだけの人（チケットの権限 view）：5 つとも isError でなく通る（読む口は read・下書きは self）", async () => {
    const w = await world();
    const viewer = await f().person(w.tenantId, w.root, { name: "見るだけの人", ticketAbility: "view" });
    await ok("search", { q: "請求" }, ctxFor(viewer));
    await ok("get_scope_overview", { scope_id: w.root }, ctxFor(viewer));
    await ok("list_members", {}, ctxFor(viewer));
    const id = (await ok("save_ticket_draft", { title: "見るだけの人の下書き" }, ctxFor(viewer)))["draft_id"] as string;
    expect(draftIds((await ok("list_my_ticket_drafts", {}, ctxFor(viewer)))["drafts"])).toEqual([id]);
  });
});
