// K-440「updateTicket の期限（理由つき）・優先度（理由つき）・親の組」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K440-API-…）は 11_tickets/K-440.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形（口と欄ごとの処理の表は段 7 の K-387 が作る。この葉が組 ticketSort を足す）:
//   updateTicket  PATCH /api/v1/tickets/:id   body：due_on・due_reason・priority・priority_reason・parent_ticket_id（送った欄だけ変える）
//     200 { data: { ticket: { id, number, updated_at, + 送った組の列 }, changed, message_id } }（段の組を送っていなければ stage は付かない）
//     断る：404 E-PAGE-001（無い・見えない・消した・別の会社・親が見つからない）／403 FORBIDDEN／409 E-TKT-001（自分自身）・002（子孫）・003（3 段超）・004（親の期限より後）／
//          422 E-VAL-012（過去の期限）・理由の欠け・形の誤り・E-VAL-018（組に無い欄）／500 E-PAGE-003（書く所の DB の失敗）
//   やり取りの変更の 1 行：ticket_messages の kind change。期限＝「<名前> が期限を MM/DD → MM/DD に変えた（理由：…）」・
//     優先度＝「<名前> が優先度を 中 → 高 に変えた（理由：…）」・親＝「<名前> が親を LA-1 に決めた」「親を LA-1 → LA-2 に変えた」「親を外した（LA-1）」。2 つ以上は「・」
//     changes は [{field: "due_on"|"priority"|"parent", from, to, note?}]（この順）。証跡 audit_events の action は ticket.sort（payload は { fields: […] }）
// DB の関数（packages/db/migrations/20261122094000_ticket_sort.sql）:
//   app.ticket_sort_set(p_ticket uuid, p jsonb) returns jsonb … 失敗は { error: not_member | not_found | not_writable | … }
//
// 口の振る舞い（K-387 の apps/api/src/hooks/ticket-update.ts の register）は、試験の本体（it の中）の ready() で 1 回だけ読む。
//   実装の前（切る段の smoke）に、まだ無いファイルを準備で読んで準備ごと落とさないため（準備の赤と本体の赤を分ける・answer=8f745003d023）。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@kaname/db/context";
import { ticketHooks } from "../../../src/hooks/tickets.js";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";

let f: Fixture;
const HOOKS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "src", "hooks");
let loaded = false;
async function ready(): Promise<void> {
  if (loaded) return;
  const m = (await import(join(HOOKS_DIR, "ticket-update.ts"))) as { register: HookModule };
  Object.assign(f.hooks, m.register.make({ appPool: f.pool } as unknown as HookDeps));
  loaded = true;
}

beforeAll(async () => {
  f = await makeFixture([ticketHooks]);
}, 60_000);
afterAll(async () => {
  await f?.close();
});

type Json = Record<string, unknown>;
const asJson = async (r: Response): Promise<Json> => (await r.json()) as Json;
const sorted = (o: object): string[] => Object.keys(o).sort();
const NO_SUCH = "00000000-0000-4000-8000-0000000000aa";
const jst = (days = 0): string => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
const md = (iso: string): string => iso.slice(5).replace("-", "/");
const dateOf = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);

interface World {
  tenantId: string;
  root: string;
  g1: string;
  g2: string;
  /** 全体に書ける（全部見える）。名前は「高本」 */
  boss: Person;
  /** g1 に書ける */
  e1: Person;
  /** g2 に書ける */
  e2: Person;
  /** g1 を読むだけ */
  viewer: Person;
}
async function world(): Promise<World> {
  await ready();
  const c = await f.company(`K440 の会社 ${Math.random().toString(36).slice(2, 7)}`, "LA");
  const grp = async (name: string, prefix: string): Promise<string> =>
    (
      await f.admin.query<{ id: string }>(
        "insert into scopes (tenant_id, name, ticket_prefix, parent_id) values ($1, $2, $3, $4) returning id",
        [c.tenantId, name, prefix, c.rootScope],
      )
    ).rows[0]!.id;
  const g1 = await grp("営業", "LA");
  const g2 = await grp("受託開発", "LB");
  const boss = await f.person(c.tenantId, c.rootScope, { name: "高本", ticketAbility: "edit" });
  const e1 = await f.person(c.tenantId, g1, { name: "営業の人", ticketAbility: "edit" });
  const e2 = await f.person(c.tenantId, g2, { name: "開発の人", ticketAbility: "edit" });
  const viewer = await f.person(c.tenantId, g1, { name: "読むだけの人", ticketAbility: "view" });
  return { tenantId: c.tenantId, root: c.rootScope, g1, g2, boss, e1, e2, viewer };
}

interface Opts {
  title?: string;
  due?: string | null;
  parent?: string | null;
  assignee?: string | null;
  priority?: "mid" | "high";
  priorityReason?: string | null;
}
/** チケットを管理の接続で直に入れる（行の守りの外）。number は引き金が付ける */
async function mk(w: World, scope: string, o: Opts = {}): Promise<{ id: string; number: string }> {
  const r = await f.admin.query<{ id: string; number: string }>(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, due_on, parent_ticket_id, assignee_member_id, priority, priority_reason)
     select $1, $2, 'pending', (select id from ticket_kinds where tenant_id = $1 and name = 'タスク'),
            (select id from ticket_stages where tenant_id = $1 and key = 'todo'), $3, $4::date, $5, $6, $7, $8
     returning id, number`,
    [
      w.tenantId,
      scope,
      o.title ?? "振り分けるチケット",
      o.due === undefined ? jst(3) : o.due,
      o.parent ?? null,
      o.assignee ?? null,
      o.priority ?? "mid",
      o.priorityReason ?? null,
    ],
  );
  return r.rows[0]!;
}
const row = async (id: string): Promise<Json> =>
  (await f.admin.query("select t.*, t.due_on::text as due_text from tickets t where t.id = $1", [id])).rows[0] as Json;
const lines = async (id: string): Promise<{ body: string; changes: { field: string; from: unknown; to: unknown; note?: string }[]; author_member_id: string | null }[]> =>
  (
    await f.admin.query(
      "select body, changes, author_member_id from ticket_messages where ticket_id = $1 and kind = 'change' order by created_at, id",
      [id],
    )
  ).rows;
const audits = async (tenantId: string): Promise<Json[]> =>
  (await f.admin.query("select * from audit_events where tenant_id = $1 and action = 'ticket.sort' order by occurred_at", [tenantId])).rows as Json[];

const patch = (who: Person, id: string, body: unknown) => f.req("PATCH", `/tickets/${id}`, { headers: who.auth, body });
async function patchOk(who: Person, id: string, body: unknown): Promise<Json> {
  const r = await patch(who, id, body);
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await asJson(r))["data"] ?? {}) as Json;
}
const field422 = async (r: Response, field: string, label: string): Promise<void> => {
  const text = await r.text();
  expect(r.status, `${label}: ${text}`).toBe(422);
  expect(text, label).toContain(field);
};

/** 指定した表への insert だけを、その条件のときに落とす引き金（ほかの会社・ほかの試験に当たらない） */
async function failingInsert(table: string, cond: string, body: () => Promise<void>): Promise<void> {
  const name = `k440_fail_${Math.random().toString(36).slice(2, 8)}`;
  await f.admin.query(
    `create function public.${name}() returns trigger language plpgsql as $$ begin raise exception 'K-440 の試験でわざと落とした'; end $$`,
  );
  await f.admin.query(`create trigger ${name} before insert on ${table} for each row when (${cond}) execute function public.${name}()`);
  try {
    await body();
  } finally {
    await f.admin.query(`drop trigger if exists ${name} on ${table}`);
    await f.admin.query(`drop function if exists public.${name}()`);
  }
}
/** 証跡を書く所（手順 S1）だけを、その会社の ticket.sort のときに落とす */
const failingAudit = (tenantId: string, body: () => Promise<void>): Promise<void> =>
  failingInsert("audit_events", `new.tenant_id = '${tenantId}' and new.action = 'ticket.sort'`, body);
/** 知らせの受け箱の行を書く所（手順 S2）だけを、その会社の ticket.sort_changed のときに落とす */
const failingNote = (tenantId: string, body: () => Promise<void>): Promise<void> =>
  failingInsert("notifications", `new.tenant_id = '${tenantId}' and new.event_kind_id = 'ticket.sort_changed'`, body);
const notesOf = async (ticketId: string): Promise<Json[]> =>
  (
    await f.admin.query(
      "select * from notifications where event_kind_id = 'ticket.sort_changed' and payload->>'ticket_id' = $1 order by created_at, id",
      [ticketId],
    )
  ).rows as Json[];
const sortSet = (who: { id: string; tenantId: string }, ticket: string, p: object): Promise<Json> =>
  withTenant(
    f.pool,
    { tenantId: who.tenantId, userId: who.id, role: "member", stepUpAt: null },
    async (cl) =>
      (await cl.query<{ v: Json }>("select app.ticket_sort_set($1::uuid, $2::jsonb) as v", [ticket, JSON.stringify(p)])).rows[0]!.v,
  );

describe("K-440 期限・優先度・親", () => {
  it("K440-API-001 期限を変える（担当者・理由つき）→ 200・列・変更の 1 行・証跡 1・受け箱は増えない", async () => {
    const w = await world();
    const before = jst(3);
    const after = jst(5);
    const t = await mk(w, w.g1, { due: before, assignee: w.boss.id });
    const notes0 = (await f.admin.query("select count(*)::int as n from notifications where tenant_id = $1", [w.tenantId])).rows[0].n;
    const r = await patch(w.boss, t.id, { due_on: after, due_reason: "先方の都合" });
    expect(r.status, await r.clone().text()).toBe(200);
    const data = ((await asJson(r))["data"] ?? {}) as Json;
    expect(sorted(data)).toEqual(["changed", "message_id", "ticket"]);
    expect(data["changed"]).toBe(true);
    expect(data["message_id"]).toEqual(expect.any(String));
    const tk = data["ticket"] as Json;
    expect(sorted(tk)).toEqual(["due_on", "id", "number", "updated_at"]);
    expect(tk["due_on"]).toBe(after);
    expect(String((await row(t.id))["due_text"])).toBe(after);
    const ls = await lines(t.id);
    expect(ls.length).toBe(1);
    expect(ls[0]).toMatchObject({
      body: `高本 が期限を ${md(before)} → ${md(after)} に変えた（理由：先方の都合）`,
      author_member_id: w.boss.id,
    });
    expect(ls[0]!.changes).toEqual([{ field: "due_on", from: before, to: after, note: "先方の都合" }]);
    const au = await audits(w.tenantId);
    expect(au.length).toBe(1);
    expect(JSON.stringify(au[0]!["payload"])).not.toContain("先方の都合");
    expect((await f.admin.query("select count(*)::int as n from notifications where tenant_id = $1", [w.tenantId])).rows[0].n).toBe(notes0);
  });

  it("K440-API-002 期限の理由：due_on だけ・空・空白だけ（全角）・制御文字だけ・理由だけ → 422・欄 due_reason・何も変わらない", async () => {
    const w = await world();
    const before = jst(3);
    const t = await mk(w, w.g1, { due: before });
    const to = jst(6);
    const cases: [string, unknown][] = [
      ["理由なし", { due_on: to }],
      ["空", { due_on: to, due_reason: "" }],
      ["全角の空白だけ", { due_on: to, due_reason: "　　" }],
      ["制御文字だけ", { due_on: to, due_reason: "\u0007\u0008" }],
      ["理由だけ", { due_reason: "理由だけ" }],
    ];
    for (const [label, body] of cases) await field422(await patch(w.boss, t.id, body), "due_reason", label);
    expect(String((await row(t.id))["due_text"])).toBe(before);
    expect((await lines(t.id)).length).toBe(0);
  });

  it("K440-API-003 期限：昨日は 422・E-VAL-012・欄 due_on／今日は 200", async () => {
    const w = await world();
    const before = jst(3);
    const t = await mk(w, w.g1, { due: before });
    const r = await patch(w.boss, t.id, { due_on: jst(-1), due_reason: "遅れた" });
    expect(r.status).toBe(422);
    const j = await asJson(r);
    expect(j["code"]).toBe("E-VAL-012");
    expect(JSON.stringify(j)).toContain("due_on");
    expect(String((await row(t.id))["due_text"])).toBe(before);
    const ok = await patchOk(w.boss, t.id, { due_on: jst(0), due_reason: "今日にする" });
    expect(ok["changed"]).toBe(true);
    expect(String((await row(t.id))["due_text"])).toBe(jst(0));
  });

  it("K440-API-004 期限の形：null・日付でない・暦に無い日・時刻つき → 422・欄 due_on・期限は変わらない（なくす道が無い）", async () => {
    const w = await world();
    const before = jst(3);
    const t = await mk(w, w.g1, { due: before });
    for (const bad of [null, "あした", "2026-02-30", `${jst(5)}T10:00:00`, 20261201]) {
      await field422(await patch(w.boss, t.id, { due_on: bad, due_reason: "理由" }), "due_on", String(bad));
    }
    expect(String((await row(t.id))["due_text"])).toBe(before);
  });

  it("K440-API-005 同じ値をもう一度（同じ日・同じ親・親が無いのに外す）→ 200・changed false・message_id null・更新時刻も行も変わらない", async () => {
    const w = await world();
    const t = await mk(w, w.g1, { due: jst(3) });
    const to = jst(5);
    expect((await patchOk(w.boss, t.id, { due_on: to, due_reason: "一度目" }))["changed"]).toBe(true);
    const stamp = (await row(t.id))["updated_at"] as Date;
    const second = await patchOk(w.boss, t.id, { due_on: to, due_reason: "二度目" });
    expect(second["changed"]).toBe(false);
    expect(second["message_id"]).toBeNull();
    expect(((await row(t.id))["updated_at"] as Date).getTime()).toBe(stamp.getTime());
    expect((await lines(t.id)).length).toBe(1);
    // 同じ親をもう一度・親が無いのに外す（旧 018 の分）も何も書かない
    const p = await mk(w, w.g1, { due: jst(8) });
    await patchOk(w.boss, t.id, { parent_ticket_id: p.id });
    const pstamp = ((await row(t.id))["updated_at"] as Date).getTime();
    const again = await patchOk(w.boss, t.id, { parent_ticket_id: p.id });
    expect(again["changed"]).toBe(false);
    expect(again["message_id"]).toBeNull();
    const free = await mk(w, w.g1);
    expect((await patchOk(w.boss, free.id, { parent_ticket_id: null }))["changed"]).toBe(false);
    expect(((await row(t.id))["updated_at"] as Date).getTime()).toBe(pstamp);
    expect((await lines(t.id)).length).toBe(2);
    expect((await lines(free.id)).length).toBe(0);
  });

  it("K440-API-006 親の期限：後の期限・期限が親より後のチケットに親を決める → 409・E-TKT-004／同じ日は 200", async () => {
    const w = await world();
    const parentDue = jst(5);
    const p = await mk(w, w.g1, { due: parentDue });
    const c = await mk(w, w.g1, { due: jst(3), parent: p.id });
    const r1 = await patch(w.boss, c.id, { due_on: jst(6), due_reason: "延ばしたい" });
    expect(r1.status).toBe(409);
    const j1 = await asJson(r1);
    expect(j1["code"]).toBe("E-TKT-004");
    expect(JSON.stringify(j1)).toContain("due_on");
    expect(String((await row(c.id))["due_text"])).toBe(jst(3));
    const late = await mk(w, w.g1, { due: jst(9) });
    const r2 = await patch(w.boss, late.id, { parent_ticket_id: p.id });
    expect(r2.status).toBe(409);
    const j2 = await asJson(r2);
    expect(j2["code"]).toBe("E-TKT-004");
    expect(JSON.stringify(j2)).toContain("parent_ticket_id");
    expect((await row(late.id))["parent_ticket_id"]).toBeNull();
    const ok = await patchOk(w.boss, c.id, { due_on: parentDue, due_reason: "親と同じ日にする" });
    expect(ok["changed"]).toBe(true);
  });

  it("K440-API-007 優先度を高にする（理由つき）→ 200・列・変更の 1 行", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const d = await patchOk(w.boss, t.id, { priority: "high", priority_reason: "取引先が急いでいる" });
    expect(d["changed"]).toBe(true);
    const tk = d["ticket"] as Json;
    expect(sorted(tk)).toEqual(["id", "number", "priority", "priority_reason", "updated_at"]);
    const r = await row(t.id);
    expect(r).toMatchObject({ priority: "high", priority_reason: "取引先が急いでいる" });
    const ls = await lines(t.id);
    expect(ls.length).toBe(1);
    expect(ls[0]!.body).toBe("高本 が優先度を 中 → 高 に変えた（理由：取引先が急いでいる）");
    expect(ls[0]!.changes).toEqual([{ field: "priority", from: "中", to: "高", note: "取引先が急いでいる" }]);
  });

  it("K440-API-008 優先度の理由の組み合わせ：高で理由なし・空白だけ・中で理由つき・理由だけ → 422・欄 priority_reason・何も変わらない", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const cases: [string, unknown][] = [
      ["高で理由なし", { priority: "high" }],
      ["高で空白だけ", { priority: "high", priority_reason: "　" }],
      ["中で理由つき", { priority: "mid", priority_reason: "急ぎ" }],
      ["理由だけ", { priority_reason: "理由だけ" }],
    ];
    for (const [label, body] of cases) await field422(await patch(w.boss, t.id, body), "priority_reason", label);
    expect(await row(t.id)).toMatchObject({ priority: "mid", priority_reason: null });
    expect((await lines(t.id)).length).toBe(0);
  });

  it("K440-API-009 高 → 中は理由の列が空・知らない値は 422・高のまま理由だけ直すと 1 行", async () => {
    const w = await world();
    const t = await mk(w, w.g1, { priority: "high", priorityReason: "最初の理由" });
    await field422(await patch(w.boss, t.id, { priority: "urgent", priority_reason: "x" }), "priority", "知らない値");
    expect(await row(t.id)).toMatchObject({ priority: "high", priority_reason: "最初の理由" });
    const rewrite = await patchOk(w.boss, t.id, { priority: "high", priority_reason: "直した理由" });
    expect(rewrite["changed"]).toBe(true);
    expect(await row(t.id)).toMatchObject({ priority: "high", priority_reason: "直した理由" });
    const down = await patchOk(w.boss, t.id, { priority: "mid" });
    expect(down["changed"]).toBe(true);
    expect(await row(t.id)).toMatchObject({ priority: "mid", priority_reason: null });
    const ls = await lines(t.id);
    expect(ls.length).toBe(2);
    expect(ls[1]!.body).toBe("高本 が優先度を 高 → 中 に変えた");
  });

  it("K440-API-010 親を決める → 200・列が親の id・変更の 1 行「親を … に決めた」", async () => {
    const w = await world();
    const p = await mk(w, w.g1, { due: jst(8) });
    const t = await mk(w, w.g1);
    const d = await patchOk(w.boss, t.id, { parent_ticket_id: p.id });
    expect(d["changed"]).toBe(true);
    expect(sorted(d["ticket"] as object)).toEqual(["id", "number", "parent_ticket_id", "updated_at"]);
    expect((await row(t.id))["parent_ticket_id"]).toBe(p.id);
    const ls = await lines(t.id);
    expect(ls.length).toBe(1);
    expect(ls[0]!.body).toBe(`高本 が親を ${p.number} に決めた`);
    expect(ls[0]!.changes).toEqual([{ field: "parent", from: null, to: p.number }]);
  });

  it("K440-API-011 親を外す（null）→ 200・列は null・行「親を外した（…）」", async () => {
    const w = await world();
    const p = await mk(w, w.g1, { due: jst(8) });
    const t = await mk(w, w.g1, { parent: p.id });
    const d = await patchOk(w.boss, t.id, { parent_ticket_id: null });
    expect(d["changed"]).toBe(true);
    expect((await row(t.id))["parent_ticket_id"]).toBeNull();
    const ls = await lines(t.id);
    expect(ls[0]!.body).toBe(`高本 が親を外した（${p.number}）`);
    expect(ls[0]!.changes).toEqual([{ field: "parent", from: p.number, to: null }]);
  });

  it("K440-API-012 親を変える（A → B）→ 200・列が B・行「親を A → B に変えた」", async () => {
    const w = await world();
    const a = await mk(w, w.g1, { due: jst(8) });
    const b = await mk(w, w.g1, { due: jst(8) });
    const t = await mk(w, w.g1, { parent: a.id });
    await patchOk(w.boss, t.id, { parent_ticket_id: b.id });
    expect((await row(t.id))["parent_ticket_id"]).toBe(b.id);
    const ls = await lines(t.id);
    expect(ls[0]!.body).toBe(`高本 が親を ${a.number} → ${b.number} に変えた`);
  });

  it("K440-API-013 親が無い uuid・別の会社・消したチケット・自分に見えないチケット → 404・E-PAGE-001・欄 parent_ticket_id・親は変わらない", async () => {
    const w = await world();
    const other = await world();
    const t = await mk(w, w.g1);
    const foreign = await mk(other, other.g1);
    const deleted = await mk(w, w.g1);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [deleted.id]);
    const hidden = await mk(w, w.g2);
    const asks: [Person, string][] = [
      [w.boss, NO_SUCH],
      [w.boss, foreign.id],
      [w.boss, deleted.id],
      [w.e1, hidden.id],
    ];
    for (const [who, parent] of asks) {
      const r = await patch(who, t.id, { parent_ticket_id: parent });
      const j = await asJson(r);
      expect(r.status, parent).toBe(404);
      expect(j["code"]).toBe("E-PAGE-001");
      expect(JSON.stringify(j)).toContain("parent_ticket_id");
    }
    expect((await row(t.id))["parent_ticket_id"]).toBeNull();
    expect((await lines(t.id)).length).toBe(0);
  });

  it("K440-API-014 親が自分自身 → 409・E-TKT-001・何も変わらない", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const r = await patch(w.boss, t.id, { parent_ticket_id: t.id });
    expect(r.status).toBe(409);
    expect((await asJson(r))["code"]).toBe("E-TKT-001");
    expect((await row(t.id))["parent_ticket_id"]).toBeNull();
  });

  it("K440-API-015 親が自分の子・孫 → 409・E-TKT-002・何も変わらない", async () => {
    const w = await world();
    const t = await mk(w, w.g1, { due: jst(9) });
    const c = await mk(w, w.g1, { due: jst(8), parent: t.id });
    const g = await mk(w, w.g1, { due: jst(7), parent: c.id });
    for (const parent of [c.id, g.id]) {
      const r = await patch(w.boss, t.id, { parent_ticket_id: parent });
      expect(r.status, parent).toBe(409);
      expect((await asJson(r))["code"]).toBe("E-TKT-002");
    }
    expect((await row(t.id))["parent_ticket_id"]).toBeNull();
  });

  it("K440-API-016 親が 3 段目／自分に子がいて深くなる → 409・E-TKT-003／親が 2 段目なら 200（3 段まで）", async () => {
    const w = await world();
    const x1 = await mk(w, w.g1, { due: jst(9) });
    const x2 = await mk(w, w.g1, { due: jst(9), parent: x1.id });
    const x3 = await mk(w, w.g1, { due: jst(9), parent: x2.id });
    const t = await mk(w, w.g1, { due: jst(3) });
    const tooDeep = await patch(w.boss, t.id, { parent_ticket_id: x3.id });
    expect(tooDeep.status).toBe(409);
    expect((await asJson(tooDeep))["code"]).toBe("E-TKT-003");
    const withChild = await mk(w, w.g1, { due: jst(3) });
    await mk(w, w.g1, { due: jst(3), parent: withChild.id });
    const deepenChild = await patch(w.boss, withChild.id, { parent_ticket_id: x2.id });
    expect(deepenChild.status).toBe(409);
    expect((await asJson(deepenChild))["code"]).toBe("E-TKT-003");
    expect((await row(t.id))["parent_ticket_id"]).toBeNull();
    expect((await row(withChild.id))["parent_ticket_id"]).toBeNull();
    const ok = await patchOk(w.boss, t.id, { parent_ticket_id: x2.id });
    expect(ok["changed"]).toBe(true);
  });

  it("K440-API-017 詳細であとから親を決める → 親の担当者・グループがチェックを入れても、チケットの担当者・グループ・取引先は変わらない", async () => {
    const w = await world();
    const p = await mk(w, w.g2, { due: jst(8), assignee: w.e2.id });
    const t = await mk(w, w.g1, { assignee: w.e1.id });
    const before = await row(t.id);
    await patchOk(w.boss, t.id, { parent_ticket_id: p.id });
    const after = await row(t.id);
    for (const col of ["assignee_member_id", "scope_id", "client_id", "kind_id", "title"]) expect(after[col], col).toEqual(before[col]);
    expect(after["parent_ticket_id"]).toBe(p.id);
    expect(after["assignee_member_id"]).toBe(w.e1.id);
  });

  it("K440-API-018 知らせ：担当者でない人が期限・優先度・親を変える → 担当者の受け箱に行が 1 つ（種類 ticket.sort_changed・理由と題名の字が無い・メールなし）・3 つ一緒でも 1 通", async () => {
    const w = await world();
    const p = await mk(w, w.g1, { due: jst(10) });
    const t = await mk(w, w.g1, { due: jst(3), assignee: w.e1.id });
    await patchOk(w.boss, t.id, { due_on: jst(5), due_reason: "秘密の理由その一" });
    const one = await notesOf(t.id);
    expect(one.length).toBe(1);
    expect(one[0]).toMatchObject({ member_id: w.e1.id, channel_id: "inapp", event_kind_id: "ticket.sort_changed" });
    const payload = one[0]!["payload"] as { fields: string[]; message_id: string } & Json;
    expect(sorted(payload)).toEqual(["fields", "message_id", "number", "ticket_id", "url"]);
    expect(payload.fields).toEqual(["due_on"]);
    expect(one[0]!["dedupe_key"]).toBe(`ticket.sort_changed:${payload.message_id}`);
    expect(JSON.stringify(payload)).not.toContain("秘密の理由");
    expect(JSON.stringify(payload)).not.toContain("振り分けるチケット");
    await patchOk(w.boss, t.id, { priority: "high", priority_reason: "秘密の理由その二" });
    await patchOk(w.boss, t.id, { parent_ticket_id: p.id });
    const three = await notesOf(t.id);
    expect(three.length).toBe(3);
    expect(three.map((n) => (n["payload"] as { fields: string[] }).fields)).toEqual([["due_on"], ["priority"], ["parent"]]);
    const all = await mk(w, w.g1, { due: jst(3), assignee: w.e1.id });
    await patchOk(w.boss, all.id, {
      due_on: jst(6),
      due_reason: "まとめて",
      priority: "high",
      priority_reason: "急ぎ",
      parent_ticket_id: p.id,
    });
    const batch = await notesOf(all.id);
    expect(batch.length).toBe(1);
    expect((batch[0]!["payload"] as { fields: string[] }).fields).toEqual(["due_on", "priority", "parent"]);
    expect((await f.admin.query("select count(*)::int as n from notifications where tenant_id = $1 and channel_id <> 'inapp'", [w.tenantId])).rows[0].n).toBe(0);
  });

  it("K440-API-019 期限・優先度・親を一緒に変える → 200・変更の 1 行は 1 つ（3 つの changes をこの順・「・」でつなぐ）・証跡 1 行（fields が 3 つ）", async () => {
    const w = await world();
    const p = await mk(w, w.g1, { due: jst(10) });
    const before = jst(3);
    const to = jst(6);
    const t = await mk(w, w.g1, { due: before });
    const d = await patchOk(w.boss, t.id, {
      due_on: to,
      due_reason: "調整した",
      priority: "high",
      priority_reason: "先方が急ぐ",
      parent_ticket_id: p.id,
    });
    expect(d["changed"]).toBe(true);
    expect(sorted(d["ticket"] as object)).toEqual(["due_on", "id", "number", "parent_ticket_id", "priority", "priority_reason", "updated_at"]);
    const ls = await lines(t.id);
    expect(ls.length).toBe(1);
    expect(ls[0]!.changes.map((c) => c.field)).toEqual(["due_on", "priority", "parent"]);
    expect(ls[0]!.body).toBe(
      `高本 が期限を ${md(before)} → ${md(to)} に変えた（理由：調整した）・優先度を 中 → 高 に変えた（理由：先方が急ぐ）・親を ${p.number} に決めた`,
    );
    const au = await audits(w.tenantId);
    expect(au.length).toBe(1);
    expect(((au[0]!["payload"] as { fields: string[] }).fields ?? []).length).toBe(3);
  });

  it("K440-API-020 段と期限を一緒に送る：段が別の会社の段で断られたら期限も書かない（取引ごと戻る）／両方正しければ両方書く", async () => {
    const w = await world();
    const other = await world();
    const before = jst(3);
    const to = jst(5);
    const t = await mk(w, w.g1, { due: before });
    const foreignStage = (
      await f.admin.query<{ id: string }>("select id from ticket_stages where tenant_id = $1 and key = 'todo'", [other.tenantId])
    ).rows[0]!.id;
    const r = await patch(w.boss, t.id, { stage_id: foreignStage, due_on: to, due_reason: "ついでに" });
    expect(r.status, await r.clone().text()).toBe(404);
    expect(String((await row(t.id))["due_text"])).toBe(before);
    expect((await lines(t.id)).length).toBe(0);
    expect((await audits(w.tenantId)).length).toBe(0);
    const ok = await patchOk(w.boss, t.id, { stage_key: "doing", due_on: to, due_reason: "一緒に" });
    expect(ok["changed"]).toBe(true);
    expect(String((await row(t.id))["due_text"])).toBe(to);
    const stage = (
      await f.admin.query<{ key: string | null }>("select s.key from tickets t join ticket_stages s on s.id = t.stage_id where t.id = $1", [t.id])
    ).rows[0]!.key;
    expect(stage).toBe("doing");
    expect((await lines(t.id)).length).toBe(2);
  });

  it("K440-API-021 担当者・番号・完了の時刻など組に無い欄を一緒に送る → 422・E-VAL-018・欄ごと・期限も変わらない", async () => {
    const w = await world();
    const before = jst(3);
    const t = await mk(w, w.g1, { due: before });
    const r = await patch(w.boss, t.id, {
      due_on: jst(5),
      due_reason: "理由",
      assignee_member_id: w.e1.id,
      number: "ZZ-1",
      completed_at: "2026-01-01T00:00:00Z",
    });
    const text = await r.text();
    expect(r.status, text).toBe(422);
    const j = JSON.parse(text) as Json;
    expect(j["code"]).toBe("E-VAL-018");
    for (const k of ["assignee_member_id", "number", "completed_at"]) expect(text, k).toContain(k);
    expect(text).not.toContain("due_reason");
    expect(String((await row(t.id))["due_text"])).toBe(before);
    expect((await row(t.id))["assignee_member_id"]).toBeNull();
  });

  it("K440-API-022 読むだけの人・別の会社の人・消したチケット・見えないチケット → 403・404・404・404・何も変わらない", async () => {
    const w = await world();
    const other = await world();
    const t = await mk(w, w.g1, { due: jst(3) });
    const deleted = await mk(w, w.g1);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [deleted.id]);
    const hidden = await mk(w, w.g2);
    const body = { due_on: jst(5), due_reason: "理由" };
    expect((await patch(w.viewer, t.id, body)).status).toBe(403);
    expect((await patch(other.boss, t.id, body)).status).toBe(404);
    expect((await patch(w.boss, deleted.id, body)).status).toBe(404);
    expect((await patch(w.e1, hidden.id, body)).status).toBe(404);
    expect(String((await row(t.id))["due_text"])).toBe(jst(3));
    expect((await lines(t.id)).length).toBe(0);
  });

  it("K440-API-023 親が自分に見えるが書けないグループ → 200（親にできる物は見えれば足りる）", async () => {
    const w = await world();
    const readOnly = (
      await f.admin.query<{ id: string }>(
        "insert into scopes (tenant_id, name, ticket_prefix, parent_id) values ($1, '閲覧グループ', 'LV', $2) returning id",
        [w.tenantId, w.root],
      )
    ).rows[0]!.id;
    await f.admin.query(
      "insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id) values ($1, $2, 'tickets', $3, 'view')",
      [w.tenantId, w.e1.id, readOnly],
    );
    const p = await mk(w, readOnly, { due: jst(8) });
    const t = await mk(w, w.g1);
    const d = await patchOk(w.e1, t.id, { parent_ticket_id: p.id });
    expect(d["changed"]).toBe(true);
    expect((await row(t.id))["parent_ticket_id"]).toBe(p.id);
  });

  it("K440-API-024 2 人が同時に期限を変える → どちらも 200・変更の 1 行が 2 つ・2 つ目の from は 1 つ目の to・列は 2 つ目の日", async () => {
    const w = await world();
    const start = jst(3);
    const t = await mk(w, w.g1, { due: start });
    const a = jst(5);
    const b = jst(6);
    const rs = await Promise.all([
      patch(w.boss, t.id, { due_on: a, due_reason: "A さんの都合" }),
      patch(w.e1, t.id, { due_on: b, due_reason: "B さんの都合" }),
    ]);
    expect(rs.map((r) => r.status)).toEqual([200, 200]);
    const ls = await lines(t.id);
    expect(ls.length).toBe(2);
    const first = ls.map((l) => l.changes[0]!).find((c) => c.from === start)!;
    const second = ls.map((l) => l.changes[0]!).find((c) => c.from !== start)!;
    expect(first).toBeDefined();
    expect(second.from).toBe(first.to);
    expect(String((await row(t.id))["due_text"])).toBe(String(second.to));
  });

  it("K440-API-025 A の親を B・B の親を A に同時に → 200 が 1 つと 409（E-TKT-002）が 1 つ・輪にならない", async () => {
    const w = await world();
    const a = await mk(w, w.g1, { due: jst(8) });
    const b = await mk(w, w.g1, { due: jst(8) });
    const rs = await Promise.all([
      patch(w.boss, a.id, { parent_ticket_id: b.id }),
      patch(w.e1, b.id, { parent_ticket_id: a.id }),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const lost = rs.find((r) => r.status === 409)!;
    expect((await asJson(lost))["code"]).toBe("E-TKT-002");
    const parents = [(await row(a.id))["parent_ticket_id"], (await row(b.id))["parent_ticket_id"]];
    expect(parents.filter((p) => p !== null).length).toBe(1);
  });

  it("K440-API-026 失敗（手順 S1・書く所）：証跡を書く所で DB が落ちる → 500・E-PAGE-003・期限・優先度・親・変更の 1 行が前のまま", async () => {
    const w = await world();
    const before = jst(3);
    const p = await mk(w, w.g1, { due: jst(9) });
    const t = await mk(w, w.g1, { due: before });
    await failingAudit(w.tenantId, async () => {
      const r = await patch(w.boss, t.id, {
        due_on: jst(5),
        due_reason: "理由",
        priority: "high",
        priority_reason: "急ぎ",
        parent_ticket_id: p.id,
      });
      const text = await r.text();
      expect(r.status).toBe(500);
      expect(JSON.parse(text).code).toBe("E-PAGE-003");
      expect(text).not.toContain("わざと落とした");
      expect(text).not.toContain("急ぎ");
    });
    expect(await row(t.id)).toMatchObject({ priority: "mid", priority_reason: null, parent_ticket_id: null });
    expect(String((await row(t.id))["due_text"])).toBe(before);
    expect((await lines(t.id)).length).toBe(0);
    expect((await audits(w.tenantId)).length).toBe(0);
  });

  it("K440-API-027 関数を直に叩く（読むだけの人・止められた人・別の会社の人）→ not_writable・not_member・not_found・何も変わらない", async () => {
    const w = await world();
    const other = await world();
    const t = await mk(w, w.g1, { due: jst(3) });
    const stopped = await f.person(w.tenantId, w.g1, { name: "止められた人", ticketAbility: "edit" });
    await f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [stopped.id]);
    const p = { due_on: jst(5), due_reason: "理由" };
    expect(await sortSet(w.viewer, t.id, p)).toMatchObject({ error: "not_writable" });
    expect(await sortSet(stopped, t.id, p)).toMatchObject({ error: "not_member" });
    expect(await sortSet(other.boss, t.id, p)).toMatchObject({ error: "not_found" });
    expect(String((await row(t.id))["due_text"])).toBe(jst(3));
    expect((await lines(t.id)).length).toBe(0);
  });

  it("K440-API-028 変えた後に詳細（GET /tickets/:id）を開き直す → due_on・priority・priority_reason・parent_ticket_id が変えた値", async () => {
    const w = await world();
    const p = await mk(w, w.g1, { due: jst(10) });
    const t = await mk(w, w.g1, { due: jst(3) });
    await patchOk(w.boss, t.id, {
      due_on: jst(6),
      due_reason: "理由",
      priority: "high",
      priority_reason: "急ぎの理由",
      parent_ticket_id: p.id,
    });
    const r = await f.req("GET", `/tickets/${t.id}`, { headers: w.boss.auth });
    expect(r.status, await r.clone().text()).toBe(200);
    const tk = (((await asJson(r))["data"] ?? {}) as Json)["ticket"] as Json;
    expect(dateOf(tk["due_on"])).toBe(jst(6));
    expect(tk["priority"]).toBe("high");
    expect(tk["priority_reason"]).toBe("急ぎの理由");
    expect(tk["parent_ticket_id"]).toBe(p.id);
  });

  it("K440-API-029 知らせない場合：本人が変えた・担当者がいない・担当者が止められている・何も変わらなかった → 行が増えない", async () => {
    const w = await world();
    const stopped = await f.person(w.tenantId, w.g1, { name: "止められた人", ticketAbility: "edit" });
    await f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [stopped.id]);
    const own = await mk(w, w.g1, { due: jst(3), assignee: w.boss.id });
    const nobody = await mk(w, w.g1, { due: jst(3) });
    const gone = await mk(w, w.g1, { due: jst(3), assignee: stopped.id });
    const same = await mk(w, w.g1, { due: jst(3), assignee: w.e1.id });
    for (const t of [own, nobody, gone]) await patchOk(w.boss, t.id, { due_on: jst(5), due_reason: "理由" });
    for (const t of [own, nobody, gone]) expect((await notesOf(t.id)).length, t.number).toBe(0);
    await patchOk(w.boss, same.id, { due_on: jst(5), due_reason: "一度目" });
    expect((await notesOf(same.id)).length).toBe(1);
    const again = await patchOk(w.boss, same.id, { due_on: jst(5), due_reason: "二度目" });
    expect(again["changed"]).toBe(false);
    expect((await notesOf(same.id)).length).toBe(1);
  });

  it("K440-API-030 失敗（手順 S2・知らせ）：担当者の受け箱の行を書く所で DB が落ちる → 500・E-PAGE-003・取引ごと戻る（期限・変更の 1 行・証跡が前のまま）", async () => {
    const w = await world();
    const before = jst(3);
    const t = await mk(w, w.g1, { due: before, assignee: w.e1.id });
    await failingNote(w.tenantId, async () => {
      const r = await patch(w.boss, t.id, { due_on: jst(5), due_reason: "理由の字" });
      const text = await r.text();
      expect(r.status).toBe(500);
      expect(JSON.parse(text).code).toBe("E-PAGE-003");
      expect(text).not.toContain("わざと落とした");
      expect(text).not.toContain("理由の字");
    });
    expect(String((await row(t.id))["due_text"])).toBe(before);
    expect((await lines(t.id)).length).toBe(0);
    expect((await audits(w.tenantId)).length).toBe(0);
    expect((await notesOf(t.id)).length).toBe(0);
  });
});
