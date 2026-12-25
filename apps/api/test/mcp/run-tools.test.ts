// K-1532「MCP の道具 M7（実行・5 個）」の道具の試験（DB を使わない）。口の振る舞いは features/F5/claude-run*.test.ts。
//   名前の頭の行 ID（K1532-API-…）は 11_tickets/K-1532.md の行の表と 1 対 1。
//   道具の型は土台 K-1516 の apps/api/src/mcp/types.ts の McpTool（name・title・description・operationIds〔先頭が主〕・readOnly・destructive・
//   group〔トグルのまとまりの鍵〕・card〔cards/uris.ts の名前〕・visibility〔無ければ model と app〕・inputSchema〔JsonSchema〕・run(input, api, ctx)）。
//   道具は契約の口を中で呼ぶだけ。ここでは偽の api を渡し「どの口を・どの道の値と体で呼んだか」と「口の答え → 道具の答え（断りか）」を見る。
//   道具のファイルは実装の前に無いので、準備で読まず、試験の中で動的 import で読む（切る段の smoke で準備ごと落とさない・answer=8f745003d023）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { describe, expect, it } from "vitest";
import { ENDPOINTS } from "@kaname/contracts";
import type { McpTool } from "../../src/mcp/types.js";

const load = async (): Promise<readonly McpTool[]> =>
  ((await import("../../src/mcp/tools/run.js")) as { tools: readonly McpTool[] }).tools;
const byName = (ts: readonly McpTool[], n: string): McpTool => {
  const t = ts.find((x) => x.name === n);
  if (!t) throw new Error(`道具 ${n} が無い`);
  return t;
};
interface Call {
  op: string;
  req: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown };
}
const T = "0f8d8e5e-0000-4000-8000-000000000001";
const R = "0f8d8e5e-0000-4000-8000-000000000002";
const CTX = {
  tenantId: "0f8d8e5e-0000-4000-8000-0000000000aa",
  memberId: "0f8d8e5e-0000-4000-8000-0000000000bb",
  clientName: "Claude",
  openLink: (p: string) => `https://app.kaname.test${p}`,
};
/** 偽の api：呼ばれた口を控え、決めた答えを返す */
const fakeApi = (reply: { status: number; body: unknown }) => {
  const calls: Call[] = [];
  const api = async (op: string, req: Call["req"] = {}) => {
    calls.push({ op, req });
    return reply;
  };
  return { api, calls };
};

const OPS: Record<string, string> = {
  run_get: "getTicketClaudeRun",
  run_start: "startTicketClaudeRun",
  run_progress: "reportClaudeRunProgress",
  run_result: "finishClaudeRun",
  run_stop: "stopActionRun",
};

describe("K-1532 MCP の道具 M7（実行）", () => {
  it("K1532-API-050 道具は 5 つちょうど（run_get・run_start・run_progress・run_result・run_stop）。まとまり run・カード run・口は 1 つずつで契約に在る・title と description あり・readOnly は run_get だけ・destructive は run_stop だけ・run_stop は画面だけ（visibility app）・ほかは model と app", async () => {
    const ts = await load();
    expect(ts.map((t) => t.name)).toEqual(["run_get", "run_start", "run_progress", "run_result", "run_stop"]);
    for (const t of ts) {
      expect(t.group, t.name).toBe("run");
      // K-1606：カードは run_start（1 枚で読み直す）と run_stop（画面だけ）。run_get（読む）・run_progress・run_result（何度も呼ぶ）は出さない
      expect(t.card, t.name).toBe(t.name === "run_start" || t.name === "run_stop" ? "run" : null);
      expect([...t.operationIds], t.name).toEqual([OPS[t.name]]);
      expect(
        ENDPOINTS.some((e) => e.operationId === OPS[t.name]),
        t.name,
      ).toBe(true);
      expect(t.title.length, t.name).toBeGreaterThan(0);
      expect(t.description.length, t.name).toBeGreaterThan(0);
      expect(t.readOnly, t.name).toBe(t.name === "run_get");
      expect(t.destructive, t.name).toBe(t.name === "run_stop");
    }
    expect([...(byName(ts, "run_stop").visibility ?? [])]).toEqual(["app"]);
    for (const n of ["run_get", "run_start", "run_progress", "run_result"])
      expect([...(byName(ts, n).visibility ?? ["model", "app"])].sort(), n).toEqual(["app", "model"]);
  });

  it("K1532-API-051 入力の形と呼び方：required と欄・enum・知らない欄は受けない。run は決めた口を道の値（:id＝ticket_id か run_id）と体で 1 回だけ呼ぶ（体に ticket_id・run_id を入れない・送られない欄を足さない）", async () => {
    const ts = await load();
    const req = (n: string) => [...(byName(ts, n).inputSchema.required ?? [])].sort();
    expect(req("run_get")).toEqual(["ticket_id"]);
    expect(req("run_start")).toEqual(["ticket_id"]);
    expect(req("run_progress")).toEqual(["kind", "run_id", "text"]);
    expect(req("run_result")).toEqual(["outcome", "run_id"]);
    expect(req("run_stop")).toEqual(["run_id"]);
    expect(byName(ts, "run_progress").inputSchema.properties["kind"]!.enum).toEqual(["note", "read", "wrote", "ask"]);
    const r = byName(ts, "run_result").inputSchema.properties;
    expect(Object.keys(r).sort()).toEqual(["artifact", "checks", "outcome", "reason", "run_id"]);
    expect(r["outcome"]!.enum).toEqual(["done", "failed"]);
    expect(r["checks"]!.type).toBe("array");
    for (const t of ts) expect(t.inputSchema.additionalProperties, t.name).toBe(false);
    // 識別子の欄（ticket_id・run_id）は checkInput に任せる印として description に「uuid」（PM の決め P13 の足し）
    for (const t of ts) {
      const props = t.inputSchema.properties as Record<string, { description?: string }>;
      for (const k of ["ticket_id", "run_id"].filter((x) => x in props)) {
        expect(props[k]!.description ?? "", `${t.name}.${k}`).toMatch(/uuid/i);
      }
    }

    const cases: [string, Record<string, unknown>, Call][] = [
      ["run_get", { ticket_id: T }, { op: "getTicketClaudeRun", req: { params: { id: T } } }],
      ["run_start", { ticket_id: T }, { op: "startTicketClaudeRun", req: { params: { id: T }, body: {} } }],
      [
        "run_progress",
        { run_id: R, kind: "note", text: "下書きを書いています" },
        {
          op: "reportClaudeRunProgress",
          req: { params: { id: R }, body: { kind: "note", text: "下書きを書いています" } },
        },
      ],
      [
        "run_result",
        { run_id: R, outcome: "done", artifact: "本文", checks: [{ id: T, ok: true }] },
        {
          op: "finishClaudeRun",
          req: { params: { id: R }, body: { outcome: "done", artifact: "本文", checks: [{ id: T, ok: true }] } },
        },
      ],
      [
        "run_result",
        { run_id: R, outcome: "failed", reason: "開けない" },
        { op: "finishClaudeRun", req: { params: { id: R }, body: { outcome: "failed", reason: "開けない" } } },
      ],
      ["run_stop", { run_id: R }, { op: "stopActionRun", req: { params: { id: R }, body: {} } }],
    ];
    for (const [name, input, want] of cases) {
      const f = fakeApi({ status: name === "run_get" ? 200 : 201, body: { data: { ok: 1 } } });
      const out = await byName(ts, name).run(input, f.api as never, CTX as never);
      expect(f.calls, name).toHaveLength(1);
      expect(f.calls[0]!.op, name).toBe(want.op);
      expect(f.calls[0]!.req.params, name).toEqual(want.req.params);
      if (want.req.body === undefined) expect(f.calls[0]!.req.body, name).toBeUndefined();
      else expect(f.calls[0]!.req.body, name).toEqual(want.req.body);
      expect(out.isError ?? false, name).toBe(false);
      expect(out.structuredContent, name).toEqual({ data: { ok: 1 } });
    }
  });

  it("K1532-API-052 契約と断り：新しい 4 口が契約（ENDPOINTS）に在り、method・道・perm が決めたとおり。口が 409 E-RUN-008 を返すと道具の答えは断り（isError・structuredContent の code）", async () => {
    const want: [string, string, string, string][] = [
      ["getTicketClaudeRun", "GET", "/api/v1/tickets/:id/claude-run", "read"],
      ["startTicketClaudeRun", "POST", "/api/v1/tickets/:id/claude-run", "write"],
      ["reportClaudeRunProgress", "POST", "/api/v1/action_runs/:id/progress", "assignee"],
      ["finishClaudeRun", "POST", "/api/v1/action_runs/:id/result", "assignee"],
    ];
    for (const [op, method, path, perm] of want) {
      const e = ENDPOINTS.find((x) => x.operationId === op);
      expect(e, op).toBeDefined();
      expect(e!.method, op).toBe(method);
      expect(e!.path, op).toBe(path);
      expect(e!.perm.word, op).toBe(perm);
    }
    const ts = await load();
    const f = fakeApi({
      status: 409,
      body: { error: "conflict", code: "E-RUN-008", message: "この実行はもう終わっています" },
    });
    const out = await byName(ts, "run_progress").run(
      { run_id: R, kind: "note", text: "続き" },
      f.api as never,
      CTX as never,
    );
    expect(out.isError).toBe(true);
    expect(out.structuredContent).toMatchObject({ status: 409, code: "E-RUN-008" });
  });
});
