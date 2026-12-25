// K-1621「口の答えの、状態・種別・グループ・マイルストーン・追加項目の選択肢を指す所に color_key を足す」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1621-API-…）は 11_tickets/K-1621.md の表の行に 1 対 1 で結ぶ。
//
// 決めること（色の鍵は K-1620 の 16 の 1 つ。画面は名前から色を決めず、この鍵だけを読む＝K-1622 の colorOf）:
//   一覧      GET /tickets                 data[].kind { id, name, color_key }・stage { id, name, key, color_key }・scope { id, name, code, color_key（無ければ null）}
//   詳細      GET /tickets/:id             kind { id, name, color, color_key }・stage { id, key, name, color_key }・milestone { id, name, due_on, color_key }・parent.stage { …, color_key }
//   進める・やり直す PATCH /tickets/:id      答えの stage に color_key（前からの試験 progress.test.ts・progress-reopen.test.ts が見る）
//   参照の形は契約に 1 つ（TicketKindRef・TicketStageRef・ScopeRef・MilestoneRef・TicketPriorityRef）。答えの中の参照は全部その鍵を持つ（K1621-API-011）
//   概要      GET /scopes/:id/overview     by_stage[].stage { id, key, name, color_key }・milestones[].milestone { id, name, due_on, color_key }
//   つながり  GET /tickets/:id/links       data[].other.stage・other.scope と meta.children[].stage・scope に color_key
//   探す      GET /search                  チケットの当たりの color_key（段の色）・ほかの種類は null
//   マスタ    GET /ticket_milestones       color_key（既定 indigo）／GET /ticket-fields の options[].color_key（行に無ければ gray）
//   設定で色を変えると、次に読んだ答えの色も変わる（名前から決めていない）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLOR_KEYS } from "@kaname/contracts";
import { SCHEMAS } from "@kaname/contracts/schemas";
import { startSettings, type Json, type Settings, type World } from "../F9/settings.harness.js";

let s: Settings;
beforeAll(async () => {
  s = await startSettings([
    "ticket-stages-write",
    "ticket-milestones",
    "scope-overview",
    "ticket-links",
    "search",
    "ticket-fields-read",
    "ticket-fields-write",
    "ticket-priorities",
  ]);
});
afterAll(async () => {
  await s.close();
});
const fresh = (): Promise<World> => s.world("色の参照 一時");
type Row = Record<string, unknown>;
const dataOf = async (r: Response): Promise<unknown> => {
  expect(r.status).toBe(200);
  return (await s.json(r)).data;
};
const setColor = (table: string, id: string, color: string | null, col = "color_key"): Promise<unknown> =>
  s.f.admin.query(`update ${table} set ${col} = $2 where id = $1`, [id, color]);
const sorted = (o: unknown): string[] => Object.keys(o as object).sort();
const isKey = (v: unknown): boolean => typeof v === "string" && (COLOR_KEYS as readonly string[]).includes(v);
/** 参照が契約の形（必須の鍵が全部在る・color_key は 16 の鍵。nullable は ScopeRef だけ）を満たすか。場所ごとに足された鍵（code・color）は見ない */
const REF_KEYS: Record<string, readonly string[]> = {
  TicketKindRef: ["id", "name", "color_key"],
  TicketStageRef: ["id", "key", "name", "color_key"],
  TicketPriorityRef: ["key", "name", "color_key"],
  ScopeRef: ["id", "name", "color_key"],
  MilestoneRef: ["id", "name", "due_on", "color_key"],
};
const expectRef = (ref: keyof typeof REF_KEYS, v: unknown, where: string): void => {
  expect(v, where).toBeTypeOf("object");
  expect(v, where).not.toBeNull();
  const o = v as Row;
  for (const k of REF_KEYS[ref]!) expect(Object.keys(o), `${where} の ${k}`).toContain(k);
  const picked = Object.fromEntries(REF_KEYS[ref]!.map((k) => [k, o[k]]));
  expect(SCHEMAS[ref]!.safeParse(picked).success, `${where} が契約の ${ref} に合う`).toBe(true);
  if (ref === "ScopeRef" && o["color_key"] === null) return;
  expect(isKey(o["color_key"]), `${where} の color_key（${String(o["color_key"])}）は 16 の鍵`).toBe(true);
};

/** 状態 doing・種別 課題 のチケット 1 枚と、その 2 つの id */
async function seed(w: World): Promise<{ ticket: string; stage: string; kind: string }> {
  const stage = await s.stageId(w, "doing");
  const kind = await s.kindId(w, "課題");
  const ticket = await s.ticket(w, { stageId: stage, kindId: kind });
  return { ticket, stage, kind };
}
const listRow = async (w: World, id: string): Promise<Row> => {
  const rows = (await dataOf(await s.call(w.member, "GET", "/tickets?view=all&limit=100"))) as Row[];
  const row = rows.find((x) => x["id"] === id);
  expect(row, "一覧に出る").toBeDefined();
  return row!;
};

describe("K-1621 一覧・詳細", () => {
  it("K1621-API-001 一覧：kind・stage・scope に color_key（鍵は kind 3・stage 4・scope 4）。値は設定の色と同じ・グループの色が無ければ null", async () => {
    const w = await fresh();
    const t = await seed(w);
    await setColor("ticket_stages", t.stage, "pink");
    await setColor("ticket_kinds", t.kind, "brown");
    const row = await listRow(w, t.ticket);
    expect(sorted(row["kind"])).toEqual(["color_key", "id", "name"]);
    expect(sorted(row["stage"])).toEqual(["color_key", "id", "key", "name"]);
    expect(sorted(row["scope"])).toEqual(["code", "color_key", "id", "name"]);
    expect(row["kind"]).toMatchObject({ id: t.kind, name: "課題", color_key: "brown" });
    expect(row["stage"]).toMatchObject({ id: t.stage, key: "doing", color_key: "pink" });
    expect((row["scope"] as Row)["color_key"]).toBeNull();
  });

  it("K1621-API-002 一覧：設定で色を変えると次に読んだ答えの色が変わる（名前は同じまま）・グループの色も出る", async () => {
    const w = await fresh();
    const t = await seed(w);
    const before = await listRow(w, t.ticket);
    expect(isKey((before["stage"] as Row)["color_key"])).toBe(true);
    const r = await s.call(w.admin, "PATCH", `/ticket_stages/${t.stage}`, { color_key: "green" });
    expect(r.status).toBe(200);
    await setColor("scopes", w.rootScope, "teal", "color");
    const after = await listRow(w, t.ticket);
    expect((after["stage"] as Row)["color_key"]).toBe("green");
    expect((after["stage"] as Row)["name"]).toBe((before["stage"] as Row)["name"]);
    expect((after["scope"] as Row)["color_key"]).toBe("teal");
  });

  it("K1621-API-003 一覧：16 の鍵のどれを入れても、そのまま答えに出る（種別と状態）", async () => {
    const w = await fresh();
    const t = await seed(w);
    for (const k of COLOR_KEYS) {
      await setColor("ticket_stages", t.stage, k);
      await setColor("ticket_kinds", t.kind, k);
      const row = await listRow(w, t.ticket);
      expect((row["stage"] as Row)["color_key"], k).toBe(k);
      expect((row["kind"] as Row)["color_key"], k).toBe(k);
    }
  });

  it("K1621-API-004 詳細：kind { id, name, color, color_key }・stage { id, key, name, color_key }。color（16 進）は前のまま残る", async () => {
    const w = await fresh();
    const t = await seed(w);
    await setColor("ticket_stages", t.stage, "orange");
    await setColor("ticket_kinds", t.kind, "violet");
    const d = (await dataOf(await s.call(w.member, "GET", `/tickets/${t.ticket}`))) as Row;
    expect(sorted(d["kind"])).toEqual(["color", "color_key", "id", "name"]);
    expect(sorted(d["stage"])).toEqual(["color_key", "id", "key", "name"]);
    expect(d["kind"]).toMatchObject({ id: t.kind, color_key: "violet" });
    expect((d["kind"] as Row)["color"]).toMatch(/^#[0-9A-F]{6}$/);
    expect(d["stage"]).toMatchObject({ id: t.stage, key: "doing", color_key: "orange" });
  });
});

describe("K-1621 概要・つながり・探す", () => {
  it("K1621-API-005 概要：by_stage の stage は全部 color_key を持つ（鍵 4）・値は状態のマスタと同じ", async () => {
    const w = await fresh();
    const t = await seed(w);
    await setColor("ticket_stages", t.stage, "blue");
    const d = (await dataOf(await s.call(w.member, "GET", `/scopes/${w.rootScope}/overview`))) as {
      by_stage: { stage: Row; count: number }[];
    };
    expect(d.by_stage.length).toBeGreaterThan(0);
    const master = new Map(
      (
        await s.f.admin.query<{ id: string; color_key: string }>(
          "select id, color_key from ticket_stages where tenant_id = $1 and deleted_at is null",
          [w.tenantId],
        )
      ).rows.map((x) => [x.id, x.color_key]),
    );
    for (const x of d.by_stage) {
      expect(sorted(x.stage)).toEqual(["color_key", "id", "key", "name"]);
      expect(x.stage["color_key"]).toBe(master.get(x.stage["id"] as string));
    }
    expect(d.by_stage.find((x) => x.stage["id"] === t.stage)!.stage["color_key"]).toBe("blue");
  });

  it("K1621-API-006 概要：milestones の milestone に color_key（既定 indigo・変えるとその色）", async () => {
    const w = await fresh();
    const t = await seed(w);
    const ms = await s.one(
      "insert into ticket_milestones (tenant_id, name, due_on, position) values ($1, '12 月の締め', '2026-12-25', 10) returning id",
      [w.tenantId],
    );
    await s.f.admin.query("update tickets set milestone_id = $2 where id = $1", [t.ticket, ms]);
    const read = async (): Promise<Row> => {
      const d = (await dataOf(await s.call(w.member, "GET", `/scopes/${w.rootScope}/overview`))) as {
        milestones: { milestone: Row }[];
      };
      return d.milestones.find((x) => x.milestone["id"] === ms)!.milestone;
    };
    expect(await read()).toEqual({ id: ms, name: "12 月の締め", due_on: "2026-12-25", color_key: "indigo" });
    await setColor("ticket_milestones", ms, "red");
    expect((await read())["color_key"]).toBe("red");
  });

  it("K1621-API-007 つながり：相手の stage・scope と、子の stage・scope に color_key（足す口の答えにも）。グループの色を外すと null・色を変えると次の答えが変わる", async () => {
    const w = await fresh();
    const a = await seed(w);
    const other = await s.ticket(w, { stageId: await s.stageId(w, "done") });
    const child = await s.ticket(w, { stageId: await s.stageId(w, "todo") });
    await s.f.admin.query("update tickets set parent_ticket_id = $2 where id = $1", [child, a.ticket]);
    await setColor("ticket_stages", await s.stageId(w, "done"), "sage");
    await setColor("ticket_stages", await s.stageId(w, "todo"), "plum");
    await setColor("scopes", w.rootScope, "amber", "color");
    const made = await s.call(w.member, "POST", `/tickets/${a.ticket}/links`, {
      other_ticket_id: other,
      kind: "related",
    });
    expect(made.status).toBe(201);
    // 足す口の答え（other）にも同じ鍵
    const madeOther = ((await s.json(made)).data as { other: Row }).other;
    expect(madeOther["stage"]).toMatchObject({ key: "done", color_key: "sage" });
    expect(madeOther["scope"]).toMatchObject({ id: w.rootScope, color_key: "amber" });
    const r = await s.call(w.member, "GET", `/tickets/${a.ticket}/links`);
    expect(r.status).toBe(200);
    const body = (await s.json(r)) as Json & { meta: { children: Row[] } };
    const link = (body.data as { other: Row }[])[0]!;
    expect(link.other["stage"]).toMatchObject({ key: "done", color_key: "sage" });
    expect(sorted(link.other["stage"])).toEqual(["color_key", "id", "key", "name"]);
    expect(link.other["scope"]).toEqual({
      id: w.rootScope,
      name: (link.other["scope"] as Row)["name"],
      color_key: "amber",
    });
    const c = body.meta.children.find((x) => x["id"] === child)!;
    expect(c["stage"]).toMatchObject({ key: "todo", color_key: "plum" });
    expect(sorted(c["stage"])).toEqual(["color_key", "id", "key", "name"]);
    expect(sorted(c["scope"])).toEqual(["color_key", "id", "name"]);
    expect((c["scope"] as Row)["color_key"]).toBe("amber");
    // グループの色を外すと null（鍵は残る）・色を変えると次の答えが変わる
    await setColor("scopes", w.rootScope, null, "color");
    await setColor("ticket_stages", await s.stageId(w, "done"), "blue");
    const again = (await s.json(await s.call(w.member, "GET", `/tickets/${a.ticket}/links`))) as Json & {
      meta: { children: Row[] };
    };
    const link2 = (again.data as { other: Row }[])[0]!;
    expect(link2.other["scope"]).toMatchObject({ id: w.rootScope, color_key: null });
    expect(link2.other["stage"]).toMatchObject({ key: "done", color_key: "blue" });
    expect((again.meta.children.find((x) => x["id"] === child)!["scope"] as Row)["color_key"]).toBeNull();
  });

  it("K1621-API-008 探す：チケットの当たりの color_key は段の色・設定で変えると変わる", async () => {
    const w = await fresh();
    const t = await seed(w);
    await s.f.admin.query("update tickets set title = '色の参照を探す 1621' where id = $1", [t.ticket]);
    await setColor("ticket_stages", t.stage, "lavender");
    const find = async (): Promise<Row> => {
      const hits = (await dataOf(
        await s.call(w.member, "GET", `/search?q=${encodeURIComponent("色の参照を探す")}`),
      )) as Row[];
      const h = hits.find((x) => x["id"] === t.ticket);
      expect(h, "当たる").toBeDefined();
      return h!;
    };
    const h = await find();
    expect(sorted(h)).toEqual(["color_key", "id", "kind", "snippet", "title", "url"]);
    expect(h["color_key"]).toBe("lavender");
    await setColor("ticket_stages", t.stage, "coral");
    expect((await find())["color_key"]).toBe("coral");
  });
});

describe("K-1621 マスタ（マイルストーン・追加項目の選択肢）", () => {
  it("K1621-API-009 マイルストーンのマスタ：color_key を返す（足した直後は indigo・DB で変えるとその色）。足す口の答えにも入る", async () => {
    const w = await fresh();
    const made = await s.call(w.admin, "POST", "/ticket_milestones", { name: "1 月の締め", due_on: "2027-01-29" });
    expect(made.status).toBe(201);
    const m = (await s.json(made)).data as Row;
    expect(m["color_key"]).toBe("indigo");
    await setColor("ticket_milestones", m["id"] as string, "green");
    const rows = (await dataOf(await s.call(w.member, "GET", "/ticket_milestones"))) as Row[];
    expect(rows.find((x) => x["id"] === m["id"])!["color_key"]).toBe("green");
    expect(sorted(m)).toEqual(["color_key", "description", "due_on", "id", "name", "position", "ticket_count"]);
    // 直す口・並べる口の答えにも今の色（名前を直しても色は変わらない）。名前は口が全角の括弧などを半角にそろえるので、そろえても変わらない字にする
    const patched = await s.call(w.admin, "PATCH", `/ticket_milestones/${String(m["id"])}`, {
      name: "1 月の締めの直し",
    });
    expect(patched.status).toBe(200);
    expect((await s.json(patched)).data).toMatchObject({ id: m["id"], name: "1 月の締めの直し", color_key: "green" });
    const second = (
      await s.json(await s.call(w.admin, "POST", "/ticket_milestones", { name: "2 月の締め", due_on: "2027-02-26" }))
    ).data as Row;
    const ordered = await s.call(w.admin, "POST", "/ticket_milestones/order", {
      milestone_ids: [second["id"], m["id"]],
    });
    expect(ordered.status).toBe(200);
    const after = (await dataOf(await s.call(w.member, "GET", "/ticket_milestones"))) as Row[];
    expect(after).toHaveLength(2);
    expect(after.find((x) => x["id"] === second["id"])!["color_key"]).toBe("indigo");
    expect(after.find((x) => x["id"] === m["id"])!["color_key"]).toBe("green");
    for (const x of after) expectRef("MilestoneRef", x, "マイルストーンのマスタ");
    // 16 の外は DB が断る（外部キー）ので、口の答えに 16 の外は出ない
    await expect(setColor("ticket_milestones", m["id"] as string, "crimson")).rejects.toMatchObject({ code: "23503" });
  });

  it("K1621-API-010 追加項目の選択肢：options[] は { id, name, position, color_key }。行に色が無ければ gray・在ればその鍵・16 の外と前の名前は gray／red・gray に直る", async () => {
    const w = await fresh();
    const kind = await s.kindId(w, "タスク");
    const ids = ["0a000000-0000-4000-8000-000000000001", "0a000000-0000-4000-8000-000000000002"];
    const more = ["0a000000-0000-4000-8000-000000000003", "0a000000-0000-4000-8000-000000000004"];
    const options = [
      { id: ids[0], name: "大", position: 1 },
      { id: ids[1], name: "中", position: 2, color_key: "teal" },
      { id: more[0], name: "小", position: 3, color_key: "crimson" },
      { id: more[1], name: "急ぎ", position: 4, color_key: "danger" },
    ];
    await s.f.admin.query(
      "insert into custom_fields (tenant_id, name, field_type, options, position) values ($1, '規模 1621', 'select', $2::jsonb, 5)",
      [w.tenantId, JSON.stringify(options)],
    );
    const rows = (await dataOf(await s.call(w.member, "GET", `/ticket-fields?kind_id=${kind}`))) as Row[];
    const f = rows.find((x) => x["name"] === "規模 1621");
    expect(f, "項目が出る").toBeDefined();
    expect(f!["options"]).toEqual([
      { id: ids[0], name: "大", position: 1, color_key: "gray" },
      { id: ids[1], name: "中", position: 2, color_key: "teal" },
      { id: more[0], name: "小", position: 3, color_key: "gray" },
      { id: more[1], name: "急ぎ", position: 4, color_key: "red" },
    ]);
    // 設定のマスタを読む口（listTicketFieldMaster）も同じ選択肢・同じ色
    const master = (await dataOf(await s.call(w.admin, "GET", "/ticket-field-master"))) as Row[];
    expect(master.find((x) => x["name"] === "規模 1621")!["options"]).toEqual(f!["options"]);
    // 16 の鍵はどれもそのまま出る・字でない物（数・null・並び）は gray
    const all = [
      ...COLOR_KEYS.map((k, i) => ({
        id: `0b000000-0000-4000-8000-0000000000${String(i + 10)}`,
        name: `色 ${k}`,
        position: i + 1,
        color_key: k,
      })),
      { id: "0b000000-0000-4000-8000-000000000090", name: "数", position: 90, color_key: 7 },
      { id: "0b000000-0000-4000-8000-000000000091", name: "無し", position: 91, color_key: null },
      { id: "0b000000-0000-4000-8000-000000000092", name: "並び", position: 92, color_key: ["teal"] },
    ];
    await s.f.admin.query(
      "insert into custom_fields (tenant_id, name, field_type, options, position) values ($1, '全部の色 1621', 'multi_select', $2::jsonb, 6)",
      [w.tenantId, JSON.stringify(all)],
    );
    const rows2 = (await dataOf(await s.call(w.member, "GET", `/ticket-fields?kind_id=${kind}`))) as Row[];
    const opts = rows2.find((x) => x["name"] === "全部の色 1621")!["options"] as Row[];
    expect(opts.map((o) => o["color_key"])).toEqual([...COLOR_KEYS, "gray", "gray", "gray"]);
    // 選ばない型の項目は options が空（色を持たない）
    await s.f.admin.query(
      "insert into custom_fields (tenant_id, name, field_type, options, position) values ($1, '字 1621', 'short_text', '[]'::jsonb, 7)",
      [w.tenantId],
    );
    const rows3 = (await dataOf(await s.call(w.member, "GET", `/ticket-fields?kind_id=${kind}`))) as Row[];
    expect(rows3.find((x) => x["name"] === "字 1621")!["options"]).toEqual([]);
  });

  it("K1621-API-011 参照の形は契約に 1 つ：一覧・詳細（kind・stage・milestone・parent.stage）・概要・つながり・優先度のマスタの参照は、どれも契約の Ref の鍵を全部持ち、color_key は 16 の鍵（グループだけ null 可）", async () => {
    const w = await fresh();
    const t = await seed(w);
    const made = await s.call(w.admin, "POST", "/ticket_milestones", { name: "参照の形", due_on: "2027-03-31" });
    const ms = ((await s.json(made)).data as Row)["id"] as string;
    await setColor("ticket_milestones", ms, "pink");
    const child = await s.ticket(w, { stageId: await s.stageId(w, "todo") });
    await s.f.admin.query("update tickets set parent_ticket_id = $2, milestone_id = $3 where id = $1", [
      child,
      t.ticket,
      ms,
    ]);
    await setColor("ticket_stages", t.stage, "brown");
    // 一覧
    for (const id of [t.ticket, child]) {
      const row = await listRow(w, id);
      expectRef("TicketKindRef", row["kind"], "一覧の kind");
      expectRef("TicketStageRef", row["stage"], "一覧の stage");
      expectRef("ScopeRef", row["scope"], "一覧の scope");
    }
    // 詳細（子：親とマイルストーンを持つ）
    const d = (await dataOf(await s.call(w.member, "GET", `/tickets/${child}`))) as Row;
    expectRef("TicketKindRef", d["kind"], "詳細の kind");
    expectRef("TicketStageRef", d["stage"], "詳細の stage");
    expectRef("MilestoneRef", d["milestone"], "詳細の milestone");
    expect(d["milestone"]).toEqual({ id: ms, name: "参照の形", due_on: "2027-03-31", color_key: "pink" });
    const parent = d["parent"] as Row;
    expectRef("TicketStageRef", parent["stage"], "詳細の parent.stage");
    expect(parent["stage"]).toMatchObject({ id: t.stage, key: "doing", color_key: "brown" });
    // マイルストーンの色を変えると詳細も変わる・マイルストーンの無い詳細は null
    await setColor("ticket_milestones", ms, "teal");
    expect(((await dataOf(await s.call(w.member, "GET", `/tickets/${child}`))) as Row)["milestone"]).toMatchObject({
      color_key: "teal",
    });
    expect(((await dataOf(await s.call(w.member, "GET", `/tickets/${t.ticket}`))) as Row)["milestone"]).toBeNull();
    expect(((await dataOf(await s.call(w.member, "GET", `/tickets/${t.ticket}`))) as Row)["parent"]).toBeNull();
    // 概要
    const o = (await dataOf(await s.call(w.member, "GET", `/scopes/${w.rootScope}/overview`))) as {
      by_stage: { stage: Row }[];
      milestones: { milestone: Row }[];
    };
    expect(o.by_stage.length).toBeGreaterThan(0);
    for (const x of o.by_stage) expectRef("TicketStageRef", x.stage, "概要の by_stage[].stage");
    expect(o.milestones.length).toBeGreaterThan(0);
    for (const x of o.milestones) expectRef("MilestoneRef", x.milestone, "概要の milestones[].milestone");
    // つながりの子
    const links = (await s.json(await s.call(w.member, "GET", `/tickets/${t.ticket}/links`))) as Json & {
      meta: { children: Row[] };
    };
    expect(links.meta.children.length).toBe(1);
    for (const c of links.meta.children) {
      expectRef("TicketStageRef", c["stage"], "つながりの children[].stage");
      expectRef("ScopeRef", c["scope"], "つながりの children[].scope");
    }
    // 優先度のマスタ
    await s.f.admin.query("select app.ticket_priority_basics($1)", [w.tenantId]);
    const pr = (await dataOf(await s.call(w.admin, "GET", "/ticket_priorities"))) as Row[];
    expect(pr.length).toBe(3);
    for (const p of pr) expectRef("TicketPriorityRef", p, "優先度のマスタ");
    // 契約の形そのもの：色の鍵の無い参照・16 の外の字は、この試験の見方で落ちる（見方が甘くない）
    expect(SCHEMAS["TicketStageRef"]!.safeParse({ id: t.stage, key: "doing", name: "作業中" }).success).toBe(false);
    expect(isKey("crimson")).toBe(false);
    expect(isKey("danger")).toBe(false);
  });
});
