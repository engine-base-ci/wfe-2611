// v1.0.4 K-1497（D-151.21・D-151.10 を改める・answer=64c4dc682019）「概要の節目の進み」の単体の試験（口・本物の DB）。行 ID（K1497-API-…）は 11_tickets/K-1497.md の行の表に 1 対 1。
//   口：GET /api/v1/scopes/:id/overview（getScopeOverview・K-477）の milestones を、節目の表（ticket_milestones・K-1490）から作る。
//   答えの milestones の 1 件：{ milestone: { id, name, due_on }, total, done }（鍵ちょうど）。数えるのは、そのグループとその下のグループの、
//   消していない・他の人の取り込みの下書きでないチケットのうち、生きた節目（deleted_at が null）を持つ物。done は段の key が done の物。
//   並びは期日の早い順 → 並び（position）→ id。チケットが 1 つも無い節目は出さない。
//   口の振る舞いは準備では読まず、最初の要求の前に 1 回だけ読む（切る段の smoke の決まり）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import type { Hook } from "../../../src/contract/deps.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";

let f: Fixture;

interface MsItem {
  milestone: { id: string; name: string; due_on: string };
  total: number;
  done: number;
}
interface Place {
  tenant: string;
  root: string;
  child: string;
  side: string;
  viewer: Person;
  drafter: Person;
}

const row = async <R>(sql: string, args: unknown[]): Promise<R> => (await f.admin.query(sql, args)).rows[0] as R;

/** 会社 1 つ：root の下に child（その下は無し）と side。viewer は root の席（全部見える）。試験ごとに新しい会社 */
async function place(label: string): Promise<Place> {
  const c = await f.company(`K1497 ${label}`, "MS");
  const sub = async (name: string, prefix: string) =>
    (
      await row<{ id: string }>(
        "insert into scopes (tenant_id, parent_id, name, ticket_prefix) values ($1, $2, $3, $4) returning id",
        [c.tenantId, c.rootScope, name, prefix],
      )
    ).id;
  const child = await sub("営業", "MA");
  const side = await sub("開発", "MB");
  return {
    tenant: c.tenantId,
    root: c.rootScope,
    child,
    side,
    viewer: await f.person(c.tenantId, c.rootScope, { name: "見る人", ticketAbility: "edit" }),
    drafter: await f.person(c.tenantId, c.rootScope, { name: "取り込む人", ticketAbility: "edit" }),
  };
}

/** 節目を 1 つ置く（読む口を通さず表に直に） */
const milestone = async (p: Place, name: string, due: string, position = 10): Promise<string> =>
  (
    await row<{ id: string }>(
      "insert into ticket_milestones (tenant_id, name, due_on, position) values ($1, $2, $3::date, $4) returning id",
      [p.tenant, name, due, position],
    )
  ).id;

/** チケットを 1 つ置く。stage は段の key（既定 todo）。deleted・draft は消した物・他の人の下書き */
async function put(
  p: Place,
  scope: string,
  ms: string | null,
  o: { stage?: string; deleted?: boolean; draft?: boolean } = {},
): Promise<string> {
  const t = await row<{ id: string }>(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, created_by, milestone_id, deleted_at)
     select $1, $2, '', k.id, s.id, 'マイルストーンの見積', $3, $4, case when $6::boolean then now() end
       from ticket_kinds k, ticket_stages s
      where k.tenant_id = $1 and k.name = 'タスク' and k.deleted_at is null and s.tenant_id = $1 and s.key = $5
     returning id`,
    [p.tenant, scope, p.viewer.id, ms, o.stage ?? "todo", o.deleted === true],
  );
  if (o.draft) {
    const imp = await row<{ id: string }>(
      "insert into ticket_imports (tenant_id, uploaded_by, scope_id, source) values ($1, $2, $3, 'generic') returning id",
      [p.tenant, p.drafter.id, scope],
    );
    await f.admin.query("update tickets set draft_import_id = $2 where id = $1", [t.id, imp.id]);
  }
  return t.id;
}

async function milestones(who: Person, scope: string): Promise<MsItem[]> {
  const r = await f.req("GET", `/scopes/${scope}/overview`, { headers: who.auth });
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await r.json()) as { data: { milestones: MsItem[] } }).data.milestones;
}
const brief = (xs: MsItem[]) => xs.map((x) => [x.milestone.name, x.total, x.done]);

beforeAll(async () => {
  f = await makeFixture([]);
  f.limits["getScopeOverview"] = 10_000;
  let ready: Promise<void> | null = null;
  const first = f.req;
  f.req = async (method, path, o) => {
    ready ??= import("../../../src/hooks/scope-overview.js").then((mod) => {
      const m = mod as { scopeOverviewHooks: (p: pg.Pool) => Record<string, Hook> };
      Object.assign(f.hooks, m.scopeOverviewHooks(f.pool));
    });
    await ready;
    return first(method, path, o);
  };
});
afterAll(async () => {
  await f?.close();
});

describe("K-1497 概要の節目の進み（getScopeOverview の milestones）", () => {
  it("K1497-API-001 答えの形：milestones の 1 件の鍵は milestone・total・done ちょうど／milestone の鍵は id・name・due_on ちょうど／due_on は YYYY-MM-DD／total・done は整数", async () => {
    const p = await place("形");
    const m = await milestone(p, "12 月の締め", "2026-12-25");
    await put(p, p.child, m);
    const [x] = await milestones(p.viewer, p.root);
    expect(Object.keys(x!).sort()).toEqual(["done", "milestone", "total"]);
    expect(Object.keys(x!.milestone).sort()).toEqual(["color_key", "due_on", "id", "name"]);
    expect(x!.milestone).toEqual({ id: m, name: "12 月の締め", due_on: "2026-12-25", color_key: "indigo" });
    expect(Number.isInteger(x!.total) && Number.isInteger(x!.done)).toBe(true);
  });

  it("K1497-API-002 節目ごとの数と完了の数・期日の早い順：12 月の締め（3 件・完了 1）と 11 月の締め（1 件・完了 0）は 11 月 → 12 月", async () => {
    const p = await place("数");
    const dec = await milestone(p, "12 月の締め", "2026-12-25", 10);
    const nov = await milestone(p, "11 月の締め", "2026-11-30", 20);
    await put(p, p.child, dec);
    await put(p, p.child, dec, { stage: "doing" });
    await put(p, p.child, dec, { stage: "done" });
    await put(p, p.side, nov);
    expect(brief(await milestones(p.viewer, p.root))).toEqual([
      ["11 月の締め", 1, 0],
      ["12 月の締め", 3, 1],
    ]);
  });

  it("K1497-API-003 グループの木：子のグループのチケットは親の概要に入り、隣のグループの概要には入らない（その節目は出ない）", async () => {
    const p = await place("木");
    const dec = await milestone(p, "12 月の締め", "2026-12-25");
    await put(p, p.child, dec);
    expect(brief(await milestones(p.viewer, p.child))).toEqual([["12 月の締め", 1, 0]]);
    expect(await milestones(p.viewer, p.side)).toEqual([]);
    expect(brief(await milestones(p.viewer, p.root))).toEqual([["12 月の締め", 1, 0]]);
  });

  it("K1497-API-004 数えない物：消したチケット・他の人の取り込みの下書き・節目の無いチケット。チケットが 1 つも無い節目は出さない", async () => {
    const p = await place("数えない");
    const dec = await milestone(p, "12 月の締め", "2026-12-25");
    await milestone(p, "使っていないマイルストーン", "2026-12-01");
    await put(p, p.child, dec);
    await put(p, p.child, dec, { deleted: true });
    await put(p, p.child, dec, { draft: true });
    await put(p, p.child, null);
    expect(brief(await milestones(p.viewer, p.root))).toEqual([["12 月の締め", 1, 0]]);
  });

  it("K1497-API-005 消した節目（deleted_at が在る）は、チケットがまだ指していても出さない", async () => {
    const p = await place("消した");
    const dec = await milestone(p, "12 月の締め", "2026-12-25");
    const jan = await milestone(p, "保守契約の更新", "2027-01-15");
    await put(p, p.child, dec);
    await put(p, p.child, jan);
    await f.admin.query("update ticket_milestones set deleted_at = now() where id = $1", [dec]);
    expect(brief(await milestones(p.viewer, p.root))).toEqual([["保守契約の更新", 1, 0]]);
  });

  it("K1497-API-006 期日が同じ節目は並び（position）→ id の順", async () => {
    const p = await place("同じ期日");
    const b = await milestone(p, "B の締め", "2026-12-25", 20);
    const a = await milestone(p, "A の締め", "2026-12-25", 10);
    await put(p, p.child, b);
    await put(p, p.child, a);
    expect((await milestones(p.viewer, p.root)).map((x) => x.milestone.name)).toEqual(["A の締め", "B の締め"]);
  });

  it("K1497-API-007 全部完了した節目は done が total と同じ・別の会社の節目とチケットは混ざらない", async () => {
    const p = await place("完了");
    const q = await place("別の会社");
    const dec = await milestone(p, "12 月の締め", "2026-12-25");
    const other = await milestone(q, "別の会社の締め", "2026-11-01");
    await put(p, p.child, dec, { stage: "done" });
    await put(p, p.child, dec, { stage: "done" });
    await put(q, q.child, other);
    expect(brief(await milestones(p.viewer, p.root))).toEqual([["12 月の締め", 2, 2]]);
    expect(brief(await milestones(q.viewer, q.root))).toEqual([["別の会社の締め", 1, 0]]);
  });

  it("K1497-API-008 節目のあるチケットが 1 つも無いグループ：milestones は空の並び（状態の内訳と最近の更新は前のまま）", async () => {
    const p = await place("空");
    await milestone(p, "12 月の締め", "2026-12-25");
    await put(p, p.child, null);
    expect(await milestones(p.viewer, p.root)).toEqual([]);
  });
});
