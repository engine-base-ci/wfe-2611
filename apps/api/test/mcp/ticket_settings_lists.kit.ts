// v1.0.5 K-1540 の試験（ticket_settings_lists.test.ts・ticket_settings_lists-guard.test.ts）が共にする手助け（K-1540 が持ち込む）。
//   道具の形と土台（K-1516 の mcp.harness.ts）の約束は ticket_settings_lists.test.ts の頭の注。
//   土台のファイルと道具のファイルは準備（beforeAll）で読まない（実装の前の smoke で準備ごと落とさない・F3/leaf-hooks.ts と同じ訳）。
//   s・A・B は useKit の準備が入れる（ES のモジュールの生きた束ね。vitest はファイルごとにモジュールを分ける）
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll } from "vitest";
import type { Fixture, Person } from "../features/fixture.js";
import { startSettings, type Settings, type World } from "../features/F9/settings.harness.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const TOOLS_FILE = join(HERE, "..", "..", "src", "mcp", "tools", "ticket_settings_lists.ts");
const HARNESS_FILE = join(HERE, "mcp.harness.ts");
export const OPENAPI = join(HERE, "..", "..", "..", "..", "08_api", "openapi.yaml");

export interface McpReply {
  isError: boolean;
  status: number;
  code: string | null;
  data: unknown;
  body: Record<string, unknown>;
  text: string;
}
export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
  _meta?: Record<string, unknown>;
}
export interface Mcp {
  call: (who: Person | null, name: string, args: Record<string, unknown>) => Promise<McpReply>;
  list: (who: Person) => Promise<McpToolInfo[]>;
  setGroup: (tenantId: string, group: string, open: boolean) => Promise<void>;
  audits: (
    tenantId: string,
    targetType: string,
  ) => Promise<{ action: string; actor_member_id: string; by_claude: boolean }[]>;
}
export type Req =
  { params?: Record<string, string>; query?: Record<string, string>; body?: unknown } | { invalid: string };
export interface ToolDef {
  name: string;
  description: string;
  group: string;
  readOnly: boolean;
  destructive: boolean;
  card: unknown;
  op: string;
  inputSchema: Record<string, unknown> & { properties?: Record<string, Record<string, unknown>>; required?: string[] };
  request: (args: Record<string, unknown>) => Req;
}

export const READS = ["list_ticket_stages", "list_ticket_priorities", "list_ticket_milestones"];
export const DELETES = ["delete_ticket_stage", "delete_ticket_priority", "delete_ticket_milestone"];
export const NAMES: Record<string, string> = {
  list_ticket_stages: "listTicketStages",
  create_ticket_stage: "createTicketStage",
  update_ticket_stage: "updateTicketStage",
  delete_ticket_stage: "deleteTicketStage",
  reorder_ticket_stages: "reorderTicketStages",
  list_ticket_priorities: "listTicketPriorities",
  create_ticket_priority: "createTicketPriority",
  update_ticket_priority: "updateTicketPriority",
  delete_ticket_priority: "deleteTicketPriority",
  reorder_ticket_priorities: "reorderTicketPriorities",
  list_ticket_milestones: "listTicketMilestones",
  create_ticket_milestone: "createTicketMilestone",
  update_ticket_milestone: "updateTicketMilestone",
  delete_ticket_milestone: "deleteTicketMilestone",
  reorder_ticket_milestones: "reorderTicketMilestones",
};
export const WRITES = Object.keys(NAMES).filter((n) => !READS.includes(n));
export const READ_GROUP = "設定の読み";
export const WRITE_GROUP = "設定の変更";
export const PLAN_TEXT = "いまのプランでは使えません";

export let s: Settings;
export let A: World;
export let B: World;
let mcpP: Promise<Mcp> | null = null;
let toolsP: Promise<ToolDef[]> | null = null;
/** 試験のファイルの頭で 1 回呼ぶ（準備と後片付けを登録する） */
export function useKit(): void {
  beforeAll(async () => {
    s = await startSettings(["ticket-stages-write", "ticket-priorities", "ticket-milestones"]);
    A = await s.world("MCP 設定 A");
    B = await s.world("MCP 設定 B");
  });
  afterAll(async () => {
    await s.close();
  });
}
/** 土台を最初に使う試験の本体で 1 回だけ読む */
export const mcp = (): Promise<Mcp> =>
  (mcpP ??= (async () => ((await import(HARNESS_FILE)) as { mcpOn: (f: Fixture) => Mcp | Promise<Mcp> }).mcpOn(s.f))());
export const toolDefs = (): Promise<ToolDef[]> =>
  (toolsP ??= (async () => [...((await import(TOOLS_FILE)) as { tools: readonly ToolDef[] }).tools])());
export const def = async (name: string): Promise<ToolDef> => (await toolDefs()).find((t) => t.name === name)!;
export const fresh = (): Promise<World> => s.world("MCP 設定 一時");
export const call = async (who: Person | null, name: string, args: Record<string, unknown> = {}): Promise<McpReply> =>
  (await mcp()).call(who, name, args);
export const field = (r: McpReply): unknown => (r.body["details"] as { field: string }[] | undefined)?.[0]?.field;

export interface Row {
  id: string;
  key?: string | null;
  name: string;
  position: number;
  ticket_count?: number | null;
  color_key?: string;
  dir?: string;
  reason_required?: boolean;
  due_on?: string;
  description?: string | null;
  lock?: string | null;
}
export const apiList = async (w: World, path: string, who: Person = w.admin): Promise<Row[]> =>
  ((await s.json(await s.call(who, "GET", path))).data ?? []) as Row[];
export const stages = (w: World) => apiList(w, "/ticket_stages");
export const prios = (w: World) => apiList(w, "/ticket_priorities");
export const miles = (w: World) => apiList(w, "/ticket_milestones");
export const idOf = (rows: Row[], key: string): string => rows.find((r) => r.key === key)!.id;
export const auditCount = (w: World) => s.n("select count(*) n from audit_events where tenant_id = $1", [w.tenantId]);
export const ticketWith = (w: World, o: { stage?: string; priority?: string; milestone?: string | null }) =>
  s.one(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, created_by, updated_by, priority, milestone_id)
     values ($1, $2, '', (select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null limit 1),
             coalesce($4::uuid, (select id from ticket_stages where tenant_id = $1 and key = 'todo' and deleted_at is null)),
             '請求書を送る', $3, $3, $3, coalesce($5, 'mid'), $6) returning id`,
    [w.tenantId, w.rootScope, w.member.id, o.stage ?? null, o.priority ?? null, o.milestone ?? null],
  );
export const addMile = async (w: World, name: string): Promise<string> =>
  ((await call(w.admin, "create_ticket_milestone", { name, due_on: "2026-12-25" })).data as Row).id;
