// K-1526「MCP の道具（M1・13 個）：チケット本体」の試験の土台（k1526-tools-tickets.test.ts・k1526-tools-tickets-write.test.ts が使う・800 行の上限で 2 つに分けた）。
// 道具の形・答えの形・ctx の作り方は k1526-tools-tickets.test.ts の頭の注。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll } from "vitest";
import { ENDPOINTS } from "@kaname/contracts";
import type { HookDeps, HookModule } from "../../src/hooks/registry.js";
import { ticketHooks } from "../../src/hooks/tickets.js";
import { makeFixture, type Fixture, type Person } from "../features/fixture.js";
import type { World } from "../features/F4/change-log.harness.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..", "..", "src");
let f: Fixture;

/** 試験のファイルの頭で 1 回呼ぶ（ファイルごとに本物の DB の土台を立てる） */
export function setupKit(): void {
  beforeAll(async () => {
    f = await makeFixture([ticketHooks]);
  }, 60_000);
  afterAll(async () => {
    await f?.close();
  });
}
/** 土台（beforeAll の後に読む） */
export const fx = (): Fixture => f;

export type Json = Record<string, unknown>;
export interface Reply {
  status: number;
  body: unknown;
}
/** K-1516 の ApiCall（params・query・body）。headers は冪等の鍵（idempotency-key）だけのためにこの葉が K-1516 に足しを頼んだ欄（writers-ask） */
export interface CallReq {
  params?: Record<string, string>;
  query?: Record<string, string | string[]>;
  body?: unknown;
  headers?: Record<string, string>;
}
export type CallApi = (operationId: string, req?: CallReq) => Promise<Reply>;
/** K-1516 の ToolContext */
export interface Ctx {
  tenantId: string;
  memberId: string;
  clientName: string;
  openLink: (path: string) => string;
}
export interface Result {
  isError?: boolean;
  structuredContent?: Json;
  content?: { type: string; text?: string }[];
  _meta?: Json;
}
export interface JsonProp {
  type?: string;
  enum?: readonly unknown[];
  items?: JsonProp;
  description?: string;
}
export interface JsonSchema {
  type: "object";
  properties: Record<string, JsonProp>;
  required?: readonly string[];
  additionalProperties?: false;
}
/** K-1516 の McpTool */
export interface Tool {
  name: string;
  title: string;
  description: string;
  operationIds: readonly string[];
  readOnly: boolean;
  destructive: boolean;
  group: string;
  card: string | null;
  visibility?: readonly string[];
  inputSchema: JsonSchema;
  run: (input: Record<string, unknown>, api: CallApi, ctx: Ctx) => Promise<Result>;
}

const HOOK_FILES = [
  "ticket-update",
  "ticket-body",
  "approve-complete",
  "ticket-delete",
  "ticket-delete-preview",
  "ticket-restore",
  "ticket-links",
];
let TOOLS: readonly Tool[] = [];
let loaded = false;
export async function ready(): Promise<void> {
  if (loaded) return;
  const d = { appPool: f.pool, config: { env: "test", webBaseUrl: "https://app.kaname.test" } } as unknown as HookDeps;
  for (const name of HOOK_FILES) {
    const m = (await import(join(SRC, "hooks", `${name}.ts`))) as { register: HookModule };
    Object.assign(f.hooks, m.register.make(d));
  }
  TOOLS = ((await import(join(SRC, "mcp", "tools", "tickets.ts"))) as { tools: readonly Tool[] }).tools;
  loaded = true;
}
export const tool = (name: string): Tool => {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) throw new Error(`道具が無い：${name}`);
  return t;
};

/** 本物の口を中で呼ぶ api（その人のログインで・K-1516 の callApi と同じ形）。呼んだ operationId を順に控える */
export function apiOf(p: Person, seen: string[] = []): CallApi {
  return async (operationId, req = {}) => {
    seen.push(operationId);
    const e = ENDPOINTS.find((x) => x.operationId === operationId);
    if (!e) throw new Error(`契約に無い口：${operationId}`);
    let path = e.path.replace(/^\/api\/v1/, "");
    for (const [k, v] of Object.entries(req.params ?? {}))
      path = path.replace(`:${k}`, encodeURIComponent(v)).replace(`{${k}}`, encodeURIComponent(v));
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(req.query ?? {}))
      for (const one of Array.isArray(v) ? v : [v]) qs.append(k, one);
    const r = await f.req(e.method, `${path}${qs.size ? `?${qs}` : ""}`, {
      ...(req.body === undefined ? {} : { body: req.body }),
      headers: { ...p.auth, ...(req.headers ?? {}) },
    });
    const text = await r.text();
    const parse = (): unknown => {
      try {
        return text ? (JSON.parse(text) as unknown) : null;
      } catch {
        return null;
      }
    };
    return { status: r.status, body: parse() };
  };
}
export const ctxOf = (p: Person): Ctx => ({
  tenantId: p.tenantId,
  memberId: p.id,
  clientName: "Claude",
  openLink: (path) => `https://app.kaname.test${path}`,
});
/** 道具を走らせる（入力の形の確かめは K-1516 の tools/call が先に済ませる＝この試験は形に合う入力だけを渡す） */
export const run = (t: Tool, p: Person, input: Json, seen?: string[]): Promise<Result> =>
  t.run(input, apiOf(p, seen), ctxOf(p));
export const sc = (r: Result): Json => (r.structuredContent ?? {}) as Json;
/** 断りの structuredContent（K-1516 の toResult：{ status, code }） */
export const errOf = (r: Result): Json => sc(r);
export const textOf = (r: Result): string => (r.content ?? []).map((c) => c.text ?? "").join("\n");
/** 下書きの structuredContent.draft（K-1531 と同じ形：{ tool, input, …, draft_token }） */
export const draftOf = (r: Result): Json => (sc(r)["draft"] ?? {}) as Json;
export const tokenOf = (r: Result): string => String(draftOf(r)["draft_token"] ?? "");
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const toWide = (s: string): string =>
  s.replace(/[!-~]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0xfee0));

export async function rowOf(id: string): Promise<Json | undefined> {
  return (await f.admin.query<Json>("select * from tickets where id = $1", [id])).rows[0];
}
export async function countTitle(tenantId: string, title: string): Promise<number> {
  return (
    await f.admin.query<{ n: number }>("select count(*)::int as n from tickets where tenant_id = $1 and title = $2", [
      tenantId,
      title,
    ])
  ).rows[0]!.n;
}
export async function viewer(w: World, scope: string = w.root): Promise<Person> {
  return f.person(w.tenantId, scope, { name: "見るだけの人", ticketAbility: "view" });
}
/** 高本（boss）から見えないグループ：会社の根（w.root）の木の外に置く（parent_id なしの別の頂点）。
 *  w.root の下に置くと、席の層とその下が見える（visible_scopes・0002_access_control.sql）ので見えてしまう。
 *  見えないチケットは担当を空（mkTicket の assignee: null）にする（担当＝自分でも見える・app.ticket_visible・0102_ticket_list.sql） */
export async function hiddenScope(w: World): Promise<string> {
  return (
    await f.admin.query<{ id: string }>(
      "insert into scopes (tenant_id, name, ticket_prefix, parent_id) values ($1, '秘書室', 'HS', null) returning id",
      [w.tenantId],
    )
  ).rows[0]!.id;
}
export const nextDay = (n: number): string => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
export const createInput = (w: World, title: string): Json => ({
  scope_id: w.root,
  kind_id: w.kindId,
  title,
  assignee_member_id: w.boss.id,
  due_on: nextDay(10),
});
export async function setDue(id: string, due: string): Promise<void> {
  await f.admin.query("update tickets set due_on = $2 where id = $1", [id, due]);
}

// 道具の表（mcp-tools.md の M1・answer=ce184b1a0f0d）。並びも、この順。group は K-1516 の TOGGLE_GROUPS の鍵（view 見る・create 作る・update 更新）・card は CARD_NAMES
export const TABLE: readonly {
  name: string;
  readOnly: boolean;
  destructive: boolean;
  group: string;
  card: string | null;
  operationIds: readonly string[];
}[] = [
  {
    name: "list_tickets",
    readOnly: true,
    destructive: false,
    group: "view",
    card: null, // K-1606：読むだけの道具はカードを出さない（前は list）
    operationIds: ["listTickets"],
  },
  {
    name: "get_ticket",
    readOnly: true,
    destructive: false,
    group: "view",
    card: null, // K-1606：読むだけの道具はカードを出さない（前は ticket）
    operationIds: ["getTicket", "listTickets"], // K-1603：直の子の並びを一覧の口で 1 回読む
  },
  {
    name: "create_ticket",
    readOnly: false,
    destructive: false,
    group: "create",
    card: "confirm",
    // K-1608：下書きの名前の表（draft.labels）のために人の一覧 listMembers を足した
    operationIds: [
      "createTicket",
      "createTicketImport",
      "getTicketImport",
      "commitTicketImport",
      "listScopes",
      "listMembers",
    ],
  },
  {
    name: "update_ticket",
    readOnly: false,
    destructive: false,
    group: "update",
    card: "confirm",
    // K-1608：使っていない bulkUpdateTickets を外し、下書きの名前の表（draft.labels）のための一覧の口を足した
    operationIds: [
      "updateTicket",
      "previewTicketKindChange",
      "getTicket",
      "listScopes",
      "listTicketKinds",
      "listTicketStages",
      "listTicketPriorities",
      "listTicketMilestones",
    ],
  },
  {
    name: "update_ticket_body",
    readOnly: false,
    destructive: false,
    group: "update",
    card: "confirm",
    operationIds: ["updateTicketBody"],
  },
  {
    name: "complete_ticket",
    readOnly: false,
    destructive: false,
    group: "update",
    card: "confirm",
    operationIds: ["completeTicket", "getTicket"],
  },
  {
    name: "delete_ticket",
    readOnly: false,
    destructive: true,
    group: "update",
    card: "confirm",
    operationIds: ["deleteTicket", "previewTicketDelete"],
  },
  {
    name: "restore_ticket",
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    operationIds: ["restoreTicket"],
  },
  {
    name: "list_ticket_links",
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    operationIds: ["listTicketLinks"],
  },
  {
    name: "create_ticket_link",
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    operationIds: ["createTicketLink"],
  },
  {
    name: "delete_ticket_link",
    readOnly: false,
    destructive: true,
    group: "update",
    card: null,
    operationIds: ["deleteTicketLink"],
  },
  {
    name: "list_ticket_references",
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    operationIds: ["listTicketReferences"],
  },
  {
    name: "add_ticket_attachment",
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    operationIds: ["createTicketAttachment"],
  },
];

/** 読んだ道具の並び（ready の後） */
export const tools = (): readonly Tool[] => TOOLS;
