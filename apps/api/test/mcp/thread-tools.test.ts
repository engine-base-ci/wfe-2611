// K-1528「MCP の道具（M3・8 個）：スレッドと決定」の道具の定義の試験（DB も口も使わない・apps/api/src/mcp/tools/thread.ts の tools を読むだけ）。
// テストの名前の頭の行 ID（K1528-UNIT-…）は 11_tickets/K-1528.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 道具の型 McpTool（apps/api/src/mcp/types.ts・K-1516）：
//   { name, title, description, operationIds, readOnly, destructive, group, card, visibility?, inputSchema, run(input, api, ctx) → ToolResult }
//   api は CallApi＝(operationId, { params?, query?, body?, headers? }) → { status, body }。試験は偽の api で「どの口をどの形で呼んだか」を見る
import { describe, expect, it } from "vitest";
import { tools } from "../../src/mcp/tools/thread.js";

type Call = {
  params?: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
  headers?: Record<string, string>;
};
type Prop = { type?: string; enum?: unknown[]; description?: string; items?: { type?: string } };
type Tool = {
  name: string;
  title: string;
  description: string;
  operationIds: readonly string[];
  readOnly: boolean;
  destructive: boolean;
  group: string;
  card: string | null;
  visibility?: readonly string[];
  inputSchema: {
    type?: string;
    properties?: Record<string, Prop>;
    required?: readonly string[];
    additionalProperties?: boolean;
  };
  run: (
    input: Record<string, unknown>,
    api: (op: string, call?: Call) => Promise<{ status: number; body: unknown }>,
    ctx: { tenantId: string; memberId: string; clientName: string; openLink: (p: string) => string },
  ) => Promise<{
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    content: { type: string; text: string }[];
  }>;
};

const all = tools as unknown as readonly Tool[];
const byName = (n: string): Tool => {
  const t = all.find((x) => x.name === n);
  if (!t) throw new Error(`道具が無い：${n}`);
  return t;
};
const CTX = {
  tenantId: "7c1d2e3f-4a5b-4c6d-8e7f-8a9b0c1d2e3f",
  memberId: "3e4f5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b",
  clientName: "Claude",
  openLink: (p: string) => `https://app.kaname.test${p}`,
};
/** 偽の口：呼ばれた口と形を控え、reply を返す */
async function runOf(
  name: string,
  input: Record<string, unknown>,
  reply = { status: 200, body: { data: [] } as unknown },
) {
  const calls: [string, Call | undefined][] = [];
  const res = await byName(name).run(
    input,
    async (op, call) => {
      calls.push([op, call]);
      return reply;
    },
    CTX,
  );
  return { calls, res };
}

const T = "0b6f3a52-8f4e-4c1a-9d39-2f1e5c7a9b10";
const M = "5d2c9e14-7a3b-4f60-8e21-6c4b1a9d0e33";
const D = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const P1 = "1f2e3d4c-5b6a-4978-8695-a4b3c2d1e0f9";
const P2 = "2a3b4c5d-6e7f-4809-9a1b-2c3d4e5f6a7b";

// 表（チケットの「道具の表」）：名前・呼ぶ口・まとまり・読むだけ・戻せない・必須の引数・欄
const TABLE: [string, string, string, boolean, boolean, string[], string[]][] = [
  [
    "list_ticket_timeline",
    "listTicketTimeline",
    "view",
    true,
    false,
    ["ticket_id"],
    ["before_at", "before_id", "filter", "limit", "ticket_id"],
  ],
  [
    "post_ticket_message",
    "createTicketMessage",
    "talk",
    false,
    false,
    ["body", "ticket_id"],
    ["body", "mention_member_ids", "notify_member_ids", "quote_of_id", "ticket_id"],
  ],
  [
    "update_ticket_message",
    "updateTicketMessage",
    "talk",
    false,
    false,
    ["body", "message_id"],
    ["body", "mention_member_ids", "message_id"],
  ],
  ["delete_ticket_message", "deleteTicketMessage", "talk", false, true, ["message_id"], ["message_id"]],
  ["star_ticket_message", "starTicketMessage", "talk", false, false, ["message_id"], ["message_id"]],
  ["list_ticket_decisions", "listTicketDecisions", "view", true, false, ["ticket_id"], ["ticket_id"]],
  [
    "create_ticket_decision",
    "createTicketDecision",
    "create",
    false,
    false,
    ["text", "ticket_id"],
    ["decided_by_member_id", "decided_note", "promoted_to", "reason", "source_message_id", "text", "ticket_id"],
  ],
  [
    "update_ticket_decision",
    "updateTicketDecision",
    "update",
    false,
    false,
    ["action", "decision_id"],
    ["action", "decision_id", "reason", "text"],
  ],
];

describe("K-1528 道具の定義", () => {
  it("K1528-UNIT-001 tools はちょうど 8 個・名前は表の順・重なりなし", () => {
    expect(all.map((t) => t.name)).toEqual(TABLE.map((r) => r[0]));
    expect(new Set(all.map((t) => t.name)).size).toBe(8);
  });

  it("K1528-UNIT-002 各道具の operationIds（1 つ）・まとまり・読むだけ・戻せない・カード（null）・visibility（持たない）が表どおり", () => {
    for (const [name, op, group, ro, de] of TABLE) {
      const t = byName(name);
      expect(t.operationIds, name).toEqual([op]);
      expect(t.group, name).toBe(group);
      expect(t.readOnly, name).toBe(ro);
      expect(t.destructive, name).toBe(de);
      expect(t.card, name).toBeNull();
      expect(t.visibility, name).toBeUndefined();
    }
  });

  it("K1528-UNIT-003 inputSchema は type object・additionalProperties false・欄と required が表どおり・enum と型が決まりどおり", () => {
    for (const [name, , , , , req, props] of TABLE) {
      const s = byName(name).inputSchema;
      expect(s.type, name).toBe("object");
      expect(s.additionalProperties, name).toBe(false);
      expect([...(s.required ?? [])].sort(), name).toEqual(req);
      expect(Object.keys(s.properties ?? {}).sort(), name).toEqual(props);
      for (const [k, v] of Object.entries(s.properties ?? {})) {
        expect(v.description ?? "", `${name}.${k} の説明`).not.toBe("");
        if (k.endsWith("_ids")) expect([v.type, v.items?.type], `${name}.${k}`).toEqual(["array", "string"]);
        else if (k.endsWith("_id")) expect(v.type, `${name}.${k}`).toBe("string");
        // 識別子の欄は checkInput に任せる印として description に「uuid」（PM の決め P13 の足し）
        if (k.endsWith("_id") || k.endsWith("_ids")) expect(v.description ?? "", `${name}.${k} の印`).toMatch(/uuid/i);
      }
    }
    const tl = byName("list_ticket_timeline").inputSchema.properties!;
    expect(tl["filter"]!.enum).toEqual(["all", "talk", "mine"]);
    expect(tl["limit"]!.type).toBe("integer");
    expect(byName("update_ticket_decision").inputSchema.properties!["action"]!.enum).toEqual(["revise", "cancel"]);
    expect(byName("create_ticket_decision").inputSchema.properties!["promoted_to"]!.enum).toEqual(["ticket"]);
  });

  it("K1528-UNIT-004 list_ticket_timeline の run：口を 1 回・params.id は ticket_id・query は渡した欄だけの字（無ければ {}）", async () => {
    expect((await runOf("list_ticket_timeline", { ticket_id: T })).calls).toEqual([
      ["listTicketTimeline", { params: { id: T }, query: {} }],
    ]);
    const { calls } = await runOf("list_ticket_timeline", {
      ticket_id: T,
      filter: "talk",
      limit: 20,
      before_at: "2026-12-06T01:02:03.456789Z",
      before_id: M,
    });
    expect(calls).toEqual([
      [
        "listTicketTimeline",
        {
          params: { id: T },
          query: { filter: "talk", limit: "20", before_at: "2026-12-06T01:02:03.456789Z", before_id: M },
        },
      ],
    ]);
  });

  it("K1528-UNIT-005 post_ticket_message の run：体は本文・@・知らせる人・引用の渡した欄だけ（無い欄は鍵ごと入れない）", async () => {
    expect((await runOf("post_ticket_message", { ticket_id: T, body: "確認お願いします" })).calls).toEqual([
      ["createTicketMessage", { params: { id: T }, body: { body: "確認お願いします" } }],
    ]);
    const { calls } = await runOf("post_ticket_message", {
      ticket_id: T,
      body: "@佐藤 見てください",
      mention_member_ids: [P1],
      notify_member_ids: [P2],
      quote_of_id: M,
    });
    expect(calls).toEqual([
      [
        "createTicketMessage",
        {
          params: { id: T },
          body: { body: "@佐藤 見てください", mention_member_ids: [P1], notify_member_ids: [P2], quote_of_id: M },
        },
      ],
    ]);
  });

  it("K1528-UNIT-006 書き込みの 3 つの run：params.id は message_id。直すの体は本文と @・消すは体なし・☆ の体は {}", async () => {
    expect(
      (await runOf("update_ticket_message", { message_id: M, body: "直した", mention_member_ids: [P1] })).calls,
    ).toEqual([["updateTicketMessage", { params: { id: M }, body: { body: "直した", mention_member_ids: [P1] } }]]);
    expect((await runOf("update_ticket_message", { message_id: M, body: "直した" })).calls).toEqual([
      ["updateTicketMessage", { params: { id: M }, body: { body: "直した" } }],
    ]);
    expect((await runOf("delete_ticket_message", { message_id: M })).calls).toEqual([
      ["deleteTicketMessage", { params: { id: M } }],
    ]);
    expect((await runOf("star_ticket_message", { message_id: M })).calls).toEqual([
      ["starTicketMessage", { params: { id: M }, body: {} }],
    ]);
  });

  it("K1528-UNIT-007 決定の 3 つの run：読むは params だけ・足すの体は渡した欄だけ・改めるは action と渡した text・reason", async () => {
    expect((await runOf("list_ticket_decisions", { ticket_id: T })).calls).toEqual([
      ["listTicketDecisions", { params: { id: T } }],
    ]);
    expect((await runOf("create_ticket_decision", { ticket_id: T, text: "支払いは翌月末" })).calls).toEqual([
      ["createTicketDecision", { params: { id: T }, body: { text: "支払いは翌月末" } }],
    ]);
    const full = {
      text: "支払いは翌月末",
      reason: "先方の締め日",
      decided_by_member_id: P1,
      decided_note: "先方と合意",
      source_message_id: M,
      promoted_to: "ticket",
    };
    expect((await runOf("create_ticket_decision", { ticket_id: T, ...full })).calls).toEqual([
      ["createTicketDecision", { params: { id: T }, body: full }],
    ]);
    expect(
      (await runOf("update_ticket_decision", { decision_id: D, action: "revise", text: "翌々月末" })).calls,
    ).toEqual([["updateTicketDecision", { params: { id: D }, body: { action: "revise", text: "翌々月末" } }]]);
    expect(
      (await runOf("update_ticket_decision", { decision_id: D, action: "cancel", reason: "先方が撤回" })).calls,
    ).toEqual([["updateTicketDecision", { params: { id: D }, body: { action: "cancel", reason: "先方が撤回" } }]]);
  });

  it("K1528-UNIT-008 答えの写し：2xx は isError でなく structuredContent が体のまま。4xx は isError で structuredContent は { status, code }", async () => {
    const ok = await runOf(
      "list_ticket_decisions",
      { ticket_id: T },
      { status: 200, body: { data: [{ id: D }], meta: { can_write: true } } },
    );
    expect(ok.res.isError === true).toBe(false);
    expect(ok.res.structuredContent).toEqual({ data: [{ id: D }], meta: { can_write: true } });
    const ng = await runOf(
      "create_ticket_decision",
      { ticket_id: T, text: "x" },
      { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } },
    );
    expect(ng.res.isError).toBe(true);
    expect(ng.res.structuredContent).toEqual({ status: 403, code: "FORBIDDEN" });
  });

  it("K1528-UNIT-009 id の表記ゆらぎ：大文字の uuid は小文字にして params.id に入れる（同じチケット・書き込み・決定を指す）", async () => {
    expect((await runOf("list_ticket_timeline", { ticket_id: T.toUpperCase() })).calls[0]![1]!.params).toEqual({
      id: T,
    });
    expect((await runOf("star_ticket_message", { message_id: M.toUpperCase() })).calls[0]![1]!.params).toEqual({
      id: M,
    });
    expect(
      (await runOf("update_ticket_decision", { decision_id: D.toUpperCase(), action: "cancel", reason: "x" }))
        .calls[0]![1]!.params,
    ).toEqual({ id: D });
  });

  it("K1528-UNIT-010 説明：title と description は日本語で空でない。消す道具は「戻せません」、☆ は「押すたびに付く・外れる」を書く", () => {
    for (const t of all) {
      expect(t.title.trim().length, t.name).toBeGreaterThan(0);
      expect(t.description, t.name).toMatch(/[぀-ヿ一-鿿]/);
    }
    expect(byName("delete_ticket_message").description).toContain("戻せません");
    expect(byName("star_ticket_message").description).toContain("押すたびに付く・外れる");
  });
});
