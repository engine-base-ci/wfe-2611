// MCP の道具（M4・記録・K-1529）：本文の版を読む・戻す／項目の変わりを読む・戻す／実行の記録／操作の記録の 6 つ。
//   どれも今の口を 1 つ中で呼ぶだけ（K-1516 の形）。判定（認証・役・権限・行の守り・上限）は口の入口（op.ts）のまま、
//   プランの可否は K-1516 の gate.ts が道具のまとまり（record・update・D-191.7）で見る。この葉は判定を持たない。
//   識別子（ticket_id・member_id）は description の「uuid」を印に K-1516 の checkInput が空白を外し小文字にそろえる（P5・P13）。ここではそろえない。
//   版・点の番号の 1 未満は口を呼ばずに断る（K1529-API-006）。数は ApiCall の query・params が字なので String にして渡し、渡さなかった欄は鍵ごと入れない。
//   Claude からの印は K-1516 が書く記録 mcp.tool_call の行に付く（P4）。口の証跡（ticket.body.restore・ticket.item_restore）は口が書く。
import { toResult } from "../gate.js";
import type { McpTool, ToolResult } from "../types.js";

const TICKET_ID = { type: "string", description: "チケットの id（uuid）" } as const;

/** 1 未満の番号の欄（在る物だけ見る・型の確かめは checkInput が先に済ませている） */
function belowOne(input: Record<string, unknown>, fields: readonly string[]): ToolResult | null {
  const bad = fields.filter((k) => typeof input[k] === "number" && (input[k] as number) < 1);
  if (bad.length === 0) return null;
  return {
    content: [{ type: "text", text: `入力を直してください：${bad.map((k) => `${k}（1 以上の整数）`).join("、")}` }],
    isError: true,
  };
}

/** 渡された欄だけを字にして query に入れる（無い欄は鍵ごと入れない） */
function queryOf(input: Record<string, unknown>, fields: readonly string[]): Record<string, string> {
  return Object.fromEntries(
    fields.filter((k) => input[k] !== undefined && input[k] !== null).map((k) => [k, String(input[k])]),
  );
}

const ticketParams = (input: Record<string, unknown>) => ({ id: String(input["ticket_id"]) });

export const tools: readonly McpTool[] = [
  {
    name: "list_ticket_versions",
    title: "本文の版を読む",
    description:
      "チケットの本文の版の一覧を新しい順に読みます。from と to に版の番号を入れると、その 2 つの版の本文も返します。",
    operationIds: ["listTicketVersions"],
    readOnly: true,
    destructive: false,
    group: "record",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: TICKET_ID,
        from: { type: "integer", description: "比べる前の版の番号（1 以上）" },
        to: { type: "integer", description: "比べる後の版の番号（1 以上）" },
      },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      belowOne(input, ["from", "to"]) ??
      toResult(
        await api("listTicketVersions", { params: ticketParams(input), query: queryOf(input, ["from", "to"]) }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "restore_ticket_version",
    title: "本文を前の版に戻す",
    description:
      "チケットの本文を前の版の中身に戻します（新しい版として足し、前の版は消しません）。current_version には今見ている版の番号を入れます。",
    operationIds: ["restoreTicketVersion"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: "confirm",
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: TICKET_ID,
        version: { type: "integer", description: "戻す先の版の番号（1 以上）" },
        current_version: { type: "integer", description: "今見ている版の番号（1 以上）" },
      },
      required: ["ticket_id", "version", "current_version"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      belowOne(input, ["version", "current_version"]) ??
      toResult(
        await api("restoreTicketVersion", {
          params: { ...ticketParams(input), v: String(input["version"]) },
          body: { current_version: input["current_version"] },
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "list_ticket_item_changes",
    title: "項目の変わりを読む",
    description:
      "チケットの項目（期限・担当など）の変わりの点と、点の間の正味の変わりを読みます。from と to に点の番号を入れると、その間の変わりを返します。",
    operationIds: ["listTicketItemChanges"],
    readOnly: true,
    destructive: false,
    group: "record",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: TICKET_ID,
        from: { type: "integer", description: "前の点の番号（1 以上）" },
        to: { type: "integer", description: "後の点の番号（1 以上）" },
      },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      belowOne(input, ["from", "to"]) ??
      toResult(
        await api("listTicketItemChanges", { params: ticketParams(input), query: queryOf(input, ["from", "to"]) }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "restore_ticket_items",
    title: "項目を前の点に戻す",
    description: "チケットの項目を、点 from の形に戻します（to には今の最新の点の番号を入れます）。",
    operationIds: ["restoreTicketItems"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: "confirm",
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: TICKET_ID,
        from: { type: "integer", description: "戻す先の点の番号（1 以上）" },
        to: { type: "integer", description: "今の最新の点の番号（1 以上）" },
      },
      required: ["ticket_id", "from", "to"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      belowOne(input, ["from", "to"]) ??
      toResult(
        await api("restoreTicketItems", {
          params: ticketParams(input),
          body: { from: input["from"], to: input["to"] },
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "list_ticket_runs",
    title: "実行の記録を読む",
    description:
      "チケットの実行（AI の作業）の記録を新しい順に読みます。止まった実行には止まった理由の種類が付きます。",
    operationIds: ["listTicketRuns"],
    readOnly: true,
    destructive: false,
    group: "record",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: TICKET_ID,
        limit: { type: "integer", description: "読む数" },
        cursor: { type: "string", description: "続きの印（前の答えの物）" },
        sort: { type: "string", description: "並べ方" },
      },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("listTicketRuns", {
          params: ticketParams(input),
          query: queryOf(input, ["limit", "cursor", "sort"]),
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "list_audit_events",
    title: "操作の記録を読む",
    description:
      "会社の操作の記録を新しい順に読みます。管理者は会社の全部、マネージャーは自分のグループの分、メンバーと閲覧のみは自分の操作と見られるチケットの分です。ことば・札・人・チケット・期間で絞れます。",
    operationIds: ["listAuditEvents"],
    readOnly: true,
    destructive: false,
    group: "record",
    card: null, // K-1606：読む・探すだけの道具はカードを出さない（記録のカードは中から list_audit_events を呼ぶ）
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string", description: "探すことば" },
        kind: { type: "string", description: "札（perm・out・device・ai・deleted・ops）" },
        member_id: { type: "string", description: "操作した人の id（uuid）" },
        ticket_id: { type: "string", description: "対象のチケットの id（uuid）" },
        from: { type: "string", description: "この日時から（ISO 8601）" },
        to: { type: "string", description: "この日時まで（ISO 8601）" },
        cursor: { type: "string", description: "続きの印（前の答えの next_cursor）" },
        limit: { type: "integer", description: "読む数（1〜100）" },
      },
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("listAuditEvents", {
          query: queryOf(input, ["q", "kind", "member_id", "ticket_id", "from", "to", "cursor", "limit"]),
        }),
        ctx.openLink("/"),
      ),
  },
];
