// K-1528「MCP の道具（M3・8 個）：スレッドと決定」の道具の定義の試験（DB も口も使わない・apps/api/src/mcp/tools/thread.ts の tools を読むだけ）。
// テストの名前の頭の行 ID（K1528-UNIT-…）は 11_tickets/K-1528.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 道具の型 McpTool（apps/api/src/mcp/types.ts・K-1516）：
//   { name, title, description, operationId, group, readOnly, destructive, card, inputSchema, toRequest(args) → { params, query?, body? } }
//   group は 12 のまとまりの鍵（view・create・update・talk・records・handover・run・knowledge・conversations・self・settings_read・settings_write）
import { describe, expect, it } from "vitest";
import { tools } from "../../src/mcp/tools/thread.js";

type Schema = {
  type?: string;
  properties?: Record<string, { type?: string; format?: string; enum?: unknown[]; minimum?: number; maximum?: number; items?: { format?: string } }>;
  required?: string[];
  additionalProperties?: boolean;
};
type Req = { params: Record<string, string>; query?: Record<string, string>; body?: unknown };
type Tool = {
  name: string;
  title: string;
  description: string;
  operationId: string;
  group: string;
  readOnly: boolean;
  destructive: boolean;
  card: string | null;
  inputSchema: Schema;
  toRequest: (args: Record<string, unknown>) => Req;
};

const all = tools as unknown as readonly Tool[];
const byName = (n: string): Tool => {
  const t = all.find((x) => x.name === n);
  if (!t) throw new Error(`道具が無い：${n}`);
  return t;
};

const T = "0b6f3a52-8f4e-4c1a-9d39-2f1e5c7a9b10";
const M = "5d2c9e14-7a3b-4f60-8e21-6c4b1a9d0e33";
const D = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const P1 = "1f2e3d4c-5b6a-4978-8695-a4b3c2d1e0f9";
const P2 = "2a3b4c5d-6e7f-4809-9a1b-2c3d4e5f6a7b";

// 表（チケットの「道具の表」）：名前・呼ぶ口・まとまり・読むだけ・戻せない・必須の引数
const TABLE: [string, string, string, boolean, boolean, string[]][] = [
  ["list_ticket_timeline", "listTicketTimeline", "view", true, false, ["ticket_id"]],
  ["post_ticket_message", "createTicketMessage", "talk", false, false, ["ticket_id", "body"]],
  ["update_ticket_message", "updateTicketMessage", "talk", false, false, ["message_id", "body"]],
  ["delete_ticket_message", "deleteTicketMessage", "talk", false, true, ["message_id"]],
  ["star_ticket_message", "starTicketMessage", "talk", false, false, ["message_id"]],
  ["list_ticket_decisions", "listTicketDecisions", "view", true, false, ["ticket_id"]],
  ["create_ticket_decision", "createTicketDecision", "create", false, false, ["ticket_id", "text"]],
  ["update_ticket_decision", "updateTicketDecision", "update", false, false, ["decision_id", "action"]],
];

describe("K-1528 道具の定義", () => {
  it("K1528-UNIT-001 tools はちょうど 8 個・名前は表の順・重なりなし", () => {
    expect(all.map((t) => t.name)).toEqual(TABLE.map((r) => r[0]));
    expect(new Set(all.map((t) => t.name)).size).toBe(8);
  });

  it("K1528-UNIT-002 各道具の呼ぶ口・まとまり・読むだけ・戻せない・カード（無し）が表どおり", () => {
    for (const [name, op, group, ro, de] of TABLE) {
      const t = byName(name);
      expect(t.operationId, name).toBe(op);
      expect(t.group, name).toBe(group);
      expect(t.readOnly, name).toBe(ro);
      expect(t.destructive, name).toBe(de);
      expect(t.card, name).toBeNull();
    }
  });

  it("K1528-UNIT-003 inputSchema は type object・additionalProperties false・required は表どおり・id の欄は format uuid", () => {
    for (const [name, , , , , req] of TABLE) {
      const s = byName(name).inputSchema;
      expect(s.type, name).toBe("object");
      expect(s.additionalProperties, name).toBe(false);
      expect([...(s.required ?? [])].sort(), name).toEqual([...req].sort());
      for (const [k, v] of Object.entries(s.properties ?? {})) {
        if (k.endsWith("_id")) expect(v.format, `${name}.${k}`).toBe("uuid");
        if (k.endsWith("_ids")) expect(v.items?.format, `${name}.${k}`).toBe("uuid");
      }
    }
    const tl = byName("list_ticket_timeline").inputSchema.properties!;
    expect(Object.keys(tl).sort()).toEqual(["before_at", "before_id", "filter", "limit", "ticket_id"]);
    expect(tl["filter"]!.enum).toEqual(["all", "talk", "mine"]);
    expect([tl["limit"]!.type, tl["limit"]!.minimum, tl["limit"]!.maximum]).toEqual(["integer", 1, 100]);
    expect(byName("update_ticket_decision").inputSchema.properties!["action"]!.enum).toEqual(["revise", "cancel"]);
    expect(byName("create_ticket_decision").inputSchema.properties!["promoted_to"]!.enum).toEqual(["ticket"]);
    expect(Object.keys(byName("list_ticket_decisions").inputSchema.properties!)).toEqual(["ticket_id"]);
  });

  it("K1528-UNIT-004 list_ticket_timeline の toRequest：ticket_id は params.id、絞りと前と件数は query の字。渡さない欄は鍵ごと無い", () => {
    const t = byName("list_ticket_timeline");
    expect(t.toRequest({ ticket_id: T })).toEqual({ params: { id: T }, query: {} });
    expect(
      t.toRequest({ ticket_id: T, filter: "talk", limit: 20, before_at: "2026-12-06T01:02:03.456789Z", before_id: M }),
    ).toEqual({
      params: { id: T },
      query: { filter: "talk", limit: "20", before_at: "2026-12-06T01:02:03.456789Z", before_id: M },
    });
  });

  it("K1528-UNIT-005 post_ticket_message の toRequest：体は本文・@・知らせる人・引用だけ。渡さない欄は鍵ごと入れない", () => {
    const t = byName("post_ticket_message");
    expect(t.toRequest({ ticket_id: T, body: "確認お願いします" })).toEqual({
      params: { id: T },
      body: { body: "確認お願いします" },
    });
    expect(
      t.toRequest({
        ticket_id: T,
        body: "@佐藤 見てください",
        mention_member_ids: [P1],
        notify_member_ids: [P2],
        quote_of_id: M,
      }),
    ).toEqual({
      params: { id: T },
      body: { body: "@佐藤 見てください", mention_member_ids: [P1], notify_member_ids: [P2], quote_of_id: M },
    });
  });

  it("K1528-UNIT-006 書き込みの 3 つの toRequest：params.id は message_id。直すの体は本文と @・消すは体なし・☆ の体は {}", () => {
    expect(byName("update_ticket_message").toRequest({ message_id: M, body: "直した", mention_member_ids: [P1] })).toEqual({
      params: { id: M },
      body: { body: "直した", mention_member_ids: [P1] },
    });
    expect(byName("update_ticket_message").toRequest({ message_id: M, body: "直した" })).toEqual({
      params: { id: M },
      body: { body: "直した" },
    });
    const del = byName("delete_ticket_message").toRequest({ message_id: M });
    expect(del.params).toEqual({ id: M });
    expect(del.body).toBeUndefined();
    expect(byName("star_ticket_message").toRequest({ message_id: M })).toEqual({ params: { id: M }, body: {} });
  });

  it("K1528-UNIT-007 決定の 3 つの toRequest：読むは params だけ・足すの体は渡した欄だけ・改めるは action と text と reason", () => {
    const list = byName("list_ticket_decisions").toRequest({ ticket_id: T });
    expect(list.params).toEqual({ id: T });
    expect(list.body).toBeUndefined();
    expect(byName("create_ticket_decision").toRequest({ ticket_id: T, text: "支払いは翌月末" })).toEqual({
      params: { id: T },
      body: { text: "支払いは翌月末" },
    });
    expect(
      byName("create_ticket_decision").toRequest({
        ticket_id: T,
        text: "支払いは翌月末",
        reason: "先方の締め日",
        decided_by_member_id: P1,
        decided_note: "先方と合意",
        source_message_id: M,
        promoted_to: "ticket",
      }),
    ).toEqual({
      params: { id: T },
      body: {
        text: "支払いは翌月末",
        reason: "先方の締め日",
        decided_by_member_id: P1,
        decided_note: "先方と合意",
        source_message_id: M,
        promoted_to: "ticket",
      },
    });
    expect(byName("update_ticket_decision").toRequest({ decision_id: D, action: "revise", text: "翌々月末" })).toEqual({
      params: { id: D },
      body: { action: "revise", text: "翌々月末" },
    });
    expect(byName("update_ticket_decision").toRequest({ decision_id: D, action: "cancel", reason: "先方が撤回" })).toEqual({
      params: { id: D },
      body: { action: "cancel", reason: "先方が撤回" },
    });
  });

  it("K1528-UNIT-008 段の欄（stage_key・stage_id・hold_reason・resume_condition）は post_ticket_message の引数に無い（段を動かすのは更新のまとまりの道具だけ）", () => {
    const props = Object.keys(byName("post_ticket_message").inputSchema.properties ?? {}).sort();
    expect(props).toEqual(["body", "mention_member_ids", "notify_member_ids", "quote_of_id", "ticket_id"]);
    expect(Object.keys(byName("update_ticket_message").inputSchema.properties ?? {}).sort()).toEqual([
      "body",
      "mention_member_ids",
      "message_id",
    ]);
  });

  it("K1528-UNIT-009 id の表記ゆらぎ：大文字の uuid は小文字にして params に入れる（同じチケット・書き込み・決定を指す）", () => {
    expect(byName("list_ticket_timeline").toRequest({ ticket_id: T.toUpperCase() }).params).toEqual({ id: T });
    expect(byName("star_ticket_message").toRequest({ message_id: M.toUpperCase() }).params).toEqual({ id: M });
    expect(byName("update_ticket_decision").toRequest({ decision_id: D.toUpperCase(), action: "cancel", reason: "x" }).params).toEqual({
      id: D,
    });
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
