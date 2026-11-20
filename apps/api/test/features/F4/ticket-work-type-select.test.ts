// K-459「詳細で業務の型を選び直す（updateTicket の組 workType）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K459-API-…）は 11_tickets/K-459.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形（口と欄ごとの処理の表は段 7 の K-387・K-440 が作る。この葉が組 workType を足す。選べる型の確かめは K-439 の app.work_type_pick）:
//   updateTicket  PATCH /api/v1/tickets/:id  body { work_type_id }
//     200 { data: { ticket: { id, number, updated_at, work_type_id, work_type_version }, changed, message_id } }
//     断る：404 E-WT-001・欄なし（選べない型・K-439 が持つ番号と文。無い uuid と候補外は同じ答え）／409 E-WT-020（承認の手続きに入った・完了した）／404 E-PAGE-001・403 FORBIDDEN／422／500 E-PAGE-003
//     変更の 1 行：「<名前> が業務の型を <前の名前 か なし> → <後の名前> に変えた」（changes は [{field: "work_type", from, to}]）。証跡 ticket.work_type
// DB の関数（packages/db/migrations/20261122095900_ticket_work_type_set.sql）:
//   app.ticket_work_type_set(p_ticket uuid, p jsonb) returns jsonb … 失敗は { error: not_member | not_found | not_writable | not_candidate | locked }
//
// 口の振る舞い（K-387 の apps/api/src/hooks/ticket-update.ts の register）は、試験の本体（it の中）の ready() で 1 回だけ読む
//   （実装の前の smoke で、まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
//   運営の型（skills）は会社をまたぐ表だが、この葉の試験は候補の一覧を数えない（選べるかだけを見る）ので、各試験が置いた型は afterEach で消した扱いにするだけ。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { ticketHooks } from "../../../src/hooks/tickets.js";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";

let f: Fixture;
const OPS = "00000000-0000-4000-8000-000000000001";
const HOOKS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "src", "hooks");
let loaded = false;
async function ready(): Promise<void> {
  if (loaded) return;
  const m = (await import(join(HOOKS_DIR, "ticket-update.ts"))) as { register: HookModule };
  Object.assign(f.hooks, m.register.make({ appPool: f.pool } as unknown as HookDeps));
  loaded = true;
}

const made: string[] = [];
beforeAll(async () => {
  f = await makeFixture([ticketHooks]);
}, 60_000);
afterEach(async () => {
  await f.admin.query("update skills set deleted_at = now() where id = any($1::uuid[])", [made.splice(0)]);
});
afterAll(async () => {
  if (f) {
    await f.admin.query("update skills set deleted_at = now() where id = any($1::uuid[])", [made.splice(0)]);
    await f.close();
  }
});

type Json = Record<string, unknown>;
const asJson = async (r: Response): Promise<Json> => (await r.json()) as Json;
const sorted = (o: object): string[] => Object.keys(o).sort();
/** 404・409 の答えは field・details・detail を付けない（在るかを漏らさない・控え帳 2026-11-21 01:15・20:50） */
const bare = (j: Json): void => {
  for (const k of ["field", "details", "detail"]) expect(Object.keys(j), `${k} を付けない`).not.toContain(k);
};
const NO_SUCH = "00000000-0000-4000-8000-0000000000aa";
const jst = (days = 0): string => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);

interface World {
  tenantId: string;
  root: string;
  g1: string;
  g2: string;
  /** 全体に書ける（全部見える）。名前は「高本」 */
  boss: Person;
  /** g1 に書ける */
  e1: Person;
  /** g1 を読むだけ */
  viewer: Person;
}
async function world(): Promise<World> {
  await ready();
  const c = await f.company(`K459 の会社 ${Math.random().toString(36).slice(2, 7)}`, "WA");
  const grp = async (name: string, prefix: string): Promise<string> =>
    (
      await f.admin.query<{ id: string }>(
        "insert into scopes (tenant_id, name, ticket_prefix, parent_id) values ($1, $2, $3, $4) returning id",
        [c.tenantId, name, prefix, c.rootScope],
      )
    ).rows[0]!.id;
  const g1 = await grp("営業", "WA");
  const g2 = await grp("受託開発", "WB");
  const boss = await f.person(c.tenantId, c.rootScope, { name: "高本", ticketAbility: "edit" });
  const e1 = await f.person(c.tenantId, g1, { name: "営業の人", ticketAbility: "edit" });
  const viewer = await f.person(c.tenantId, g1, { name: "読むだけの人", ticketAbility: "view" });
  return { tenantId: c.tenantId, root: c.rootScope, g1, g2, boss, e1, viewer };
}
/** チケットを管理の接続で直に入れる（行の守りの外）。kind は種別の名前（既定 タスク） */
async function mk(w: World, scope: string, o: { kind?: string; due?: string } = {}): Promise<{ id: string; number: string }> {
  return (
    await f.admin.query<{ id: string; number: string }>(
      `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, due_on)
       select $1, $2, 'pending', (select id from ticket_kinds where tenant_id = $1 and name = $3),
              (select id from ticket_stages where tenant_id = $1 and key = 'todo'), '型を選ぶチケット', $4::date
       returning id, number`,
      [w.tenantId, scope, o.kind ?? "タスク", o.due ?? jst(3)],
    )
  ).rows[0]!;
}

interface SkillOpts {
  name: string;
  kind?: string;
  /** 版の並び（既定は 1 つの使っている版） */
  versions?: { version: number; state: "active" | "draft" }[];
  /** skills.current_version（既定 1・null で無し） */
  current?: number | null;
  scope?: string | null;
  owner?: string | null;
  deleted?: boolean;
  purpose?: string;
  fields?: object;
}
const FIELDS = { when: "請求書を作るとき", checks: "金額と宛名", format: "月別の表", cautions: "税込で書く", operations: ["browser"] };
/** 運営の型を 1 つ置く（終わりに消した扱いになる）。鍵と package_ref を返す（答えに出ないことを確かめるため） */
async function skill(o: SkillOpts): Promise<{ id: string; key: string; pkg: string }> {
  const key = `k439-${Math.random().toString(36).slice(2, 10)}`;
  const pkg = `c4://secret-pkg/${key}`;
  const id = (
    await f.admin.query<{ id: string }>(
      `insert into skills (tenant_id, key, name, kind_id, purpose, current_version, scope_id, owner_member_id, deleted_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
      [
        OPS,
        key,
        o.name,
        o.kind ?? "work_type",
        o.purpose ?? `${o.name}ための型`,
        o.current === undefined ? 1 : o.current,
        o.scope ?? null,
        o.owner ?? null,
        o.deleted ? new Date() : null,
      ],
    )
  ).rows[0]!.id;
  for (const v of o.versions ?? [{ version: 1, state: "active" as const }])
    await f.admin.query(
      "insert into skill_versions (skill_id, version, state, fields, package_ref, released_at) values ($1, $2, $3, $4::jsonb, $5, now())",
      [id, v.version, v.state, JSON.stringify(o.fields ?? FIELDS), pkg],
    );
  made.push(id);
  return { id, key, pkg };
}
const nextVersion = async (id: string, version: number): Promise<void> => {
  await f.admin.query("insert into skill_versions (skill_id, version, state, fields, released_at) values ($1, $2, 'active', $3::jsonb, now())", [
    id,
    version,
    JSON.stringify(FIELDS),
  ]);
  await f.admin.query("update skills set current_version = $2 where id = $1", [id, version]);
};
/** 候補の条件を満たさない型を 7 つ置く（名前は「除外 …」） */
async function invalidSkills(w: World): Promise<string[]> {
  const out: string[] = [];
  out.push((await skill({ name: "除外 下書きだけ", versions: [{ version: 1, state: "draft" }] })).id);
  out.push((await skill({ name: "除外 消した型", deleted: true })).id);
  out.push((await skill({ name: "除外 別の種類", kind: "goal" })).id);
  out.push((await skill({ name: "除外 会社の型", scope: w.g1 })).id);
  out.push((await skill({ name: "除外 個人の型", owner: w.e1.id })).id);
  out.push((await skill({ name: "除外 使っている版なし", current: null })).id);
  out.push(
    (await skill({ name: "除外 現行が下書き", versions: [{ version: 1, state: "active" }, { version: 2, state: "draft" }], current: 2 })).id,
  );
  return out;
}

const patch = (who: Person, id: string, body: unknown) => f.req("PATCH", `/tickets/${id}`, { headers: who.auth, body });
async function patchOk(who: Person, id: string, body: unknown): Promise<Json> {
  const r = await patch(who, id, body);
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await asJson(r))["data"] ?? {}) as Json;
}
const row = async (id: string): Promise<Json> => (await f.admin.query("select t.*, t.due_on::text as due_text from tickets t where t.id = $1", [id])).rows[0] as Json;
const lines = async (id: string): Promise<{ body: string; changes: { field: string; from: unknown; to: unknown }[]; author_member_id: string | null }[]> =>
  (await f.admin.query("select body, changes, author_member_id from ticket_messages where ticket_id = $1 and kind = 'change' order by created_at, id", [id])).rows;
const audits = async (tenantId: string): Promise<Json[]> =>
  (await f.admin.query("select * from audit_events where tenant_id = $1 and action = 'ticket.work_type' order by occurred_at", [tenantId])).rows as Json[];

/** 証跡を書く所だけを、その会社の ticket.work_type のときに落とす引き金 */
async function failingAudit(tenantId: string, body: () => Promise<void>): Promise<void> {
  const name = `k439_fail_${Math.random().toString(36).slice(2, 8)}`;
  await f.admin.query(
    `create function public.${name}() returns trigger language plpgsql as $$ begin raise exception 'K-439 の試験でわざと落とした'; end $$`,
  );
  await f.admin.query(
    `create trigger ${name} before insert on audit_events for each row
       when (new.tenant_id = '${tenantId}' and new.action = 'ticket.work_type') execute function public.${name}()`,
  );
  try {
    await body();
  } finally {
    await f.admin.query(`drop trigger if exists ${name} on audit_events`);
    await f.admin.query(`drop function if exists public.${name}()`);
  }
}
/** app.ticket_work_type_set を、要求の文脈と同じ設定（app.tenant_id・app.user_id・app.role）を入れた取引の中で直に呼ぶ */
async function setAs(tenantId: string, userId: string, ticket: string, p: object): Promise<Json> {
  const cl = await f.admin.connect();
  try {
    await cl.query("begin");
    await cl.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', 'member', true)", [tenantId, userId]);
    const v = (await cl.query<{ v: Json }>("select app.ticket_work_type_set($1::uuid, $2::jsonb) as v", [ticket, JSON.stringify(p)])).rows[0]!.v;
    await cl.query("commit");
    return v;
  } catch (e) {
    await cl.query("rollback");
    throw e;
  } finally {
    cl.release();
  }
}

describe("K-459 業務の型を選び直す", () => {
  it("K459-API-001 選ぶ：候補が 1 つ・書ける人・まだ選んでいない → 200・列・変更の 1 行・証跡 1・受け箱は増えない", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const s = await skill({ name: "請求書を作る" });
    const notes0 = (await f.admin.query("select count(*)::int as n from notifications where tenant_id = $1", [w.tenantId])).rows[0].n;
    const r = await patch(w.boss, t.id, { work_type_id: s.id });
    expect(r.status, await r.clone().text()).toBe(200);
    const data = ((await asJson(r))["data"] ?? {}) as Json;
    expect(data["changed"]).toBe(true);
    expect(data["message_id"]).toEqual(expect.any(String));
    expect(sorted(data["ticket"] as object)).toEqual(["id", "number", "updated_at", "work_type_id", "work_type_version"]);
    expect(await row(t.id)).toMatchObject({ work_type_id: s.id, work_type_version: 1 });
    const ls = await lines(t.id);
    expect(ls.length).toBe(1);
    expect(ls[0]).toMatchObject({ body: "高本 が業務の型を なし → 請求書を作る に変えた", author_member_id: w.boss.id });
    expect(ls[0]!.changes).toEqual([{ field: "work_type", from: null, to: "請求書を作る" }]);
    const au = await audits(w.tenantId);
    expect(au.length).toBe(1);
    expect(sorted(au[0]!["payload"] as object)).toEqual(["version", "work_type_id"]);
    expect((await f.admin.query("select count(*)::int as n from notifications where tenant_id = $1", [w.tenantId])).rows[0].n).toBe(notes0);
  });
  it("K459-API-002 別の型へ選び直す（承認の前）→ 200・列が新しい型と今の版・行「A → B」", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const a = await skill({ name: "請求書を作る" });
    const b = await skill({ name: "問い合わせに返事する", versions: [{ version: 1, state: "active" }, { version: 2, state: "active" }], current: 2 });
    await patchOk(w.boss, t.id, { work_type_id: a.id });
    const d = await patchOk(w.boss, t.id, { work_type_id: b.id });
    expect(d["changed"]).toBe(true);
    expect(await row(t.id)).toMatchObject({ work_type_id: b.id, work_type_version: 2 });
    const ls = await lines(t.id);
    expect(ls.length).toBe(2);
    expect(ls[1]!.body).toBe("高本 が業務の型を 請求書を作る → 問い合わせに返事する に変えた");
    expect(ls[1]!.changes).toEqual([{ field: "work_type", from: "請求書を作る", to: "問い合わせに返事する" }]);
  });
  it("K459-API-003 同じ型をもう一度 → 200・changed false・message_id null・updated_at も行も変わらない", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const s = await skill({ name: "請求書を作る" });
    await patchOk(w.boss, t.id, { work_type_id: s.id });
    const stamp = ((await row(t.id))["updated_at"] as Date).getTime();
    const again = await patchOk(w.boss, t.id, { work_type_id: s.id });
    expect(again["changed"]).toBe(false);
    expect(again["message_id"]).toBeNull();
    expect(((await row(t.id))["updated_at"] as Date).getTime()).toBe(stamp);
    expect((await lines(t.id)).length).toBe(1);
  });
  it("K459-API-004 同じ型の新しい版が出た後に同じ型を選び直す → 200・changed false・版は前のまま（選んだ版のまま）・行は増えない", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const s = await skill({ name: "請求書を作る" });
    await patchOk(w.boss, t.id, { work_type_id: s.id });
    await nextVersion(s.id, 2);
    const again = await patchOk(w.boss, t.id, { work_type_id: s.id });
    expect(again["changed"]).toBe(false);
    expect(await row(t.id)).toMatchObject({ work_type_id: s.id, work_type_version: 1 });
    expect((await lines(t.id)).length).toBe(1);
  });
  it("K459-API-005 選べない型（無い uuid・下書きだけ・消した・別の種類・会社の型・個人の型・使っている版なし・現行が下書き）→ 404・E-WT-001・欄 work_type_id・何も増えない", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const bad = [NO_SUCH, ...(await invalidSkills(w))];
    for (const id of bad) {
      const r = await patch(w.boss, t.id, { work_type_id: id });
      const j = await asJson(r);
      expect(r.status, id).toBe(404);
      expect(j["code"], id).toBe("E-WT-001");
      bare(j);
    }
    expect(await row(t.id)).toMatchObject({ work_type_id: null, work_type_version: null });
    expect((await lines(t.id)).length).toBe(0);
    expect((await audits(w.tenantId)).length).toBe(0);
  });
  it("K459-API-006 承認の手続きに入った／承認を取り下げた後／完了した → 409・E-WT-020／200／409・列は変わらない", async () => {
    const w = await world();
    const a = await skill({ name: "請求書を作る" });
    const b = await skill({ name: "問い合わせに返事する" });
    const t = await mk(w, w.g1);
    await patchOk(w.boss, t.id, { work_type_id: a.id });
    const ap = (
      await f.admin.query<{ id: string }>(
        "insert into approvals (tenant_id, scope_id, ticket_id, approver_member_id, requested_by) values ($1, $2, $3, $4, $4) returning id",
        [w.tenantId, w.g1, t.id, w.boss.id],
      )
    ).rows[0]!.id;
    const locked = await patch(w.boss, t.id, { work_type_id: b.id });
    expect(locked.status).toBe(409);
    const lj = await asJson(locked);
    expect(lj["code"]).toBe("E-WT-020");
    bare(lj);
    expect((await row(t.id))["work_type_id"]).toBe(a.id);
    await f.admin.query("update approvals set decision = 'approve', decided_at = now() where id = $1", [ap]);
    expect((await patch(w.boss, t.id, { work_type_id: b.id })).status, "決まった承認").toBe(409);
    await f.admin.query("update approvals set decision = null, decided_at = null, withdrawn_at = now() where id = $1", [ap]);
    expect((await patchOk(w.boss, t.id, { work_type_id: b.id }))["changed"]).toBe(true);
    const done = await mk(w, w.g1);
    await f.admin.query(
      "update tickets t set stage_id = s.id from ticket_stages s where t.id = $1 and s.tenant_id = t.tenant_id and s.key = 'done'",
      [done.id],
    );
    const r = await patch(w.boss, done.id, { work_type_id: a.id });
    expect(r.status).toBe(409);
    {
      const b = await asJson(r);
      expect(b["code"]).toBe("E-WT-020");
      bare(b);
    }
    expect((await row(done.id))["work_type_id"]).toBeNull();
  });
  it("K459-API-007 入力：work_type_id が null・uuid でない・数・知らない欄を一緒に送る → 前 3 つは 422・欄 work_type_id／知らない欄は 422・E-VAL-018・列は変わらない", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const s = await skill({ name: "請求書を作る" });
    for (const bad of [null, "not-a-uuid", 12345]) {
      const r = await patch(w.boss, t.id, { work_type_id: bad });
      const text = await r.text();
      expect(r.status, String(bad)).toBe(422);
      expect(text).toContain("work_type_id");
    }
    const extra = await patch(w.boss, t.id, { work_type_id: s.id, bogus: 1 });
    const et = await extra.text();
    expect(extra.status).toBe(422);
    expect(JSON.parse(et).code).toBe("E-VAL-018");
    expect(et).toContain("bogus");
    expect(await row(t.id)).toMatchObject({ work_type_id: null });
  });
  it("K459-API-008 型と優先度を一緒に送る：型が選べなくて断られたら優先度も書かない（取引ごと戻る）／両方正しければ両方書く", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const s = await skill({ name: "請求書を作る" });
    const r = await patch(w.boss, t.id, { work_type_id: NO_SUCH, priority: "high", priority_reason: "ついでに" });
    const rt = await r.text();
    expect(r.status, rt).toBe(404);
    expect(JSON.parse(rt).code).toBe("E-WT-001");
    bare(JSON.parse(rt) as Json);
    expect(await row(t.id)).toMatchObject({ priority: "mid", priority_reason: null, work_type_id: null });
    expect((await lines(t.id)).length).toBe(0);
    const ok = await patchOk(w.boss, t.id, { work_type_id: s.id, priority: "high", priority_reason: "一緒に" });
    expect(ok["changed"]).toBe(true);
    expect(await row(t.id)).toMatchObject({ work_type_id: s.id, priority: "high", priority_reason: "一緒に" });
    expect((await lines(t.id)).length).toBe(2);
  });

  it("K459-API-009 選ぶ：読むだけの人・別の会社の人・消したチケット・見えないチケット → 403・404・404・404・何も変わらない", async () => {
    const w = await world();
    const other = await world();
    const s = await skill({ name: "請求書を作る" });
    const t = await mk(w, w.g1);
    const deleted = await mk(w, w.g1);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [deleted.id]);
    const hidden = await mk(w, w.g2);
    const body = { work_type_id: s.id };
    expect((await patch(w.viewer, t.id, body)).status).toBe(403);
    expect((await patch(other.boss, t.id, body)).status).toBe(404);
    expect((await patch(w.boss, deleted.id, body)).status).toBe(404);
    expect((await patch(w.e1, hidden.id, body)).status).toBe(404);
    expect((await row(t.id))["work_type_id"]).toBeNull();
    expect((await lines(t.id)).length).toBe(0);
  });
  it("K459-API-010 2 人が同時に別の型を選ぶ → どちらも 200・変更の 1 行が 2 つ・2 つ目の from は 1 つ目の to・列は 2 つ目の型", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const a = await skill({ name: "請求書を作る" });
    const b = await skill({ name: "問い合わせに返事する" });
    const rs = await Promise.all([patch(w.boss, t.id, { work_type_id: a.id }), patch(w.e1, t.id, { work_type_id: b.id })]);
    expect(rs.map((r) => r.status)).toEqual([200, 200]);
    const ls = await lines(t.id);
    expect(ls.length).toBe(2);
    const first = ls.map((l) => l.changes[0]!).find((c) => c.from === null)!;
    const second = ls.map((l) => l.changes[0]!).find((c) => c.from !== null)!;
    expect(second.from).toBe(first.to);
    expect((await row(t.id))["work_type_id"]).toBe(second.to === "請求書を作る" ? a.id : b.id);
  });
  it("K459-API-011 失敗（手順 S1・書く所）：証跡を書く所で DB が落ちる → 500・E-PAGE-003・型・版・変更の 1 行・証跡が前のまま", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const s = await skill({ name: "請求書を作る" });
    await failingAudit(w.tenantId, async () => {
      const r = await patch(w.boss, t.id, { work_type_id: s.id });
      const text = await r.text();
      expect(r.status).toBe(500);
      expect(JSON.parse(text).code).toBe("E-PAGE-003");
      expect(text).not.toContain("わざと落とした");
    });
    expect(await row(t.id)).toMatchObject({ work_type_id: null, work_type_version: null });
    expect((await lines(t.id)).length).toBe(0);
    expect((await audits(w.tenantId)).length).toBe(0);
  });
  it("K459-API-012 関数を直に叩く（読むだけの人・止められた人・別の会社の人）→ not_writable・not_member・not_found・何も変わらない", async () => {
    const w = await world();
    const other = await world();
    const t = await mk(w, w.g1);
    const s = await skill({ name: "請求書を作る" });
    const stopped = await f.person(w.tenantId, w.g1, { name: "止められた人", ticketAbility: "edit" });
    await f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [stopped.id]);
    const p = { work_type_id: s.id };
    expect(await setAs(w.tenantId, w.viewer.id, t.id, p)).toMatchObject({ error: "not_writable" });
    expect(await setAs(w.tenantId, stopped.id, t.id, p)).toMatchObject({ error: "not_member" });
    expect(await setAs(other.tenantId, other.boss.id, t.id, p)).toMatchObject({ error: "not_found" });
    expect(await row(t.id)).toMatchObject({ work_type_id: null });
    expect((await lines(t.id)).length).toBe(0);
  });
  it("K459-API-013 選んだ後に詳細（GET /tickets/:id）を開き直す → ticket の work_type_id・work_type_version が選んだ値", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const s = await skill({ name: "請求書を作る", versions: [{ version: 1, state: "active" }, { version: 2, state: "active" }], current: 2 });
    await patchOk(w.boss, t.id, { work_type_id: s.id });
    const r = await f.req("GET", `/tickets/${t.id}`, { headers: w.boss.auth });
    expect(r.status, await r.clone().text()).toBe(200);
    const tk = (((await asJson(r))["data"] ?? {}) as Json)["ticket"] as Json;
    expect(tk["work_type_id"]).toBe(s.id);
    expect(tk["work_type_version"]).toBe(2);
  });

  it("K459-API-014 選べない型の答えの同一：無い uuid と候補外の 7 つ（下書きだけ・消した・別の種類・会社の型・個人の型・使っている版なし・現行が下書き）→ 状態・番号・本文まで全部同じ・field・details・detail が無い・列は変わらない", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    /** 要求ごとに変わる鍵（request_ref・request_id）を除いた答えの本文 */
    const shape = async (id: string): Promise<{ status: number; body: string }> => {
      const r = await patch(w.boss, t.id, { work_type_id: id });
      const j = (await r.json()) as Json;
      delete j["request_ref"];
      delete j["request_id"];
      bare(j);
      return { status: r.status, body: JSON.stringify(j, Object.keys(j).sort()) };
    };
    const nothing = await shape(NO_SUCH);
    expect(nothing.status).toBe(404);
    expect(JSON.parse(nothing.body).code).toBe("E-WT-001");
    for (const id of await invalidSkills(w)) expect(await shape(id), id).toEqual(nothing);
    expect(await row(t.id)).toMatchObject({ work_type_id: null, work_type_version: null });
    expect((await lines(t.id)).length).toBe(0);
  });
});
