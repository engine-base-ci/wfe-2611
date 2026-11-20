// K-560「詳細と一覧の読みの足し」の単体の試験（口・本物の DB）。名前の頭の行 ID（K560-API-…）は 11_tickets/K-560.md の行の表と 1 対 1。
// 足す物は 4 つ（どれも読むだけ・口の数も getTicket の文の数も増やさない）：
//   ① 一覧の口 listTickets の行に scope（チケットを置いたグループ { id, name, code }・code は頭文字＝ticket_prefix か null）
//   ② 詳細の口 getTicket の答えに parent（親の { id, number, title, due_on, stage: { id, key, name }, visible: true }。
//      親が見えない物は { id: null, number, title: null, due_on: null, stage: null, visible: false }・親が無い・消した物は null）
//   ③ getTicket の答えに child_count（直接の子で、消していなくて、呼んだ人に見える物の数）
//   ③' getTicket の答えに test_spec_count（消していないテスト仕様の数・OFF も数える）と link_count（消していないつながり
//      〔関連と派生元の合計・向きは問わない〕の数・相手が見えなくても数える・消した相手のつながりは数えない）。件数だけで中身は返さない
//   ④ getTicket の答えの kind.sections（その種別の区画 [{ key, label, mode, content_type, hint, used_for_acceptance }]・位置順・
//      消した区画を除く・隠れた区画も含む）
// 試験ごとに別の会社を作り、ほかの試験のチケットを混ぜない。チケットは作る口（K-60）で作り、並びの値・親・段・消した印は管理の接続で直す。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@kaname/db/context";
import { ticketHooks } from "../../../src/hooks/tickets.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";

let f: Fixture;

type Row = Record<string, unknown>;
type KindInfo = { id: string; name: string; sections: { key: string; mode: string }[] };
interface World {
  tenantId: string;
  root: string;
  me: Person;
  mate: Person;
  kinds: Record<string, KindInfo>;
}
interface Made {
  id: string;
  number: string;
}

const jst = (days = 0) => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
const asJson = async (r: Response) => (await r.json()) as Row & { data?: unknown };
const keysOf = (o: unknown) => Object.keys(o as object).sort();
const ids = (rows: Row[]) => rows.map((x) => String(x["id"]));

async function world(prefix = "EG"): Promise<World> {
  const c = await f.company(`K560 の会社 ${Math.random().toString(36).slice(2, 7)}`, prefix);
  const me = await f.person(c.tenantId, c.rootScope, { name: "高本", ticketAbility: "edit" });
  const mate = await f.person(c.tenantId, c.rootScope, { name: "山田", ticketAbility: "edit" });
  const list = (await asJson(await f.req("GET", "/ticket_kinds", { headers: me.auth }))).data as KindInfo[];
  return { tenantId: c.tenantId, root: c.rootScope, me, mate, kinds: Object.fromEntries(list.map((k) => [k.name, k])) };
}

/** 根の下に見えるグループを足す（名前・頭文字つき。頭文字は null も空も作れる）。高本と山田に書く権限を付ける */
async function group(w: World, name: string, prefix: string | null): Promise<string> {
  const id = (
    await f.admin.query<{ id: string }>(
      "insert into scopes (tenant_id, parent_id, name, ticket_prefix) values ($1, $2, $3, $4) returning id",
      [w.tenantId, w.root, name, prefix],
    )
  ).rows[0]!.id;
  for (const p of [w.me, w.mate])
    await f.admin.query(
      "insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id) values ($1, $2, 'tickets', $3, 'edit')",
      [w.tenantId, p.id, id],
    );
  return id;
}
/** 根の下に置かないグループ（根の権限で見えない・K-92 と同じ作り方）。住人を 1 人つける */
async function hiddenGroup(w: World, name: string, prefix: string): Promise<{ id: string; member: Person }> {
  const id = (
    await f.admin.query<{ id: string }>(
      "insert into scopes (tenant_id, name, ticket_prefix) values ($1, $2, $3) returning id",
      [w.tenantId, name, prefix],
    )
  ).rows[0]!.id;
  return { id, member: await f.person(w.tenantId, id, { name: "経理の人", ticketAbility: "edit" }) };
}

/** 作る口でチケットを 1 件作る。種別は名前で選ぶ（必須の区画は全部「書いた」で埋める） */
async function make(
  w: World,
  o: { title?: string; kind?: string; by?: Person; assignee?: Person; scope?: string; parent?: string } = {},
): Promise<Made> {
  const kind = w.kinds[o.kind ?? "タスク"]!;
  const sections = Object.fromEntries(kind.sections.filter((s) => s.mode === "required").map((s) => [s.key, "書いた"]));
  const r = await f.req("POST", "/tickets", {
    body: {
      scope_id: o.scope ?? w.root,
      kind_id: kind.id,
      title: o.title ?? "請求書を送る",
      assignee_member_id: (o.assignee ?? w.me).id,
      due_on: jst(3),
      sections,
      ...(o.parent ? { parent_ticket_id: o.parent } : {}),
    },
    headers: (o.by ?? w.me).auth,
  });
  expect(r.status, await r.clone().text()).toBe(201);
  const d = (await asJson(r)).data as Made;
  return { id: d.id, number: d.number };
}

/** 管理の接続でチケットの列を直す（引き金を止めた 1 つのトランザクション・K-92 と同じ） */
async function setCols(id: string, cols: Record<string, unknown>) {
  const keys = Object.keys(cols);
  const c = await f.admin.connect();
  try {
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query(`update tickets set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} where id = $1`, [
      id,
      ...keys.map((k) => cols[k]),
    ]);
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
async function setStage(id: string, key: string) {
  await f.admin.query(
    "update tickets t set stage_id = s.id from ticket_stages s where t.id = $1 and s.tenant_id = t.tenant_id and s.key = $2",
    [id, key],
  );
}
async function setKindSection(kindId: string, key: string, cols: Record<string, unknown>) {
  const keys = Object.keys(cols);
  await f.admin.query(
    `update kind_sections set ${keys.map((k, i) => `${k} = $${i + 3}`).join(", ")} where kind_id = $1 and section_key = $2`,
    [kindId, key, ...keys.map((k) => cols[k])],
  );
}

const list = (who: Person, q = "") => f.req("GET", `/tickets${q ? `?${q}` : ""}`, { headers: who.auth });
type Page = { data: Row[]; meta: { next_cursor: string | null } };
async function listOk(who: Person, q = ""): Promise<Page> {
  const r = await list(who, q);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await r.json()) as Page;
}
const detail = (who: Person, id: string) => f.req("GET", `/tickets/${id}`, { headers: who.auth });
async function detailOk(who: Person, id: string): Promise<Row> {
  const r = await detail(who, id);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await asJson(r)).data as Row;
}
type Sec = {
  key: string;
  label: string;
  mode: string;
  content_type: string;
  hint: string | null;
  used_for_acceptance: boolean;
};
const secsOf = (d: Row) => (d["kind"] as Row)["sections"] as Sec[];
/** DB の関数を口を通さずに、その人の文脈で呼ぶ（2 層目） */
const familyOf = (tenantId: string, who: Person, id: string) =>
  withTenant(
    f.pool,
    { tenantId, userId: who.id, role: "member" as const, stepUpAt: null },
    async (c) => (await c.query<{ v: Row | null }>("select app.ticket_read_adds($1) as v", [id])).rows[0]!.v,
  );

beforeAll(async () => {
  f = await makeFixture([ticketHooks]);
  f.limits["createTicket"] = 10_000;
  f.limits["listTickets"] = 10_000;
  f.limits["getTicket"] = 10_000;
}, 60_000);
afterAll(async () => {
  await f?.close();
});

describe("K-560 一覧の行の scope（チケットを置いたグループ）", () => {
  it("K560-API-001 グループ「営業」（頭文字 EM）に置いたチケットの行に scope が付く：{ id, name, code } の 3 つだけ", async () => {
    const w = await world();
    const g = await group(w, "営業", "EM");
    const t = await make(w, { scope: g });
    const row = (await listOk(w.me, "view=all")).data.find((x) => x["id"] === t.id)!;
    expect(row["scope"]).toEqual({ id: g, name: "営業", code: "EM" });
    expect(keysOf(row["scope"])).toEqual(["code", "id", "name"]);
  });

  it("K560-API-002 頭文字が無い（null）・空文字のグループは code が null（name と id は出る）", async () => {
    const w = await world();
    const gNull = await group(w, "総務", null);
    const gEmpty = await group(w, "法務", "");
    const a = await make(w, { scope: gNull });
    const b = await make(w, { scope: gEmpty });
    const rows = (await listOk(w.me, "view=all")).data;
    expect(rows.find((x) => x["id"] === a.id)!["scope"]).toEqual({ id: gNull, name: "総務", code: null });
    expect(rows.find((x) => x["id"] === b.id)!["scope"]).toEqual({ id: gEmpty, name: "法務", code: null });
  });

  it("K560-API-003 mine にも all にも出る・親（根）と子（営業）は行ごとに自分のグループを返す（親のグループを子に写さない）", async () => {
    const w = await world();
    const g = await group(w, "営業", "EM");
    const parent = await make(w, { title: "親の仕事" });
    const child = await make(w, { title: "子の仕事", scope: g, parent: parent.id });
    const rootName = (await f.admin.query<{ name: string }>("select name from scopes where id = $1", [w.root])).rows[0]!
      .name;
    for (const view of ["view=mine", "view=all"]) {
      const rows = (await listOk(w.me, view)).data;
      expect(rows.find((x) => x["id"] === parent.id)!["scope"], view).toEqual({
        id: w.root,
        name: rootName,
        code: "EG",
      });
      expect(rows.find((x) => x["id"] === child.id)!["scope"], view).toEqual({ id: g, name: "営業", code: "EM" });
    }
  });

  it("K560-API-004 行の鍵はちょうど 13（前の 12 ＋ scope）・meta は next_cursor だけ", async () => {
    const w = await world();
    await make(w);
    const p = await listOk(w.me, "view=all");
    expect(p.data.length).toBe(1);
    expect(keysOf(p.data[0])).toEqual(
      [
        "assignee",
        "delegated_to_clone",
        "depth",
        "due_on",
        "id",
        "kind",
        "number",
        "overdue",
        "parent_ticket_id",
        "scope",
        "stage",
        "title",
        "updated_at",
      ].sort(),
    );
    expect(Object.keys(p.meta)).toEqual(["next_cursor"]);
  });

  it("K560-API-005 次の分（2 ページ目）の行にも scope が付く（3 件を 2 件ずつ）", async () => {
    const w = await world();
    const g = await group(w, "営業", "EM");
    for (let i = 0; i < 3; i += 1) await make(w, { scope: g, title: `営業の仕事 ${i}` });
    const p1 = await listOk(w.me, "view=all&limit=2");
    expect(p1.data.length).toBe(2);
    expect(p1.meta.next_cursor).not.toBeNull();
    const p2 = await listOk(w.me, `view=all&limit=2&cursor=${encodeURIComponent(p1.meta.next_cursor!)}`);
    expect(p2.data.length).toBe(1);
    for (const x of [...p1.data, ...p2.data]) expect(x["scope"]).toEqual({ id: g, name: "営業", code: "EM" });
  });

  it("K560-API-006 見えないグループのチケットは行ごと出ず、そのグループの名前も頭文字も答えのどこにも出ない", async () => {
    const w = await world();
    const hid = await hiddenGroup(w, "極秘の経理室", "KRX");
    await make({ ...w, me: hid.member }, { scope: hid.id, assignee: hid.member });
    const open = await make(w);
    const outsider = await f.person(w.tenantId, w.root, { name: "外の人", ticketAbility: "view" });
    const p = await listOk(outsider, "view=all");
    expect(ids(p.data)).toEqual([open.id]);
    const text = JSON.stringify(p);
    expect(text).not.toContain("極秘の経理室");
    expect(text).not.toContain("KRX");
  });

  it("K560-API-007 グループの名前を直した直後に読むと、新しい名前が出る（写しを持たない）", async () => {
    const w = await world();
    const g = await group(w, "営業", "EM");
    const t = await make(w, { scope: g });
    const before = (await listOk(w.me, "view=all")).data.find((x) => x["id"] === t.id)!;
    expect((before["scope"] as Row)["name"]).toBe("営業");
    await f.admin.query("update scopes set name = '営業企画' where id = $1", [g]);
    const after = (await listOk(w.me, "view=all")).data.find((x) => x["id"] === t.id)!;
    expect(after["scope"]).toEqual({ id: g, name: "営業企画", code: "EM" });
  });

  it("K560-API-008 グループを消した後も、担当者本人の一覧の行には scope が名前つきで出る（チケットは消えていない）", async () => {
    const w = await world();
    const g = await group(w, "旧営業", "OS");
    const t = await make(w, { scope: g });
    await f.admin.query("update scopes set deleted_at = now() where id = $1", [g]);
    const row = (await listOk(w.me, "view=all")).data.find((x) => x["id"] === t.id)!;
    expect(row["scope"]).toEqual({ id: g, name: "旧営業", code: "OS" });
  });

  it("K560-API-009 題名で絞る・グループで絞る・番号で絞る、どの絞り込みの行にも scope が付く", async () => {
    const w = await world();
    const g = await group(w, "営業", "EM");
    const t = await make(w, { scope: g, title: "見積の送付" });
    await make(w, { title: "別件" });
    for (const q of [
      `view=all&scope_id=${g}`,
      `view=all&q=${encodeURIComponent("見積")}`,
      `view=all&q=${encodeURIComponent(t.number)}`,
    ]) {
      const p = await listOk(w.me, q);
      expect(ids(p.data), q).toEqual([t.id]);
      expect(p.data[0]!["scope"], q).toEqual({ id: g, name: "営業", code: "EM" });
    }
  });
});

describe("K-560 詳細の答えの parent と child_count", () => {
  it("K560-API-010 親も子も無いチケット：parent は null・child_count は 0（鍵はどちらも在る）", async () => {
    const w = await world();
    const t = await make(w);
    const d = await detailOk(w.me, t.id);
    expect(Object.keys(d)).toContain("parent");
    expect(Object.keys(d)).toContain("child_count");
    expect(d["parent"]).toBeNull();
    expect(d["child_count"]).toBe(0);
    expect(d["test_spec_count"]).toBe(0);
    expect(d["link_count"]).toBe(0);
  });

  it("K560-API-011 見える親がある：parent は { id, number, title, due_on, stage: { id, key, name }, visible: true }（鍵ちょうど 6・stage は 3）", async () => {
    const w = await world();
    const g = await group(w, "営業", "EM");
    const parent = await make(w, { title: "親の仕事" });
    const child = await make(w, { title: "子の仕事", scope: g, parent: parent.id });
    const parentStage = (await detailOk(w.me, parent.id))["stage"] as Row;
    const p = (await detailOk(w.me, child.id))["parent"] as Row;
    expect(keysOf(p)).toEqual(["due_on", "id", "number", "stage", "title", "visible"]);
    expect(p).toMatchObject({ id: parent.id, number: parent.number, title: "親の仕事", due_on: jst(3), visible: true });
    expect(keysOf(p["stage"])).toEqual(["id", "key", "name"]);
    expect(p["stage"]).toEqual({ id: parentStage["id"], key: parentStage["key"], name: parentStage["name"] });
  });

  it("K560-API-012 3 段（祖父母・親・子）：parent は直接の親だけ（祖父母は入れ子にしない）・child_count は直接の子だけ", async () => {
    const w = await world();
    const gp = await make(w, { title: "祖父母" });
    const p = await make(w, { title: "親", parent: gp.id });
    const c = await make(w, { title: "子", parent: p.id });
    const dc = await detailOk(w.me, c.id);
    expect((dc["parent"] as Row)["id"]).toBe(p.id);
    expect(keysOf(dc["parent"])).toEqual(["due_on", "id", "number", "stage", "title", "visible"]);
    expect(dc["child_count"]).toBe(0);
    const dp = await detailOk(w.me, p.id);
    expect((dp["parent"] as Row)["id"]).toBe(gp.id);
    expect(dp["child_count"]).toBe(1);
    const dg = await detailOk(w.me, gp.id);
    expect(dg["parent"]).toBeNull();
    expect(dg["child_count"]).toBe(1);
  });

  it("K560-API-013 child_count は直接の子で消していない物だけ（消した子・孫は数えない）", async () => {
    const w = await world();
    const parent = await make(w, { title: "親" });
    const live1 = await make(w, { title: "子 1", parent: parent.id });
    await make(w, { title: "子 2", parent: parent.id });
    const gone = await make(w, { title: "消した子", parent: parent.id });
    await make(w, { title: "孫", parent: live1.id });
    await setCols(gone.id, { deleted_at: new Date().toISOString() });
    expect((await detailOk(w.me, parent.id))["child_count"]).toBe(2);
  });

  it("K560-API-014 見えない子（別グループで、見る権限も担当でもない）は child_count に数えない（見えない物の数を推し量らせない）", async () => {
    const w = await world();
    const hid = await hiddenGroup(w, "経理室", "KR");
    const parent = await make(w, { title: "親" });
    await make(w, { title: "見える子", parent: parent.id });
    const secret = await make(w, { title: "見えなくなる子", parent: parent.id });
    await setCols(secret.id, { scope_id: hid.id, assignee_member_id: hid.member.id });
    expect((await detailOk(w.me, parent.id))["child_count"]).toBe(1);
    expect((await detailOk(w.mate, parent.id))["child_count"]).toBe(1);
  });

  it("K560-API-015 親が見えない（別グループ）：parent は番号だけ { id: null, number, title: null, due_on: null, stage: null, visible: false }。題名・期限・段・グループ名は答えのどこにも出ない", async () => {
    const w = await world();
    const hid = await hiddenGroup(w, "極秘の経理室", "KRX");
    const parent = await make(w, { title: "秘密の親の題名" });
    const child = await make(w, { title: "見える子", parent: parent.id });
    await setCols(parent.id, { scope_id: hid.id, assignee_member_id: hid.member.id, due_on: jst(8) });
    const r = await detail(w.me, child.id);
    expect(r.status).toBe(200);
    const body = await r.clone().text();
    const d = (await asJson(r)).data as Row;
    expect(d["parent"]).toEqual({
      id: null,
      number: parent.number,
      title: null,
      due_on: null,
      stage: null,
      visible: false,
    });
    expect(body).not.toContain("秘密の親の題名");
    expect(body).not.toContain("極秘の経理室");
    expect(body).not.toContain(jst(8));
  });

  it("K560-API-016 親を消した後は parent が null（消した物は選べない・出さない）", async () => {
    const w = await world();
    const parent = await make(w, { title: "親" });
    const child = await make(w, { title: "子", parent: parent.id });
    expect(((await detailOk(w.me, child.id))["parent"] as Row)["id"]).toBe(parent.id);
    await setCols(parent.id, { deleted_at: new Date().toISOString() });
    expect((await detailOk(w.me, child.id))["parent"]).toBeNull();
  });

  it("K560-API-017 親の題名・期限・段を直した直後に子の詳細を読むと、新しい値が出る（写しを持たない）", async () => {
    const w = await world();
    const parent = await make(w, { title: "親の仕事" });
    const child = await make(w, { title: "子", parent: parent.id });
    expect(((await detailOk(w.me, child.id))["parent"] as Row)["title"]).toBe("親の仕事");
    await setCols(parent.id, { title: "親の仕事（直した）", due_on: jst(9) });
    await setStage(parent.id, "doing");
    const p = (await detailOk(w.me, child.id))["parent"] as Row;
    expect(p["title"]).toBe("親の仕事（直した）");
    expect(p["due_on"]).toBe(jst(9));
    expect((p["stage"] as Row)["key"]).toBe("doing");
  });

  it("K560-API-018 DB の関数 app.ticket_read_adds を口を通さずに呼ぶ（2 層目）：見える人は { parent, child_count }・別の会社の人と見えない人は null・読んでも行は変わらない", async () => {
    const w = await world();
    const other = await world("OT");
    const hid = await hiddenGroup(w, "経理室", "KR");
    const parent = await make(w, { title: "親" });
    const child = await make(w, { title: "子", parent: parent.id });
    const secret = await make({ ...w, me: hid.member }, { scope: hid.id, assignee: hid.member });
    const outsider = await f.person(w.tenantId, w.root, { name: "外の人", ticketAbility: "view" });
    const before = (await f.admin.query<{ u: Date }>("select updated_at as u from tickets where id = $1", [child.id]))
      .rows[0]!.u;
    const mine = await familyOf(w.tenantId, w.me, child.id);
    expect(keysOf(mine)).toEqual(["child_count", "link_count", "parent", "test_spec_count"]);
    expect((mine!["parent"] as Row)["id"]).toBe(parent.id);
    expect(mine!["child_count"]).toBe(0);
    expect(await familyOf(other.tenantId, other.me, child.id)).toBeNull();
    expect(await familyOf(w.tenantId, outsider, secret.id)).toBeNull();
    const after = (await f.admin.query<{ u: Date }>("select updated_at as u from tickets where id = $1", [child.id]))
      .rows[0]!.u;
    expect(after.toISOString()).toBe(before.toISOString());
  });

  it("K560-API-019 前からの鍵はそのまま（ticket・sections・kind・stage・assignee・can・approval・completed）に parent と child_count が足される", async () => {
    const w = await world();
    const t = await make(w);
    const d = await detailOk(w.me, t.id);
    for (const k of [
      "ticket",
      "sections",
      "kind",
      "stage",
      "assignee",
      "can",
      "approval",
      "completed",
      "parent",
      "child_count",
      "test_spec_count",
      "link_count",
    ])
      expect(Object.keys(d), k).toContain(k);
    expect(d["ticket"]).toMatchObject({ id: t.id, number: t.number });
  });

  it("K560-API-020 別の会社の人は 404（parent・child_count・区画の形を返さない）・ログインなしは 401", async () => {
    const w = await world();
    const other = await world("OT");
    const parent = await make(w, { title: "親" });
    const child = await make(w, { title: "子", parent: parent.id });
    const r = await detail(other.me, child.id);
    expect(r.status).toBe(404);
    const body = await r.clone().text();
    expect(body).not.toContain("child_count");
    expect(body).not.toContain("sections");
    expect((await f.req("GET", `/tickets/${child.id}`)).status).toBe(401);
  });

  it("K560-API-029 test_spec_count は消していないテスト仕様の数（OFF も数える・消した物と別のチケットの物は数えない・チケットが完了していても同じ）。件数だけで中身を返さない", async () => {
    const w = await world();
    const t = await make(w, { title: "仕様を持つ" });
    const other = await make(w, { title: "別のチケット" });
    const spec = (ticket: string, kind: string, title: string, o: { off?: string; gone?: boolean } = {}) =>
      f.admin.query(
        "insert into test_specs (tenant_id, ticket_id, check_kind, title, off_reason, deleted_at) values ($1, $2, $3, $4, $5, $6)",
        [w.tenantId, ticket, kind, title, o.off ?? null, o.gone ? new Date().toISOString() : null],
      );
    await spec(t.id, "machine", "金額が一致する");
    await spec(t.id, "ai", "宛名が正しい");
    await spec(t.id, "human", "送付先を確かめる", { off: "今回は確かめない" });
    await spec(t.id, "machine", "消した仕様", { gone: true });
    await spec(other.id, "machine", "別のチケットの仕様");
    const r = await detail(w.me, t.id);
    const text = await r.clone().text();
    expect(((await asJson(r)).data as Row)["test_spec_count"]).toBe(3);
    expect(text).not.toContain("金額が一致する");
    await setStage(t.id, "done");
    expect((await detailOk(w.me, t.id))["test_spec_count"]).toBe(3);
    expect((await detailOk(w.me, other.id))["test_spec_count"]).toBe(1);
  });

  it("K560-API-030 link_count は消していないつながり（関連・派生元の合計・向きは問わない・見えない相手も数える）。外したつながりと消した相手のつながりは数えない・相手の番号や題名は返さない", async () => {
    const w = await world();
    const hid = await hiddenGroup(w, "極秘の経理室", "KRX");
    const a = await make(w, { title: "つながりを持つ" });
    const b = await make(w, { title: "関連の相手" });
    const c = await make(w, { title: "派生元を持つ側" });
    const gone = await make(w, { title: "消した相手" });
    const removed = await make(w, { title: "外した相手" });
    const hidden = await make({ ...w, me: hid.member }, { title: "見えない相手", scope: hid.id, assignee: hid.member });
    const link = (from: string, to: string, kind: string, deletedAt: string | null = null) =>
      f.admin.query(
        "insert into ticket_links (tenant_id, from_ticket_id, to_ticket_id, kind, deleted_at) values ($1, $2, $3, $4, $5)",
        [w.tenantId, from, to, kind, deletedAt],
      );
    await link(a.id, b.id, "related");
    await link(c.id, a.id, "derived_from");
    await link(a.id, gone.id, "related");
    await link(a.id, removed.id, "related", new Date().toISOString());
    await link(a.id, hidden.id, "related");
    await setCols(gone.id, { deleted_at: new Date().toISOString() });
    const r = await detail(w.me, a.id);
    const text = await r.clone().text();
    expect(((await asJson(r)).data as Row)["link_count"]).toBe(3);
    expect(text).not.toContain(hidden.number);
    expect(text).not.toContain("見えない相手");
    expect((await detailOk(w.me, b.id))["link_count"]).toBe(1);
    expect((await detailOk(w.me, c.id))["link_count"]).toBe(1);
  });
});

describe("K-560 詳細の答えの kind.sections（その種別の区画の形）", () => {
  it("K560-API-021 種別タスク：区画 10 件・位置順・鍵ちょうど 6（key・label・mode・content_type・hint・used_for_acceptance）・隠れた自由欄も含む", async () => {
    const w = await world();
    const t = await make(w);
    const secs = secsOf(await detailOk(w.me, t.id));
    expect(secs.map((s) => s.key)).toEqual([
      "purpose",
      "done",
      "constraints",
      "counterpart",
      "todo",
      "tests",
      "artifacts",
      "decisions",
      "risks",
      "free",
    ]);
    for (const s of secs)
      expect(keysOf(s)).toEqual(["content_type", "hint", "key", "label", "mode", "used_for_acceptance"]);
    const by = Object.fromEntries(secs.map((s) => [s.key, s]));
    expect(by["purpose"]).toMatchObject({
      label: "目的",
      mode: "required",
      content_type: "text",
      used_for_acceptance: false,
    });
    expect(by["done"]).toMatchObject({
      label: "完了の条件",
      mode: "required",
      content_type: "checklist",
      used_for_acceptance: true,
    });
    expect(typeof by["done"]!.hint).toBe("string");
    expect(by["free"]).toMatchObject({ label: "自由欄", mode: "hidden", hint: null, used_for_acceptance: false });
    expect(secs.filter((s) => s.used_for_acceptance).map((s) => s.key)).toEqual(["done"]);
  });

  it("K560-API-022 消した区画（種別の区画に deleted_at）は出ない", async () => {
    const w = await world();
    const t = await make(w);
    await setKindSection(w.kinds["タスク"]!.id, "risks", { deleted_at: new Date().toISOString() });
    const keys = secsOf(await detailOk(w.me, t.id)).map((s) => s.key);
    expect(keys).not.toContain("risks");
    expect(keys.length).toBe(9);
  });

  it("K560-API-023 区画の位置を直すと並びが変わる（位置の小さい順）", async () => {
    const w = await world();
    const t = await make(w);
    await setKindSection(w.kinds["タスク"]!.id, "purpose", { position: 95 });
    const keys = secsOf(await detailOk(w.me, t.id)).map((s) => s.key);
    const expected = (
      await f.admin.query<{ k: string }>(
        "select section_key as k from kind_sections where kind_id = $1 and deleted_at is null order by position",
        [w.kinds["タスク"]!.id],
      )
    ).rows.map((r) => r.k);
    expect(keys).toEqual(expected);
    expect(keys[0]).toBe("done");
    expect(keys.indexOf("purpose")).toBeGreaterThan(keys.indexOf("risks"));
  });

  it("K560-API-024 種別が違うチケット（課題）：その種別の区画だけ（タスクの区画は混じらない）", async () => {
    const w = await world();
    const t = await make(w, { kind: "課題" });
    const secs = secsOf(await detailOk(w.me, t.id));
    expect(secs.map((s) => s.key)).toEqual([
      "happening",
      "impact",
      "done",
      "cause",
      "fix_plan",
      "todo",
      "tests",
      "decisions",
      "handoff",
    ]);
    expect(secs.find((s) => s.key === "done")).toMatchObject({ mode: "required", used_for_acceptance: true });
  });

  it("K560-API-025 区画の見出し・必須・確認に使う印を直した直後に読むと、新しい値が出る（本文の区画 sections の label も同じ）", async () => {
    const w = await world();
    const t = await make(w);
    await setKindSection(w.kinds["タスク"]!.id, "done", {
      label: "完了のめやす",
      mode: "show",
      used_for_acceptance: false,
    });
    const d = await detailOk(w.me, t.id);
    expect(secsOf(d).find((s) => s.key === "done")).toMatchObject({
      label: "完了のめやす",
      mode: "show",
      used_for_acceptance: false,
    });
    expect((d["sections"] as Row[]).find((s) => s["key"] === "done")!["label"]).toBe("完了のめやす");
  });

  it("K560-API-026 kind の鍵はちょうど { id, name, color, sections }（区画の形は kind の中に入る・答えの上の階層に足さない）", async () => {
    const w = await world();
    const t = await make(w);
    const d = await detailOk(w.me, t.id);
    expect(keysOf(d["kind"])).toEqual(["color", "id", "name", "sections"]);
    expect(d["kind"]).toMatchObject({ id: w.kinds["タスク"]!.id, name: "タスク" });
    expect(Object.keys(d)).not.toContain("kind_sections");
  });

  it("K560-API-027 別の会社の種別の区画は混じらない（相手の会社で見出しを変えても、こちらは前のまま）", async () => {
    const w = await world();
    const other = await world("OT");
    const t = await make(w);
    await setKindSection(other.kinds["タスク"]!.id, "purpose", { label: "相手だけの見出し" });
    const secs = secsOf(await detailOk(w.me, t.id));
    expect(secs.find((s) => s.key === "purpose")!.label).toBe("目的");
    expect(JSON.stringify(secs)).not.toContain("相手だけの見出し");
  });
});

describe("K-560 読むだけ", () => {
  it("K560-API-028 詳細と一覧を読んでも、チケットの更新時刻・区画の行の数は変わらない（読む口の中で書かない）", async () => {
    const w = await world();
    const parent = await make(w, { title: "親" });
    const child = await make(w, { title: "子", parent: parent.id });
    const snap = async () => ({
      tickets: (
        await f.admin.query<{ id: string; u: string }>(
          "select id, updated_at::text as u from tickets where tenant_id = $1 order by id",
          [w.tenantId],
        )
      ).rows,
      sections: (
        await f.admin.query<{ n: string }>("select count(*) as n from ticket_sections where tenant_id = $1", [
          w.tenantId,
        ])
      ).rows[0]!.n,
    });
    const before = await snap();
    await detailOk(w.me, child.id);
    await detailOk(w.me, parent.id);
    await listOk(w.me, "view=all");
    expect(await snap()).toEqual(before);
  });
});
