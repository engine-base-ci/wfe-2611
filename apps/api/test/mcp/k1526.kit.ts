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
export interface CallReq {
  params?: Record<string, string>;
  query?: Record<string, string | string[]>;
  body?: unknown;
  headers?: Record<string, string>;
}
export interface Ctx {
  call: (operationId: string, req?: CallReq) => Promise<Reply>;
  webUrl: string;
}
export interface Result {
  isError?: boolean;
  structuredContent?: Json;
  content?: { type: string; text?: string }[];
  _meta?: Json;
}
export interface Schema {
  safeParse: (v: unknown) => { success: boolean; data?: unknown };
  parse: (v: unknown) => unknown;
}
export interface Tool {
  name: string;
  title: string;
  description: string;
  input: Schema;
  readOnly: boolean;
  destructive: boolean;
  group: string;
  card: string | null;
  ops: readonly string[];
  run: (ctx: Ctx, input: never) => Promise<Result>;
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

/** 本物の口を中で呼ぶ ctx（その人のログインで）。呼んだ operationId を順に控える */
export function ctxOf(p: Person, seen: string[] = []): Ctx {
  return {
    webUrl: "https://app.kaname.test",
    call: async (operationId, req = {}) => {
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
      return { status: r.status, body: text ? (JSON.parse(text) as unknown) : null };
    },
  };
}
/** 入力を道具の形で読んでから走らせる（形の外は parse が投げる） */
export const run = (t: Tool, p: Person, raw: unknown, seen?: string[]): Promise<Result> =>
  t.run(ctxOf(p, seen), t.input.parse(raw) as never);
export const sc = (r: Result): Json => (r.structuredContent ?? {}) as Json;
export const errOf = (r: Result): Json => (sc(r)["error"] ?? {}) as Json;
export const tokenOf = (r: Result): string => String((r._meta ?? {})["kaname/draft_token"] ?? "");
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
export async function hiddenScope(w: World): Promise<string> {
  return (
    await f.admin.query<{ id: string }>(
      "insert into scopes (tenant_id, name, ticket_prefix, parent_id) values ($1, '秘書室', 'HS', $2) returning id",
      [w.tenantId, w.root],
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

// 道具の表（mcp-tools.md の M1・answer=ce184b1a0f0d）。並びも、この順
export const TABLE: readonly {
  name: string;
  readOnly: boolean;
  destructive: boolean;
  group: string;
  card: string | null;
  ops: readonly string[];
}[] = [
  {
    name: "list_tickets",
    readOnly: true,
    destructive: false,
    group: "見る",
    card: "ui://kaname/list",
    ops: ["listTickets"],
  },
  {
    name: "get_ticket",
    readOnly: true,
    destructive: false,
    group: "見る",
    card: "ui://kaname/one",
    ops: ["getTicket"],
  },
  {
    name: "create_ticket",
    readOnly: false,
    destructive: false,
    group: "作る",
    card: "ui://kaname/confirm",
    ops: ["createTicket", "createTicketImport", "getTicketImport", "commitTicketImport"],
  },
  {
    name: "update_ticket",
    readOnly: false,
    destructive: false,
    group: "更新",
    card: "ui://kaname/confirm",
    ops: ["updateTicket", "bulkUpdateTickets", "previewTicketKindChange"],
  },
  {
    name: "update_ticket_body",
    readOnly: false,
    destructive: false,
    group: "更新",
    card: "ui://kaname/confirm",
    ops: ["updateTicketBody"],
  },
  {
    name: "complete_ticket",
    readOnly: false,
    destructive: false,
    group: "更新",
    card: "ui://kaname/confirm",
    ops: ["completeTicket"],
  },
  {
    name: "delete_ticket",
    readOnly: false,
    destructive: true,
    group: "更新",
    card: "ui://kaname/confirm",
    ops: ["deleteTicket", "previewTicketDelete"],
  },
  { name: "restore_ticket", readOnly: false, destructive: false, group: "更新", card: null, ops: ["restoreTicket"] },
  {
    name: "list_ticket_links",
    readOnly: true,
    destructive: false,
    group: "見る",
    card: null,
    ops: ["listTicketLinks"],
  },
  {
    name: "create_ticket_link",
    readOnly: false,
    destructive: false,
    group: "更新",
    card: null,
    ops: ["createTicketLink"],
  },
  {
    name: "delete_ticket_link",
    readOnly: false,
    destructive: true,
    group: "更新",
    card: null,
    ops: ["deleteTicketLink"],
  },
  {
    name: "list_ticket_references",
    readOnly: true,
    destructive: false,
    group: "見る",
    card: null,
    ops: ["listTicketReferences"],
  },
  {
    name: "add_ticket_attachment",
    readOnly: false,
    destructive: false,
    group: "更新",
    card: null,
    ops: ["createTicketAttachment"],
  },
];

/** 読んだ道具の並び（ready の後） */
export const tools = (): readonly Tool[] => TOOLS;
