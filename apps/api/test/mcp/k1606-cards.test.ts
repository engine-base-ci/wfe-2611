// K-1606「MCP のカードの出し方」の試験（DB を使わない）。行 ID（K1606-API-…）は 11_tickets/K-1606.md の表と 1 対 1。
//   読む・探すだけの道具はカードを出さない（_meta.ui を付けない）。作る・変える道具は 1 回のやりとりで 1 枚（実行は run_start の 1 枚が読み直す）。
//   直す前に中身を確かめる：update_ticket を direct で期限・開始日を直す時は、読んだ印 expected_* が無いと口を呼ばずに断る。
//   道具のファイルは試験の中で動的 import で読む（準備で読んで準備ごと落とさない・answer=8f745003d023）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import type { McpTool, ToolContext } from "../../src/mcp/types.js";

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

/** 読むだけ（readOnly）で確かめのカードを持つのは「送る前の下書き」だけ（押すのは画面だけの send_invitations） */
const READ_DRAFTS = ["invite_members"];
/** K-1606 で外した物（前 → 後） */
const BEFORE: Readonly<Record<string, string>> = {
  list_tickets: "list",
  get_ticket: "ticket",
  get_scope_overview: "list",
  list_audit_events: "log",
  run_get: "run",
  run_progress: "run",
  run_result: "run",
};

const T = "0f8d8e5e-0000-4000-8000-000000000001";
const CTX = {
  tenantId: "0f8d8e5e-0000-4000-8000-0000000000aa",
  memberId: "0f8d8e5e-0000-4000-8000-0000000000bb",
  clientName: "Claude",
  openLink: (p: string) => `https://app.kaname.test${p}`,
  send: async () => ({ status: 500, body: {} }),
} as unknown as ToolContext;
/** 偽の api：呼ばれた口を控え、200 を返す */
const fakeApi = () => {
  const calls: { op: string; body: unknown }[] = [];
  const api = async (op: string, req: { body?: unknown } = {}) => {
    calls.push({ op, body: req.body });
    return { status: 200, body: { data: { ok: true } } };
  };
  return { api, calls };
};

describe("K-1606 カードの出し方", () => {
  it("K1606-API-001 読むだけ（readOnly）の道具はカードを持たない（null）。例外は送る前の下書き invite_members（確かめのカード）だけ", async () => {
    const ts = await loadAll();
    const carded = ts.filter((t) => t.readOnly && t.card !== null);
    expect(carded.map((t) => t.name).sort()).toEqual([...READ_DRAFTS].sort());
    for (const t of carded) expect(t.card, t.name).toBe("confirm");
  });

  it("K1606-API-002 外したカード（list_tickets・get_ticket・get_scope_overview・list_audit_events・run_get・run_progress・run_result）は null。実行のカードは run_start と run_stop（画面だけ）に残る", async () => {
    const ts = await loadAll();
    for (const n of Object.keys(BEFORE)) expect(byName(ts, n).card, n).toBeNull();
    expect(byName(ts, "run_start").card).toBe("run");
    expect(byName(ts, "run_stop").card).toBe("run");
    expect([...(byName(ts, "run_stop").visibility ?? [])]).toEqual(["app"]);
  });

  it("K1606-API-003 tools/list：読むだけの道具は _meta.ui を出さない（invite_members を除く）。書く道具のカードの住所は確かめ・実行だけ", async () => {
    const { createMcpServer } = await import("../../src/mcp/server.js");
    const { buildRegistry } = await import("../../src/mcp/gate.js");
    const { CARD_URIS } = await import("../../src/mcp/cards/uris.js");
    const { MCP_TOOL_MODULES } = (await import("../../src/mcp/tools/all.generated.js")) as {
      MCP_TOOL_MODULES: readonly (readonly McpTool[])[];
    };
    const server = createMcpServer({
      tools: buildRegistry(MCP_TOOL_MODULES),
      implemented: () => true,
      planAllows: async () => true,
      audit: async () => {},
      loadCard: async () => null,
      webBaseUrl: "https://app.kaname.test",
      version: "test",
      callApi: () => async () => ({ status: 500, body: {} }),
      toolContext: () => CTX,
    });
    const reply = (await server.handle({ jsonrpc: "2.0", id: 1, method: "tools/list" }, {} as never)) as {
      result: { tools: Json[] };
    };
    const listed = reply.result.tools;
    expect(listed.length).toBeGreaterThan(0);
    const allowed = new Set([CARD_URIS.confirm, CARD_URIS.run]);
    for (const t of listed) {
      const name = t["name"] as string;
      const ro = (t["annotations"] as { readOnlyHint?: boolean }).readOnlyHint === true;
      const uri = (t["_meta"] as { ui?: { resourceUri?: string } } | undefined)?.ui?.resourceUri;
      if (ro && !READ_DRAFTS.includes(name)) expect(uri, name).toBeUndefined();
      if (uri !== undefined) expect(allowed.has(uri), name).toBe(true);
    }
    for (const n of Object.keys(BEFORE)) {
      const t = listed.find((x) => x["name"] === n);
      expect(t, n).toBeDefined();
      expect(t!["_meta"], n).toBeUndefined();
    }
  });

  it("K1606-API-004 update_ticket を direct で期限を直す時、読んだ印 expected_due_on が無ければ口を呼ばずに 422 VALIDATION_ERROR（文に欄の名前）", async () => {
    const t = byName(await loadAll(), "update_ticket");
    const { api, calls } = fakeApi();
    const r = await t.run({ ticket_id: T, due_on: "2026-12-31", due_reason: "先方の都合", direct: true }, api, CTX);
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toEqual({ status: 422, code: "VALIDATION_ERROR" });
    expect(r.content[0]!.text).toContain("expected_due_on");
    expect(calls).toEqual([]);
  });

  it("K1606-API-005 開始日も同じ：direct で start_on を送り expected_start_on が無ければ口を呼ばずに断る（両方無ければ両方の名前）", async () => {
    const t = byName(await loadAll(), "update_ticket");
    const one = fakeApi();
    const r1 = await t.run({ ticket_id: T, start_on: "2026-12-30", direct: true }, one.api, CTX);
    expect(r1.isError).toBe(true);
    expect(r1.content[0]!.text).toContain("expected_start_on");
    expect(r1.content[0]!.text).not.toContain("expected_due_on");
    expect(one.calls).toEqual([]);
    const both = fakeApi();
    const r2 = await t.run(
      { ticket_id: T, due_on: "2026-12-31", start_on: "2026-12-30", due_reason: "理由", direct: true },
      both.api,
      CTX,
    );
    expect(r2.content[0]!.text).toContain("expected_due_on");
    expect(r2.content[0]!.text).toContain("expected_start_on");
    expect(both.calls).toEqual([]);
  });

  it("K1606-API-006 読んだ印があれば（期限が無かった印の null も）updateTicket を 1 回だけ呼び、印をそのまま送る", async () => {
    const t = byName(await loadAll(), "update_ticket");
    const { api, calls } = fakeApi();
    const r = await t.run(
      { ticket_id: T, due_on: "2026-12-31", due_reason: "理由", expected_due_on: null, direct: true },
      api,
      CTX,
    );
    expect(r.isError ?? false).toBe(false);
    expect(calls.map((c) => c.op)).toEqual(["updateTicket"]);
    expect(calls[0]!.body).toEqual({ due_on: "2026-12-31", due_reason: "理由", expected_due_on: null });
  });

  it("K1606-API-007 期限・開始日を送らない direct（題名だけ）と、下書き（direct なし）は今のまま：題名は updateTicket だけ・下書きは getTicket だけ", async () => {
    const t = byName(await loadAll(), "update_ticket");
    const title = fakeApi();
    const r = await t.run({ ticket_id: T, title: "直した題名", direct: true }, title.api, CTX);
    expect(r.isError ?? false).toBe(false);
    expect(title.calls.map((c) => c.op)).toEqual(["updateTicket"]);
    const draft = fakeApi();
    await t.run({ ticket_id: T, due_on: "2026-12-31" }, draft.api, CTX);
    expect(draft.calls.map((c) => c.op)).toEqual(["getTicket"]);
  });
});
