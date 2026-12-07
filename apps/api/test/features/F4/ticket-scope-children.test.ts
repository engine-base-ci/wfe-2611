// K-1499「子のあるチケットをほかのグループへ移すとき、子・孫も一緒に移す（updateTicket の with_children）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1499-API-…）は 11_tickets/K-1499.md の行の表に 1 対 1 で結ぶ。
// 決める人の答え（answer=2914417f515d・answer=391710f74fb2・D-128.214）：子のあるチケットを移すときは小窓で「子も一緒に移す」「このチケットだけ移す」「やめる」を選ぶ。
//   一緒に移すときは孫まで移し、直せない子が 1 件でもあれば、何も移さずそのことを出す。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形（K-1457 の組 ticketKindScope に欄 with_children を足す）:
//   updateTicket  PATCH /api/v1/tickets/:id   body：scope_id（uuid）＋ with_children（真偽）。kind_id も一緒に送れる
//     with_children が真で、グループが変わるときだけ、子・孫（消していない・親子の木の下の全部）も同じ取引で同じグループへ移す。
//       答え 200 { data: { ticket, changed, message_id: null, children_moved } }（children_moved は列を書いた子・孫の数。with_children が真のときだけ載る・グループが変わらなければ 0）
//     with_children が偽・送らない：K-1457 のまま（子は前のまま・答えに children_moved は無い）
//     403 E-TKT-005（一緒に移す子・孫に、押した人が今は直せない物がある・件数は出さない＝見えない子の数を推し量らせない）／409 E-HND-004（子・孫に待っている渡しがある・detail.名前）
//     422 VALIDATION_ERROR（with_children が真偽でない）／503 E-PAGE-003。どの断りでも親も子も何も変わらない
//   子・孫の種別・番号・段・親子のつながりは変えない。更新の行と証跡は、列を書いたチケットごとに K-1464 の引き金が残す
// DB の関数（packages/db/migrations/20261202120200_ticket_scope_children.sql で app.ticket_kind_scope_set を作り直す）:
//   p は { kind_id?, scope_id?, with_children? }。断りの言葉に children_forbidden と bad_input（field with_children）が増える
//
// 口の振る舞い（K-387 の apps/api/src/hooks/ticket-update.ts の register）は、試験の本体（it の中）の ready() で 1 回だけ読む（answer=8f745003d023）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { withTenant } from "@kaname/db/context";
import { ticketHooks } from "../../../src/hooks/tickets.js";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";
import { changeRows, fieldRows, mkTicket, ticketAudits, type World as LogWorld } from "./change-log.harness.js";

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

interface Kin extends LogWorld {
  /** 根の下のグループ「営業」「受託開発」「総務」「秘書室」 */
  sales: string;
  dev: string;
  admin: string;
  secret: string;
  /** 種別「課題」（w.kindId はタスク） */
  issueKind: string;
  /** 営業の席の人：営業と受託開発に書ける・総務は見るだけ・秘書室は見えない */
  mover: Person;
}
async function scopeOf(tenantId: string, parent: string, name: string, prefix: string): Promise<string> {
  return (
    await f.admin.query<{ id: string }>(
      "insert into scopes (tenant_id, name, ticket_prefix, parent_id) values ($1, $2, $3, $4) returning id",
      [tenantId, name, prefix, parent],
    )
  ).rows[0]!.id;
}
const grantTo = (tenantId: string, who: Person, scopeId: string, ability: "view" | "edit") =>
  f.admin.query(
    "insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id) values ($1, $2, 'tickets', $3, $4)",
    [tenantId, who.id, scopeId, ability],
  );
async function kin(): Promise<Kin> {
  await ready();
  const c = await f.company(`K1499 の会社 ${Math.random().toString(36).slice(2, 7)}`, "KC");
  const pick = async (name: string) =>
    (
      await f.admin.query<{ id: string }>(
        "select id from ticket_kinds where tenant_id = $1 and name = $2 and deleted_at is null",
        [c.tenantId, name],
      )
    ).rows[0]!.id;
  const boss = await f.person(c.tenantId, c.rootScope, { name: "高本", ticketAbility: "edit" });
  const sato = await f.person(c.tenantId, c.rootScope, { name: "佐藤", ticketAbility: "edit" });
  const sales = await scopeOf(c.tenantId, c.rootScope, "営業", "EG");
  const dev = await scopeOf(c.tenantId, c.rootScope, "受託開発", "JT");
  const admin = await scopeOf(c.tenantId, c.rootScope, "総務", "SM");
  const secret = await scopeOf(c.tenantId, c.rootScope, "秘書室", "HS");
  const mover = await f.person(c.tenantId, sales, { name: "移す人", ticketAbility: "edit" });
  await grantTo(c.tenantId, mover, dev, "edit");
  await grantTo(c.tenantId, mover, admin, "view");
  return {
    tenantId: c.tenantId,
    root: c.rootScope,
    kindId: await pick("タスク"),
    issueKind: await pick("課題"),
    boss,
    sato,
    sales,
    dev,
    admin,
    secret,
    mover,
  };
}
const mk = (w: Kin, o: { scope?: string; stage?: string; parent?: string | null } = {}) =>
  mkTicket(f, w, {
    scope: o.scope ?? w.sales,
    stage: o.stage ?? "doing",
    assignee: w.boss.id,
    parent: o.parent ?? null,
  });
/** 親 → 子 2 つ → 1 つ目の子の下に孫 1 つ（どれも営業） */
async function tree(w: Kin, scopes: { child2?: string; grand?: string } = {}) {
  const top = await mk(w);
  const child1 = await mk(w, { parent: top.id });
  const child2 = await mk(w, { parent: top.id, scope: scopes.child2 });
  const grand = await mk(w, { parent: child1.id, scope: scopes.grand });
  return { top, child1, child2, grand };
}
const row = async (id: string) =>
  (
    await f.admin.query<{
      scope_id: string;
      kind_id: string;
      number: string;
      parent_ticket_id: string | null;
      stage: string;
    }>(
      `select t.scope_id, t.kind_id, t.number, t.parent_ticket_id, s.key as stage
         from tickets t join ticket_stages s on s.id = t.stage_id where t.id = $1`,
      [id],
    )
  ).rows[0]!;
const scopesOf = async (ids: string[]): Promise<string[]> =>
  Promise.all(ids.map(async (id) => (await row(id)).scope_id));
const send = (who: Person | null, id: string, body: unknown) =>
  f.req("PATCH", `/tickets/${id}`, { headers: who ? who.auth : {}, body });
async function sendOk(who: Person, id: string, body: unknown): Promise<Json> {
  const r = await send(who, id, body);
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await asJson(r))["data"] ?? {}) as Json;
}
const direct = (who: Person, ticket: string, p: object): Promise<Json> =>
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

describe("K-1499 子・孫も一緒に移す（updateTicket の with_children・本物の DB）", () => {
  it("K1499-API-001 子 2・孫 1 のある親を with_children 真で営業 → 受託開発：200・親と子と孫のグループが受託開発・番号と親子のつながりと種別はそのまま・children_moved 3・更新の行と証跡は 4 枚に 1 つずつ（scope）", async () => {
    const w = await kin();
    const t = await tree(w);
    const before = await Promise.all([t.top, t.child1, t.child2, t.grand].map((x) => row(x.id)));
    const d = await sendOk(w.mover, t.top.id, { scope_id: w.dev, with_children: true });
    expect(d["changed"]).toBe(true);
    expect(d["message_id"]).toBeNull();
    expect(d["children_moved"]).toBe(3);
    const ids = [t.top.id, t.child1.id, t.child2.id, t.grand.id];
    expect(await scopesOf(ids)).toEqual([w.dev, w.dev, w.dev, w.dev]);
    const after = await Promise.all(ids.map((id) => row(id)));
    after.forEach((a, i) => {
      expect(a.number).toBe(before[i]!.number);
      expect(a.parent_ticket_id).toBe(before[i]!.parent_ticket_id);
      expect(a.kind_id).toBe(before[i]!.kind_id);
    });
    for (const id of ids) {
      const rows = await fieldRows(f, id, "scope");
      expect(rows, id).toHaveLength(1);
      expect(rows[0]!.author_member_id).toBe(w.mover.id);
      expect(rows[0]!.changes.find((c) => c.field === "scope")).toMatchObject({ to: "受託開発", raw_to: w.dev });
      expect(await ticketAudits(f, id), id).toHaveLength(1);
    }
  });

  it("K1499-API-002 with_children を送らない・偽：子と孫は営業のまま（K-1457 のこのチケットだけ移す）・答えに children_moved が無い・子の更新の行 0", async () => {
    const w = await kin();
    for (const body of [{ scope_id: w.dev }, { scope_id: w.dev, with_children: false }]) {
      const t = await tree(w);
      const d = await sendOk(w.mover, t.top.id, body);
      expect(Object.keys(d), JSON.stringify(body)).not.toContain("children_moved");
      expect(await scopesOf([t.top.id, t.child1.id, t.child2.id, t.grand.id])).toEqual([
        w.dev,
        w.sales,
        w.sales,
        w.sales,
      ]);
      expect((await row(t.child1.id)).parent_ticket_id).toBe(t.top.id);
      for (const id of [t.child1.id, t.child2.id, t.grand.id]) expect(await changeRows(f, id)).toHaveLength(0);
    }
  });

  it("K1499-API-003 子・孫のグループがばらばら（子 2 は移す先の受託開発に既に在る・孫は総務）：根に書ける佐藤が受託開発へ移すと、受託開発に在る子 2 は書かない（更新の行 0）・ほかは移る・children_moved は列を書いた数 2", async () => {
    const w = await kin();
    const t = await tree(w, { child2: w.dev, grand: w.admin });
    const d = await sendOk(w.sato, t.top.id, { scope_id: w.dev, with_children: true });
    expect(d["children_moved"]).toBe(2);
    expect(await scopesOf([t.top.id, t.child1.id, t.child2.id, t.grand.id])).toEqual([w.dev, w.dev, w.dev, w.dev]);
    expect(await changeRows(f, t.child2.id)).toHaveLength(0);
    expect(await fieldRows(f, t.grand.id, "scope")).toHaveLength(1);
  });

  it("K1499-API-004 一緒に移す子・孫に、押した人が直せない物がある：(a) 見えない子だけ（子 2 が秘書室・孫は営業）(b) 見るだけの孫だけ（孫が総務・子 2 は営業）のどちらも 403 E-TKT-005・体に件数・名前・番号を出さない（detail が無い）。親も子も孫も前のまま・更新の行 0", async () => {
    const w = await kin();
    for (const [label, scopes] of [
      ["見えない子だけ", { child2: w.secret }],
      ["見るだけの孫だけ", { grand: w.admin }],
    ] as const) {
      const t = await tree(w, scopes);
      const before = await scopesOf([t.top.id, t.child1.id, t.child2.id, t.grand.id]);
      const r = await send(w.mover, t.top.id, { scope_id: w.dev, with_children: true });
      expect(r.status, label).toBe(403);
      const text = await r.clone().text();
      const j = (await asJson(r)) as Json & { detail?: Record<string, unknown> };
      expect(j["code"], label).toBe("E-TKT-005");
      expect(j.detail, label).toBeUndefined();
      for (const x of [t.child2, t.grand]) expect(text, label).not.toContain(x.number);
      expect(await scopesOf([t.top.id, t.child1.id, t.child2.id, t.grand.id]), label).toEqual(before);
      for (const id of [t.top.id, t.child1.id, t.child2.id, t.grand.id])
        expect(await changeRows(f, id), label).toHaveLength(0);
    }
  });

  it("K1499-API-005 孫に佐藤宛ての待っている渡しがある：with_children 真は 409 E-HND-004（detail.名前 佐藤）で何も移さない。with_children を送らなければ親だけ 200 で移る", async () => {
    const w = await kin();
    const t = await tree(w);
    await f.admin.query(
      "insert into ticket_handovers (tenant_id, ticket_id, kind, from_member_id, to_member_id, state, reason) values ($1, $2, 'pass', $3, $4, 'waiting', 'あとを頼む')",
      [w.tenantId, t.grand.id, w.boss.id, w.sato.id],
    );
    const r = await send(w.mover, t.top.id, { scope_id: w.dev, with_children: true });
    expect(r.status).toBe(409);
    const j = (await asJson(r)) as Json & { detail?: Record<string, unknown> };
    expect(j["code"]).toBe("E-HND-004");
    expect(String(j.detail?.["名前"])).toContain("佐藤");
    expect(await scopesOf([t.top.id, t.child1.id, t.child2.id, t.grand.id])).toEqual([
      w.sales,
      w.sales,
      w.sales,
      w.sales,
    ]);
    await sendOk(w.mover, t.top.id, { scope_id: w.dev });
    expect(await scopesOf([t.top.id, t.grand.id])).toEqual([w.dev, w.sales]);
  });

  it("K1499-API-006 消した子は辿らず数えない：消した子 2（総務＝直せない）の下の生きている孫（営業）も移さない・403 にならない・children_moved 2（生きている子 1 とその下の孫だけ）", async () => {
    const w = await kin();
    const t = await tree(w, { child2: w.admin });
    const under = await mk(w, { parent: t.child2.id });
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [t.child2.id]);
    const d = await sendOk(w.mover, t.top.id, { scope_id: w.dev, with_children: true });
    expect(d["children_moved"]).toBe(2);
    expect(await scopesOf([t.child1.id, t.grand.id])).toEqual([w.dev, w.dev]);
    expect(await scopesOf([t.child2.id, under.id])).toEqual([w.admin, w.sales]);
    for (const id of [t.child2.id, under.id]) expect(await changeRows(f, id)).toHaveLength(0);
  });

  it('K1499-API-007 with_children が真偽でない（字 "yes"・数 1・null）：どれも 422 VALIDATION_ERROR・欄 with_children・何も変わらない', async () => {
    const w = await kin();
    const t = await tree(w);
    for (const bad of ["yes", 1, null]) {
      const r = await send(w.mover, t.top.id, { scope_id: w.dev, with_children: bad });
      expect(r.status, JSON.stringify(bad)).toBe(422);
      expect(await r.text(), JSON.stringify(bad)).toContain("with_children");
    }
    expect(await scopesOf([t.top.id, t.child1.id])).toEqual([w.sales, w.sales]);
  });

  it("K1499-API-008 with_children 真だけ（scope_id 無し）・今と同じグループと一緒：どちらも 200・changed false・children_moved 0・子は前のまま・更新の行 0", async () => {
    const w = await kin();
    const t = await tree(w);
    for (const body of [{ with_children: true }, { scope_id: w.sales, with_children: true }]) {
      const d = await sendOk(w.mover, t.top.id, body);
      expect(d["changed"], JSON.stringify(body)).toBe(false);
      expect(d["children_moved"], JSON.stringify(body)).toBe(0);
    }
    expect(await scopesOf([t.top.id, t.child1.id, t.grand.id])).toEqual([w.sales, w.sales, w.sales]);
    for (const id of [t.top.id, t.child1.id]) expect(await changeRows(f, id)).toHaveLength(0);
  });

  it("K1499-API-009 種別とグループと with_children 真を一緒に：親は種別もグループも変わり（更新の行は scope → kind）、子と孫はグループだけ（種別はタスクのまま・行の changes は scope だけ）", async () => {
    const w = await kin();
    const t = await tree(w);
    await sendOk(w.mover, t.top.id, { kind_id: w.issueKind, scope_id: w.dev, with_children: true });
    const top = await row(t.top.id);
    expect([top.kind_id, top.scope_id]).toEqual([w.issueKind, w.dev]);
    expect((await changeRows(f, t.top.id))[0]!.changes.map((c) => c.field)).toEqual(["scope", "kind"]);
    for (const id of [t.child1.id, t.grand.id]) {
      expect((await row(id)).kind_id).toBe(w.kindId);
      const rows = await changeRows(f, id);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.changes.map((c) => c.field)).toEqual(["scope"]);
    }
  });

  it("K1499-API-010 失敗：孫の列を書く所で DB が落ちる：503 E-PAGE-003・親も子も孫も前のまま（取引ごと戻る）・更新の行と証跡 0。戻れば同じ要求が 200", async () => {
    const w = await kin();
    const t = await tree(w);
    const name = `k1499_fail_${Math.random().toString(36).slice(2, 8)}`;
    await f.admin.query(
      `create function public.${name}() returns trigger language plpgsql as $$
       begin if new.id = '${t.grand.id}'::uuid and new.scope_id is distinct from old.scope_id then raise exception 'K-1499 の試験でわざと落とした'; end if; return new; end $$`,
    );
    await f.admin.query(
      `create trigger ${name} before update on tickets for each row execute function public.${name}()`,
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = await send(w.mover, t.top.id, { scope_id: w.dev, with_children: true });
      expect(r.status).toBe(503);
      expect((await asJson(r))["code"]).toBe("E-PAGE-003");
    } finally {
      spy.mockRestore();
      await f.admin.query(`drop trigger if exists ${name} on tickets`);
      await f.admin.query(`drop function if exists public.${name}()`);
    }
    const ids = [t.top.id, t.child1.id, t.child2.id, t.grand.id];
    expect(await scopesOf(ids)).toEqual([w.sales, w.sales, w.sales, w.sales]);
    for (const id of ids) {
      expect(await changeRows(f, id)).toHaveLength(0);
      expect(await ticketAudits(f, id)).toHaveLength(0);
    }
    expect((await sendOk(w.mover, t.top.id, { scope_id: w.dev, with_children: true }))["children_moved"]).toBe(3);
  });

  it("K1499-API-011 DB の 2 層目（関数を直に）：見えない子だけがある → {error: children_forbidden}・with_children が字 → {error: bad_input, field: with_children}。何も変わらない。範囲内なら children_moved が載る", async () => {
    const w = await kin();
    const t = await tree(w, { child2: w.secret });
    expect(await direct(w.mover, t.top.id, { scope_id: w.dev, with_children: true })).toMatchObject({
      error: "children_forbidden",
    });
    expect(await direct(w.mover, t.top.id, { scope_id: w.dev, with_children: "yes" })).toMatchObject({
      error: "bad_input",
      field: "with_children",
    });
    expect(await scopesOf([t.top.id, t.child1.id, t.child2.id, t.grand.id])).toEqual([
      w.sales,
      w.sales,
      w.secret,
      w.sales,
    ]);
    const u = await tree(w);
    expect(await direct(w.mover, u.top.id, { scope_id: w.dev, with_children: true })).toMatchObject({
      changed: true,
      message_id: null,
      children_moved: 3,
    });
  });

  it("K1499-API-012 関数の答えの言葉 → 答え（errors.ts の replyOf）：children_forbidden は 403 E-TKT-005（正本の文・detail・details・field を付けない）・bad_input（field with_children）は 422 欄 with_children", async () => {
    const m = (await import(
      join(HERE, "..", "..", "..", "src", "features", "F4", "ticket-kind-scope", "errors.ts")
    )) as {
      replyOf: (r: Record<string, unknown>, where: string) => { status: number; body: unknown };
    };
    const where = "種別とグループを変える";
    const forbidden = m.replyOf({ error: "children_forbidden" }, where);
    expect(forbidden.status).toBe(403);
    const body = forbidden.body as Json;
    expect(body["code"]).toBe("E-TKT-005");
    for (const k of ["detail", "details", "field"]) expect(Object.keys(body), k).not.toContain(k);
    const bad = m.replyOf({ error: "bad_input", field: "with_children" }, where);
    expect(bad.status).toBe(422);
    expect((bad.body as Json)["code"]).toBe("VALIDATION_ERROR");
    expect(((bad.body as Json)["details"] as { field: string }[]).map((x) => x.field)).toEqual(["with_children"]);
  });

  it("K1499-API-013 契約と正本：schemas.ts の TicketUpdateInput に with_children（z.boolean）・K-387 の断片に 403 E-TKT-005 の行・errors.json の E-TKT-005 の文が「一緒に移す子・孫に、あなたが直せないチケットがあります」で始まる", () => {
    const schemas = readFileSync(join(ROOT, "packages", "contracts", "src", "schemas.ts"), "utf-8");
    const at = schemas.indexOf("export const TicketUpdateInput = ");
    expect(at).toBeGreaterThan(0);
    expect(schemas.slice(at, schemas.indexOf("});", at))).toMatch(/\bwith_children: z\.boolean\(\)/);
    const piece = readFileSync(join(ROOT, "05_flow", "screen_api.d", "K-387.py"), "utf-8");
    expect(piece).toMatch(/"status": 403, "code": "E-TKT-005"/);
    const errors = JSON.parse(readFileSync(join(ROOT, "07_qa", "test-specs", "errors.json"), "utf-8")) as {
      errors: { id: string; message: string }[];
    };
    const e = errors.errors.find((x) => x.id === "E-TKT-005");
    expect(e?.message.startsWith("一緒に移す子・孫に、あなたが直せないチケットがあります")).toBe(true);
  });

  it("K1499-API-014 同時に 2 人（高本は受託開発へ・佐藤は総務へ・どちらも根に書ける）が同じ親を with_children 真で移す：どちらも 200・終わった後は親と子と孫が全部同じグループ（後に通った方）", async () => {
    const w = await kin();
    const t = await tree(w);
    const rs = await Promise.all([
      send(w.boss, t.top.id, { scope_id: w.dev, with_children: true }),
      send(w.sato, t.top.id, { scope_id: w.admin, with_children: true }),
    ]);
    expect(rs.map((r) => r.status)).toEqual([200, 200]);
    const all = await scopesOf([t.top.id, t.child1.id, t.child2.id, t.grand.id]);
    expect(new Set(all).size).toBe(1);
    expect([w.dev, w.admin]).toContain(all[0]);
  });

  it("K1499-API-015 段は見ない：完了した子・実行中の孫も一緒に移る（段はそのまま）", async () => {
    const w = await kin();
    const top = await mk(w);
    const child = await mk(w, { parent: top.id, stage: "done" });
    const grand = await mk(w, { parent: child.id, stage: "running" });
    await sendOk(w.mover, top.id, { scope_id: w.dev, with_children: true });
    expect(await scopesOf([child.id, grand.id])).toEqual([w.dev, w.dev]);
    expect([(await row(child.id)).stage, (await row(grand.id)).stage]).toEqual(["done", "running"]);
  });
});
