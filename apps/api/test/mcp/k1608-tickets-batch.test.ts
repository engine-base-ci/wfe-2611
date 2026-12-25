// K-1608「まとめて作る・直す道具（create_tickets・update_tickets）」の試験 1（DB を使わない・偽の api）。
//   行 ID（K1608-API-…）は 11_tickets/K-1608.md の表と 1 対 1。本物の DB の行（005 の冪等・008・013・014）は ./k1608-tickets-batch-db.test.ts。
//   決め（決める人 2026-12-24）：何本かを作る・直す時はカード 1 枚。中は今ある口を 1 本ずつ呼ぶ・1 回 20 件まで・
//     一部だけ失敗しても続けて行ごとの結果を返す・押せない行が在れば全部押せない（下絵の A 案）・使っていない bulkUpdateTickets は update_ticket から外す。
//   道具のファイルは試験の中で動的 import で読む（準備で読んで準備ごと落とさない・answer=8f745003d023）。
//   テストはチケットと一緒に先に書き、実装中は変えない。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import type { ApiCall, ApiReply, CallApi, McpTool, ToolContext, ToolResult } from "../../src/mcp/types.js";

type Json = Record<string, unknown>;

const loadAll = async (): Promise<readonly McpTool[]> =>
  (
    (await import("../../src/mcp/tools/all.generated.js")) as { MCP_TOOL_MODULES: readonly (readonly McpTool[])[] }
  ).MCP_TOOL_MODULES.flat();
const byName = (ts: readonly McpTool[], n: string): McpTool => {
  const t = ts.find((x) => x.name === n);
  if (!t) throw new Error(`道具 ${n} が無い`);
  return t;
};
const toolOf = async (n: string): Promise<McpTool> => byName(await loadAll(), n);

const id = (n: number): string => `0f8d8e5e-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [S1, S2, K1, M1, M2] = [id(1), id(2), id(3), id(4), id(5)] as const;
const [T1, T2, T3, T4, T5] = [id(11), id(12), id(13), id(14), id(15)] as const;
const [ST1, ST2] = [id(21), id(22)] as const;
const [R1, G1, G2, G3] = [id(31), id(51), id(52), id(53)] as const;
const TOKEN = "6f1d2c3b-4a59-4e68-8f70-a1b2c3d4e5f6";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CTX = {
  tenantId: id(900),
  memberId: id(901),
  clientName: "Claude",
  openLink: (p: string) => `https://app.kaname.test${p}`,
  send: async () => ({ status: 500, body: {} }),
} as unknown as ToolContext;

const READ_ONLY = "閲覧のみの役割では作れません。作れるようにするには、ワークスペースの管理者に役割を頼んでください";
const SCOPE_CLOSED = "このグループには作れません。作れるグループを選んでください";
const NO_CHANGE = "変わる所がありません";
const NO_EDIT = "このチケットを直す権限がありません";
const NOT_FOUND = "見つかりません（消されたか、見る権限がありません）";

interface Seen {
  op: string;
  call: ApiCall;
}
type Route = (call: ApiCall) => ApiReply;
/** 偽の api：呼ばれた口と中身を順に控え、口ごとの答えを返す（表に無い口は 500） */
function fake(routes: Record<string, Route>): { api: CallApi; calls: Seen[]; ops: () => string[] } {
  const calls: Seen[] = [];
  const api: CallApi = async (op, call = {}) => {
    calls.push({ op, call });
    return routes[op]?.(call) ?? { status: 500, body: { code: "NO_ROUTE" } };
  };
  return { api, calls, ops: () => calls.map((c) => c.op) };
}
const ok = (data: unknown, meta: Json = {}): ApiReply => ({ status: 200, body: { data, meta } });

const scopes =
  (writable: readonly string[]): Route =>
  () =>
    ok(
      [
        { id: S1, name: "営業" },
        { id: S2, name: "開発" },
      ],
      { writable },
    );
const members: Route = () =>
  ok([
    { id: M1, display_name: "佐藤" },
    { id: M2, display_name: "鈴木" },
  ]);
let made = 0;
const created: Route = (call) => {
  made += 1;
  const body = call.body as Json;
  return { status: 201, body: { data: { id: id(100 + made), number: `EG-${30 + made}`, title: body["title"] } } };
};
const createRoutes = (writable: readonly string[] = [S1, S2]): Record<string, Route> => ({
  listScopes: scopes(writable),
  listMembers: members,
  createTicket: created,
});
const item = (title: string, over: Json = {}): Json => ({
  scope_id: S1,
  kind_id: K1,
  title,
  assignee_member_id: M1,
  due_on: "2027-01-09",
  ...over,
});

/** 読むチケットの表（getTicket の答え） */
const TICKETS: Record<string, Json> = {
  [T1]: { ticket: { id: T1, number: "EG-12", title: "見積書を先方に送る", due_on: "2027-01-09", priority: "mid" } },
  [T2]: { ticket: { id: T2, number: "EG-13", title: "契約書の下書きを作る", priority: "mid" }, stage: { key: "todo" } },
  [T3]: { ticket: { id: T3, number: "EG-15", title: "開発の環境を用意する" } },
  [T4]: { ticket: { id: T4, number: "EG-21", title: "サーバの契約を更新する" }, can: { actual: false } },
};
const getTicket: Route = (call) => {
  const t = TICKETS[call.params?.["id"] ?? ""];
  if (!t) return { status: 404, body: { code: "E-PAGE-001" } };
  return ok({ stage: { id: ST1, key: "todo" }, can: { actual: true }, fields: [], ...t });
};
const updateRoutes = (): Record<string, Route> => ({
  getTicket,
  listTicketStages: () =>
    ok([
      { id: ST1, key: "todo", name: "未着手" },
      { id: ST2, key: "doing", name: "進行中" },
    ]),
  listTicketPriorities: () =>
    ok([
      { key: "mid", name: "中" },
      { key: "high", name: "高" },
    ]),
  updateTicket: (call) => {
    const t = TICKETS[call.params?.["id"] ?? ""];
    return t ? ok({ ticket: t["ticket"] }) : { status: 404, body: { code: "E-PAGE-001" } };
  },
});

const sc = (r: ToolResult): Json => (r.structuredContent ?? {}) as Json;
const draftOf = (r: ToolResult): Json => (sc(r)["draft"] ?? {}) as Json;
const dataOf = (r: ToolResult): { updated: Json[]; skipped: Json[] } =>
  sc(r)["data"] as { updated: Json[]; skipped: Json[] };
const textOf = (r: ToolResult): string => r.content[0]?.text ?? "";
const INVALID = { status: 422, code: "VALIDATION_ERROR" };

describe("K-1608 道具の形", () => {
  it("K1608-API-001 create_tickets・update_tickets：確かめのカード・まとまり・呼ぶ口・入力は items（必須）と direct・draft_token。説明に「1 回だけ呼ぶ」。1 本の道具の説明も何件かの道具へ向け、update_ticket は bulkUpdateTickets を持たない", async () => {
    const all = await loadAll();
    const { buildRegistry } = await import("../../src/mcp/gate.js");
    const { CREATE_LABEL_FIELDS, UPDATE_LABEL_FIELDS, labelOps } = await import("../../src/mcp/ticket-labels.js");
    expect(() => buildRegistry([all])).not.toThrow();
    const create = byName(all, "create_tickets");
    const update = byName(all, "update_tickets");
    expect([...create.operationIds]).toEqual(["createTicket", "listScopes", "listMembers"]);
    expect([...update.operationIds]).toEqual([
      "updateTicket",
      "getTicket",
      "listScopes",
      "listTicketKinds",
      "listTicketStages",
      "listTicketPriorities",
      "listTicketMilestones",
    ]);
    expect([create.group, update.group]).toEqual(["create", "update"]);
    for (const t of [create, update]) {
      expect(t.card, t.name).toBe("confirm");
      expect([t.readOnly, t.destructive], t.name).toEqual([false, false]);
      expect(Object.keys(t.inputSchema.properties), t.name).toEqual(["items", "direct", "draft_token"]);
      expect(t.inputSchema.required, t.name).toEqual(["items"]);
      expect(t.inputSchema.additionalProperties, t.name).toBe(false);
      const items = t.inputSchema.properties["items"]!;
      expect([items.type, items.items?.type], t.name).toEqual(["array", "object"]);
      // 識別子の印の字（uuid）を書くと、K-1516 の normalizeIds が並びの中身を識別子の字として確かめて断る
      expect(`${items.description ?? ""}${items.items?.description ?? ""}`, t.name).not.toMatch(/uuid/i);
      expect(t.description, t.name).toContain("1 回だけ呼ぶ");
      expect(t.description, t.name).toContain("20 件まで");
    }
    // 名前の表（draft.labels）を読む口は、道具が申し出た口の中に在る（外の口を呼ぶと K-1516 が止める）
    const single = { create: byName(all, "create_ticket"), update: byName(all, "update_ticket") };
    for (const t of [create, single.create])
      for (const op of labelOps(CREATE_LABEL_FIELDS)) expect(t.operationIds, t.name).toContain(op);
    for (const t of [update, single.update])
      for (const op of labelOps(UPDATE_LABEL_FIELDS)) expect(t.operationIds, t.name).toContain(op);
    expect(single.create.description).toContain("create_tickets を 1 回だけ呼ぶ");
    expect(single.update.description).toContain("update_tickets を 1 回だけ呼ぶ");
    expect(single.update.operationIds).not.toContain("bulkUpdateTickets");
    expect(single.update.operationIds[0]).toBe("updateTicket");
  });

  it("K1608-API-010 tools/list に 2 つが出て、カードの住所は確かめ。全部許可のつなぎ（K-1601）は direct の無い create_tickets を下書きにせず書く", async () => {
    const { createMcpServer } = await import("../../src/mcp/server.js");
    const { buildRegistry } = await import("../../src/mcp/gate.js");
    const { CARD_URIS } = await import("../../src/mcp/cards/uris.js");
    const f = fake(createRoutes());
    const audits: string[] = [];
    const server = createMcpServer({
      tools: buildRegistry([await loadAll()]),
      implemented: () => true,
      planAllows: async () => true,
      audit: async (_p, e) => {
        audits.push(e.tool);
      },
      loadCard: async () => null,
      webBaseUrl: "https://app.kaname.test",
      version: "test",
      callApi: () => f.api,
      toolContext: () => CTX,
    });
    const listed = (
      (await server.handle({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { confirmMode: "ask" } as never)) as {
        result: { tools: Json[] };
      }
    ).result.tools;
    for (const n of ["create_tickets", "update_tickets"]) {
      const t = listed.find((x) => x["name"] === n);
      expect(t, n).toBeDefined();
      expect((t!["_meta"] as { ui: { resourceUri: string } }).ui.resourceUri, n).toBe(CARD_URIS.confirm);
    }
    const call = async (mode: "ask" | "all") =>
      (
        (await server.handle(
          {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: { name: "create_tickets", arguments: { items: [item("全部許可の 1"), item("全部許可の 2")] } },
          },
          { confirmMode: mode } as never,
        )) as { result: ToolResult }
      ).result;
    // 毎回確かめる（ask）：下書き・書く口を呼ばない・記録なし
    const asked = await call("ask");
    expect(asked.isError).toBe(false);
    expect(draftOf(asked)["tool"]).toBe("create_tickets");
    expect(f.ops()).not.toContain("createTicket");
    expect(audits).toEqual([]);
    // 全部許可（all）：下書きを出さずに行の数だけ書く・記録は 1 つ
    f.calls.length = 0;
    const done = await call("all");
    expect(done.isError).toBe(false);
    expect(sc(done)["draft"]).toBeUndefined();
    expect(f.ops()).toEqual(["createTicket", "createTicket"]);
    expect(dataOf(done).updated.map((u) => u["title"])).toEqual(["全部許可の 1", "全部許可の 2"]);
    expect(audits).toEqual(["create_tickets"]);
  });
});

describe("K-1608 入力の確かめ（口を呼ぶ前）", () => {
  it("K1608-API-002 items が並びでない・空・21 個・物でない・要る欄が無い・知らない欄・識別子の形でない・行の番号の重なり・同じチケット 2 回・合言葉の誤り → 口を呼ばずに 422（何行目のどの欄か）", async () => {
    const create = await toolOf("create_tickets");
    const update = await toolOf("update_tickets");
    const many = Array.from({ length: 21 }, (_, i) => item(`多すぎる ${i + 1}`));
    const noDue = Object.fromEntries(Object.entries(item("期限なし")).filter(([k]) => k !== "due_on"));
    const cases: { t: McpTool; input: Json; says: string[] }[] = [
      { t: create, input: { items: "x" }, says: ["items"] },
      { t: create, input: { items: [] }, says: ["items", "1 件以上"] },
      { t: create, input: { items: many }, says: ["20 件までに分けてください"] },
      { t: create, input: { items: [item("一つ目"), "x"] }, says: ["2 行目"] },
      { t: create, input: { items: [item("一つ目"), noDue] }, says: ["2 行目", "due_on"] },
      { t: create, input: { items: [item("知らない欄", { color: "red" })] }, says: ["1 行目", "color"] },
      {
        t: create,
        input: { items: [item("形の違う id", { scope_id: "EG-1" })] },
        says: ["1 行目", "scope_id", "uuid"],
      },
      { t: create, input: { items: [item("同じ行", { row: 2 }), item("同じ行", { row: 2 })] }, says: ["row"] },
      { t: create, input: { items: [item("大きい行", { row: 21 })] }, says: ["1 行目", "row"] },
      { t: create, input: { items: [item("合言葉だけ")], draft_token: TOKEN }, says: ["draft_token"] },
      {
        t: create,
        input: { items: [item("形の違う合言葉")], direct: true, draft_token: "abc" },
        says: ["draft_token"],
      },
      { t: update, input: { items: [{ title: "相手なし" }] }, says: ["1 行目", "ticket_id"] },
      {
        t: update,
        input: {
          items: [
            { ticket_id: T1, title: "一回目" },
            { ticket_id: T1.toUpperCase(), title: "二回目" },
          ],
        },
        says: ["2 行目", "ticket_id", "同じチケット"],
      },
    ];
    for (const c of cases) {
      const f = fake({ ...createRoutes(), ...updateRoutes() });
      const r = await c.t.run(c.input, f.api, CTX);
      const label = JSON.stringify(c.says);
      expect(r.isError, label).toBe(true);
      expect(sc(r), label).toEqual(INVALID);
      for (const word of c.says) expect(textOf(r), label).toContain(word);
      expect(f.calls, label).toEqual([]);
    }
    // 20 個ちょうどは通る（下書き）
    const f = fake(createRoutes());
    const r = await create.run({ items: many.slice(0, 20) }, f.api, CTX);
    expect(r.isError).toBe(false);
    expect((draftOf(r)["rows"] as Json[]).length).toBe(20);
  });
});

describe("K-1608 create_tickets（下書き → 押して作る）", () => {
  it("K1608-API-003 下書き：読む口（listScopes・listMembers）を 1 回ずつ呼ぶだけで書かない。行の番号・行ごとに押せるか・本文は { doc: 木 }（K-1600）・名前の表・合言葉。書けないグループの行が在れば全部押せない", async () => {
    const t = await toolOf("create_tickets");
    const f = fake(createRoutes([S1]));
    const items = [
      item("見積書を先方に送る", { body: { text: "一行" }, scope_id: S1.toUpperCase() }),
      item("契約書の下書きを作る", { assignee_member_id: M2 }),
      item("開発の環境を用意する", { scope_id: S2 }),
    ];
    const r = await t.run({ items }, f.api, CTX);
    expect(r.isError).toBe(false);
    expect(f.ops()).toEqual(["listScopes", "listMembers"]);
    const d = draftOf(r);
    expect(d["tool"]).toBe("create_tickets");
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "一行" }] }] };
    expect(d["input"]).toEqual({
      items: [
        { row: 1, ...items[0], scope_id: S1, body: { doc } },
        { row: 2, ...items[1] },
        { row: 3, ...items[2] },
      ],
    });
    expect(d["rows"]).toEqual([
      { row: 1, title: "見積書を先方に送る", can_apply: true },
      { row: 2, title: "契約書の下書きを作る", can_apply: true },
      { row: 3, title: "開発の環境を用意する", can_apply: false, reason: SCOPE_CLOSED },
    ]);
    expect(d["labels"]).toEqual({ [M1]: "佐藤", [M2]: "鈴木", [S1]: "営業", [S2]: "開発" });
    expect(d["can_apply"]).toBe(false);
    expect(d["reason"]).toBe("作れない行が 1 件あります。その行を外すよう会話で Claude に伝えてください");
    expect(String(d["draft_token"])).toMatch(UUID);
    // 全部の行が書けるグループなら押せる（訳は無い）
    const open = fake(createRoutes());
    const all = draftOf(await t.run({ items }, open.api, CTX));
    expect([all["can_apply"], all["reason"]]).toEqual([true, undefined]);
    // 閲覧のみ（書けるグループが 1 つも無い）：全部の行が同じ訳なので、訳はその字のまま
    const viewer = fake(createRoutes([]));
    const none = draftOf(await t.run({ items }, viewer.api, CTX));
    expect([none["can_apply"], none["reason"]]).toEqual([false, READ_ONLY]);
    // 書けるグループを読めない時は、口の断りをそのまま返す（下書きを作らない）
    const down = fake({ listScopes: () => ({ status: 401, body: { code: "UNAUTHORIZED" } }) });
    const refused = await t.run({ items }, down.api, CTX);
    expect(refused.isError).toBe(true);
    expect(sc(refused)["status"]).toBe(401);
    expect(down.ops()).toEqual(["listScopes"]);
  });

  it("K1608-API-005 押す：createTicket を行の順に行の数だけ呼ぶ・冪等の鍵は「合言葉:行の番号」・体に row・direct・draft_token を入れない。できなかった行だけの送り直しも同じ番号の鍵・合言葉の無い direct は鍵なし", async () => {
    const t = await toolOf("create_tickets");
    const f = fake(createRoutes());
    const draft = draftOf(await t.run({ items: [item("一つ目"), item("二つ目"), item("三つ目")] }, f.api, CTX));
    f.calls.length = 0;
    const pressed = { ...(draft["input"] as Json), direct: true, draft_token: TOKEN };
    const r = await t.run(pressed, f.api, CTX);
    expect(r.isError).toBe(false);
    expect(sc(r)["draft"]).toBeUndefined();
    expect(f.ops()).toEqual(["createTicket", "createTicket", "createTicket"]);
    expect(f.calls.map((c) => c.call.headers)).toEqual(
      [1, 2, 3].map((row) => ({ "idempotency-key": `${TOKEN}:${row}` })),
    );
    expect(f.calls.map((c) => c.call.body)).toEqual([item("一つ目"), item("二つ目"), item("三つ目")]);
    const data = dataOf(r);
    expect(data.skipped).toEqual([]);
    expect(data.updated.map((u) => [u["row"], u["title"]])).toEqual([
      [1, "一つ目"],
      [2, "二つ目"],
      [3, "三つ目"],
    ]);
    for (const u of data.updated) {
      expect(String(u["id"])).toMatch(UUID);
      expect(String(u["number"])).toMatch(/^EG-\d+$/);
    }
    // できなかった行（3 行目）だけを送り直す：鍵は元の行の番号
    f.calls.length = 0;
    await t.run({ items: [{ row: 3, ...item("三つ目") }], direct: true, draft_token: TOKEN }, f.api, CTX);
    expect(f.calls.map((c) => c.call.headers)).toEqual([{ "idempotency-key": `${TOKEN}:3` }]);
    // 「そのまま作って」（合言葉の無い direct）は 1 本の道具と同じく鍵なし
    f.calls.length = 0;
    await t.run({ items: [item("そのまま")], direct: true }, f.api, CTX);
    expect(f.calls.map((c) => c.call.headers)).toEqual([undefined]);
  });

  it("K1608-API-006 一部だけ失敗：失敗しても続けて全部送り、updated と skipped（行・題名・状態・code・訳）に分かれて isError 偽。1 本もできなければ isError 真で、行ごとの訳を data.skipped に入れる", async () => {
    const t = await toolOf("create_tickets");
    const refuse: Route = (call) =>
      String((call.body as Json)["title"]).startsWith("だめ")
        ? { status: 422, body: { code: "VALIDATION_ERROR", message: "期限は今日より後の日にしてください" } }
        : created(call);
    const f = fake({ ...createRoutes(), createTicket: refuse });
    const some = await t.run({ items: [item("一つ目"), item("だめな行"), item("三つ目")], direct: true }, f.api, CTX);
    expect(f.ops()).toEqual(["createTicket", "createTicket", "createTicket"]);
    expect(some.isError).toBe(false);
    expect(dataOf(some).updated.map((u) => u["row"])).toEqual([1, 3]);
    expect(dataOf(some).skipped).toEqual([
      {
        row: 2,
        title: "だめな行",
        status: 422,
        code: "VALIDATION_ERROR",
        reason: "期限は今日より後の日にしてください",
      },
    ]);
    const none = await t.run({ items: [item("だめ 1"), item("だめ 2")], direct: true }, f.api, CTX);
    expect(none.isError).toBe(true);
    expect(sc(none)).toMatchObject({ status: 422, code: "VALIDATION_ERROR" });
    expect(dataOf(none).updated).toEqual([]);
    expect(dataOf(none).skipped.map((s) => [s["row"], s["title"]])).toEqual([
      [1, "だめ 1"],
      [2, "だめ 2"],
    ]);
    expect(textOf(none)).toContain("1 件もできませんでした");
    expect(textOf(none)).toContain("2 行目");
  });
});

describe("K-1608 update_tickets（下書き → 押して直す）", () => {
  it("K1608-API-004 下書き：行ごとに getTicket を 1 回・変わる所（前 → 後）・読んだ印 expected_*（K-1606）・番号と題名・名前の表。変わる所の無い行・権限の無い行・読めない行は押せない行になり、全部押せない", async () => {
    const t = await toolOf("update_tickets");
    const f = fake(updateRoutes());
    const items = [
      { ticket_id: T1, due_on: "2027-01-16", due_reason: "先方の都合" },
      { ticket_id: T2, priority: "high", stage_key: "doing" },
      { ticket_id: T3, title: "開発の環境を用意する" },
      { ticket_id: T4, title: "直せない" },
      { ticket_id: T5, title: "見えない" },
    ];
    const r = await t.run({ items }, f.api, CTX);
    expect(r.isError).toBe(false);
    expect(f.ops()).toEqual([
      "getTicket",
      "getTicket",
      "getTicket",
      "getTicket",
      "getTicket",
      "listTicketStages",
      "listTicketPriorities",
    ]);
    const d = draftOf(r);
    expect(d["tool"]).toBe("update_tickets");
    expect(d["input"]).toEqual({
      items: [
        { row: 1, ...items[0], expected_due_on: "2027-01-09" },
        { row: 2, ...items[1] },
        { row: 3, ...items[2] },
        { row: 4, ...items[3] },
        { row: 5, ...items[4] },
      ],
    });
    expect(d["rows"]).toEqual([
      {
        row: 1,
        ticket_id: T1,
        number: "EG-12",
        title: "見積書を先方に送る",
        changes: [{ field: "due_on", before: "2027-01-09", after: "2027-01-16" }],
        can_apply: true,
      },
      {
        row: 2,
        ticket_id: T2,
        number: "EG-13",
        title: "契約書の下書きを作る",
        changes: [
          { field: "priority", before: "mid", after: "high" },
          { field: "stage_key", before: "todo", after: "doing" },
        ],
        can_apply: true,
      },
      {
        row: 3,
        ticket_id: T3,
        number: "EG-15",
        title: "開発の環境を用意する",
        changes: [],
        can_apply: false,
        reason: NO_CHANGE,
      },
      {
        row: 4,
        ticket_id: T4,
        number: "EG-21",
        title: "サーバの契約を更新する",
        changes: [{ field: "title", before: "サーバの契約を更新する", after: "直せない" }],
        can_apply: false,
        reason: NO_EDIT,
      },
      { row: 5, ticket_id: T5, number: null, title: null, changes: [], can_apply: false, reason: NOT_FOUND },
    ]);
    expect(d["labels"]).toEqual({ todo: "未着手", doing: "進行中", mid: "中", high: "高" });
    expect(d["can_apply"]).toBe(false);
    expect(d["reason"]).toBe("直せない行が 3 件あります。その行を外すよう会話で Claude に伝えてください");
    expect(String(d["draft_token"])).toMatch(UUID);
    // 押せる行だけなら押せる。期限だけの直しは名前の一覧を 1 つも読まない
    const g = fake(updateRoutes());
    const fine = draftOf(await t.run({ items: items.slice(0, 1) }, g.api, CTX));
    expect([fine["can_apply"], fine["reason"], fine["labels"]]).toEqual([true, undefined, {}]);
    expect(g.ops()).toEqual(["getTicket"]);
    // 全部の行が読めない（ログインが切れた）時は、口の断りをそのまま返す
    const down = fake({ getTicket: () => ({ status: 401, body: { code: "UNAUTHORIZED" } }) });
    const refused = await t.run({ items: items.slice(0, 2) }, down.api, CTX);
    expect(refused.isError).toBe(true);
    expect(sc(refused)["status"]).toBe(401);
    expect(sc(refused)["draft"]).toBeUndefined();
  });

  it("K1608-API-007 direct で期限・開始日を直す行に読んだ印（expected_*）が無ければ、1 本も書かずに 422（何行目のどの印か）。印が在れば（null も印）行の数だけ updateTicket を呼び、体に ticket_id・row を入れない", async () => {
    const t = await toolOf("update_tickets");
    const f = fake(updateRoutes());
    const items = [
      { ticket_id: T1, title: "題名だけ" },
      { ticket_id: T2, due_on: "2027-01-20", due_reason: "理由" },
      { ticket_id: T3, start_on: "2027-01-12" },
    ];
    const stopped = await t.run({ items, direct: true }, f.api, CTX);
    expect(stopped.isError).toBe(true);
    expect(sc(stopped)).toEqual(INVALID);
    expect(textOf(stopped)).toContain("2 行目 expected_due_on");
    expect(textOf(stopped)).toContain("3 行目 expected_start_on");
    expect(textOf(stopped)).not.toContain("1 行目");
    expect(f.calls).toEqual([]);
    const marked = [
      items[0]!,
      { ...items[1]!, expected_due_on: null },
      { ...items[2]!, expected_start_on: "2027-01-05" },
    ];
    const r = await t.run({ items: marked, direct: true, draft_token: TOKEN }, f.api, CTX);
    expect(r.isError).toBe(false);
    expect(f.ops()).toEqual(["updateTicket", "updateTicket", "updateTicket"]);
    expect(f.calls.map((c) => c.call.params)).toEqual([{ id: T1 }, { id: T2 }, { id: T3 }]);
    expect(f.calls.map((c) => c.call.body)).toEqual([
      { title: "題名だけ" },
      { due_on: "2027-01-20", due_reason: "理由", expected_due_on: null },
      { start_on: "2027-01-12", expected_start_on: "2027-01-05" },
    ]);
    // 直すは 1 本の道具と同じく冪等の鍵を渡さない（読んだ印 expected_* が二重の書きを止める）
    expect(f.calls.map((c) => c.call.headers)).toEqual([undefined, undefined, undefined]);
    expect(dataOf(r).updated).toEqual([
      { row: 1, id: T1, number: "EG-12", title: "見積書を先方に送る" },
      { row: 2, id: T2, number: "EG-13", title: "契約書の下書きを作る" },
      { row: 3, id: T3, number: "EG-15", title: "開発の環境を用意する" },
    ]);
    expect(dataOf(r).skipped).toEqual([]);
    // 一部だけ失敗（見えないチケット）：続けて送り、できなかった行に訳
    const g = fake(updateRoutes());
    const some = await t.run(
      {
        items: [
          { ticket_id: T5, title: "見えない" },
          { ticket_id: T1, title: "直る" },
        ],
        direct: true,
      },
      g.api,
      CTX,
    );
    expect(some.isError).toBe(false);
    expect(dataOf(some).updated.map((u) => u["row"])).toEqual([2]);
    expect(dataOf(some).skipped).toEqual([
      { row: 1, title: "見えない", status: 404, code: "E-PAGE-001", reason: NOT_FOUND },
    ]);
  });
});

describe("K-1608 1 本の道具の下書きの名前（draft.labels・draft.ticket）", () => {
  it("K1608-API-011 create_ticket の下書きは担当者・グループの名前を labels に入れる（グループは読んだ listScopes から・担当者は listMembers）。一覧が読めない時は名前を入れずに下書きを返す（止めない）", async () => {
    const t = await toolOf("create_ticket");
    const f = fake(createRoutes());
    const d = draftOf(await t.run(item("名前の出る下書き"), f.api, CTX));
    expect(f.ops()).toEqual(["listScopes", "listMembers"]);
    expect(d["labels"]).toEqual({ [M1]: "佐藤", [S1]: "営業" });
    expect(d["can_apply"]).toBe(true);
    const g = fake({ ...createRoutes(), listMembers: () => ({ status: 403, body: { code: "FORBIDDEN" } }) });
    const r = await t.run(item("人の一覧が読めない"), g.api, CTX);
    expect(r.isError).toBe(false);
    expect(draftOf(r)["labels"]).toEqual({ [S1]: "営業" });
    expect(draftOf(r)["can_apply"]).toBe(true);
  });

  it("K1608-API-012 update_ticket の下書きは相手のチケット（id・番号・題名）を ticket に入れ、段・優先度の前 → 後の名前を labels に入れる。期限だけの直しは getTicket だけ（今のまま）", async () => {
    const t = await toolOf("update_ticket");
    const f = fake(updateRoutes());
    const d = draftOf(await t.run({ ticket_id: T2, priority: "high", stage_key: "doing" }, f.api, CTX));
    expect(f.ops()).toEqual(["getTicket", "listTicketStages", "listTicketPriorities"]);
    expect(d["ticket"]).toEqual({ id: T2, number: "EG-13", title: "契約書の下書きを作る" });
    expect(d["labels"]).toEqual({ todo: "未着手", doing: "進行中", mid: "中", high: "高" });
    const g = fake(updateRoutes());
    const due = draftOf(await t.run({ ticket_id: T1, due_on: "2027-01-16", due_reason: "理由" }, g.api, CTX));
    expect(g.ops()).toEqual(["getTicket"]);
    expect(due["ticket"]).toEqual({ id: T1, number: "EG-12", title: "見積書を先方に送る" });
    expect(due["labels"]).toEqual({});
  });
});

describe("K-1608 同じ穴の残り（完了・依頼を受ける・ゲストに見せる）の下書きの名前", () => {
  it("K1608-API-015 complete_ticket の下書きは相手のチケット（id・番号・題名）を ticket に入れる。呼ぶ口は getTicket だけ（今のまま）・完了にできない時も入れる", async () => {
    const t = await toolOf("complete_ticket");
    const head = { id: T1, number: "EG-12", title: "見積書を先方に送る" };
    const read =
      (complete: boolean): Route =>
      () =>
        ok({ ticket: { ...head, due_on: "2027-01-09" }, can: { complete } });
    const f = fake({ getTicket: read(true) });
    const d = draftOf(await t.run({ ticket_id: T1 }, f.api, CTX));
    expect(f.ops()).toEqual(["getTicket"]);
    expect(d["ticket"]).toEqual(head);
    expect([d["can_apply"], d["reason"], d["labels"]]).toEqual([true, undefined, undefined]);
    const g = fake({ getTicket: read(false) });
    const no = draftOf(await t.run({ ticket_id: T1 }, g.api, CTX));
    expect(no["ticket"]).toEqual(head);
    expect([no["can_apply"], no["reason"]]).toEqual([false, "このチケットは完了にできません"]);
  });

  it("K1608-API-016 accept_client_request の下書きは担当者・グループの名前を labels に入れる（依頼を読めた後に listMembers・listScopes を 1 回ずつ）。一覧が読めない時は名前なしで下書きを返し、依頼が読めない時は一覧を呼ばずに断りを返す。押す時は一覧を読まない", async () => {
    const t = await toolOf("accept_client_request");
    const { CREATE_LABEL_FIELDS, labelOps } = await import("../../src/mcp/ticket-labels.js");
    expect([...t.operationIds]).toEqual(["acceptClientRequest", "getClientRequest", "listMembers", "listScopes"]);
    for (const op of labelOps(CREATE_LABEL_FIELDS)) expect(t.operationIds).toContain(op);
    const request = { id: R1, title: "見積もりの依頼" };
    const routes: Record<string, Route> = {
      getClientRequest: () => ok(request),
      listMembers: members,
      listScopes: scopes([S1]),
      acceptClientRequest: () => ({ status: 201, body: { data: { ticket_id: id(41), number: "EG-41" } } }),
    };
    const input = { id: R1, assignee_member_id: M2, due_on: "2027-01-09", scope_id: S2 };
    const f = fake(routes);
    const r = await t.run(input, f.api, CTX);
    expect(r.isError ?? false).toBe(false);
    expect(f.ops()).toEqual(["getClientRequest", "listMembers", "listScopes"]);
    expect(f.calls[0]!.call.params).toEqual({ id: R1 });
    const d = draftOf(r);
    expect([d["tool"], d["input"], d["request"]]).toEqual(["accept_client_request", input, request]);
    expect(d["labels"]).toEqual({ [M2]: "鈴木", [S2]: "開発" });
    // 一覧が読めない（表に無い口は 500）：名前を入れずに下書きを返す（止めない）
    const g = fake({ getClientRequest: routes["getClientRequest"]! });
    const bare = await t.run(input, g.api, CTX);
    expect(bare.isError ?? false).toBe(false);
    expect([draftOf(bare)["request"], draftOf(bare)["labels"]]).toEqual([request, {}]);
    // 依頼が読めない：断りをそのまま返し、一覧は呼ばない（K1533-MCP-026 のまま）
    const down = fake({ ...routes, getClientRequest: () => ({ status: 404, body: { code: "E-GST-100" } }) });
    const refused = await t.run(input, down.api, CTX);
    expect(refused.isError).toBe(true);
    expect(sc(refused)).toEqual({ status: 404, code: "E-GST-100" });
    expect(down.ops()).toEqual(["getClientRequest"]);
    // 押す（direct）：書く口だけ
    const p = fake(routes);
    const done = await t.run({ ...input, direct: true }, p.api, CTX);
    expect(done.isError).toBe(false);
    expect(p.ops()).toEqual(["acceptClientRequest"]);
  });

  it("K1608-API-017 update_ticket_guest_shares の下書きは、足す・外すグループの名前を labels に入れる（読んだ今の相手 shared と選べる相手 choices から・口は listTicketGuestShares だけ）。名前の分からない id は入れない", async () => {
    const t = await toolOf("update_ticket_guest_shares");
    expect([...t.operationIds]).toEqual(["updateTicketGuestShares", "listTicketGuestShares"]);
    const current = {
      shared: [{ guest_group_id: G1, name: "セイコー商事", summary: {} }],
      choices: [{ id: G2, name: "山田商事", summary: {} }],
      can_change: true,
    };
    const f = fake({ listTicketGuestShares: () => ok(current) });
    const input = { ticket_id: T1, add: [G2, G3], remove: [G1] };
    const r = await t.run(input, f.api, CTX);
    expect(r.isError).toBe(false);
    expect(f.ops()).toEqual(["listTicketGuestShares"]);
    const d = draftOf(r);
    expect([d["tool"], d["input"], d["current"]]).toEqual(["update_ticket_guest_shares", input, current]);
    expect(d["labels"]).toEqual({ [G1]: "セイコー商事", [G2]: "山田商事" });
    // 足す・外すが無い下書きは名前の表が空
    const none = draftOf(await t.run({ ticket_id: T1 }, f.api, CTX));
    expect(none["labels"]).toEqual({});
    // 今の相手が読めない：断りをそのまま返す（下書きを作らない）
    const down = fake({ listTicketGuestShares: () => ({ status: 404, body: { code: "E-PAGE-001" } }) });
    const refused = await t.run(input, down.api, CTX);
    expect(refused.isError).toBe(true);
    expect(sc(refused)["draft"]).toBeUndefined();
  });
});
