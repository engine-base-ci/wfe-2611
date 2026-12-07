// K-1457「updateTicket の組『種別とグループ』」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1457-API-…）は 11_tickets/K-1457.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
// 行 004・005・008・013・025 は決める人の答え（answer=05455cb71c77・D-128.205）の形。020 は with_children を送らない「このチケットだけ移す」の形（answer=391710f74fb2・D-128.214。子も一緒に移すのは K-1499）。
//
// 試験が決める口の形（口と欄ごとの処理の表は K-387。この葉が組 ticketKindScope を表の会社の項目の値の組 ticketFieldsFields（K-564）の前に足す（並びは [progress, sort, kindScope, fields, estimate, due, title]））:
//   updateTicket  PATCH /api/v1/tickets/:id   body：kind_id（uuid）・scope_id（uuid）のどちらかか両方
//     200 { data: { ticket: { id, number, updated_at, kind_id?, scope_id? }, changed, message_id: null } }（送った欄の列だけ ticket に載る）
//     404 E-PAGE-001（チケット・種別・移す先のグループが無い・別の会社・消した・見えない）／403 FORBIDDEN（書けない・移す先が書けない）
//     422 VALIDATION_ERROR（uuid でない・null）／503 E-PAGE-003
//     番号・会社の項目の値・本文はそのまま。段は見ない。知らせは出さない。with_children を送らなければ子は一緒に移さない（K-1499）
//   更新の行と証跡は、取引の終わりに K-1464 の引き金 tickets_change_people が書く（changes は scope → kind の順・名前と id）
// DB の関数（packages/db/migrations/20261202120100_ticket_kind_scope_set.sql）:
//   app.ticket_kind_scope_set(p_ticket uuid, p jsonb) returns jsonb … p は { kind_id?, scope_id? }。
//     答え { ticket, changed, message_id: null } か
//     { error: not_member | not_found | not_writable | guard_failed | kind_not_found | scope_not_found | scope_forbidden | bad_input, field? }
//
// 口の振る舞い（K-387 の apps/api/src/hooks/ticket-update.ts の register）は、試験の本体（it の中）の ready() で 1 回だけ読む（answer=8f745003d023）。
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { withTenant } from "@kaname/db/context";
import { ticketHooks } from "../../../src/hooks/tickets.js";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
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
  rootName: string;
  /** 根の下のグループ「営業」（高本・佐藤は根の書ける権限で書ける） */
  sales: string;
  /** 根の下のグループ「受託開発」 */
  dev: string;
  /** 根の下のグループ「総務」 */
  admin: string;
  /** 種別「課題」の id（w.kindId はタスク） */
  issueKind: string;
  viewer: Person;
  /** 営業の席で営業だけ書ける人（受託開発は見えない） */
  salesOnly: Person;
}
async function scope(tenantId: string, parent: string, name: string, prefix: string): Promise<string> {
  return (
    await f.admin.query<{ id: string }>(
      "insert into scopes (tenant_id, name, ticket_prefix, parent_id) values ($1, $2, $3, $4) returning id",
      [tenantId, name, prefix, parent],
    )
  ).rows[0]!.id;
}
const kindOf = async (tenantId: string, name: string): Promise<string> =>
  (
    await f.admin.query<{ id: string }>(
      "select id from ticket_kinds where tenant_id = $1 and name = $2 and deleted_at is null",
      [tenantId, name],
    )
  ).rows[0]!.id;
async function world(): Promise<World> {
  await ready();
  const c = await f.company(`K1457 の会社 ${Math.random().toString(36).slice(2, 7)}`, "KS");
  const kindId = await kindOf(c.tenantId, "タスク");
  const issueKind = await kindOf(c.tenantId, "課題");
  const rootName = (await f.admin.query<{ name: string }>("select name from scopes where id = $1", [c.rootScope]))
    .rows[0]!.name;
  const boss = await f.person(c.tenantId, c.rootScope, { name: "高本", ticketAbility: "edit" });
  const sato = await f.person(c.tenantId, c.rootScope, { name: "佐藤", ticketAbility: "edit" });
  const viewer = await f.person(c.tenantId, c.rootScope, { name: "読むだけの人", ticketAbility: "view" });
  const sales = await scope(c.tenantId, c.rootScope, "営業", "EG");
  const dev = await scope(c.tenantId, c.rootScope, "受託開発", "JT");
  const admin = await scope(c.tenantId, c.rootScope, "総務", "SM");
  const salesOnly = await f.person(c.tenantId, sales, { name: "営業の人", ticketAbility: "edit" });
  return {
    tenantId: c.tenantId,
    root: c.rootScope,
    kindId,
    boss,
    sato,
    rootName,
    sales,
    dev,
    admin,
    issueKind,
    viewer,
    salesOnly,
  };
}
const mk = (w: World, o: { scope?: string; stage?: string; assignee?: string | null; parent?: string | null } = {}) =>
  mkTicket(f, w, { scope: o.scope, stage: o.stage ?? "doing", assignee: o.assignee, parent: o.parent ?? null });
const cols = async (id: string) =>
  (
    await f.admin.query<{
      kind_id: string;
      scope_id: string;
      number: string;
      updated_at: Date;
      stage: string;
      parent_ticket_id: string | null;
    }>(
      `select t.kind_id, t.scope_id, t.number, t.updated_at, s.key as stage, t.parent_ticket_id
         from tickets t join ticket_stages s on s.id = t.stage_id where t.id = $1`,
      [id],
    )
  ).rows[0]!;
const inboxOf = async (ticketId: string): Promise<number> =>
  Number(
    (
      await f.admin.query<{ n: string }>("select count(*) as n from notifications where payload->>'ticket_id' = $1", [
        ticketId,
      ])
    ).rows[0]!.n,
  );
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
  return (await asJson(r))["data"] as Json;
};
const ksSet = (who: Person, ticket: string, p: object): Promise<Json> =>
  withTenant(
    f.pool,
    { tenantId: who.tenantId, userId: who.id, role: "member", stepUpAt: null },
    async (cl) =>
      (
        await cl.query<{ v: Json }>("select app.ticket_kind_scope_set($1::uuid, $2::jsonb) as v", [
          ticket,
          JSON.stringify(p),
        ])
      ).rows[0]!.v,
  );
const grant = (w: World, who: Person, scopeId: string, ability: "view" | "edit") =>
  f.admin.query(
    "insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id) values ($1, $2, 'tickets', $3, $4)",
    [w.tenantId, who.id, scopeId, ability],
  );
/** 会社の項目を作り、種別 kindIds にだけ出す（空なら全部の種別） */
async function field(w: World, name: string, kindIds: string[], required = false): Promise<string> {
  const id = (
    await f.admin.query<{ id: string }>(
      "insert into custom_fields (tenant_id, name, field_type, required) values ($1, $2, 'short_text', $3) returning id",
      [w.tenantId, name, required],
    )
  ).rows[0]!.id;
  for (const k of kindIds)
    await f.admin.query("insert into custom_field_kinds (tenant_id, field_id, kind_id) values ($1, $2, $3)", [
      w.tenantId,
      id,
      k,
    ]);
  return id;
}

/** fn の間だけ、その会社の tickets の種別の update を DB の例外で落とす */
async function failKindUpdate(tenantId: string, fn: () => Promise<void>): Promise<void> {
  const name = `k1457_fail_${Math.random().toString(36).slice(2, 8)}`;
  await f.admin.query(
    `create function public.${name}() returns trigger language plpgsql as $$
     begin if new.tenant_id = '${tenantId}'::uuid and new.kind_id is distinct from old.kind_id then raise exception 'K-1457 の試験でわざと落とした'; end if; return new; end $$`,
  );
  await f.admin.query(`create trigger ${name} before update on tickets for each row execute function public.${name}()`);
  try {
    await fn();
  } finally {
    await f.admin.query(`drop trigger if exists ${name} on tickets`);
    await f.admin.query(`drop function if exists public.${name}()`);
  }
}

describe("K-1457 種別とグループの組（updateTicket・本物の DB）", () => {
  it("K1457-API-001 担当者が種別をタスク → 課題に変える：200・ticket の鍵は id・kind_id・number・updated_at・changed true・message_id null。番号はそのまま・更新の行 1（kind・名前と id・本文「高本 が種別を変えた」）・証跡 ticket.change 1・受け箱 0", async () => {
    const w = await world();
    const t = await mk(w);
    const d = await patchOk(w.boss, t.id, { kind_id: w.issueKind });
    expect(sorted(d)).toEqual(["changed", "message_id", "ticket"]);
    expect(d["changed"]).toBe(true);
    expect(d["message_id"]).toBeNull();
    expect(sorted(d["ticket"] as Json)).toEqual(["id", "kind_id", "number", "updated_at"]);
    expect(d["ticket"]).toMatchObject({ id: t.id, number: t.number, kind_id: w.issueKind });
    const now = await cols(t.id);
    expect(now.kind_id).toBe(w.issueKind);
    expect(now.number).toBe(t.number);
    const rows = await changeRows(f, t.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.changes).toEqual([
      { field: "kind", from: "タスク", to: "課題", raw_from: w.kindId, raw_to: w.issueKind },
    ]);
    expect(rows[0]).toMatchObject({ body: "高本 が種別を変えた", author_member_id: w.boss.id });
    expect(await ticketAudits(f, t.id)).toHaveLength(1);
    expect(await inboxOf(t.id)).toBe(0);
  });

  it("K1457-API-002 担当者がグループを根 → 営業に移す：200・ticket の鍵は id・number・scope_id・updated_at。番号はそのまま（頭は前のグループの頭）・更新の行 1（scope・名前と id）", async () => {
    const w = await world();
    const t = await mk(w);
    const d = await patchOk(w.boss, t.id, { scope_id: w.sales });
    expect(sorted(d["ticket"] as Json)).toEqual(["id", "number", "scope_id", "updated_at"]);
    const now = await cols(t.id);
    expect(now.scope_id).toBe(w.sales);
    expect(now.number).toBe(t.number);
    const rows = await fieldRows(f, t.id, "scope");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.changes).toEqual([
      { field: "scope", from: w.rootName, to: "営業", raw_from: w.root, raw_to: w.sales },
    ]);
  });

  it("K1457-API-003 種別とグループを一緒に：200・更新の行は 1 つで changes は scope → kind の順", async () => {
    const w = await world();
    const t = await mk(w);
    await patchOk(w.boss, t.id, { kind_id: w.issueKind, scope_id: w.dev });
    const rows = await changeRows(f, t.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.changes.map((c) => c.field)).toEqual(["scope", "kind"]);
  });

  it("K1457-API-004 種別だけに出る会社の項目の値は種別を変えても消えない。詳細の fields に前の種別だけの項目は出ない。本文の行の版と中身は前のまま", async () => {
    const w = await world();
    const t = await mk(w);
    const only = await field(w, "顧客名", [w.kindId]);
    await f.admin.query(
      "insert into ticket_field_values (tenant_id, ticket_id, field_id, value) values ($1, $2, $3, '\"山田\"'::jsonb)",
      [w.tenantId, t.id, only],
    );
    await f.admin.query(
      `insert into ticket_sections (tenant_id, ticket_id, section_key, body, version)
       values ($1, $2, 'body', '{"doc": {"type": "doc", "content": []}, "text": "本文"}'::jsonb, 3)
       on conflict (ticket_id, section_key) do update set body = excluded.body, version = 3`,
      [w.tenantId, t.id],
    );
    await patchOk(w.boss, t.id, { kind_id: w.issueKind });
    const v = await f.admin.query<{ value: unknown }>(
      "select value from ticket_field_values where ticket_id = $1 and field_id = $2 and deleted_at is null",
      [t.id, only],
    );
    expect(v.rows.map((r) => r.value)).toEqual(["山田"]);
    const d = await detail(w.boss, t.id);
    expect(((d["fields"] ?? []) as Json[]).map((x) => x["id"])).not.toContain(only);
    const b = await f.admin.query<{ version: number; text: string }>(
      "select version, body->>'text' as text from ticket_sections where ticket_id = $1 and section_key = 'body'",
      [t.id],
    );
    expect(b.rows[0]).toEqual({ version: 3, text: "本文" });
  });

  it("K1457-API-005 新しい種別に必須の項目があって空でも 200。元の種別に戻すと、前の項目と値が詳細の fields にまた出る", async () => {
    const w = await world();
    const t = await mk(w);
    const only = await field(w, "顧客名", [w.kindId]);
    await field(w, "請求先", [w.issueKind], true);
    await f.admin.query(
      "insert into ticket_field_values (tenant_id, ticket_id, field_id, value) values ($1, $2, $3, '\"山田\"'::jsonb)",
      [w.tenantId, t.id, only],
    );
    await patchOk(w.boss, t.id, { kind_id: w.issueKind });
    await patchOk(w.boss, t.id, { kind_id: w.kindId });
    const back = ((await detail(w.boss, t.id))["fields"] ?? []) as Json[];
    expect(back.find((x) => x["id"] === only)?.["value"]).toBe("山田");
  });

  it("K1457-API-006 無い種別・別の会社の種別・消した種別：どれも 404 E-PAGE-001（体に field・details・detail が無い）・種別は前のまま・更新の行 0", async () => {
    const w = await world();
    const other = await world();
    const t = await mk(w);
    const gone = (
      await f.admin.query<{ id: string }>(
        "insert into ticket_kinds (tenant_id, name, deleted_at) values ($1, '消した種別', now()) returning id",
        [w.tenantId],
      )
    ).rows[0]!.id;
    for (const [k, label] of [
      [randomUUID(), "無い種別"],
      [other.issueKind, "別の会社の種別"],
      [gone, "消した種別"],
    ] as const) {
      const r = await patch(w.boss, t.id, { kind_id: k });
      expect(r.status, label).toBe(404);
      const j = await asJson(r);
      expect(j["code"], label).toBe("E-PAGE-001");
      noExtra(j);
    }
    expect((await cols(t.id)).kind_id).toBe(w.kindId);
    expect(await changeRows(f, t.id)).toHaveLength(0);
  });

  it("K1457-API-007 移す先が無い・別の会社・消した・自分に見えない（営業の人に受託開発）：どれも 404 E-PAGE-001・グループは前のまま・更新の行 0", async () => {
    const w = await world();
    const other = await world();
    const t = await mk(w, { scope: w.sales });
    const gone = await scope(w.tenantId, w.root, "消したグループ", "GN");
    await f.admin.query("update scopes set deleted_at = now() where id = $1", [gone]);
    for (const [who, s, label] of [
      [w.boss, randomUUID(), "無いグループ"],
      [w.boss, other.sales, "別の会社のグループ"],
      [w.boss, gone, "消したグループ"],
      [w.salesOnly, w.dev, "見えないグループ"],
    ] as const) {
      const r = await patch(who, t.id, { scope_id: s });
      expect(r.status, label).toBe(404);
      const j = await asJson(r);
      expect(j["code"], label).toBe("E-PAGE-001");
      noExtra(j);
    }
    expect((await cols(t.id)).scope_id).toBe(w.sales);
    expect(await changeRows(f, t.id)).toHaveLength(0);
  });

  it("K1457-API-008 移す先は見えるが書けない（総務は view だけ）／担当者だが移す先に書く権限が無い：どちらも 403 FORBIDDEN・グループは前のまま", async () => {
    const w = await world();
    await grant(w, w.salesOnly, w.admin, "view");
    const t = await mk(w, { scope: w.sales });
    const r = await patch(w.salesOnly, t.id, { scope_id: w.admin });
    expect(r.status).toBe(403);
    expect((await asJson(r))["code"]).toBe("FORBIDDEN");
    const owner = await f.person(w.tenantId, w.sales, { name: "担当だけの人", ticketAbility: null });
    await grant(w, owner, w.admin, "view");
    const u = await mk(w, { scope: w.sales, assignee: owner.id });
    const r2 = await patch(owner, u.id, { scope_id: w.admin });
    expect(r2.status).toBe(403);
    expect((await cols(t.id)).scope_id).toBe(w.sales);
    expect((await cols(u.id)).scope_id).toBe(w.sales);
  });

  it("K1457-API-009 kind_id・scope_id が uuid でない字・null・数：どれも 422 VALIDATION_ERROR・欄 kind_id／scope_id・何も変わらない", async () => {
    const w = await world();
    const t = await mk(w);
    for (const key of ["kind_id", "scope_id"])
      for (const bad of ["uuid ではない", null, 5]) {
        const r = await patch(w.boss, t.id, { [key]: bad });
        const text = await r.text();
        expect(r.status, `${key} ${JSON.stringify(bad)}`).toBe(422);
        expect(text, `${key} ${JSON.stringify(bad)}`).toContain(key);
        expect((JSON.parse(text) as Json)["code"], `${key} ${JSON.stringify(bad)}`).toBe("VALIDATION_ERROR");
      }
    const now = await cols(t.id);
    expect(now.kind_id).toBe(w.kindId);
    expect(now.scope_id).toBe(w.root);
  });

  it("K1457-API-010 今と同じ種別・同じグループ（二度押し）：200・changed false・message_id null・更新時刻・更新の行・証跡が増えない", async () => {
    const w = await world();
    const t = await mk(w);
    const before = await cols(t.id);
    const d = await patchOk(w.boss, t.id, { kind_id: w.kindId, scope_id: w.root });
    expect(d["changed"]).toBe(false);
    expect(d["message_id"]).toBeNull();
    expect((await cols(t.id)).updated_at.toISOString()).toBe(before.updated_at.toISOString());
    expect(await changeRows(f, t.id)).toHaveLength(0);
    expect(await ticketAudits(f, t.id)).toHaveLength(0);
  });

  it("K1457-API-011 担当者でない書ける人（佐藤）が種別を変える：200・更新の行の書いた人は佐藤・担当者の受け箱の行は 0", async () => {
    const w = await world();
    const t = await mk(w, { assignee: w.boss.id });
    await patchOk(w.sato, t.id, { kind_id: w.issueKind });
    const rows = await fieldRows(f, t.id, "kind");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.author_member_id).toBe(w.sato.id);
    expect(await inboxOf(t.id)).toBe(0);
  });

  it("K1457-API-012 変えられない人：見るだけ 403・見えない人・別の会社の人・消したチケットは 404・止められた人 403・ログインなし 401。種別は前のまま", async () => {
    const w = await world();
    const other = await world();
    const t = await mk(w);
    const hidden = await mk(w, { scope: w.dev, assignee: null });
    const gone = await mk(w);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [gone.id]);
    const stopped = await f.person(w.tenantId, w.root, { name: "止められた人", ticketAbility: "edit" });
    await f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [stopped.id]);
    const body = { kind_id: w.issueKind };
    expect((await patch(w.viewer, t.id, body)).status).toBe(403);
    expect((await patch(w.salesOnly, hidden.id, body)).status).toBe(404);
    expect((await patch(other.boss, t.id, body)).status).toBe(404);
    expect((await patch(w.boss, gone.id, body)).status).toBe(404);
    expect((await patch(stopped, t.id, body)).status).toBe(403);
    expect((await patch(null, t.id, body)).status).toBe(401);
    for (const id of [t.id, hidden.id, gone.id]) expect((await cols(id)).kind_id).toBe(w.kindId);
  });

  it("K1457-API-013 段は見ない：完了したチケット・承認待ちの段・実行中の段でも 200 で種別が変わり、段は前のまま", async () => {
    const w = await world();
    for (const stage of ["done", "awaiting_approval", "running"]) {
      const t = await mk(w, { stage });
      if (stage === "done") await f.admin.query("update tickets set completed_at = now() where id = $1", [t.id]);
      await patchOk(w.boss, t.id, { kind_id: w.issueKind });
      const now = await cols(t.id);
      expect(now.kind_id, stage).toBe(w.issueKind);
      expect(now.stage, stage).toBe(stage);
    }
  });

  it("K1457-API-014 ほかの組と一緒：種別と題名は 200 で両方入り更新の行は 2 つ。種別と自分を親にする要求は 409 E-TKT-001 で種別は前のまま・更新の行 0", async () => {
    const w = await world();
    const t = await mk(w);
    await patchOk(w.boss, t.id, { kind_id: w.issueKind, title: "種別と一緒に直す" });
    expect((await cols(t.id)).kind_id).toBe(w.issueKind);
    expect(await fieldRows(f, t.id, "kind")).toHaveLength(1);
    expect(await fieldRows(f, t.id, "title")).toHaveLength(1);
    expect(await changeRows(f, t.id)).toHaveLength(2);
    const u = await mk(w);
    const r = await patch(w.boss, u.id, { kind_id: w.issueKind, parent_ticket_id: u.id });
    expect(r.status).toBe(409);
    expect((await asJson(r))["code"]).toBe("E-TKT-001");
    expect((await cols(u.id)).kind_id).toBe(w.kindId);
    expect(await changeRows(f, u.id)).toHaveLength(0);
  });

  it("K1457-API-015 失敗（手順 S1）：種別の列を書く所で DB が落ちる → 503・E-PAGE-003・種別・更新の行・証跡は前のまま・答えに種別の名前が出ない。戻れば同じ要求が 200", async () => {
    const w = await world();
    const t = await mk(w);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await failKindUpdate(w.tenantId, async () => {
        const r = await patch(w.boss, t.id, { kind_id: w.issueKind });
        const text = await r.text();
        expect(r.status).toBe(503);
        expect((JSON.parse(text) as Json)["code"]).toBe("E-PAGE-003");
        expect(text).not.toContain("課題");
        expect(text).not.toContain("わざと落とした");
      });
    } finally {
      spy.mockRestore();
    }
    expect((await cols(t.id)).kind_id).toBe(w.kindId);
    expect(await changeRows(f, t.id)).toHaveLength(0);
    expect(await ticketAudits(f, t.id)).toHaveLength(0);
    await patchOk(w.boss, t.id, { kind_id: w.issueKind });
    expect((await cols(t.id)).kind_id).toBe(w.issueKind);
  });

  it("K1457-API-016 失敗（手順 S2）：取引の終わりに更新の行（ticket_messages）を書く所で DB が落ちる → 503・E-PAGE-003・グループは前のまま（commit ごと戻る）・証跡 0", async () => {
    const w = await world();
    const t = await mk(w);
    await failInsert(f, "ticket_messages", w.tenantId, async () => {
      const r = await patch(w.boss, t.id, { scope_id: w.sales });
      expect(r.status).toBe(503);
      expect((await asJson(r))["code"]).toBe("E-PAGE-003");
    });
    expect((await cols(t.id)).scope_id).toBe(w.root);
    expect(await changeRows(f, t.id)).toHaveLength(0);
    expect(await ticketAudits(f, t.id)).toHaveLength(0);
  });

  it("K1457-API-017 DB の 2 層目（関数 app.ticket_kind_scope_set を直に）：見るだけ not_writable・止められた人 not_member・別の会社の人 not_found・無い種別 kind_not_found・見えないグループ scope_not_found・書けないグループ scope_forbidden・uuid でない字 bad_input（field kind_id）。何も変わらない。範囲内なら changed true・message_id null", async () => {
    const w = await world();
    const other = await world();
    const t = await mk(w, { scope: w.sales });
    await grant(w, w.salesOnly, w.admin, "view");
    const stopped = await f.person(w.tenantId, w.root, { name: "止められた人", ticketAbility: "edit" });
    await f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [stopped.id]);
    expect(await ksSet(w.viewer, t.id, { kind_id: w.issueKind })).toMatchObject({ error: "not_writable" });
    expect(await ksSet(stopped, t.id, { kind_id: w.issueKind })).toMatchObject({ error: "not_member" });
    expect(await ksSet(other.boss, t.id, { kind_id: w.issueKind })).toMatchObject({ error: "not_found" });
    expect(await ksSet(w.boss, t.id, { kind_id: randomUUID() })).toMatchObject({ error: "kind_not_found" });
    expect(await ksSet(w.salesOnly, t.id, { scope_id: w.dev })).toMatchObject({ error: "scope_not_found" });
    expect(await ksSet(w.salesOnly, t.id, { scope_id: w.admin })).toMatchObject({ error: "scope_forbidden" });
    expect(await ksSet(w.boss, t.id, { kind_id: "uuid ではない" })).toMatchObject({
      error: "bad_input",
      field: "kind_id",
    });
    const now = await cols(t.id);
    expect(now.kind_id).toBe(w.kindId);
    expect(now.scope_id).toBe(w.sales);
    const ok = await ksSet(w.boss, t.id, { kind_id: w.issueKind });
    expect(ok).toMatchObject({ changed: true, message_id: null });
    expect((ok["ticket"] as Json)["kind_id"]).toBe(w.issueKind);
  });

  it("K1457-API-018 関数の答えの言葉 → 答え（errors.ts の replyOf）：not_found・kind_not_found・scope_not_found 404 E-PAGE-001／not_member・not_writable・scope_forbidden 403 FORBIDDEN／bad_input 422 欄は答えの field／guard_failed・知らない言葉・空 503 E-PAGE-003。404・503 の体に field・details・detail が無い", async () => {
    const m = (await import(
      join(HERE, "..", "..", "..", "src", "features", "F4", "ticket-kind-scope", "errors.ts")
    )) as {
      replyOf: (r: { error?: unknown; field?: unknown }, where: string) => { status: number; body: unknown };
    };
    const where = "種別とグループを変える";
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      for (const word of ["not_found", "kind_not_found", "scope_not_found"]) {
        const r = m.replyOf({ error: word }, where);
        expect(r.status, word).toBe(404);
        expect(r.body, word).toMatchObject({ code: "E-PAGE-001" });
        noExtra(r.body as Json);
      }
      for (const word of ["not_member", "not_writable", "scope_forbidden"]) {
        const r = m.replyOf({ error: word }, where);
        expect(r.status, word).toBe(403);
        expect(r.body, word).toMatchObject({ code: "FORBIDDEN" });
      }
      const bad = m.replyOf({ error: "bad_input", field: "scope_id" }, where);
      expect(bad.status).toBe(422);
      expect((bad.body as Json)["code"]).toBe("VALIDATION_ERROR");
      expect(((bad.body as Json)["details"] as { field: string }[]).map((x) => x.field)).toEqual(["scope_id"]);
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

  it("K1457-API-019 営業から受託開発へ移した後に詳細と一覧を開き直す：詳細は 200 で種別とチケットが新しい値・一覧の絞り込み scope_id=受託開発 に出て scope_id=営業 に出ない", async () => {
    const w = await world();
    const t = await mk(w, { scope: w.sales });
    await patchOk(w.boss, t.id, { scope_id: w.dev, kind_id: w.issueKind });
    const d = await detail(w.boss, t.id);
    expect(d["kind"]).toMatchObject({ name: "課題" });
    expect((d["ticket"] as Json)["id"]).toBe(t.id);
    const ids = async (s: string): Promise<unknown[]> => {
      const r = await f.req("GET", `/tickets?view=all&scope_id=${s}`, { headers: w.boss.auth });
      expect(r.status).toBe(200);
      return ((await asJson(r))["data"] as Json[]).map((x) => x["id"]);
    };
    expect(await ids(w.dev)).toContain(t.id);
    expect(await ids(w.sales)).not.toContain(t.id);
  });

  it("K1457-API-020 子のある親を with_children を送らずに移す（このチケットだけ移す）：200・子のグループは前のまま・子の親は前のまま", async () => {
    const w = await world();
    const parent = await mk(w, { scope: w.sales });
    const child = await mk(w, { scope: w.sales, parent: parent.id });
    await patchOk(w.boss, parent.id, { scope_id: w.dev });
    const c = await cols(child.id);
    expect(c.scope_id).toBe(w.sales);
    expect(c.parent_ticket_id).toBe(parent.id);
    expect((await cols(parent.id)).scope_id).toBe(w.dev);
  });

  it("K1457-API-021 契約：schemas.ts の TicketUpdateInput に kind_id と scope_id（z.uuid）が在り、K-387 の断片の E-PAGE-001 の trigger に「種別」と「グループ」の語・E-VAL-018 の trigger に種別・グループの語が無い", () => {
    const schemas = readFileSync(join(ROOT, "packages", "contracts", "src", "schemas.ts"), "utf-8");
    const inputAt = schemas.indexOf("export const TicketUpdateInput = ");
    expect(inputAt).toBeGreaterThan(0);
    const input = schemas.slice(inputAt, schemas.indexOf("});", inputAt));
    expect(input).toMatch(/\bkind_id: z\.uuid\(\)/);
    expect(input).toMatch(/\bscope_id: z\.uuid\(\)/);
    const piece = readFileSync(join(ROOT, "05_flow", "screen_api.d", "K-387.py"), "utf-8");
    const notFound = piece.split("\n").find((l) => l.includes('"trigger"') && l.includes("チケットが無い"));
    expect(notFound, "E-PAGE-001 の trigger が在る").toBeTruthy();
    expect(notFound).toContain("種別");
    expect(notFound).toContain("グループ");
    const notYet = piece.split("\n").find((l) => l.includes("まだ変えられない欄"));
    expect(notYet).toBeTruthy();
    expect(notYet).not.toMatch(/種別|グループ/);
  });

  it("K1457-API-022 同時に 2 人が別の種別に変える：どちらも 200・更新の行は 2 つで、2 つ目の from は 1 つ目の to・今の種別は 2 つ目の to", async () => {
    const w = await world();
    const t = await mk(w);
    const meeting = await kindOf(w.tenantId, "会議");
    const rs = await Promise.all([
      patch(w.boss, t.id, { kind_id: w.issueKind }),
      patch(w.sato, t.id, { kind_id: meeting }),
    ]);
    expect(rs.map((r) => r.status)).toEqual([200, 200]);
    const rows = await fieldRows(f, t.id, "kind");
    expect(rows).toHaveLength(2);
    const [a, b] = rows.map((r) => r.changes.find((c) => c.field === "kind")!);
    expect(a!.from).toBe("タスク");
    expect(b!.from).toBe(a!.to);
    expect((await cols(t.id)).kind_id).toBe(b!.raw_to);
  });

  it("K1457-API-023 種別と会社の項目の値を 1 回で送る：課題だけに出る「請求先」の値は新しい種別で確かめられて 200 で両方入る（更新の行 2）。前の種別だけに出る項目の値を新しい種別と一緒に送ると 409 E-FLD-001 で種別も値も前のまま・更新の行 0", async () => {
    const w = await world();
    const t = await mk(w);
    const billTo = await field(w, "請求先", [w.issueKind]);
    await patchOk(w.boss, t.id, { kind_id: w.issueKind, fields: { [billTo]: "山田商事" } });
    expect((await cols(t.id)).kind_id).toBe(w.issueKind);
    const v = await f.admin.query<{ value: unknown }>(
      "select value from ticket_field_values where ticket_id = $1 and field_id = $2 and deleted_at is null",
      [t.id, billTo],
    );
    expect(v.rows.map((r) => r.value)).toEqual(["山田商事"]);
    expect(await fieldRows(f, t.id, "kind")).toHaveLength(1);
    expect(await changeRows(f, t.id)).toHaveLength(2);
    const u = await mk(w);
    const onlyTask = await field(w, "顧客名", [w.kindId]);
    const r = await patch(w.boss, u.id, { kind_id: w.issueKind, fields: { [onlyTask]: "書かれない" } });
    expect(r.status).toBe(409);
    expect((await asJson(r))["code"]).toBe("E-FLD-001");
    expect((await cols(u.id)).kind_id).toBe(w.kindId);
    const none = await f.admin.query("select 1 from ticket_field_values where ticket_id = $1", [u.id]);
    expect(none.rowCount).toBe(0);
    expect(await changeRows(f, u.id)).toHaveLength(0);
  });

  it("K1457-API-024 営業の担当だけの人（営業に書く権限は無い）が、今のグループ（営業）と別の種別を一緒に送る：200・種別だけ変わりグループは営業のまま（403 にならない）。今のグループだけを送ると 200・changed false", async () => {
    const w = await world();
    const owner = await f.person(w.tenantId, w.sales, { name: "担当だけの人", ticketAbility: null });
    const t = await mk(w, { scope: w.sales, assignee: owner.id });
    await patchOk(owner, t.id, { scope_id: w.sales, kind_id: w.issueKind });
    const now = await cols(t.id);
    expect(now.kind_id).toBe(w.issueKind);
    expect(now.scope_id).toBe(w.sales);
    expect(await fieldRows(f, t.id, "scope")).toHaveLength(0);
    const d = await patchOk(owner, t.id, { scope_id: w.sales });
    expect(d["changed"]).toBe(false);
  });

  it("K1457-API-025 佐藤宛ての待っている渡しがあるチケットのグループを移す：409 E-HND-004（detail の名前は佐藤）・グループは前のまま・渡しは waiting のまま・更新の行 0。種別だけなら 200。渡しを取り消した後は移せる", async () => {
    const w = await world();
    const t = await mk(w, { assignee: w.boss.id });
    const h = (
      await f.admin.query<{ id: string }>(
        "insert into ticket_handovers (tenant_id, ticket_id, kind, from_member_id, to_member_id, state, reason) values ($1, $2, 'pass', $3, $4, 'waiting', 'あとを頼む') returning id",
        [w.tenantId, t.id, w.boss.id, w.sato.id],
      )
    ).rows[0]!.id;
    const r = await patch(w.boss, t.id, { scope_id: w.sales });
    expect(r.status).toBe(409);
    const j = (await asJson(r)) as Json & { detail?: Record<string, unknown> };
    expect(j["code"]).toBe("E-HND-004");
    expect(String(j.detail?.["名前"])).toContain("佐藤");
    expect((await cols(t.id)).scope_id).toBe(w.root);
    const st = await f.admin.query<{ state: string }>("select state from ticket_handovers where id = $1", [h]);
    expect(st.rows[0]!.state).toBe("waiting");
    expect(await changeRows(f, t.id)).toHaveLength(0);
    await patchOk(w.boss, t.id, { kind_id: w.issueKind });
    expect((await cols(t.id)).kind_id).toBe(w.issueKind);
    await f.admin.query("update ticket_handovers set state = 'withdrawn', decided_at = now() where id = $1", [h]);
    await patchOk(w.boss, t.id, { scope_id: w.sales });
    expect((await cols(t.id)).scope_id).toBe(w.sales);
  });
});
