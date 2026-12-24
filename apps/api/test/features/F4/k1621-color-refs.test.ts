// K-1621「口の答えの、状態・種別・グループ・マイルストーン・追加項目の選択肢を指す所に color_key を足す」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1621-API-…）は 11_tickets/K-1621.md の表の行に 1 対 1 で結ぶ。
//
// 決めること（色の鍵は K-1620 の 16 の 1 つ。画面は名前から色を決めず、この鍵だけを読む＝K-1622 の colorOf）:
//   一覧      GET /tickets                 data[].kind { id, name, color_key }・stage { id, name, key, color_key }・scope { id, name, code, color_key（無ければ null）}
//   詳細      GET /tickets/:id             kind { id, name, color, color_key }・stage { id, key, name, color_key }
//   概要      GET /scopes/:id/overview     by_stage[].stage { id, key, name, color_key }・milestones[].milestone { id, name, due_on, color_key }
//   つながり  GET /tickets/:id/links       data[].other.stage・other.scope と meta.children[].stage・scope に color_key
//   探す      GET /search                  チケットの当たりの color_key（段の色）・ほかの種類は null
//   マスタ    GET /ticket_milestones       color_key（既定 indigo）／GET /ticket-fields の options[].color_key（行に無ければ gray）
//   設定で色を変えると、次に読んだ答えの色も変わる（名前から決めていない）
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLOR_KEYS } from "@kaname/contracts";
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

  it("K1621-API-007 つながり：相手の stage・scope と、子の stage・scope に color_key。見えない相手は前のまま null", async () => {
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
    expect((c["scope"] as Row)["color_key"]).toBe("amber");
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
  });
});
