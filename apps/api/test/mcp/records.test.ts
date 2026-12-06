// K-1529「MCP の道具（M4・6 個）：記録」の試験（本物の DB・本物の行の守り・MCP の口 /mcp を JSON-RPC で叩く）。
//   行 ID（K1529-API-…）は 11_tickets/K-1529.md の表と 1 対 1。道具の本体は apps/api/src/mcp/tools/records.ts（export const tools）。
//   道具は今の口を中で呼ぶだけ（K-1516 の形）なので、答えの中身は同じ人が画面の口（/api/v1/…）で読んだ答えと同じかで見る。
//   土台は K-1516 の apps/api/test/mcp/mcp.harness.ts の mcpWorld 1 つ（PM14 の決め P1）：
//     mcpWorld(f, tenantId, people, { tools, hooks, limits }) → { rpc("tools/list"), call(name, args, who), plan.closed, audits(), m }
//       call の答えは JSON-RPC のまま（resultOf で result）。プランを閉じるのは plan.closed.add(<まとまりの鍵>)・記録 mcp.tool_call は audits()
//       hooks（本物の口の振る舞いを差す）は mcpWorld にまだ無い → 紙 .ticket-flow/out/v1.0.5/fix/harness-needs.md（K-1516 の直し手が足す）
//   チケット・本文の版・項目の変更の行は K-432 の土台 ticket-body.harness.ts で DB に直に入れる。画面の口との比べもこの土台の call で叩く。
//   人の文脈の role はどれも member（本番の閲覧のみも member で来る）。会社の役は tenant_memberships・scope_memberships だけで付ける。
//   src のモジュール（道具・カードの名前）は it の中で動的 import で読む（準備で読んで準備ごと落とさない・answer=8f745003d023）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { KanameError } from "@kaname/errors";
import { withTenant, type TenantContext } from "@kaname/db/context";
import type { Hook } from "../../src/contract/deps.js";
import type { HookDeps, HookModule } from "../../src/hooks/registry.js";
import { setupBody, docOf, type Json, type Person, type World } from "../features/F4/ticket-body.harness.js";
import { jstDay } from "../jst-clock.js";
import { mcpWorld, resultOf, SRC, type Any, type World as McpWorld } from "./mcp.harness.js";

const HOOK_FILES = ["ticket-versions", "ticket-item-restore", "ticket-update", "audit", "delegate", "stopped"] as const;
const h = setupBody(HOOK_FILES);
const f = () => h.f;
const HOOKS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "hooks");
const OPS = [
  "listTicketVersions",
  "restoreTicketVersion",
  "listTicketItemChanges",
  "restoreTicketItems",
  "listTicketRuns",
  "listAuditEvents",
];
/** MCP の口のアプリの 1 分あたりの上限（試験が混ざらない大きさ） */
const LIMITS: Record<string, number> = Object.fromEntries(OPS.map((op) => [op, 100_000]));

const NAMES = [
  "list_ticket_versions",
  "restore_ticket_version",
  "list_ticket_item_changes",
  "restore_ticket_items",
  "list_ticket_runs",
  "list_audit_events",
] as const;
const READS = ["list_ticket_versions", "list_ticket_item_changes", "list_ticket_runs", "list_audit_events"] as const;
const RESTORES = ["restore_ticket_version", "restore_ticket_items"] as const;
const PLAN_OFF = "いまのプランでは使えません";
/** K-1516 の toResult が 404 を写す決まった文（題名・番号を出さない） */
const NOT_FOUND = "見つかりません（消されたか、見る権限がありません）";
const msg = (code: string) => new KanameError(code).entry.message;

/** 本物の口の振る舞い（setupBody と同じ hooks のファイル）を MCP の口のアプリに差す */
async function hooksOf(): Promise<Record<string, Hook>> {
  const hooks: Record<string, Hook> = {};
  for (const file of HOOK_FILES) {
    const m = (await import(join(HOOKS_DIR, `${file}.ts`))) as { register: HookModule };
    Object.assign(hooks, m.register.make({ appPool: f().pool } as unknown as HookDeps));
  }
  return hooks;
}
/** records.ts の道具の並び（it の中で読む） */
const recordTools = async (): Promise<Any[]> =>
  ((await import(join(SRC, "tools", "records.ts"))) as { tools: Any[] }).tools;
/** この会社の人で MCP の口を付けたアプリ（1 回だけ作る） */
let world: McpWorld | null = null;
const mcpOf = async (people: readonly Person[], limits: Record<string, number>): Promise<McpWorld> => {
  const tools = await recordTools();
  return mcpWorld(f(), w.tenantId, people, { tools: () => [...tools], hooks: await hooksOf(), limits } as Any);
};
const mcp = async (): Promise<McpWorld> =>
  (world ??= await mcpOf(
    [w.writer, w.assignee, w.viewer, w.outsider, admin, mgr, worker, other, viewer, req0],
    LIMITS,
  ));
interface Out {
  isError: boolean;
  text: string;
  structured: Record<string, unknown> | undefined;
}
/** tools/call の答え（isError・content の字をつないだ物・structuredContent） */
const toOut = (j: Record<string, unknown>): Out => {
  const r = resultOf(j);
  return {
    isError: r["isError"] === true,
    text: ((r["content"] as { text?: string }[] | undefined) ?? []).map((c) => c.text ?? "").join(""),
    structured: r["structuredContent"] as Record<string, unknown> | undefined,
  };
};
const call = async (who: Person, name: string, args: Record<string, unknown> = {}): Promise<Out> =>
  toOut(await (await mcp()).call(name, args, who));
/** tools/list の道具 */
const listTools = async (who: Person): Promise<Record<string, Any>[]> =>
  resultOf(await (await mcp()).rpc("tools/list", undefined, who))["tools"] as Record<string, Any>[];
/** その道具の記録 mcp.tool_call の行（K-1516 が書く・Claude からの印） */
const toolCalls = async (name: string) => (await (await mcp()).audits()).filter((r) => r["target_id"] === name);

let w: World;
let JD: string, CS: string;
let admin: Person, mgr: Person, worker: Person, other: Person, viewer: Person, req0: Person;
let tJD: string, tCS: string, tGone: string;
const E: Record<string, string> = {};

const one = async (sql: string, p: unknown[] = []) => (await f().admin.query<{ v: string }>(sql, p)).rows[0]!.v;
const count = (sql: string, p: unknown[] = []) => h.count(sql, p);
/** 会社の役（tenant_memberships）とグループの役（scope_memberships）を入れる */
async function joinAs(p: Person, role: string, scope: string, groupRole = "member"): Promise<void> {
  await f().admin.query(
    "insert into tenant_memberships (tenant_id, member_id, role, status) values ($1, $2, $3, 'active')",
    [p.tenantId, p.id, role],
  );
  await f().admin.query(
    `insert into scope_memberships (tenant_id, scope_id, member_id, role, is_primary) values ($1, $2, $3, $4, true)
     on conflict (member_id, scope_id) do update set role = excluded.role, deleted_at = null`,
    [p.tenantId, scope, p.id, groupRole],
  );
}
const scopeOf = (name: string, prefix: string) =>
  one("insert into scopes (tenant_id, parent_id, name, ticket_prefix) values ($1, $2, $3, $4) returning id as v", [
    w.tenantId,
    w.rootScope,
    name,
    prefix,
  ]);
const ticketIn = async (scope: string, title: string) => {
  const stage = await one(
    "select id as v from ticket_stages where tenant_id = $1 and key = 'todo' and deleted_at is null",
    [w.tenantId],
  );
  return one(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, due_on, created_by, updated_by)
     values ($1, $2, '', $3, $4, $5, $6, $7, $7) returning id as v`,
    [w.tenantId, scope, w.kindId, stage, title, jstDay(30), admin.id],
  );
};
async function ev(o: {
  actor: Person | null;
  action: string;
  type?: string;
  target?: string | null;
  payload?: object;
  sec: number;
}) {
  return one(
    `insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, payload, occurred_at)
     values ($1, $2, 'member', $3, $4, $5, $6, now() - make_interval(secs => $7)) returning id as v`,
    [w.tenantId, o.actor?.id ?? null, o.action, o.type ?? "tickets", o.target ?? null, o.payload ?? {}, 1000 - o.sec],
  );
}
/** 画面の口で同じ人が読んだ答え（体のまま） */
const web = async (p: Person, path: string) => (await h.json(await h.call(p, "GET", path))) as Json;
const entryIds = (x: unknown) => ((x as { data: { entries: { id: string }[] } }).data.entries ?? []).map((e) => e.id);
const sorted = (a: string[]) => [...a].sort();

beforeAll(async () => {
  w = await h.world("K1529");
  JD = await scopeOf("受託開発", "JD");
  CS = await scopeOf("サポート", "CS");
  // 人の文脈の role は渡さない（member）。会社の役は joinAs の tenant_memberships・scope_memberships だけ（audit-list.test.ts の make と同じ）
  admin = await f().person(w.tenantId, w.rootScope, { name: "高本 聖斗", ticketAbility: "edit" });
  await joinAs(admin, "admin", w.rootScope, "manager");
  mgr = await f().person(w.tenantId, CS, { name: "佐藤 花子", ticketAbility: "edit" });
  await joinAs(mgr, "manager", CS, "manager");
  worker = await f().person(w.tenantId, JD, { name: "鈴木 一郎", ticketAbility: "edit" });
  await joinAs(worker, "member", JD);
  other = await f().person(w.tenantId, CS, { name: "田中 美咲", ticketAbility: "edit" });
  await joinAs(other, "member", CS);
  viewer = await f().person(w.tenantId, JD, { name: "山口 健", ticketAbility: "view" });
  await joinAs(viewer, "viewer", JD, "viewer");
  req0 = await f().person(w.tenantId, w.rootScope, { name: "先方の人" });
  await joinAs(req0, "requester", w.rootScope);
  tJD = await ticketIn(JD, "受託の請求");
  tCS = await ticketIn(CS, "サポートの返事");
  tGone = await ticketIn(JD, "消したチケット");
  // 記録の行（新しい順に s の大きい物が後）
  E["mine"] = await ev({ actor: worker, action: "tickets.update", target: tJD, sec: 10 }); // 自分の操作・見えるチケット
  E["mineCS"] = await ev({ actor: worker, action: "ticket_message.create", target: tCS, sec: 20 }); // 自分の操作・見えないチケット
  E["otherJD"] = await ev({ actor: other, action: "tickets.update", target: tJD, sec: 30 }); // 他人の操作・見えるチケット
  E["otherCS"] = await ev({ actor: other, action: "tickets.update", target: tCS, sec: 40 }); // 他人の操作・見えないチケット
  E["perm"] = await ev({
    actor: admin,
    action: "member.role_change",
    type: "members",
    target: worker.id,
    payload: { scope_id: JD, from: "manager", to: "member" },
    sec: 50,
  }); // 管理者の操作（人が対象）
  // Claude から：K-1516 が書く記録 mcp.tool_call の形（target_type mcp_tool・target_id は道具の名前・payload ちょうど 4 つの鍵・PM14 の決め P4）
  E["claude"] = await ev({
    actor: worker,
    action: "mcp.tool_call",
    type: "mcp_tool",
    target: "restore_ticket_version",
    payload: {
      via: "claude",
      client_id: "https://claude.ai/oauth/claude-code-client-metadata",
      client_name: "Claude",
      operations: [{ operation_id: "restoreTicketVersion", status: 200 }],
    },
    sec: 60,
  });
  E["gone"] = await ev({ actor: admin, action: "tickets.delete", target: tGone, sec: 70 }); // 消したチケット（他人が消した）
  await f().admin.query("update tickets set deleted_at = now() where id = $1", [tGone]);
}, 60_000);

/** 版 1〜3 の本文を持つチケット（書ける人は w.writer・JD でなく根のグループ） */
const history = async () => {
  const t = await h.ticket(w);
  await h.seedBody(t.id, [docOf("月末の請求を出す"), docOf("佐藤の直し"), docOf("鈴木の直し")], {
    by: [w.writer, w.assignee, w.writer],
  });
  return t.id;
};
/** 期限が 30 日後 → 40 日後に変わった履歴を持つチケット（点 1〜2） */
const dueMoved = async () => {
  const t = await h.ticket(w);
  await f().admin.query("update tickets set due_on = $2 where id = $1", [t.id, jstDay(40)]);
  await h.seedChange(t.id, [{ field: "due_on", from: jstDay(30), to: jstDay(40), note: "延ばす" }], w.writer);
  return t.id;
};
const dueOf = async (id: string) => one("select to_char(due_on, 'YYYY-MM-DD') as v from tickets where id = $1", [id]);
const runIn = (ticket: string, status: string, ago: number) =>
  one(
    `insert into action_runs (tenant_id, scope_id, ticket_id, phase, status_id, started_at, created_at, created_by)
     values ($1, $2, $3, 'make', $4, now() - make_interval(secs => $5), now() - make_interval(secs => $5), $6) returning id as v`,
    [w.tenantId, w.rootScope, ticket, status, ago, w.writer.id],
  );

describe("K-1529 MCP の道具：記録（M4）", () => {
  it("K1529-API-001 道具の型：records.ts は 6 つちょうど・まとまり（record／update）とカード（log／confirm／null）・tools/list に 6 つが題・読むだけ・戻せないの印・カードつきで並ぶ", async () => {
    const tools = await recordTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...NAMES].sort());
    const def = new Map(tools.map((t) => [t.name as string, t]));
    for (const n of READS) expect(def.get(n)!.group, n).toBe("record");
    for (const n of RESTORES) expect(def.get(n)!.group, n).toBe("update");
    expect(def.get("list_audit_events")!.card).toBe("log");
    for (const n of RESTORES) expect(def.get(n)!.card, n).toBe("confirm");
    for (const n of ["list_ticket_versions", "list_ticket_item_changes", "list_ticket_runs"])
      expect(def.get(n)!.card ?? null, n).toBeNull();
    // 識別子の欄は checkInput に任せる印として description に「uuid」（PM14 の決め P13 の足し）
    for (const n of NAMES) {
      const props = (def.get(n)!.inputSchema?.properties ?? {}) as Record<string, { description?: string }>;
      for (const k of ["ticket_id", "member_id"].filter((x) => x in props)) {
        expect(props[k]!.description ?? "", `${n}.${k}`).toMatch(/uuid/i);
      }
    }
    expect(Object.keys(def.get("list_audit_events")!.inputSchema?.properties ?? {})).toContain("member_id");
    const CARD_URIS = (await mcp()).m.uris.CARD_URIS as Record<string, string>;
    const list = await listTools(w.writer);
    const by = new Map(list.map((t) => [t["name"] as string, t]));
    for (const n of NAMES) {
      const t = by.get(n);
      expect(t, n).toBeDefined();
      expect(t!["title"] ?? "", n).toMatch(/[ぁ-んァ-ン一-龥]/);
      expect(t!["annotations"]?.destructiveHint ?? false, n).toBe(false);
    }
    for (const n of READS) expect(by.get(n)!["annotations"]?.readOnlyHint, n).toBe(true);
    for (const n of RESTORES) expect(by.get(n)!["annotations"]?.readOnlyHint ?? false, n).toBe(false);
    const uri = (n: string) => (by.get(n)!["_meta"] as { ui?: { resourceUri?: string } } | undefined)?.ui?.resourceUri;
    expect(uri("list_audit_events")).toBe(CARD_URIS["log"]);
    expect(uri("restore_ticket_version")).toBe(CARD_URIS["confirm"]);
    expect(uri("restore_ticket_items")).toBe(CARD_URIS["confirm"]);
    for (const n of ["list_ticket_versions", "list_ticket_item_changes", "list_ticket_runs"])
      expect(uri(n), n).toBeUndefined();
    // 戻す 2 つは Claude がそのまま呼べる（カードの中だけの道具にしない）
    for (const n of RESTORES) {
      const vis = (by.get(n)!["_meta"] as { ui?: { visibility?: string[] } } | undefined)?.ui?.visibility;
      expect(vis === undefined || vis.includes("model"), n).toBe(true);
    }
  });

  it("K1529-API-002 プラン：まとまり record（記録）を閉じると読む 4 つは「いまのプランでは使えません（記録）」で何も返さない・戻す 2 つは閉じない", async () => {
    const id = await history();
    const m = await mcp();
    m.plan.closed.add("record");
    try {
      for (const n of READS) {
        const r = await call(
          n === "list_audit_events" ? admin : w.writer,
          n,
          n === "list_audit_events" ? {} : { ticket_id: id },
        );
        expect(r.isError, n).toBe(true);
        expect(r.text, n).toBe(`${PLAN_OFF}（記録）`);
        expect(r.structured?.["data"], n).toBeUndefined();
      }
      const ok = await call(w.writer, "restore_ticket_version", { ticket_id: id, version: 1, current_version: 3 });
      expect(ok.isError).toBe(false);
    } finally {
      m.plan.closed.delete("record");
    }
  });

  it("K1529-API-003 プラン：まとまり update（更新）を閉じると戻す 2 つは断り、版も項目も変わらず記録の行も増えない・読む 4 つは閉じない", async () => {
    const id = await history();
    const due = await dueMoved();
    const audits0 = await count("select count(*) as n from audit_events where tenant_id = $1", [w.tenantId]);
    const m = await mcp();
    m.plan.closed.add("update");
    try {
      const a = await call(w.writer, "restore_ticket_version", { ticket_id: id, version: 1, current_version: 3 });
      const b = await call(w.writer, "restore_ticket_items", { ticket_id: due, from: 1, to: 2 });
      for (const r of [a, b]) {
        expect(r.isError).toBe(true);
        expect(r.text).toBe(`${PLAN_OFF}（更新）`);
      }
      expect((await h.versionRows(id)).length).toBe(3);
      expect(await dueOf(due)).toBe(jstDay(40));
      expect(await count("select count(*) as n from audit_events where tenant_id = $1", [w.tenantId])).toBe(audits0);
      expect((await call(w.writer, "list_ticket_versions", { ticket_id: id })).isError).toBe(false);
    } finally {
      m.plan.closed.delete("update");
    }
  });
});

describe("list_ticket_versions・restore_ticket_version（本文の版）", () => {
  it("K1529-API-004 版を読む：答えは画面の口 GET /tickets/:id/versions と同じ（新しい順 3・2・1・from と to の text・meta.can_restore）", async () => {
    const id = await history();
    const r = await call(w.writer, "list_ticket_versions", { ticket_id: id });
    expect(r.isError).toBe(false);
    expect(r.structured).toEqual(await web(w.writer, `/tickets/${id}/versions`));
    expect((r.structured as { data: { versions: { version: number }[] } }).data.versions.map((v) => v.version)).toEqual(
      [3, 2, 1],
    );
    const ft = await call(w.writer, "list_ticket_versions", { ticket_id: id, from: 1, to: 3 });
    expect(ft.structured).toEqual(await web(w.writer, `/tickets/${id}/versions?from=1&to=3`));
  });

  it("K1529-API-005 表記ゆらぎ：ticket_id の大文字・前後の空白は、K-1516 の checkInput が空白を外し大文字を小文字にそろえる（P5・P13・同じ答え）。戻すも通る", async () => {
    const id = await history();
    const want = await web(w.writer, `/tickets/${id}/versions?from=1&to=3`);
    const r = await call(w.writer, "list_ticket_versions", { ticket_id: `  ${id.toUpperCase()} `, from: 1, to: 3 });
    expect(r.isError).toBe(false);
    expect(r.structured).toEqual(want);
    const v = await call(w.writer, "restore_ticket_version", {
      ticket_id: ` ${id.toUpperCase()}`,
      version: 1,
      current_version: 3,
    });
    expect(v.isError).toBe(false);
    expect((await h.versionRows(id)).length).toBe(4);
  });

  it("K1529-API-006 入力の誤り：版・点が 0・負は 4 つの道具とも道具が、小数・数でない字は checkInput が、口を呼ばずに欄の名前つきで断る。uuid でない ticket_id（EG-1）は checkInput の 422", async () => {
    const id = await history();
    const bad: Record<string, unknown>[] = [
      { ticket_id: id, from: 0 },
      { ticket_id: id, to: -1 },
      { ticket_id: id, from: 1.5 },
      { ticket_id: id, to: "三" },
    ];
    for (const a of bad) {
      const r = await call(w.writer, "list_ticket_versions", a);
      expect(r.isError, JSON.stringify(a)).toBe(true);
      expect(r.text, JSON.stringify(a)).toMatch(/from|to/);
    }
    const eg = await call(w.writer, "list_ticket_versions", { ticket_id: "EG-1" });
    expect(eg.isError).toBe(true);
    expect(eg.structured).toMatchObject({ status: 422, code: "VALIDATION_ERROR" });
    const r = await call(w.writer, "restore_ticket_version", { ticket_id: id, version: 1 });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("current_version");
    // list_ticket_versions 以外の 3 つも、1 未満は道具が口を呼ばずに断る（本文に欄の名前と「1 以上の整数」）
    const restoreBad: [Record<string, unknown>, string][] = [
      [{ ticket_id: id, version: 0, current_version: 3 }, "version"],
      [{ ticket_id: id, version: 1, current_version: 0 }, "current_version"],
      [{ ticket_id: id, version: -1, current_version: 3 }, "version"],
    ];
    for (const [a, field] of restoreBad) {
      const x = await call(w.writer, "restore_ticket_version", a);
      expect(x.isError, JSON.stringify(a)).toBe(true);
      expect(x.text, JSON.stringify(a)).toContain(field);
      expect(x.text, JSON.stringify(a)).toContain("1 以上の整数");
    }
    expect((await h.versionRows(id)).length).toBe(3);
    const moved = await dueMoved();
    const itemBad: [string, Record<string, unknown>, string][] = [
      ["list_ticket_item_changes", { ticket_id: moved, from: 0 }, "from"],
      ["list_ticket_item_changes", { ticket_id: moved, to: -1 }, "to"],
      ["restore_ticket_items", { ticket_id: moved, from: 0, to: 2 }, "from"],
      ["restore_ticket_items", { ticket_id: moved, from: 1, to: 0 }, "to"],
    ];
    for (const [name, a, field] of itemBad) {
      const x = await call(w.writer, name, a);
      expect(x.isError, `${name} ${JSON.stringify(a)}`).toBe(true);
      expect(x.text, `${name} ${JSON.stringify(a)}`).toContain(field);
      expect(x.text, `${name} ${JSON.stringify(a)}`).toContain("1 以上の整数");
    }
    expect(await dueOf(moved)).toBe(jstDay(40));
  });

  it("K1529-API-007 見つからない：無いチケット・別の会社のチケット・見えないチケット・消したチケットは、どれも 404 と同じ決まった文で題名を出さない", async () => {
    const id = await history();
    const rs: Out[] = [];
    rs.push(await call(w.writer, "list_ticket_versions", { ticket_id: "00000000-0000-4000-8000-000000000000" }));
    rs.push(await call(w.outsider, "list_ticket_versions", { ticket_id: id }));
    rs.push(await call(other, "list_ticket_versions", { ticket_id: tJD }));
    rs.push(await call(worker, "list_ticket_versions", { ticket_id: tGone }));
    for (const r of rs) {
      expect(r.isError).toBe(true);
      expect(r.structured).toMatchObject({ status: 404 });
      expect(r.text).toBe(NOT_FOUND);
    }
    expect(new Set(rs.map((r) => r.text)).size).toBe(1);
    expect(rs.map((r) => r.text).join("")).not.toMatch(/受託の請求|消したチケット|請求書を送る/);
  });

  it("K1529-API-008 本文を版に戻す：新しい版 4 が版 1 の中身で増え（前の版は消えない）、やり取りの 1 行と証跡 ticket.body.restore は押した本人・Claude からの印は記録 mcp.tool_call の 1 行（P4）", async () => {
    const id = await history();
    const calls0 = (await toolCalls("restore_ticket_version")).length;
    const r = await call(w.writer, "restore_ticket_version", { ticket_id: id, version: 1, current_version: 3 });
    expect(r.isError).toBe(false);
    expect(r.structured).toMatchObject({ data: { version: 4, changed: true } });
    const vs = await h.versionRows(id);
    expect(vs.map((v) => v.version)).toEqual([1, 2, 3, 4]);
    expect((await h.bodyRow(id))!.body.text).toBe("月末の請求を出す");
    const m = await h.messages(id);
    expect(m.at(-1)!.author_member_id).toBe(w.writer.id);
    const a = await h.audits(w.tenantId, "ticket.body.restore", id);
    expect(a).toHaveLength(1);
    expect(a[0]!.payload).toMatchObject({ from_version: 3, to_version: 4, restored_from: 1 });
    expect(
      await one(
        "select actor_member_id::text as v from audit_events where tenant_id = $1 and action = 'ticket.body.restore' and target_id = $2",
        [w.tenantId, id],
      ),
    ).toBe(w.writer.id);
    const tc = await toolCalls("restore_ticket_version");
    expect(tc).toHaveLength(calls0 + 1);
    expect(tc.at(-1)).toMatchObject({
      actor_member_id: w.writer.id,
      target_type: "mcp_tool",
      payload: { via: "claude" },
    });
  });

  it("K1529-API-009 戻せない本文：今見ている版が古い（E-SEC-004）・戻す先が今と同じ（E-SEC-020）・完了した（E-SEC-005）は、正本の文で断り、版も証跡も増えない", async () => {
    const a = await history();
    const old = await call(w.writer, "restore_ticket_version", { ticket_id: a, version: 1, current_version: 2 });
    expect(old.isError).toBe(true);
    expect(old.text).toContain(msg("E-SEC-004"));
    const same = await call(w.writer, "restore_ticket_version", { ticket_id: a, version: 3, current_version: 3 });
    expect(same.isError).toBe(true);
    expect(same.text).toContain(msg("E-SEC-020"));
    const b = await history();
    await h.finish(b);
    const done = await call(w.writer, "restore_ticket_version", { ticket_id: b, version: 1, current_version: 3 });
    expect(done.isError).toBe(true);
    expect(done.text).toContain(msg("E-SEC-005"));
    for (const id of [a, b]) {
      expect((await h.versionRows(id)).length).toBe(3);
      expect(await h.audits(w.tenantId, "ticket.body.restore", id)).toHaveLength(0);
    }
  });

  it("K1529-API-010 役割：見るだけの人は版を読めるが、戻すは断られて版も証跡も増えない（判定は今の口の入口のまま）", async () => {
    const id = await history();
    expect((await call(w.viewer, "list_ticket_versions", { ticket_id: id })).isError).toBe(false);
    const r = await call(w.viewer, "restore_ticket_version", { ticket_id: id, version: 1, current_version: 3 });
    expect(r.isError).toBe(true);
    expect((await h.versionRows(id)).length).toBe(3);
    expect(await h.audits(w.tenantId, "ticket.body.restore", id)).toHaveLength(0);
  });

  it("K1529-API-011 操作の揺れ：同じ戻すを 2 回続けて呼ぶと、2 回目は E-SEC-004 で断り、版は 1 つだけ増える", async () => {
    const id = await history();
    const args = { ticket_id: id, version: 1, current_version: 3 };
    const [x, y] = [
      await call(w.writer, "restore_ticket_version", args),
      await call(w.writer, "restore_ticket_version", args),
    ];
    expect(x.isError).toBe(false);
    expect(y.isError).toBe(true);
    expect(y.text).toContain(msg("E-SEC-004"));
    expect((await h.versionRows(id)).length).toBe(4);
  });

  it("K1529-API-012 失敗：版の行を書く所で DB が落ちる → 503・E-PAGE-003 で断り、本文・版・やり取り・証跡は前のまま。戻れば同じ呼び出しが通る", async () => {
    const id = await history();
    const body0 = JSON.stringify(await h.bodyRow(id));
    const undo = await h.breakInsert("ticket_section_versions", `new.ticket_id = '${id}'`);
    try {
      const r = await call(w.writer, "restore_ticket_version", { ticket_id: id, version: 1, current_version: 3 });
      expect(r.isError).toBe(true);
      expect(r.structured).toEqual({ status: 503, code: "E-PAGE-003" });
      expect(r.text).toContain("E-PAGE-003");
    } finally {
      await undo();
    }
    expect(JSON.stringify(await h.bodyRow(id))).toBe(body0);
    expect((await h.versionRows(id)).length).toBe(3);
    expect(await h.messages(id)).toHaveLength(0);
    expect(await h.audits(w.tenantId, "ticket.body.restore", id)).toHaveLength(0);
    expect(
      (await call(w.writer, "restore_ticket_version", { ticket_id: id, version: 1, current_version: 3 })).isError,
    ).toBe(false);
  });
});

describe("list_ticket_item_changes・restore_ticket_items（項目の変わり）", () => {
  it("K1529-API-013 項目の変わりを読む：答えは画面の口 GET /tickets/:id/item-changes と同じ（点・正味の変わり・戻せる印）。from・to もそのまま渡す", async () => {
    const id = await dueMoved();
    const r = await call(w.writer, "list_ticket_item_changes", { ticket_id: id });
    expect(r.isError).toBe(false);
    expect(r.structured).toEqual(await web(w.writer, `/tickets/${id}/item-changes`));
    const d = (r.structured as { data: { diff: { field: string; restorable: boolean }[] } }).data;
    expect(d.diff).toEqual([expect.objectContaining({ field: "due_on", restorable: true })]);
    expect((await call(w.writer, "list_ticket_item_changes", { ticket_id: id, from: 1, to: 2 })).structured).toEqual(
      await web(w.writer, `/tickets/${id}/item-changes?from=1&to=2`),
    );
  });

  it("K1529-API-014 項目を点の形に戻す：期限が 30 日後に戻り、答えの restored に due_on・DB を読み直しても 30 日後・変わりの読み（画面の口と同じ）・証跡 ticket.item_restore は押した本人・Claude からの印は記録 mcp.tool_call の 1 行（P4）", async () => {
    const id = await dueMoved();
    const calls0 = (await toolCalls("restore_ticket_items")).length;
    const r = await call(w.writer, "restore_ticket_items", { ticket_id: id, from: 1, to: 2 });
    expect(r.isError).toBe(false);
    expect(r.structured).toMatchObject({
      data: { changed: true, restored: [expect.objectContaining({ field: "due_on" })] },
    });
    expect(await dueOf(id)).toBe(jstDay(30));
    const again = await call(w.writer, "list_ticket_item_changes", { ticket_id: id });
    expect(again.structured).toEqual(await web(w.writer, `/tickets/${id}/item-changes`));
    expect(await h.audits(w.tenantId, "ticket.item_restore", id)).toHaveLength(1);
    expect(
      await one(
        "select actor_member_id::text as v from audit_events where tenant_id = $1 and action = 'ticket.item_restore' and target_id = $2",
        [w.tenantId, id],
      ),
    ).toBe(w.writer.id);
    const tc = await toolCalls("restore_ticket_items");
    expect(tc).toHaveLength(calls0 + 1);
    expect(tc.at(-1)).toMatchObject({
      actor_member_id: w.writer.id,
      target_type: "mcp_tool",
      payload: { via: "claude" },
    });
  });

  it("K1529-API-015 戻せない項目：先に変えられた（点 3 が在るのに to 2＝E-ITM-002）・戻す物が無い（from が to 以上＝E-ITM-003）は正本の文で断り、期限は 50 日後のまま", async () => {
    const id = await dueMoved();
    await f().admin.query("update tickets set due_on = $2 where id = $1", [id, jstDay(50)]);
    await h.seedChange(id, [{ field: "due_on", from: jstDay(40), to: jstDay(50) }], w.assignee);
    const stale = await call(w.writer, "restore_ticket_items", { ticket_id: id, from: 1, to: 2 });
    expect(stale.isError).toBe(true);
    expect(stale.text).toContain(msg("E-ITM-002"));
    const none = await call(w.writer, "restore_ticket_items", { ticket_id: id, from: 3, to: 3 });
    expect(none.isError).toBe(true);
    expect(none.text).toContain(msg("E-ITM-003"));
    expect(await dueOf(id)).toBe(jstDay(50));
  });

  it("K1529-API-016 役割と見え方：見るだけの人は変わりを読めるが戻すは断る・見えない人は読むも戻すも断り、読むは 404 の決まった文。期限は変わらない", async () => {
    const id = await dueMoved();
    expect((await call(w.viewer, "list_ticket_item_changes", { ticket_id: id })).isError).toBe(false);
    const v = await call(w.viewer, "restore_ticket_items", { ticket_id: id, from: 1, to: 2 });
    expect(v.isError).toBe(true);
    const o1 = await call(w.outsider, "list_ticket_item_changes", { ticket_id: id });
    const o2 = await call(w.outsider, "restore_ticket_items", { ticket_id: id, from: 1, to: 2 });
    for (const r of [o1, o2]) {
      expect(r.isError).toBe(true);
      expect(r.text).not.toContain("請求書を送る");
    }
    expect(o1.structured).toMatchObject({ status: 404 });
    expect(o1.text).toBe(NOT_FOUND);
    expect(await dueOf(id)).toBe(jstDay(40));
  });
});

describe("list_ticket_runs（実行の記録）", () => {
  it("K1529-API-017 実行の記録を読む：答えは画面の口 GET /tickets/:id/runs と同じ（新しい順〔作った時の降順〕・止まった理由の種類 reason_kind つき）", async () => {
    const t = await h.ticket(w);
    const oldRun = await runIn(t.id, "stopped", 600);
    const newRun = await runIn(t.id, "running", 60);
    const r = await call(w.writer, "list_ticket_runs", { ticket_id: t.id });
    expect(r.isError).toBe(false);
    expect(r.structured).toEqual(await web(w.writer, `/tickets/${t.id}/runs`));
    const runs = (r.structured as { data: { id: string }[] }).data;
    expect(runs.map((x) => x.id)).toEqual([newRun, oldRun]);
    expect(runs[1]).toHaveProperty("reason_kind");
  });

  it("K1529-API-018 数と並べ方：limit・sort はそのまま口に渡し（答えは画面の口と同じ・meta.total は 2）。実行の無いチケットは空の並びで断らない", async () => {
    const t = await h.ticket(w);
    await runIn(t.id, "stopped", 600);
    await runIn(t.id, "stopped", 300);
    const p1 = await call(w.writer, "list_ticket_runs", { ticket_id: t.id, limit: 1 });
    expect(p1.isError).toBe(false);
    expect(p1.structured).toEqual(await web(w.writer, `/tickets/${t.id}/runs?limit=1`));
    expect((p1.structured as { meta: { total: number } }).meta.total).toBe(2);
    const empty = await h.ticket(w);
    const e = await call(w.writer, "list_ticket_runs", { ticket_id: empty.id });
    expect(e.isError).toBe(false);
    expect((e.structured as { data: unknown[] }).data).toEqual([]);
  });

  it("K1529-API-019 見えないチケットの実行：別の会社の人は 404 の決まった文で、実行の id も数も出さない", async () => {
    const t = await h.ticket(w);
    const id = await runIn(t.id, "running", 30);
    const r = await call(w.outsider, "list_ticket_runs", { ticket_id: t.id });
    expect(r.isError).toBe(true);
    expect(r.structured).toMatchObject({ status: 404 });
    expect(r.text).toBe(NOT_FOUND);
    expect(r.text).not.toContain(id);
  });
});

describe("list_audit_events（操作の記録・D-191.12 でメンバーに広げる）", () => {
  it("K1529-API-020 管理者：会社の全部（scope all）。答えは画面の口 GET /audit_events と同じ", async () => {
    const r = await call(admin, "list_audit_events", {});
    expect(r.isError).toBe(false);
    expect(r.structured).toEqual(await web(admin, "/audit_events"));
    const s = r.structured as { data: { scope: string } };
    expect(s.data.scope).toBe("all");
    expect(entryIds(r.structured)).toEqual(expect.arrayContaining(Object.values(E)));
  });

  it("K1529-API-021 マネージャー：自分のグループ（サポート）のチケットの行とグループの人の行だけ（scope groups・前のまま）", async () => {
    const r = await call(mgr, "list_audit_events", {});
    expect((r.structured as { data: { scope: string } }).data.scope).toBe("groups");
    expect(sorted(entryIds(r.structured))).toEqual(sorted([E["mineCS"]!, E["otherJD"]!, E["otherCS"]!]));
  });

  it("K1529-API-022 メンバー：自分の操作と見られるチケットの行だけ（scope self）。他人が見えないチケットにした操作・人が対象の行・他人が消したチケットの行は出ない。画面の口も同じ", async () => {
    const want = sorted([E["mine"]!, E["mineCS"]!, E["otherJD"]!, E["claude"]!]);
    const r = await call(worker, "list_audit_events", {});
    expect(r.isError).toBe(false);
    expect((r.structured as { data: { scope: string } }).data.scope).toBe("self");
    expect(sorted(entryIds(r.structured))).toEqual(want);
    const g = await h.call(worker, "GET", "/audit_events");
    expect(g.status).toBe(200);
    expect(sorted(entryIds(await h.json(g)))).toEqual(want);
  });

  it("K1529-API-023 閲覧のみ：メンバーと同じ範囲（自分の操作と見られるチケット）・scope self。依頼する側（先方の人）は画面の口で 403・記録の行を 1 つも返さない", async () => {
    const r = await call(viewer, "list_audit_events", {});
    expect(r.isError).toBe(false);
    expect((r.structured as { data: { scope: string } }).data.scope).toBe("self");
    // Claude からの記録（mcp.tool_call）は鈴木の操作で対象がチケットでない＝閲覧のみの範囲の外
    expect(sorted(entryIds(r.structured))).toEqual(sorted([E["mine"]!, E["otherJD"]!]));
    const g = await h.call(req0, "GET", "/audit_events");
    expect(g.status).toBe(403);
    expect((await h.json(g)).data).toBeUndefined();
  });

  it("K1529-API-024 メンバーの絞り：見えないチケットを ticket_id で指す・他人を member_id で指すと、範囲の外の行は 0 件で断らない（在るかを漏らさない）。見えるチケットを指せば他人の行も出る", async () => {
    const a = await call(worker, "list_audit_events", { ticket_id: tCS });
    expect(a.isError).toBe(false);
    expect(entryIds(a.structured)).toEqual([E["mineCS"]]);
    const b = await call(worker, "list_audit_events", { member_id: other.id });
    expect(entryIds(b.structured)).toEqual([E["otherJD"]]);
    const c = await call(worker, "list_audit_events", { ticket_id: tGone });
    expect(entryIds(c.structured)).toEqual([]);
    const d = await call(worker, "list_audit_events", { kind: "perm" });
    expect(entryIds(d.structured)).toEqual([]);
  });

  it('K1529-API-025 Claude からの印：記録 mcp.tool_call の行（payload.via が claude）は 1 行の via が "claude"・ほかは null。画面の口の答えも同じ鍵', async () => {
    const r = await call(admin, "list_audit_events", {});
    const es = (r.structured as { data: { entries: { id: string; via: string | null }[] } }).data.entries;
    expect(es.find((e) => e.id === E["claude"])!.via).toBe("claude");
    expect(es.find((e) => e.id === E["mine"])!.via).toBeNull();
    const g = (await web(admin, "/audit_events")) as { data: { entries: { id: string; via: string | null }[] } };
    expect(g.data.entries.find((e) => e.id === E["claude"])!.via).toBe("claude");
  });

  it("K1529-API-026 続きとことば：メンバーが limit 1 で読み進めても範囲の外の行は出ない・ことば（q）で他人の見えない行を指しても 0 件", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 10; i++) {
      const r = await call(worker, "list_audit_events", cursor ? { limit: 1, cursor } : { limit: 1 });
      const d = (r.structured as { data: { entries: { id: string }[]; next_cursor: string | null } }).data;
      seen.push(...d.entries.map((e) => e.id));
      cursor = d.next_cursor;
      if (!cursor) break;
    }
    expect(sorted(seen)).toEqual(sorted([E["mine"]!, E["mineCS"]!, E["otherJD"]!, E["claude"]!]));
    const q = await call(worker, "list_audit_events", { q: "田中" });
    expect(entryIds(q.structured)).toEqual([E["otherJD"]]);
  });

  it("K1529-API-027 入力の誤り：知らない札・日時でない from・100 を超える limit は E-AUD-001 の文で断る。member_id の大文字と空白はそろえて通す", async () => {
    for (const a of [{ kind: "zzz" }, { from: "きのう" }, { limit: 101 }]) {
      const r = await call(admin, "list_audit_events", a);
      expect(r.isError, JSON.stringify(a)).toBe(true);
      expect(r.text, JSON.stringify(a)).toContain(msg("E-AUD-001"));
    }
    const r = await call(admin, "list_audit_events", { member_id: ` ${other.id.toUpperCase()} ` });
    expect(r.isError).toBe(false);
    expect(sorted(entryIds(r.structured))).toEqual(sorted([E["otherJD"]!, E["otherCS"]!]));
  });

  it("K1529-API-028 期間：from と to の間だけ（メンバーの範囲の中で）", async () => {
    const at = await one(
      "select to_char(occurred_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') as v from audit_events where id = $1",
      [E["otherJD"]!],
    );
    const r = await call(worker, "list_audit_events", { from: at, to: new Date(Date.parse(at) + 1000).toISOString() });
    expect(entryIds(r.structured)).toEqual([E["otherJD"]]);
  });

  it("K1529-API-029 DB の 2 層目：app.audit_scope_kind() はメンバー・閲覧のみで self・依頼する側で null。app.audit_list を直に呼んでもメンバーは範囲の中だけ・依頼する側は 42501", async () => {
    // 本番の文脈の role は会社の役に依らず member（依頼する側は is_guest_member が真で null・42501）
    const ctx = (p: Person): TenantContext => ({ tenantId: p.tenantId, userId: p.id, role: "member", stepUpAt: null });
    const kind = (p: Person) =>
      withTenant(
        f().pool,
        ctx(p),
        async (cl) => (await cl.query<{ v: string | null }>("select app.audit_scope_kind() as v")).rows[0]!.v,
      );
    expect(await kind(worker)).toBe("self");
    expect(await kind(viewer)).toBe("self");
    expect(await kind(req0)).toBeNull();
    const ids = await withTenant(f().pool, ctx(worker), async (cl) =>
      (
        await cl.query<{ id: string }>(
          "select l.id from app.audit_list(null, null, null, null, null, null, null, 50) l",
        )
      ).rows.map((x) => x.id),
    );
    expect(sorted(ids)).toEqual(sorted([E["mine"]!, E["mineCS"]!, E["otherJD"]!, E["claude"]!]));
    await expect(
      withTenant(f().pool, ctx(req0), (cl) =>
        cl.query("select * from app.audit_list(null, null, null, null, null, null, null, 50)"),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("K1529-API-030 上限：記録を読む口の 1 分あたりの上限を超えると、道具も同じ上限で断り（429・RATE_LIMITED）、記録の中身を返さない", async () => {
    // 上限 1 の口を持つ別の MCP の口のアプリ（K1516-API-026 と同じ差し方）・数えが混ざらないよう新しい管理者で
    const boss = await f().person(w.tenantId, w.rootScope, { name: "上限の管理者", ticketAbility: "edit" });
    await joinAs(boss, "admin", w.rootScope, "manager");
    const tight = await mcpOf([boss], { ...LIMITS, listAuditEvents: 1 });
    expect(toOut(await tight.call("list_audit_events", {}, boss)).isError).toBe(false);
    const r = toOut(await tight.call("list_audit_events", {}, boss));
    expect(r.isError).toBe(true);
    expect(r.structured).toEqual({ status: 429, code: "RATE_LIMITED" });
    expect(r.structured?.["data"]).toBeUndefined();
  });
});
