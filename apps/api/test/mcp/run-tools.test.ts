// K-1532「MCP の道具 M7（実行）」の道具の定義の試験（DB は使わない）。口の振る舞いは features/F5/claude-run*.test.ts。
//   名前の頭の行 ID（K1532-API-…）は 11_tickets/K-1532.md の行の表と 1 対 1。
//   道具の型は K-1516（MCP の口の土台）の apps/api/src/mcp/types.ts。欄の名前は MCP の仕様の名前（name・title・description・inputSchema・
//   annotations.readOnlyHint／destructiveHint）と、土台の欄（group＝トグルのまとまり・card＝カードの ui://・visibility・operationId）。
//   道具のファイルは実装の前に無いので、準備で読まず、試験の中で動的 import で読む（切る段の smoke で準備ごと落とさない・answer=8f745003d023）。
import { describe, expect, it } from "vitest";
import { ENDPOINTS } from "@kaname/contracts";

interface Tool {
  name: string;
  title: string;
  description: string;
  group: string;
  card: string | null;
  visibility: readonly string[];
  operationId: string;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean };
  inputSchema: { type: string; properties: Record<string, Record<string, unknown>>; required?: string[]; additionalProperties?: boolean };
}
const load = async (): Promise<Tool[]> =>
  ((await import("../../src/mcp/tools/run.js")) as { tools: Tool[] }).tools;
const byName = (ts: Tool[], n: string): Tool => {
  const t = ts.find((x) => x.name === n);
  if (!t) throw new Error(`道具 ${n} が無い`);
  return t;
};

describe("K-1532 MCP の道具 M7（実行）の定義", () => {
  it("K1532-API-050 道具は 5 つちょうど（run_get・run_start・run_progress・run_result・run_stop）。まとまりは「実行」・カードは同じ ui:// 1 つ・呼ぶ口は契約に在る operationId・読むだけと戻せないの印・run_stop は画面だけ（visibility app）", async () => {
    const ts = await load();
    expect(ts.map((t) => t.name).sort()).toEqual(["run_get", "run_progress", "run_result", "run_start", "run_stop"]);
    const ops: Record<string, string> = {
      run_get: "getTicketClaudeRun",
      run_start: "startTicketClaudeRun",
      run_progress: "reportClaudeRunProgress",
      run_result: "finishClaudeRun",
      run_stop: "stopActionRun",
    };
    const cards = new Set(ts.map((t) => t.card));
    expect(cards.size).toBe(1);
    expect([...cards][0]).toMatch(/^ui:\/\//);
    for (const t of ts) {
      expect(t.group, t.name).toBe("実行");
      expect(t.operationId, t.name).toBe(ops[t.name]);
      expect(ENDPOINTS.some((e) => e.operationId === t.operationId), t.operationId).toBe(true);
      expect(t.title.length, t.name).toBeGreaterThan(0);
      expect(t.description.length, t.name).toBeGreaterThan(0);
      expect(t.annotations.readOnlyHint, t.name).toBe(t.name === "run_get");
      expect(t.annotations.destructiveHint, t.name).toBe(t.name === "run_stop");
    }
    expect([...byName(ts, "run_stop").visibility]).toEqual(["app"]);
    for (const n of ["run_get", "run_start", "run_progress", "run_result"])
      expect([...byName(ts, n).visibility].sort(), n).toEqual(["app", "model"]);
  });

  it("K1532-API-051 入力の形：run_get・run_start は ticket_id、run_progress は run_id・kind（note／read／wrote／ask）・text（500 字）、run_result は run_id・outcome（done／failed）と任意の artifact・checks・reason、run_stop は run_id。知らない欄は受けない", async () => {
    const ts = await load();
    const req = (n: string) => [...(byName(ts, n).inputSchema.required ?? [])].sort();
    expect(req("run_get")).toEqual(["ticket_id"]);
    expect(req("run_start")).toEqual(["ticket_id"]);
    expect(req("run_progress")).toEqual(["kind", "run_id", "text"]);
    expect(req("run_result")).toEqual(["outcome", "run_id"]);
    expect(req("run_stop")).toEqual(["run_id"]);
    const p = byName(ts, "run_progress").inputSchema.properties;
    expect(p["kind"]!["enum"]).toEqual(["note", "read", "wrote", "ask"]);
    expect(p["text"]!["maxLength"]).toBe(500);
    const r = byName(ts, "run_result").inputSchema.properties;
    expect(Object.keys(r).sort()).toEqual(["artifact", "checks", "outcome", "reason", "run_id"]);
    expect(r["outcome"]!["enum"]).toEqual(["done", "failed"]);
    for (const t of ts) expect(t.inputSchema.additionalProperties, t.name).toBe(false);
  });

  it("K1532-API-052 契約：新しい 4 口が契約（ENDPOINTS）に在り、道と method と perm が決めたとおり", () => {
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
  });
});
