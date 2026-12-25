// K-1673「チケットが多い時の外枠の件数と一覧の文を軽くする（行の守りは変えない）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1673-API-…）は 11_tickets/K-1673.md の表の行に 1 対 1 で結ぶ。土台は K-472 の list.harness.ts（外枠の口 getShell も差す）。
//
// 見ること：
//   外枠のグループの件数と一覧（言葉・絞り込み・数の札・続き）が、直す前と同じ答え（グループの重なり・一部だけ見える人・担当だけの人・下書き・消した物・完了・承認）。
//   件数は、直す前の文（下の BEFORE_SQL・グループごとに数え直す形）を同じ人で流した答えとも比べる。
//   行の守りの関数が、チケットごとに何度も呼ばれない形。秒数は台で揺れるので見ない。口が流した文をそのまま使って数える。
//     外枠：app.member_ok の呼び出しがグループの深さで掛け算にならない（Postgres の数え・track_functions）。
//     外枠と一覧：段・種別・承認の表を読むのは文の中で 1 回だけ（explain analyze の loops）。一覧の呼び出しの総数は、読む道の選び方
//       （表の統計）で 1 枚あたり 0〜3 回に動くので見ない。
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@kaname/db/context";
import type { Hook } from "../../../src/contract/deps.js";
import { shellHooks } from "../../../src/hooks/shell.js";
import { ticketHooks } from "../../../src/hooks/tickets.js";
import { makeFixture, quietWrite, type HookFactory } from "../fixture.js";
import {
  addApproval,
  ids,
  jst,
  listOk,
  make as makeT,
  makeWorld,
  readAll,
  setCols,
  setStage,
  type Fixture,
  type Person,
  type World,
} from "./list.harness.js";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture([ticketHooks, shellHooks]);
  for (const op of ["createTicket", "listTickets", "getShell"]) f.limits[op] = 10_000;
}, 60_000);
afterAll(async () => {
  await f?.close();
});

/** 直す前の外枠の件数の文（グループごとに、下のグループのチケットを数え直す形） */
const BEFORE_SQL = `
with recursive tree(root_id, id) as (
  select s.id, s.id from scopes s
   where s.tenant_id = app.tenant_id() and s.deleted_at is null and s.id = any(visible_scopes(app.user_id()))
  union all
  select tr.root_id, c.id from tree tr join scopes c on c.parent_id = tr.id and c.tenant_id = app.tenant_id()
)
select s.id,
       (select count(*)::int
          from tree tr
          join tickets t on t.scope_id = tr.id
          join ticket_stages st on st.id = t.stage_id
         where tr.root_id = s.id and t.tenant_id = app.tenant_id() and t.deleted_at is null
           and st.key is distinct from 'done'
           and app.ticket_draft_ok(t.draft_import_id, app.user_id())) as open_count
  from scopes s
 where s.tenant_id = app.tenant_id() and s.deleted_at is null and s.id = any(visible_scopes(app.user_id()))
 order by s.created_at, s.id`;

interface Group {
  id: string;
  open_count: number;
}
async function groupsOf(p: Person): Promise<Group[]> {
  const r = await f.req("GET", "/shell", { headers: p.auth });
  expect(r.status, await r.clone().text()).toBe(200);
  const { data } = (await r.json()) as { data: { groups: Group[] } };
  return data.groups.map((g) => ({ id: g.id, open_count: g.open_count }));
}
const before = (p: Person): Promise<Group[]> =>
  withTenant(f.pool, { tenantId: p.tenantId, userId: p.id, role: "member" }, async (cl) => {
    return (await cl.query<Group>(BEFORE_SQL)).rows;
  });
const countIn = (gs: Group[], id: string) => gs.find((g) => g.id === id)?.open_count;

const scope = async (w: World, name: string, prefix: string, parent: string | null, deleted = false): Promise<string> =>
  (
    await f.admin.query<{ id: string }>(
      "insert into scopes (tenant_id, name, ticket_prefix, parent_id, deleted_at) values ($1, $2, $3, $4, case when $5::boolean then now() end) returning id",
      [w.tenantId, name, prefix, parent, deleted],
    )
  ).rows[0]!.id;
/** チケットを 1 件作り、置くグループと列を管理の接続で直す */
async function put(
  w: World,
  o: { scope?: string; assignee?: Person; stage?: string; cols?: Record<string, unknown>; title?: string } = {},
): Promise<string> {
  const t = await makeT(f, w, { assignee: o.assignee ?? w.me, ...(o.title ? { title: o.title } : {}) });
  const cols = { ...(o.scope ? { scope_id: o.scope } : {}), ...(o.cols ?? {}) };
  if (Object.keys(cols).length > 0) await setCols(f, t.id, cols);
  if (o.stage) await setStage(f, t.id, o.stage);
  return t.id;
}
/** 取り込みの下書き（取り込んだ人だけに見える） */
const draftOf = async (w: World, by: Person): Promise<string> =>
  (
    await f.admin.query<{ id: string }>(
      "insert into ticket_imports (tenant_id, uploaded_by, scope_id, source) values ($1, $2, $3, 'generic') returning id",
      [w.tenantId, by.id, w.root],
    )
  ).rows[0]!.id;
/** どのグループも見えない人（席は消したグループ・権限なし）。担当と承認のチケットだけが見える */
async function assigneeOnly(w: World): Promise<Person> {
  return f.person(w.tenantId, await scope(w, "担当だけの人の席", "ZN", null, true), { name: "担当だけの人" });
}

/**
 * 根 R ─ P ─ C（見える親と下）・P ─ D（消したグループ）─ E（その下）・R ─ S（兄弟）。
 * 完了でないチケット：R 1・P 1・C 1・D 1・E 1・S 1（と山田の下書き 1）。R には完了と消した物も 1 つずつ。担当はどれも高本（S に担当だけの人の 1 枚を足す）
 */
async function tree() {
  const w = await makeWorld(f, "KT");
  const p = await scope(w, "親", "KP", w.root);
  const c = await scope(w, "親の下", "KC", p);
  const d = await scope(w, "消したグループ", "KD", p, true);
  const e = await scope(w, "消したグループの下", "KE", d);
  const s = await scope(w, "兄弟", "KS", w.root);
  await put(w);
  await put(w, { stage: "done" });
  await put(w, { cols: { deleted_at: new Date().toISOString() } });
  for (const id of [p, c, d, e, s]) await put(w, { scope: id });
  await put(w, { scope: c, stage: "done" });
  await put(w, { scope: s, assignee: w.mate, cols: { draft_import_id: await draftOf(w, w.mate) } });
  const some = await f.person(w.tenantId, p, { name: "親だけの人" });
  const both = await f.person(w.tenantId, p, { name: "重なる権限の人" });
  await f.admin.query(
    "insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id) values ($1, $2, 'tickets', $3, 'view')",
    [w.tenantId, both.id, c],
  );
  const only = await assigneeOnly(w);
  const onlyTicket = await put(w, { scope: s, assignee: only });
  return { w, p, c, d, e, s, some, both, only, onlyTicket };
}

describe("K-1673 外枠のグループの件数：直す前と同じ答え", () => {
  it("K1673-API-001 グループの重なり：上のグループの件数は下のグループ（消したグループの下も）の分を 1 回ずつ足した数。完了・消した物・ほかの人の下書きは数えず、自分の下書きは数える", async () => {
    const x = await tree();
    const mine = await groupsOf(x.w.me);
    expect(countIn(mine, x.w.root)).toBe(7); // R1・P1・C1・D1・E1・S2（S は担当だけの人の 1 枚も）
    expect(countIn(mine, x.p)).toBe(4);
    expect(countIn(mine, x.c)).toBe(1);
    expect(countIn(mine, x.s)).toBe(2);
    expect(mine.map((g) => g.id)).not.toContain(x.d); // 消したグループは並べない
    const mate = await groupsOf(x.w.mate);
    expect(countIn(mate, x.s)).toBe(3); // 山田には自分の下書きも見える
    expect(countIn(mate, x.w.root)).toBe(8);
  });

  it("K1673-API-002 一部だけ見える人：見えるグループだけが並び、件数は見える枝の分だけ。同じ枝に権限が重なっても 2 度数えない。担当だけの人にはグループが並ばない", async () => {
    const x = await tree();
    for (const who of [x.some, x.both]) {
      const gs = await groupsOf(who);
      expect(gs.map((g) => g.id)).not.toContain(x.w.root);
      expect(gs.map((g) => g.id)).not.toContain(x.s);
      expect(countIn(gs, x.p)).toBe(4);
      expect(countIn(gs, x.c)).toBe(1);
    }
    expect(await groupsOf(x.only)).toEqual([]);
  });

  it("K1673-API-003 直す前の文と、グループの並びと件数が同じ：全部見える人・下書きを持つ人・一部だけの人・権限が重なる人・担当だけの人。チケットが 1 枚も無い会社では件数が 0（null にしない）", async () => {
    const x = await tree();
    for (const who of [x.w.me, x.w.mate, x.some, x.both, x.only])
      expect(await groupsOf(who)).toEqual(await before(who));
    const empty = await makeWorld(f, "KZ");
    expect(await groupsOf(empty.me)).toEqual([{ id: empty.root, open_count: 0 }]);
  });

  it("K1673-API-004 件数は、一覧でそのグループを完了を除いて選んだ時の枚数と同じ（どの人でも・どのグループでも）", async () => {
    const x = await tree();
    for (const who of [x.w.me, x.w.mate, x.some, x.both])
      for (const g of await groupsOf(who)) {
        const p = await listOk(f, who, `view=all&done=false&scope_id=${g.id}&limit=100`);
        expect(p.data, g.id).toHaveLength(g.open_count);
      }
  });
});

/** 承認のいろいろ：t2 は承認待ち・t7 は担当で承認も・t8 は承認待ちで完了。t3 決めた・t4 取り下げた・t5 行を消した・t6 承認なし・t1 担当だけ。チケットの無い承認も 1 行置く */
async function approvals() {
  const w = await makeWorld(f, "KA");
  const { me, mate } = w;
  const t1 = await put(w);
  const others: string[] = [];
  for (let i = 2; i <= 6; i += 1) others.push(await put(w, { assignee: mate }));
  const [t2, t3, t4, t5, t6] = others as [string, string, string, string, string];
  const t7 = await put(w);
  const t8 = await put(w, { assignee: mate, stage: "done" });
  for (const id of [t2, t7, t8]) await addApproval(f, w, id, me, w.root);
  const decided = await addApproval(f, w, t3, me, w.root);
  const withdrawn = await addApproval(f, w, t4, me, w.root);
  const removed = await addApproval(f, w, t5, me, w.root);
  await f.admin.query("update approvals set decision = 'approve', decided_at = now() where id = $1", [decided]);
  await f.admin.query("update approvals set withdrawn_at = now() where id = $1", [withdrawn]);
  await f.admin.query("update approvals set deleted_at = now() where id = $1", [removed]);
  await quietWrite(
    f,
    "insert into approvals (tenant_id, scope_id, ticket_id, approver_member_id, requested_by) values ($1, $2, null, $3, $4)",
    [w.tenantId, w.root, me.id, mate.id],
  );
  return { w, t1, t2, t3, t4, t5, t6, t7, t8 };
}
const sorted = (xs: string[]) => [...xs].sort();

describe("K-1673 一覧：直す前と同じ答え", () => {
  it("K1673-API-005 自分に関わるもの：担当と、自分が承認する決めていない物だけ（1 枚は 1 回）。決めた・取り下げた・消した承認と、チケットの無い承認では増えない。数の札も同じ集まり。2 件ずつ続けて読んでも同じ並び", async () => {
    const x = await approvals();
    const p = await listOk(f, x.w.me, "view=mine&limit=100");
    expect(sorted(ids(p))).toEqual(sorted([x.t1, x.t2, x.t7, x.t8]));
    expect(p.meta.counts).toEqual({ overdue: 0, today: 0, assigned: 2, ai: 0, approve: 2 });
    expect(await readAll(f, x.w.me, "view=mine", 2)).toEqual(ids(p));
  });

  it("K1673-API-006 承認の絞り込み：approving=true と false は重ならず、合わせると全部になる（チケットの無い承認の行が在っても false の側が欠けない）", async () => {
    const x = await approvals();
    const yes = ids(await listOk(f, x.w.me, "view=all&approving=true&limit=100"));
    const no = ids(await listOk(f, x.w.me, "view=all&approving=false&limit=100"));
    expect(sorted(yes)).toEqual(sorted([x.t2, x.t7, x.t8]));
    expect(sorted(no)).toEqual(sorted([x.t1, x.t3, x.t4, x.t5, x.t6]));
  });

  it("K1673-API-007 段と種別：完了・期限切れ・炎の絞り込みと、行の段・種別の名前・期限切れの印が段の表のとおり。期限切れの数の札も同じ", async () => {
    const w = await makeWorld(f, "KG");
    const past = { due_on: jst(-3), start_on: null };
    const late = await put(w, { cols: past });
    const lateDone = await put(w, { cols: past, stage: "done" });
    const later = await put(w);
    const L = async (q: string) => sorted(ids(await listOk(f, w.me, `view=all&limit=100&${q}`)));
    expect(await L("done=true")).toEqual([lateDone]);
    expect(await L("done=false")).toEqual(sorted([late, later]));
    for (const key of ["overdue", "fire"]) {
      expect(await L(`${key}=true`), key).toEqual([late]);
      expect(await L(`${key}=false`), key).toEqual(sorted([lateDone, later]));
    }
    const p = await listOk(f, w.me, "view=mine&limit=100");
    expect(p.meta.counts!.overdue).toBe(1);
    const stages = (
      await f.admin.query<{ id: string; name: string; key: string; color_key: string }>(
        "select id, name, key, color_key from ticket_stages where tenant_id = $1",
        [w.tenantId],
      )
    ).rows;
    const kind = (
      await f.admin.query<{ color_key: string }>("select color_key from ticket_kinds where id = $1", [w.task.id])
    ).rows[0]!;
    for (const row of p.data) {
      expect(row.stage).toEqual(stages.find((s) => s.id === row.stage.id));
      expect(row.kind).toEqual({ id: w.task.id, name: "タスク", color_key: kind.color_key });
      expect(row.overdue).toBe(row.id === late);
    }
    expect(p.data.find((r) => r.id === lateDone)!.stage.key).toBe("done");
  });

  it("K1673-API-008 見える範囲：一部だけの人・担当だけの人には見える分だけ出て、置いたグループの名前は見えるグループだけ（見えなければ null）。ほかの人の下書きは出ない", async () => {
    const x = await tree();
    const only = await listOk(f, x.only, "view=all&limit=100");
    expect(ids(only)).toEqual([x.onlyTicket]);
    expect(only.data[0]!["scope"]).toBeNull();
    expect(ids(await listOk(f, x.only, "view=mine&limit=100"))).toEqual([x.onlyTicket]);
    const some = await listOk(f, x.some, "view=all&done=false&limit=100");
    expect(some.data).toHaveLength(4);
    for (const row of some.data) expect([x.p, x.c, x.d, x.e]).toContain((row["scope"] as { id: string }).id);
    const all = await listOk(f, x.w.me, "view=all&done=false&limit=100");
    expect(all.data).toHaveLength(7);
    expect((await listOk(f, x.w.mate, "view=all&done=false&limit=100")).data).toHaveLength(8);
  });
});

interface Seen {
  /** 取引の中で app.member_ok が呼ばれた回数 */
  calls: number;
  /** 表の名前 → その表を読む節の loops のいちばん大きい物（explain analyze） */
  loops: Record<string, number>;
}
interface PlanNode {
  "Relation Name"?: string;
  "Actual Loops": number;
  Plans?: PlanNode[];
}
function addLoops(n: PlanNode, loops: Record<string, number>): void {
  const name = n["Relation Name"];
  if (name) loops[name] = Math.max(loops[name] ?? 0, n["Actual Loops"]);
  for (const x of n.Plans ?? []) addLoops(x, loops);
}
/** 口が流す文を、管理の接続に kaname_app の役を着せて流し、守りの関数の回数か、表を読んだ回数（what）を数えるプール。
 *  track_functions は管理の接続だけが変えられるので、アプリのプールの代わりにこれを口に渡す（行の守りは kaname_app の役で効く） */
function countingPool(what: "calls" | "loops", out: Seen): pg.Pool {
  const calls = async (cl: pg.PoolClient) =>
    Number(
      (
        await cl.query<{ n: string }>(
          "select coalesce(sum(calls), 0)::text as n from pg_stat_xact_user_functions where schemaname = 'app' and funcname = 'member_ok'",
        )
      ).rows[0]!.n,
    );
  const connect = async () => {
    const cl = await f.admin.connect();
    let start = 0;
    return {
      query: async (text: string, values?: unknown[]) => {
        if (text === "commit" && what === "calls") out.calls = (await calls(cl)) - start;
        if (what === "loops" && /^\s*with recursive\b/.test(text)) {
          const plan = await cl.query<{ "QUERY PLAN": { Plan: PlanNode }[] }>(
            `explain (analyze, format json) ${text}`,
            values,
          );
          addLoops(plan.rows[0]!["QUERY PLAN"][0]!.Plan, out.loops);
        }
        const r = await cl.query(text, values);
        if (text === "begin") {
          await cl.query("set local track_functions = 'all'");
          await cl.query("set local role kaname_app");
          start = await calls(cl);
        }
        return r;
      },
      release: (e?: Error) => cl.release(e),
    };
  };
  return { connect } as unknown as pg.Pool;
}
/** 1 回の要求で数えた物 */
async function seenIn(
  what: "calls" | "loops",
  op: string,
  make: HookFactory,
  path: string,
  who: Person,
): Promise<Seen> {
  const original = f.hooks[op]!;
  const out: Seen = { calls: 0, loops: {} };
  const hook: Hook = make(countingPool(what, out))[op]!;
  f.hooks[op] = { ...original, before: (a) => hook.before!(a) };
  try {
    const r = await f.req("GET", path, { headers: who.auth });
    expect(r.status, await r.clone().text()).toBe(200);
  } finally {
    f.hooks[op] = original;
  }
  return out;
}
/** いちばん下のグループに、見る人（高本）の担当のチケットを n 枚まとめて足す（管理の接続） */
const addMany = (w: World, scopeId: string, from: string, n: number, tag: string) =>
  quietWrite(
    f,
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id)
     select t.tenant_id, $2, $4 || '-' || i, t.kind_id, t.stage_id, 'まとめて足した ' || i, $5
       from tickets t, generate_series(1, $3::int) i where t.id = $1`,
    [from, scopeId, n, tag, w.me.id],
  );

describe("K-1673 行の守りの関数がチケットごとに何度も呼ばれない", () => {
  const N = 40;
  /** 根の下に 3 つ重ねたグループの、いちばん下にチケットを N 枚置いた会社 */
  async function deepWorld() {
    const w = await makeWorld(f, "KN");
    let deep = w.root;
    for (let i = 1; i <= 3; i += 1) deep = await scope(w, `重なり ${i}`, `K${i}`, deep);
    const seed = await put(w);
    await addMany(w, deep, seed, N, "KNA");
    return { w, deep, seed };
  }

  it("K1673-API-009 外枠：4 段に重なったグループのいちばん下にチケットを足しても、守りの関数の呼び出しはチケットの数で増えない（K-1674 で文の中で 1 回になった。その前は 1 枚あたり約 1 回）。段の表を読むのは 1 回", async () => {
    const { w, deep, seed } = await deepWorld();
    const few = (await seenIn("calls", "getShell", shellHooks, "/shell", w.me)).calls;
    await addMany(w, deep, seed, N, "KNB");
    const more = (await seenIn("calls", "getShell", shellHooks, "/shell", w.me)).calls;
    expect(few, "数え器が空振りしている").toBeGreaterThan(0);
    expect((more - few) / N).toBeLessThanOrEqual(0.5);
    const { loops } = await seenIn("loops", "getShell", shellHooks, "/shell", w.me);
    expect(loops["ticket_stages"]).toBe(1);
  });

  it("K1673-API-010 一覧：チケットが何枚在っても、段・種別・承認の表を読むのは文の中で 1 回（チケットごとに引き直さない）。自分に関わるもの（数の札つき）・完了を除いた「すべて」・承認の絞り込み", async () => {
    const { w } = await deepWorld();
    const read = async (q: string) =>
      (await seenIn("loops", "listTickets", ticketHooks, `/tickets?${q}&limit=5`, w.me)).loops;
    expect(await read("view=mine")).toMatchObject({ ticket_stages: 1, ticket_kinds: 1, approvals: 1 });
    expect(await read("view=all&done=false")).toMatchObject({ ticket_stages: 1, ticket_kinds: 1 });
    expect(await read("view=all&approving=false")).toMatchObject({ ticket_stages: 1, ticket_kinds: 1, approvals: 1 });
  });
});
