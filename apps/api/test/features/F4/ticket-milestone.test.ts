// v1.0.4 K-1492「チケットの節目を選ぶ・変える・外す（updateTicket の組『節目』・createTicket の milestone_id・getTicket の milestone・複製は節目も運ぶ）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1492-API-… / K1492-DB-…）は 11_tickets/K-1492.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形（決める人の答え answer=64c4dc682019・D-128.211。表・列・守り・更新の行の引き金は K-1490）:
//   updateTicket  PATCH /api/v1/tickets/:id   body：milestone_id（uuid か null＝外す）
//     200 { data: { ticket: { id, number, updated_at, milestone_id }, changed, message_id: null } }
//     そのチケットを書ける人（app.ticket_writable）。段は見ない。同じ節目は何も書かず changed false
//     節目が無い・消した・別の会社は 404 E-PAGE-001（欄・明細なし・在るかを漏らさない）／uuid でない字は入口の 422 VALIDATION_ERROR（欄 milestone_id）
//     更新の行と証跡は、取引の終わりに K-1490 の引き金 tickets_change_milestone が K-1462 の app.ticket_change_log で書く：
//       changes [{ field: "milestone", from: 前の節目の名前か null, to: 今の名前か null, raw_from, raw_to }]・本文「〈名前〉 が節目を変えた」・証跡 ticket.change
//   createTicket  POST /api/v1/tickets   body に milestone_id（uuid か null・省けば null）。無い・消した・別の会社は 404 E-PAGE-001・チケットは作らない
//   getTicket     GET /api/v1/tickets/:id  data.milestone = { id, name, due_on, color_key } か null（今の名前と期日と色・color_key は K-1621）
//   複製（duplicate_of・copy に fields）：元の節目も新しいチケットに入る
// DB の関数（packages/db/migrations/20261202130200_ticket_milestone_set.sql）:
//   app.ticket_milestone_set(p_ticket uuid, p jsonb) returns jsonb … p は { milestone_id }。
//     答え { ticket, changed, message_id: null } か { error: not_member | not_found | not_writable | milestone_gone | bad_milestone | guard_failed, field? }
//   app.ticket_create(jsonb)：milestone_id が選べなければ { ok: false, status: 404, code: 'MILESTONE_GONE', field: 'milestone_id' }
//   app.ticket_duplicate_read：答えの src に milestone_id
//   app.ticket_milestone_of(uuid)：詳細に出す { id, name, due_on, color_key } か null
//
// 口の振る舞い（K-387 の apps/api/src/hooks/ticket-update.ts の register）と errors.ts は、試験の本体（it の中）で 1 回だけ読む。
//   まだ無いファイルを準備で読んで準備ごと落とさないため（準備の赤と本体の赤を分ける・answer=8f745003d023）。
//   節目の行（ticket_milestones）も本体の中で入れる（表が無い木でも準備を落とさない）。
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { withTenant } from "@kaname/db/context";
import { SCHEMAS } from "@kaname/contracts/schemas";
import { ticketHooks } from "../../../src/hooks/tickets.js";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { jstDay } from "../../jst-clock.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";
import {
  changeRows,
  failInsert,
  fieldRows,
  mkTicket,
  ticketAudits,
  type World as LogWorld,
} from "./change-log.harness.js";

let f: Fixture;
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..", "..", "..");
let loaded = false;
async function ready(): Promise<void> {
  if (loaded) return;
  const m = (await import(join(HERE, "..", "..", "..", "src", "hooks", "ticket-update.ts"))) as {
    register: HookModule;
  };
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
const noExtra = (j: Json): void => {
  for (const k of ["field", "details", "detail"]) expect(Object.keys(j), `${k} を付けない`).not.toContain(k);
};

interface World extends LogWorld {
  viewer: Person;
  stranger: Person;
}
async function world(): Promise<World> {
  await ready();
  const c = await f.company(`K1492 の会社 ${Math.random().toString(36).slice(2, 7)}`, "MS");
  const kindId = (
    await f.admin.query<{ id: string }>(
      "select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null",
      [c.tenantId],
    )
  ).rows[0]!.id;
  const boss = await f.person(c.tenantId, c.rootScope, { name: "高本", ticketAbility: "edit" });
  const sato = await f.person(c.tenantId, c.rootScope, { name: "佐藤", ticketAbility: "edit" });
  const viewer = await f.person(c.tenantId, c.rootScope, { name: "読むだけの人", ticketAbility: "view" });
  const otherScope = (
    await f.admin.query<{ id: string }>(
      "insert into scopes (tenant_id, name, ticket_prefix, parent_id) values ($1, '別のグループ', 'OT', $2) returning id",
      [c.tenantId, c.rootScope],
    )
  ).rows[0]!.id;
  const stranger = await f.person(c.tenantId, otherScope, { name: "見えない人", ticketAbility: null });
  return { tenantId: c.tenantId, root: c.rootScope, kindId, boss, sato, viewer, stranger };
}
const mk = (w: World, o: { stage?: string; assignee?: string | null } = {}) =>
  mkTicket(f, w, { title: "マイルストーンを付けるチケット", stage: o.stage ?? "doing", assignee: o.assignee });
/** 節目の行を DB に直に足す（K-1491 の口を使わない） */
const addMile = async (w: { tenantId: string }, name: string, o: { due?: string; deleted?: boolean } = {}) =>
  (
    await f.admin.query<{ id: string }>(
      `insert into ticket_milestones (tenant_id, name, due_on, position, deleted_at)
       values ($1, $2, $3::date, 10, $4) returning id`,
      [w.tenantId, name, o.due ?? "2026-12-25", o.deleted ? new Date().toISOString() : null],
    )
  ).rows[0]!.id;
/** 節目つきのチケットを直に作る（準備。update でなく insert で入れるので、節目の更新の行は出ない） */
async function mkWith(w: World, milestone: string): Promise<{ id: string; number: string }> {
  const t = await mk(w);
  const number = `${t.number}-M`;
  return (
    await f.admin.query<{ id: string; number: string }>(
      `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, milestone_id)
       select tenant_id, scope_id, $2, kind_id, stage_id, title, assignee_member_id, $3 from tickets where id = $1
       returning id, number`,
      [t.id, number, milestone],
    )
  ).rows[0]!;
}
const mileOf = async (id: string): Promise<string | null> =>
  (await f.admin.query<{ m: string | null }>("select milestone_id as m from tickets where id = $1", [id])).rows[0]!.m;
const mileRows = (id: string) => fieldRows(f, id, "milestone");
const patch = (who: Person | null, id: string, body: unknown) =>
  f.req("PATCH", `/tickets/${id}`, { headers: who ? who.auth : {}, body });
async function patchOk(who: Person, id: string, body: unknown): Promise<Json> {
  const r = await patch(who, id, body);
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await asJson(r))["data"] ?? {}) as Json;
}
const detail = async (who: Person, id: string): Promise<Json> => {
  const r = await f.req("GET", `/tickets/${id}`, { headers: who.auth });
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await asJson(r))["data"] ?? {}) as Json;
};
const createBody = (w: World, extra: Json = {}): Json => ({
  scope_id: w.root,
  kind_id: w.kindId,
  title: "マイルストーンつきで作る",
  assignee_member_id: w.boss.id,
  due_on: jstDay(3),
  ...extra,
});
const create = (w: World, extra: Json = {}) =>
  f.req("POST", "/tickets", { headers: w.boss.auth, body: createBody(w, extra) });
const madeId = async (r: Response): Promise<string> => {
  expect(r.status, await r.clone().text()).toBe(201);
  return ((await asJson(r))["data"] as Json)["id"] as string;
};
const ticketCount = async (w: World): Promise<number> =>
  Number(
    (await f.admin.query<{ n: string }>("select count(*) as n from tickets where tenant_id = $1", [w.tenantId]))
      .rows[0]!.n,
  );
const ctxOf = (who: Person) => ({ tenantId: who.tenantId, userId: who.id, role: "member" as const, stepUpAt: null });
const milestoneSet = (who: Person, ticket: string, p: object): Promise<Json> =>
  withTenant(f.pool, ctxOf(who), async (cl) => {
    const r = await cl.query<{ v: Json }>("select app.ticket_milestone_set($1::uuid, $2::jsonb) as v", [
      ticket,
      JSON.stringify(p),
    ]);
    return r.rows[0]!.v;
  });
/** 錠を待っている接続が n 本になるまで待つ（固定の時間で待たない・10 秒で諦めて落とす） */
async function waitLocked(n: number): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    const got = Number(
      (
        await f.admin.query<{ n: string }>(
          "select count(*) as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
        )
      ).rows[0]!.n,
    );
    if (got >= n) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`錠を待つ接続が ${n} 本にならない`);
}
async function failMilestoneUpdate(tenantId: string, fn: () => Promise<void>): Promise<void> {
  const name = `k1492_fail_${Math.random().toString(36).slice(2, 8)}`;
  await f.admin.query(
    `create function public.${name}() returns trigger language plpgsql as $$
     begin if new.tenant_id = '${tenantId}'::uuid and new.milestone_id is distinct from old.milestone_id then raise exception 'K-1492 の試験でわざと落とした'; end if; return new; end $$`,
  );
  await f.admin.query(`create trigger ${name} before update on tickets for each row execute function public.${name}()`);
  try {
    await fn();
  } finally {
    await f.admin.query(`drop trigger if exists ${name} on tickets`);
    await f.admin.query(`drop function if exists public.${name}()`);
  }
}

describe("K-1492 節目の組（updateTicket・本物の DB）", () => {
  it("K1492-API-001 担当者が節目を選ぶ：200・答えの鍵は changed・message_id・ticket ちょうど・ticket の鍵は id・milestone_id・number・updated_at ちょうど。列が変わり、更新の行が 1 つ（milestone・null → 名前・raw は id・本文「高本 が節目を変えた」・書いたのは高本）と証跡 ticket.change が 1 つ", async () => {
    const w = await world();
    const t = await mk(w);
    const m = await addMile(w, "12 月の締め");
    const d = await patchOk(w.boss, t.id, { milestone_id: m });
    expect(sorted(d)).toEqual(["changed", "message_id", "ticket"]);
    expect(d["changed"]).toBe(true);
    expect(d["message_id"]).toBeNull();
    const tk = d["ticket"] as Json;
    expect(sorted(tk)).toEqual(["id", "milestone_id", "number", "updated_at"]);
    expect(tk).toMatchObject({ id: t.id, number: t.number, milestone_id: m });
    expect(await mileOf(t.id)).toBe(m);
    const rows = await mileRows(t.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.changes).toEqual([
      { field: "milestone", from: null, to: "12 月の締め", raw_from: null, raw_to: m },
    ]);
    expect(rows[0]!.body).toBe("高本 がマイルストーンを変えた");
    expect(rows[0]!.author_member_id).toBe(w.boss.id);
    const audits = await ticketAudits(f, t.id);
    expect(audits.filter((a) => a.action === "ticket.change")).toHaveLength(1);
  });

  it("K1492-API-002 別の節目に替える・外す（null）：from／to は節目の名前（外すと to は null）・raw は id。列は替えた id・外すと null", async () => {
    const w = await world();
    const a = await addMile(w, "12 月の締め");
    const b = await addMile(w, "保守契約の更新", { due: "2027-01-15" });
    const t = await mkWith(w, a);
    const before = (await mileRows(t.id)).length;
    await patchOk(w.boss, t.id, { milestone_id: b });
    expect(await mileOf(t.id)).toBe(b);
    await patchOk(w.boss, t.id, { milestone_id: null });
    expect(await mileOf(t.id)).toBeNull();
    const rows = (await mileRows(t.id)).slice(before);
    expect(rows.map((r) => r.changes)).toEqual([
      [{ field: "milestone", from: "12 月の締め", to: "保守契約の更新", raw_from: a, raw_to: b }],
      [{ field: "milestone", from: "保守契約の更新", to: null, raw_from: b, raw_to: null }],
    ]);
  });

  it("K1492-API-003 同じ節目をもう一度・節目なしに null（二度押し）：200・changed false・message_id null・更新時刻・更新の行・証跡が増えない", async () => {
    const w = await world();
    const t = await mk(w);
    const m = await addMile(w, "12 月の締め");
    await patchOk(w.boss, t.id, { milestone_id: m });
    const at = (await f.admin.query<{ u: Date }>("select updated_at as u from tickets where id = $1", [t.id])).rows[0]!
      .u;
    const rows = (await changeRows(f, t.id)).length;
    const audits = (await ticketAudits(f, t.id)).length;
    const again = await patchOk(w.boss, t.id, { milestone_id: m });
    expect(again["changed"]).toBe(false);
    expect(again["message_id"]).toBeNull();
    const u = await mk(w);
    expect((await patchOk(w.boss, u.id, { milestone_id: null }))["changed"]).toBe(false);
    const at2 = (await f.admin.query<{ u: Date }>("select updated_at as u from tickets where id = $1", [t.id])).rows[0]!
      .u;
    expect(at2.toISOString()).toBe(at.toISOString());
    expect(await changeRows(f, t.id)).toHaveLength(rows);
    expect(await ticketAudits(f, t.id)).toHaveLength(audits);
    expect(await mileRows(u.id)).toHaveLength(0);
  });

  it("K1492-API-004 選べない節目：無い id・消した節目・別の会社の節目は 404 E-PAGE-001（体に field・details・detail が無い）。列・更新の行は前のまま", async () => {
    const w = await world();
    const other = await world();
    const keep = await addMile(w, "今のマイルストーン");
    const t = await mkWith(w, keep);
    const rows = (await mileRows(t.id)).length;
    const gone = await addMile(w, "消したマイルストーン", { deleted: true });
    const theirs = await addMile(other, "他社のマイルストーン");
    for (const [id, label] of [
      [randomUUID(), "無い id"],
      [gone, "消したマイルストーン"],
      [theirs, "別の会社のマイルストーン"],
    ] as const) {
      const r = await patch(w.boss, t.id, { milestone_id: id });
      expect(r.status, label).toBe(404);
      const j = await asJson(r);
      expect(j["code"], label).toBe("E-PAGE-001");
      noExtra(j);
    }
    expect(await mileOf(t.id)).toBe(keep);
    expect(await mileRows(t.id)).toHaveLength(rows);
  });

  it("K1492-API-005 形の外：uuid でない字・数・空の字・並びは入口の 422 VALIDATION_ERROR（欄 milestone_id）・列は前のまま", async () => {
    const w = await world();
    const t = await mk(w);
    for (const v of ["12 月の締め", 5, "", ["x"]]) {
      const r = await patch(w.boss, t.id, { milestone_id: v });
      const text = await r.text();
      expect(r.status, `${JSON.stringify(v)}: ${text}`).toBe(422);
      const j = JSON.parse(text) as Json;
      expect(j["code"]).toBe("VALIDATION_ERROR");
      expect(((j["details"] ?? []) as { field: string }[]).map((x) => x.field)).toContain("milestone_id");
    }
    expect(await mileOf(t.id)).toBeNull();
  });

  it("K1492-API-006 変えられない人：見るだけ 403・見えない人・別の会社の人・無いチケット・消したチケットは 404（体に field・details・detail が無い）・止められた人 403・ログインなし 401。列・更新の行は前のまま", async () => {
    const w = await world();
    const other = await world();
    const t = await mk(w);
    const gone = await mk(w);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [gone.id]);
    const stopped = await f.person(w.tenantId, w.root, { name: "止められた人", ticketAbility: "edit" });
    await f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [stopped.id]);
    const body = { milestone_id: await addMile(w, "12 月の締め") };
    expect((await patch(w.viewer, t.id, body)).status).toBe(403);
    for (const [r, label] of [
      [await patch(w.stranger, t.id, body), "見えない人"],
      [await patch(other.boss, t.id, body), "別の会社の人"],
      [await patch(w.boss, randomUUID(), body), "無い id"],
      [await patch(w.boss, gone.id, body), "消したチケット"],
    ] as const) {
      expect(r.status, label).toBe(404);
      const j = await asJson(r);
      expect(["NOT_FOUND", "E-PAGE-001"], label).toContain(j["code"]);
      noExtra(j);
    }
    expect((await patch(stopped, t.id, body)).status).toBe(403);
    expect((await patch(null, t.id, body)).status).toBe(401);
    expect(await mileOf(t.id)).toBeNull();
    expect(await mileOf(gone.id)).toBeNull();
    expect(await mileRows(t.id)).toHaveLength(0);
  });

  it("K1492-API-007 段は見ない：完了したチケット・承認待ちの段でも 200 で節目が変わり、段は前のまま。担当者でない書ける人（佐藤）も変えられ、更新の行の書いた人は佐藤", async () => {
    const w = await world();
    const m = await addMile(w, "12 月の締め");
    for (const stage of ["done", "awaiting_approval"]) {
      const t = await mk(w, { stage });
      await patchOk(w.boss, t.id, { milestone_id: m });
      expect(await mileOf(t.id), stage).toBe(m);
      const s = (
        await f.admin.query<{ k: string }>(
          "select s.key as k from tickets t join ticket_stages s on s.id = t.stage_id where t.id = $1",
          [t.id],
        )
      ).rows[0]!.k;
      expect(s, stage).toBe(stage);
    }
    const u = await mk(w);
    await patchOk(w.sato, u.id, { milestone_id: m });
    expect((await mileRows(u.id))[0]!.author_member_id).toBe(w.sato.id);
  });

  it("K1492-API-008 ほかの組と一緒に送る：節目と優先度（高・理由つき）は両方入る／節目と自分を親にする（409 E-TKT-001）は全部戻り節目も変わらない／節目と担当者（組に無い欄）は 422 E-VAL-018 で欄は assignee_member_id だけ", async () => {
    const w = await world();
    const m = await addMile(w, "12 月の締め");
    const t = await mk(w);
    await patchOk(w.boss, t.id, { milestone_id: m, priority: "high", priority_reason: "先方の締め" });
    expect(await mileOf(t.id)).toBe(m);
    expect(
      (await f.admin.query<{ p: string }>("select priority as p from tickets where id = $1", [t.id])).rows[0]!.p,
    ).toBe("high");
    const u = await mk(w);
    const self = await patch(w.boss, u.id, { milestone_id: m, parent_ticket_id: u.id });
    expect(self.status).toBe(409);
    expect((await asJson(self))["code"]).toBe("E-TKT-001");
    expect(await mileOf(u.id)).toBeNull();
    expect(await mileRows(u.id)).toHaveLength(0);
    const v = await mk(w);
    const mixed = await patch(w.boss, v.id, { milestone_id: m, assignee_member_id: w.sato.id });
    expect(mixed.status).toBe(422);
    const j = await asJson(mixed);
    expect(j["code"]).toBe("E-VAL-018");
    expect(((j["details"] ?? []) as { field: string }[]).map((x) => x.field)).toEqual(["assignee_member_id"]);
    expect(await mileOf(v.id)).toBeNull();
  });

  it("K1492-API-009 失敗（手順 S1）：節目の列を書く所で DB が落ちる → 503・E-PAGE-003・列・更新の行・証跡は前のまま・答えとログに節目の名前が出ない。戻れば同じ要求が 200", async () => {
    const w = await world();
    const t = await mk(w);
    const m = await addMile(w, "落ちるマイルストーンの名前");
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await failMilestoneUpdate(w.tenantId, async () => {
        const r = await patch(w.boss, t.id, { milestone_id: m });
        const text = await r.text();
        expect(r.status).toBe(503);
        expect((JSON.parse(text) as Json)["code"]).toBe("E-PAGE-003");
        expect(text).not.toContain("落ちるマイルストーンの名前");
        expect(text).not.toContain("わざと落とした");
      });
      expect(spy.mock.calls.flat().map(String).join("\n")).not.toContain("落ちるマイルストーンの名前");
    } finally {
      spy.mockRestore();
    }
    expect(await mileOf(t.id)).toBeNull();
    expect(await mileRows(t.id)).toHaveLength(0);
    await patchOk(w.boss, t.id, { milestone_id: m });
    expect(await mileOf(t.id)).toBe(m);
  });

  it("K1492-API-010 失敗（手順 S2）：取引の終わりに更新の行（ticket_messages）を書く所で DB が落ちる → 503・E-PAGE-003・列は前のまま（commit ごと戻る）・証跡 ticket.change は 0", async () => {
    const w = await world();
    const t = await mk(w);
    const m = await addMile(w, "12 月の締め");
    await failInsert(f, "ticket_messages", w.tenantId, async () => {
      const r = await patch(w.boss, t.id, { milestone_id: m });
      expect(r.status).toBe(503);
      expect((await asJson(r))["code"]).toBe("E-PAGE-003");
    });
    expect(await mileOf(t.id)).toBeNull();
    expect(await mileRows(t.id)).toHaveLength(0);
    expect((await ticketAudits(f, t.id)).filter((a) => a.action === "ticket.change")).toHaveLength(0);
  });

  it("K1492-API-011 DB の 2 層目（関数 app.ticket_milestone_set を直に）：見るだけ not_writable・止められた人 not_member・別の会社の人 not_found・消した節目と別の会社の節目 milestone_gone・数の字 bad_milestone（field milestone_id）。列は前のまま。選べる節目なら changed true・message_id null", async () => {
    const w = await world();
    const other = await world();
    const t = await mk(w);
    const m = await addMile(w, "12 月の締め");
    const gone = await addMile(w, "消したマイルストーン", { deleted: true });
    const theirs = await addMile(other, "他社のマイルストーン");
    const stopped = await f.person(w.tenantId, w.root, { name: "止められた人", ticketAbility: "edit" });
    await f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [stopped.id]);
    expect((await milestoneSet(w.viewer, t.id, { milestone_id: m }))["error"]).toBe("not_writable");
    expect((await milestoneSet(stopped, t.id, { milestone_id: m }))["error"]).toBe("not_member");
    expect((await milestoneSet(other.boss, t.id, { milestone_id: m }))["error"]).toBe("not_found");
    expect((await milestoneSet(w.boss, t.id, { milestone_id: gone }))["error"]).toBe("milestone_gone");
    expect((await milestoneSet(w.boss, t.id, { milestone_id: theirs }))["error"]).toBe("milestone_gone");
    expect(await milestoneSet(w.boss, t.id, { milestone_id: 5 })).toMatchObject({
      error: "bad_milestone",
      field: "milestone_id",
    });
    expect(await mileOf(t.id)).toBeNull();
    const ok = await milestoneSet(w.boss, t.id, { milestone_id: m });
    expect(ok).toMatchObject({ changed: true, message_id: null });
    expect(await mileOf(t.id)).toBe(m);
  });

  it("K1492-API-012 関数の答えの言葉 → 答え（errors.ts の replyOf）：not_found・milestone_gone 404 E-PAGE-001／not_member・not_writable 403 FORBIDDEN／bad_milestone 422 欄 milestone_id／guard_failed・知らない言葉・空 503 E-PAGE-003。404・503 の体に field・details・detail が無い", async () => {
    const m = (await import(
      join(HERE, "..", "..", "..", "src", "features", "F4", "ticket-milestone", "errors.ts")
    )) as {
      replyOf: (r: { error?: unknown; field?: unknown }, where: string) => { status: number; body: unknown };
    };
    const where = "マイルストーンを変える";
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      for (const word of ["not_found", "milestone_gone"]) {
        const r = m.replyOf({ error: word }, where);
        expect(r.status, word).toBe(404);
        expect(r.body, word).toMatchObject({ code: "E-PAGE-001" });
        noExtra(r.body as Json);
      }
      for (const word of ["not_member", "not_writable"]) {
        const r = m.replyOf({ error: word }, where);
        expect(r.status, word).toBe(403);
        expect(r.body, word).toMatchObject({ code: "FORBIDDEN" });
      }
      const bad = m.replyOf({ error: "bad_milestone", field: "milestone_id" }, where);
      expect(bad.status).toBe(422);
      expect(bad.body).toMatchObject({ code: "VALIDATION_ERROR" });
      expect(((bad.body as Json)["details"] as { field: string }[]).map((x) => x.field)).toEqual(["milestone_id"]);
      for (const word of ["guard_failed", "何かの言葉", undefined]) {
        const r = m.replyOf({ error: word }, where);
        expect(r.status, String(word)).toBe(503);
        expect(r.body, String(word)).toMatchObject({ code: "E-PAGE-003" });
        noExtra(r.body as Json);
      }
    } finally {
      spy.mockRestore();
    }
  });

  it("K1492-API-013 同時に 2 人が別の節目を選ぶ：どちらも 200・更新の行は 2 つで、2 つ目の from は 1 つ目の to・今の列は 2 つ目の to の id", async () => {
    const w = await world();
    const t = await mk(w);
    const a = await addMile(w, "12 月の締め");
    const b = await addMile(w, "保守契約の更新");
    const [r1, r2] = await Promise.all([
      patch(w.boss, t.id, { milestone_id: a }),
      patch(w.sato, t.id, { milestone_id: b }),
    ]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    const rows = await mileRows(t.id);
    expect(rows).toHaveLength(2);
    const [c1, c2] = [rows[0]!.changes[0]!, rows[1]!.changes[0]!];
    expect(c2.from).toBe(c1.to);
    expect(await mileOf(t.id)).toBe(c2.raw_to);
  });

  it("K1492-API-014 詳細（getTicket）：milestone は鍵 id・name・due_on ちょうど（due_on は YYYY-MM-DD）・節目が無ければ null・節目の名前と期日を直すと今の値で出る。答えは契約の形 TicketDetail（strict）に合う", async () => {
    const w = await world();
    const t = await mk(w);
    const none = await detail(w.boss, t.id);
    expect(none["milestone"]).toBeNull();
    expect(SCHEMAS["TicketDetail"]!.safeParse(none).success).toBe(true);
    const m = await addMile(w, "12 月の締め", { due: "2026-12-25" });
    await patchOk(w.boss, t.id, { milestone_id: m });
    const d = await detail(w.boss, t.id);
    const ms = d["milestone"] as Json;
    expect(sorted(ms)).toEqual(["color_key", "due_on", "id", "name"]);
    expect(ms).toEqual({ id: m, name: "12 月の締め", due_on: "2026-12-25", color_key: "indigo" });
    expect((d["ticket"] as Json)["milestone_id"]).toBe(m);
    expect(SCHEMAS["TicketDetail"]!.safeParse(d).success).toBe(true);
    await f.admin.query("update ticket_milestones set name = '年末の締め', due_on = '2026-12-28' where id = $1", [m]);
    expect((await detail(w.viewer, t.id))["milestone"]).toEqual({
      id: m,
      name: "年末の締め",
      due_on: "2026-12-28",
      color_key: "indigo",
    });
  });

  it("K1492-API-015 作る（createTicket）：milestone_id を送ると 201 で列に入り、更新の行（欄 milestone）は出ない（作成の行だけ）・null と送らないは節目なし", async () => {
    const w = await world();
    const m = await addMile(w, "12 月の締め");
    const id = await madeId(await create(w, { milestone_id: m }));
    expect(await mileOf(id)).toBe(m);
    expect(await mileRows(id)).toHaveLength(0);
    expect(await mileOf(await madeId(await create(w, { milestone_id: null })))).toBeNull();
    expect(await mileOf(await madeId(await create(w)))).toBeNull();
  });

  it("K1492-API-016 作る：無い id・消した節目・別の会社の節目は 404 E-PAGE-001（欄・明細なし）・uuid でない字は 422（欄 milestone_id）。どれもチケットは増えない", async () => {
    const w = await world();
    const other = await world();
    const gone = await addMile(w, "消したマイルストーン", { deleted: true });
    const theirs = await addMile(other, "他社のマイルストーン");
    const before = await ticketCount(w);
    for (const [v, label] of [
      [randomUUID(), "無い id"],
      [gone, "消したマイルストーン"],
      [theirs, "別の会社のマイルストーン"],
    ] as const) {
      const r = await create(w, { milestone_id: v });
      expect(r.status, label).toBe(404);
      const j = await asJson(r);
      expect(j["code"], label).toBe("E-PAGE-001");
      noExtra(j);
    }
    const bad = await create(w, { milestone_id: "12 月の締め" });
    expect(bad.status).toBe(422);
    expect((((await asJson(bad))["details"] ?? []) as { field: string }[]).map((x) => x.field)).toContain(
      "milestone_id",
    );
    expect(await ticketCount(w)).toBe(before);
  });

  it("K1492-API-019 消すと同時に選ぶ：K-1491 の消す関数（節目の行を for update で先に押さえる）の取引の中で、詳細の口（updateTicket）と作る口（createTicket）がその節目を選ぶ → どちらも消す取引の確定を待って 404 E-PAGE-001（欄なし）。消した節目を指すチケットは 0・選ぶ側の更新の行も 0", async () => {
    const w = await world();
    // 対象の種類 ticket_milestones は K-1490 の migration が足す（無い木では grant を飛ばす・settings.harness.ts の grant と同じ）
    await f.admin.query(
      "insert into permissions (tenant_id, grantee_member_id, target_kind_id, ability_id, scope_id) select $1, $2, key, 'edit', null from target_kinds where key = 'ticket_milestones'",
      [w.tenantId, w.boss.id],
    );
    const m = await addMile(w, "消えるマイルストーン");
    const t = await mk(w);
    let pending: Promise<Response>[] = [];
    await withTenant(f.pool, ctxOf(w.boss), async (cl) => {
      const r = await cl.query<{ v: Json }>("select app.ticket_milestone_delete($1::uuid, null, false) as v", [m]);
      expect(r.rows[0]!.v["error"], JSON.stringify(r.rows[0]!.v)).toBeUndefined();
      pending = [
        patch(w.sato, t.id, { milestone_id: m }),
        f.req("POST", "/tickets", {
          headers: w.sato.auth,
          body: createBody(w, { assignee_member_id: w.sato.id, milestone_id: m }),
        }),
      ];
      await waitLocked(2);
    });
    const [p, c] = await Promise.all(pending);
    for (const [r, label] of [
      [p, "詳細の口"],
      [c, "作る口"],
    ] as const) {
      expect(r.status, `${label}: ${await r.clone().text()}`).toBe(404);
      const j = await asJson(r);
      expect(j["code"], label).toBe("E-PAGE-001");
      noExtra(j);
    }
    expect(await mileOf(t.id)).toBeNull();
    expect(await mileRows(t.id)).toHaveLength(0);
    const n = (await f.admin.query<{ n: string }>("select count(*) as n from tickets where milestone_id = $1", [m]))
      .rows[0]!.n;
    expect(Number(n)).toBe(0);
  });

  it("K1492-API-020 作る口の最後の砦：insert で守りの引き金と同じ 23503（文「節目が無い」）が出たら、K-1424 の優先度の段の見分け（文「優先度の段が無い」）に取り違えず 404 E-PAGE-001（欄・明細なし）・503 にしない・チケットは増えない", async () => {
    const w = await world();
    const m = await addMile(w, "12 月の締め");
    const name = `k1492_gone_${Math.random().toString(36).slice(2, 8)}`;
    // ③ の for share を通った後で、K-1490 の守りの引き金 tickets_milestone_guard と同じ 23503 を出す（その会社の insert だけ）
    await f.admin.query(
      `create function public.${name}() returns trigger language plpgsql as $$
       begin if new.tenant_id = '${w.tenantId}'::uuid then raise exception '節目が無い' using errcode = '23503'; end if; return new; end $$`,
    );
    await f.admin.query(
      `create trigger ${name} before insert on tickets for each row execute function public.${name}()`,
    );
    try {
      const before = await ticketCount(w);
      const r = await create(w, { milestone_id: m });
      expect(r.status, await r.clone().text()).toBe(404);
      const j = await asJson(r);
      expect(j["code"]).toBe("E-PAGE-001");
      noExtra(j);
      expect(await ticketCount(w)).toBe(before);
    } finally {
      await f.admin.query(`drop trigger if exists ${name} on tickets`);
      await f.admin.query(`drop function if exists public.${name}()`);
    }
  });

  it("K1492-API-017 複製（duplicate_of）：copy に fields なら元の節目が入る（別の節目を送っても元が勝つ・元が節目なしなら送っても節目なし）／fields を写さないときは送った milestone_id（送らなければ節目なし）", async () => {
    const w = await world();
    const a = await addMile(w, "12 月の締め");
    const b = await addMile(w, "保守契約の更新");
    const src = await madeId(await create(w, { milestone_id: a }));
    const bare = await madeId(await create(w));
    const copied = await madeId(await create(w, { duplicate_of: src, copy: ["fields"] }));
    expect(await mileOf(copied)).toBe(a);
    const srcWins = await madeId(await create(w, { duplicate_of: src, copy: ["fields"], milestone_id: b }));
    expect(await mileOf(srcWins), "fields を写すと元のマイルストーンが勝つ").toBe(a);
    const noneWins = await madeId(await create(w, { duplicate_of: bare, copy: ["fields"], milestone_id: b }));
    expect(await mileOf(noneWins), "元がマイルストーンなしなら送ってもマイルストーンなし").toBeNull();
    const own = await madeId(await create(w, { duplicate_of: src, copy: ["body"], milestone_id: b }));
    expect(await mileOf(own)).toBe(b);
    const plain = await madeId(await create(w, { duplicate_of: src, copy: ["body"] }));
    expect(await mileOf(plain)).toBeNull();
  });

  it("K1492-API-018 契約と正本の字：schemas.ts の TicketUpdateInput と TicketCreateInput に milestone_id（uuid・null 可）・TicketDetail に milestone が在る。K-387 の断片の updateTicket の 404 E-PAGE-001 の trigger と、本体の createTicket の 404 E-PAGE-001 の trigger に「節目」の語が在る", () => {
    const schemas = readFileSync(join(ROOT, "packages", "contracts", "src", "schemas.ts"), "utf-8");
    const block = (name: string): string => {
      const at = schemas.indexOf(`export const ${name} = `);
      expect(at, name).toBeGreaterThan(0);
      return schemas.slice(at, schemas.indexOf("});", at));
    };
    expect(block("TicketUpdateInput")).toMatch(/\bmilestone_id: z\.uuid\(\)\.nullable\(\)\.optional\(\)/);
    expect(block("TicketCreateInput")).toMatch(/\bmilestone_id: z\.uuid\(\)\.nullable\(\)\.optional\(\)/);
    expect(block("TicketDetail")).toMatch(/\bmilestone: /);
    // 404 E-PAGE-001 の trigger は、その口の ERRORS_4XX の並び（"<口>": [ の行の後）で、code が E-PAGE-001 の行の次の trigger の行で引く（字の並びは他の葉が足すので目印にしない）
    const trigger404 = (src: string, op: string): string | undefined => {
      const lines = src.split("\n");
      const head = lines.findIndex((l) => l.trim() === `"${op}": [`);
      if (head < 0) return undefined;
      const row = lines.findIndex((l, i) => i > head && l.includes('"code": "E-PAGE-001"'));
      if (row < 0) return undefined;
      return lines.find((l, i) => i >= row && l.includes('"trigger"'));
    };
    const upd = trigger404(readFileSync(join(ROOT, "05_flow", "screen_api.d", "K-387.py"), "utf-8"), "updateTicket");
    expect(upd, "updateTicket の 404 の trigger が在る").toBeTruthy();
    expect(upd).toContain("マイルストーン");
    const crt = trigger404(readFileSync(join(ROOT, "05_flow", "screen_api.py"), "utf-8"), "createTicket");
    expect(crt, "createTicket の 404 の trigger が在る").toBeTruthy();
    expect(crt).toContain("マイルストーン");
  });
});

describe("K-1492 作る・複製・詳細の DB の関数（本物の DB）", () => {
  it("K1492-DB-001 app.ticket_create を直に：選べない節目（消した・別の会社・無い）は { ok: false, status: 404, code: MILESTONE_GONE, field: milestone_id } でチケットを作らない・選べる節目なら作って列に入る・空の字は節目なし", async () => {
    const w = await world();
    const other = await world();
    const m = await addMile(w, "12 月の締め");
    const gone = await addMile(w, "消したマイルストーン", { deleted: true });
    const theirs = await addMile(other, "他社のマイルストーン");
    const base = {
      scope_id: w.root,
      kind_id: w.kindId,
      title: "関数で作る",
      assignee_member_id: w.boss.id,
      due_on: jstDay(3),
    };
    const run = (p: Json) =>
      withTenant(f.pool, ctxOf(w.boss), async (cl) => {
        const r = await cl.query<{ v: Json }>("select app.ticket_create($1::jsonb) as v", [
          JSON.stringify({ ...base, ...p }),
        ]);
        return r.rows[0]!.v;
      });
    const before = await ticketCount(w);
    for (const v of [gone, theirs, randomUUID()]) {
      expect(await run({ milestone_id: v }), v).toMatchObject({
        ok: false,
        status: 404,
        code: "MILESTONE_GONE",
        field: "milestone_id",
      });
    }
    expect(await ticketCount(w)).toBe(before);
    const made = await run({ milestone_id: m });
    expect(made["ok"]).toBe(true);
    expect(await mileOf(String(made["id"]))).toBe(m);
    const blank = await run({ milestone_id: "" });
    expect(await mileOf(String(blank["id"]))).toBeNull();
  });

  it("K1492-DB-002 app.ticket_duplicate_read の答えの src に milestone_id（元の節目・無ければ null）・app.ticket_milestone_of は見えないチケットに null・アプリの役は 3 つの関数を実行できる", async () => {
    const w = await world();
    const m = await addMile(w, "12 月の締め");
    const src = await mkWith(w, m);
    const none = await mk(w);
    const read = (who: Person, id: string) =>
      withTenant(f.pool, ctxOf(who), async (cl) => {
        const r = await cl.query<{ v: Json }>(
          "select app.ticket_duplicate_read($1::uuid, array['fields']::text[], $2::uuid, null) as v",
          [id, w.kindId],
        );
        return r.rows[0]!.v;
      });
    expect(((await read(w.boss, src.id))["src"] as Json)["milestone_id"]).toBe(m);
    expect(((await read(w.boss, none.id))["src"] as Json)["milestone_id"]).toBeNull();
    const of = (who: Person, id: string) =>
      withTenant(f.pool, ctxOf(who), async (cl) => {
        const r = await cl.query<{ v: Json | null }>("select app.ticket_milestone_of($1::uuid) as v", [id]);
        return r.rows[0]!.v;
      });
    expect(await of(w.boss, src.id)).toEqual({
      id: m,
      name: "12 月の締め",
      due_on: "2026-12-25",
      color_key: "indigo",
    });
    expect(await of(w.stranger, src.id)).toBeNull();
    expect(await of(w.boss, none.id)).toBeNull();
    const can = async (sig: string) =>
      (await f.admin.query<{ ok: boolean }>("select has_function_privilege('kaname_app', $1, 'execute') as ok", [sig]))
        .rows[0]!.ok;
    for (const sig of [
      "app.ticket_milestone_set(uuid, jsonb)",
      "app.ticket_milestone_of(uuid)",
      "app.ticket_create(jsonb)",
    ])
      expect(await can(sig), sig).toBe(true);
  });
});
