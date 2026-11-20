// K-439「業務の型の候補を読む口（listWorkTypeCandidates）と、K-437 が呼ぶ DB の関数（app.work_type_pick・app.work_type_candidates）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K439-API-…）は 11_tickets/K-439.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形:
//   listWorkTypeCandidates  GET /api/v1/tickets/:id/work-type-candidates   200 { data: Candidate[], meta: { limit, selected } }
//     Candidate = { id, name, purpose, version, fields }（鍵・package_ref・検査の結果は出さない）。並びは名前・id の順。
//     候補の条件＝運営の会社の全社向け（scope_id・owner_member_id が空）・kind_id が work_type・消していない・current_version の版が active
//     meta.selected＝{ id, name, version } か null（チケットが選んでいる型。型が消えていても出る）
// DB の関数（packages/db/migrations/20261122093900_work_type_candidates.sql）:
//   app.work_type_pick(p_work_type uuid) returns jsonb … {id, name, version} か null（K-437・K-459 が呼ぶ・誰にも execute を渡さない・要求の文脈に頼らない）
//   app.work_type_candidates() returns jsonb … [{id, name, purpose, version, fields}]（K-437 が呼ぶ・今のメンバーでなければ []）
//   選ぶ組（updateTicket の work_type_id）は K-459。この試験は選ぶ口を叩かない（選んでいる型は管理の接続で直に入れる）。
//
// 運営の型（skills）は会社をまたぐ表。試験のファイルは直列に流れる（vitest の fileParallelism false）ので、頭で今ある業務の型を消した扱いにして
//   終わりに戻し、各試験は自分で作った型だけを置いて終わりに消した扱いにする（試験どうしの候補を混ぜない）。
// 口の振る舞い（apps/api/src/hooks/work-type-candidates.ts の register）は、試験の本体（it の中）の ready() で 1 回だけ読む
//   （実装の前の smoke で、まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";

let f: Fixture;
const OPS = "00000000-0000-4000-8000-000000000001";
const HOOKS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "src", "hooks");
let loaded = false;
async function ready(): Promise<void> {
  if (loaded) return;
  const m = (await import(join(HOOKS_DIR, "work-type-candidates.ts"))) as { register: HookModule };
  Object.assign(f.hooks, m.register.make({ appPool: f.pool } as unknown as HookDeps));
  loaded = true;
}

let stash: string[] = [];
const made: string[] = [];
beforeAll(async () => {
  f = await makeFixture([]);
  stash = (
    await f.admin.query<{ id: string }>("select id from skills where tenant_id = $1 and kind_id = 'work_type' and deleted_at is null", [OPS])
  ).rows.map((r) => r.id);
  await f.admin.query("update skills set deleted_at = now() where id = any($1::uuid[])", [stash]);
}, 60_000);
afterEach(async () => {
  await f.admin.query("update skills set deleted_at = now() where id = any($1::uuid[])", [made.splice(0)]);
});
afterAll(async () => {
  if (f) {
    await f.admin.query("update skills set deleted_at = now() where id = any($1::uuid[])", [made.splice(0)]);
    await f.admin.query("update skills set deleted_at = null where id = any($1::uuid[])", [stash]);
    await f.close();
  }
});

type Json = Record<string, unknown>;
const asJson = async (r: Response): Promise<Json> => (await r.json()) as Json;
const sorted = (o: object): string[] => Object.keys(o).sort();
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
  const c = await f.company(`K439 の会社 ${Math.random().toString(36).slice(2, 7)}`, "WA");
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

interface Cand {
  id: string;
  name: string;
  purpose: string | null;
  version: number;
  fields: Json;
}
const cands = (who: Person, id: string, ip?: string) =>
  f.req("GET", `/tickets/${id}/work-type-candidates`, { headers: who.auth, ...(ip ? { ip } : {}) });
async function candsOk(who: Person, id: string): Promise<{ data: Cand[]; meta: { limit: number; selected: { id: string; name: string; version: number } | null } }> {
  const r = await cands(who, id);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await r.json()) as never;
}
/** app.work_type_candidates を、要求の文脈と同じ設定（app.tenant_id・app.user_id・app.role）を入れた取引の中で直に呼ぶ（K-437 が取引の中から呼ぶ形） */
async function candidatesAs(tenantId: string, userId: string): Promise<Cand[]> {
  const cl = await f.admin.connect();
  try {
    await cl.query("begin");
    await cl.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', 'member', true)", [tenantId, userId]);
    const v = (await cl.query<{ v: Cand[] }>("select app.work_type_candidates() as v")).rows[0]!.v;
    await cl.query("commit");
    return v;
  } catch (e) {
    await cl.query("rollback");
    throw e;
  } finally {
    cl.release();
  }
}
const pick = async (id: string): Promise<Json | null> =>
  (await f.admin.query<{ v: Json | null }>("select app.work_type_pick($1::uuid) as v", [id])).rows[0]!.v;

describe("K-439 業務の型の候補", () => {
  it("K439-API-001 候補：運営の型が 3 つ → 名前の順・鍵の形・fields は欄の値・meta.selected は null・裏の作りが出ない", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const c = await skill({ name: "ウ 見積を作る" });
    const a = await skill({ name: "ア 請求書を作る", purpose: "月末に請求書を作る" });
    const b = await skill({ name: "イ 問い合わせに返事する" });
    const r = await cands(w.e1, t.id);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control") ?? "").toContain("no-store");
    const text = await r.text();
    for (const s of [a, b, c]) {
      expect(text, "鍵").not.toContain(s.key);
      expect(text, "package_ref").not.toContain(s.pkg);
    }
    const j = JSON.parse(text) as { data: Cand[]; meta: Json };
    expect(j.data.map((x) => x.name)).toEqual(["ア 請求書を作る", "イ 問い合わせに返事する", "ウ 見積を作る"]);
    for (const x of j.data) expect(sorted(x)).toEqual(["fields", "id", "name", "purpose", "version"]);
    expect(j.data[0]).toMatchObject({ id: a.id, purpose: "月末に請求書を作る", version: 1, fields: FIELDS });
    expect(j.meta["selected"]).toBeNull();
  });
  it("K439-API-002 候補が 0 件（運営の型が 1 つも無い）→ 200・data []・meta.selected null", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const j = await candsOk(w.e1, t.id);
    expect(j.data).toEqual([]);
    expect(j.meta.selected).toBeNull();
  });
  it("K439-API-003 候補の条件：下書きだけ・消した・別の種類・会社の型・個人の型・使っている版なし・現行が下書き は出ない／条件に合う型と、版が 2 つある型は出る", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    await invalidSkills(w);
    const ok1 = await skill({ name: "合格 1 つ目" });
    const ok2 = await skill({ name: "合格 2 つ目（新しい版）", versions: [{ version: 1, state: "active" }, { version: 2, state: "active" }], current: 2 });
    const j = await candsOk(w.e1, t.id);
    expect(j.data.map((x) => x.id)).toEqual([ok1.id, ok2.id]);
    expect(j.data[1]!.version).toBe(2);
    expect(JSON.stringify(j)).not.toContain("除外");
  });
  it("K439-API-004 候補は種別で絞らず、誰が読んでも同じ（種別が違う 2 つのチケット・別の会社の人）", async () => {
    const w = await world();
    const other = await world();
    const task = await mk(w, w.g1, { kind: "タスク" });
    const issue = await mk(w, w.g1, { kind: "課題" });
    const theirs = await mk(other, other.g1);
    await skill({ name: "全社向けの型 A" });
    await skill({ name: "全社向けの型 B" });
    const names = async (who: Person, id: string) => (await candsOk(who, id)).data.map((x) => x.name);
    const expected = ["全社向けの型 A", "全社向けの型 B"];
    expect(await names(w.e1, task.id)).toEqual(expected);
    expect(await names(w.e1, issue.id)).toEqual(expected);
    expect(await names(other.e1, theirs.id)).toEqual(expected);
  });
  it("K439-API-005 選んでいる型：meta.selected は {id, name, version}・型を消した扱いにしても出る・候補の data からは消える", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const s = await skill({ name: "請求書を作る" });
    await f.admin.query("update tickets set work_type_id = $2, work_type_version = 1 where id = $1", [t.id, s.id]);
    const before = await candsOk(w.e1, t.id);
    expect(before.meta.selected).toEqual({ id: s.id, name: "請求書を作る", version: 1 });
    expect(sorted(before.meta.selected!)).toEqual(["id", "name", "version"]);
    await f.admin.query("update skills set deleted_at = now() where id = $1", [s.id]);
    const after = await candsOk(w.e1, t.id);
    expect(after.data.map((x) => x.id)).not.toContain(s.id);
    expect(after.meta.selected).toEqual({ id: s.id, name: "請求書を作る", version: 1 });
  });
  it("K439-API-006 候補：見えないチケット・別の会社・消したチケット・無い uuid → 404・E-PAGE-001", async () => {
    const w = await world();
    const other = await world();
    const hidden = await mk(w, w.g2);
    const foreign = await mk(other, other.g1);
    const deleted = await mk(w, w.g1);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [deleted.id]);
    for (const r of [await cands(w.e1, hidden.id), await cands(w.boss, foreign.id), await cands(w.boss, deleted.id), await cands(w.boss, NO_SUCH)]) {
      expect(r.status).toBe(404);
      expect((await asJson(r))["code"]).toBe("E-PAGE-001");
    }
  });
  it("K439-API-007 候補：読むだけの人 → 200・書ける人と同じ候補", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    await skill({ name: "読める型" });
    expect((await candsOk(w.viewer, t.id)).data.map((x) => x.name)).toEqual((await candsOk(w.e1, t.id)).data.map((x) => x.name));
    expect((await candsOk(w.viewer, t.id)).data.length).toBe(1);
  });
  it("K439-API-008 候補の version：型の新しい版が使われ始めた → 候補は新しい版・選んでいるチケットの meta.selected は前の版のまま", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const s = await skill({ name: "請求書を作る" });
    await f.admin.query("update tickets set work_type_id = $2, work_type_version = 1 where id = $1", [t.id, s.id]);
    await nextVersion(s.id, 2);
    const j = await candsOk(w.e1, t.id);
    expect(j.data.find((x) => x.id === s.id)!.version).toBe(2);
    expect(j.meta.selected).toEqual({ id: s.id, name: "請求書を作る", version: 1 });
  });
  it("K439-API-009 選べる型かの確かめ app.work_type_pick（K-437 が呼ぶ・K-459 も使う）→ 条件に合う型は {id, name, version}・合わない型は null", async () => {
    const w = await world();
    const ok = await skill({ name: "請求書を作る", versions: [{ version: 1, state: "active" }, { version: 2, state: "active" }], current: 2 });
    expect(await pick(ok.id)).toEqual({ id: ok.id, name: "請求書を作る", version: 2 });
    for (const id of [NO_SUCH, ...(await invalidSkills(w))]) expect(await pick(id), id).toBeNull();
  });
  it("K439-API-010 app.work_type_candidates（K-437 が呼ぶ）→ 今のメンバーには候補の並び・0 件は []・止められた人には []（候補が 1 つなら自動で選ぶのは K-437）", async () => {
    const w = await world();
    expect(await candidatesAs(w.tenantId, w.e1.id)).toEqual([]);
    const a = await skill({ name: "請求書を作る" });
    const one = await candidatesAs(w.tenantId, w.e1.id);
    expect(one).toEqual([{ id: a.id, name: "請求書を作る", purpose: "請求書を作るための型", version: 1, fields: FIELDS }]);
    const b = await skill({ name: "問い合わせに返事する" });
    expect((await candidatesAs(w.tenantId, w.boss.id)).map((x) => x.id)).toEqual([a.id, b.id]);
    const stopped = await f.person(w.tenantId, w.g1, { name: "止められた人", ticketAbility: "edit" });
    await f.admin.query("update members set suspended_at = now() where id = $1", [stopped.id]);
    expect(await candidatesAs(w.tenantId, stopped.id)).toEqual([]);
  });
  it("K439-API-011 候補をログインなしで叩く → 401", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    expect((await f.req("GET", `/tickets/${t.id}/work-type-candidates`)).status).toBe(401);
  });
  it("K439-API-012 候補を 1 分の上限を超えて叩く → 429・retry_after_sec は 1〜60 の整数", async () => {
    const w = await world();
    const t = await mk(w, w.g1);
    const saved = f.limits["listWorkTypeCandidates"];
    f.limits["listWorkTypeCandidates"] = 2;
    try {
      await cands(w.boss, t.id, "198.51.100.39");
      await cands(w.boss, t.id, "198.51.100.39");
      const third = await cands(w.boss, t.id, "198.51.100.39");
      expect(third.status).toBe(429);
      const sec = ((await asJson(third))["retry_after_sec"] ?? 0) as number;
      expect(Number.isInteger(sec) && sec >= 1 && sec <= 60).toBe(true);
    } finally {
      if (saved === undefined) delete f.limits["listWorkTypeCandidates"];
      else f.limits["listWorkTypeCandidates"] = saved;
    }
  });
});
