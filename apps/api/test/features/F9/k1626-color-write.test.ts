// K-1626「マイルストーン・追加項目の選択肢・グループの色を 16 色から選べるようにする」の口と DB の試験（本物の Postgres）。
// テストの名前の頭の行 ID（K1626-API-…）は 11_tickets/K-1626.md の表の行に結ぶ（1 行を観点ごとに分けた物は同じ ID）。
//
// 決めること（色の鍵は契約の COLOR_KEYS の 16・D-192.13）:
//   マイルストーン   createTicketMilestone { …, color_key? }（無ければ indigo）・updateTicketMilestone { color_key? }（送らなければ今の色のまま）
//   追加項目の選択肢 createTicketField・updateTicketField の options[] { id?, name, color_key? }
//                    id を付けて色を送らない＝今の色のまま／新しい選択肢で色を送らない＝行に鍵を書かず、答えは gray
//   グループ         createScope・updateScope の color は 16 の鍵（前の 6 色も通る）・updateScope は null で色なしに戻す
//   16 の外は 422（欄の名前つき）・何も書かない。証跡（audit_events の payload）に色が残る
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLOR_KEYS, COLOR_NAMES } from "@kaname/contracts";
import { setupAdmin } from "../F10/admin.harness.js";
import { startSettings, type Settings, type World } from "./settings.harness.js";

type Row = Record<string, unknown>;
interface Opt {
  id: string;
  name: string;
  color_key: string;
}
const OLD_SIX = ["teal", "plum", "indigo", "amber", "coral", "sage"];
/** 選べる色の外：前の優先度の名前・16 進・空・大文字・字でない */
const OUT = ["danger", "neutral", "#FF0000", "", "TEAL", 5];

const h = setupAdmin();
let s: Settings;
let B: World;
beforeAll(async () => {
  s = await startSettings([
    "ticket-milestones",
    "ticket-fields-read",
    "ticket-fields-write",
    "ticket-fields-edit",
    "ticket-kinds-write",
    "shell",
    "f9-knowledge-tree",
    "workspace-invitations",
  ]);
  B = await s.world("色を書く 別の会社");
});
afterAll(async () => {
  await s?.close();
});
const fresh = (): Promise<World> => s.world("色を書く 一時");
const send = (w: World, method: string, path: string, body?: unknown, who = w.admin) => s.call(who, method, path, body);
const dataOf = async (r: Response, status = 200): Promise<Row> => {
  expect(r.status, await r.clone().text()).toBe(status);
  return ((await s.json(r)).data ?? {}) as Row;
};
const listOf = async (r: Response): Promise<Row[]> => (await dataOf(r)) as unknown as Row[];
/** 422 で、体のどこかに欄の名前が在る */
const refused = async (r: Response, field: string, what: string): Promise<void> => {
  expect(r.status, what).toBe(422);
  expect(await r.text(), what).toContain(field);
};
const payloads = async (w: World, action: string): Promise<Row[]> =>
  (
    await s.f.admin.query<{ payload: Row }>(
      "select payload from audit_events where tenant_id = $1 and action = $2 order by created_at, id",
      [w.tenantId, action],
    )
  ).rows.map((x) => x.payload);

const MILE = { name: "12 月の締め", due_on: "2026-12-25" };
const mileRows = (w: World): Promise<Row[]> => send(w, "GET", "/ticket_milestones").then(listOf);

describe("K-1626 マイルストーンの色", () => {
  it("K1626-API-001 足す：16 の鍵のどれでも 201 で答えに出る・読み直しても同じ・送らなければ indigo", async () => {
    const w = await fresh();
    for (const k of COLOR_KEYS) {
      const d = await dataOf(await send(w, "POST", "/ticket_milestones", { ...MILE, name: k, color_key: k }), 201);
      expect(d["color_key"], k).toBe(k);
    }
    const none = await dataOf(await send(w, "POST", "/ticket_milestones", MILE), 201);
    expect(none["color_key"]).toBe("indigo");
    const rows = await mileRows(w);
    expect(rows.map((x) => x["color_key"])).toEqual([...COLOR_KEYS, "indigo"]);
  });

  it("K1626-API-001 直す：色だけを直せる（名前・期日・説明は変わらない）・色を送らない直しで色は消えない", async () => {
    const w = await fresh();
    const made = await dataOf(await send(w, "POST", "/ticket_milestones", { ...MILE, description: "請求の締め" }), 201);
    const path = `/ticket_milestones/${String(made["id"])}`;
    const pink = await dataOf(await send(w, "PATCH", path, { color_key: "pink" }));
    expect(pink).toMatchObject({ ...MILE, description: "請求の締め", color_key: "pink" });
    const renamed = await dataOf(await send(w, "PATCH", path, { name: "年末の締め" }));
    expect(renamed).toMatchObject({ name: "年末の締め", color_key: "pink" });
    const order = await send(w, "POST", "/ticket_milestones/order", { milestone_ids: [made["id"]] });
    expect((await listOf(order))[0]!["color_key"]).toBe("pink");
    expect((await mileRows(w))[0]!["color_key"]).toBe("pink");
  });

  it("K1626-API-001 16 の外・null は 422（欄 color_key）で、足した行も直した行も無い", async () => {
    const w = await fresh();
    const made = await dataOf(await send(w, "POST", "/ticket_milestones", { ...MILE, color_key: "green" }), 201);
    for (const color_key of [...OUT, null]) {
      const what = String(color_key);
      await refused(await send(w, "POST", "/ticket_milestones", { ...MILE, name: "別", color_key }), "color_key", what);
      const patch = await send(w, "PATCH", `/ticket_milestones/${String(made["id"])}`, { color_key });
      await refused(patch, "color_key", what);
    }
    const rows = await mileRows(w);
    expect(rows.map((x) => [x["name"], x["color_key"]])).toEqual([[MILE.name, "green"]]);
  });

  it("K1626-API-001 証跡に色が残る：足す＝入った色・直す＝送った色だけ（色を送らない直しには付かない）", async () => {
    const w = await fresh();
    const made = await dataOf(await send(w, "POST", "/ticket_milestones", MILE), 201);
    const path = `/ticket_milestones/${String(made["id"])}`;
    await dataOf(await send(w, "PATCH", path, { color_key: "coral" }));
    await dataOf(await send(w, "PATCH", path, { name: "年末の締め" }));
    expect((await payloads(w, "ticket_milestone.create")).map((x) => x["color_key"])).toEqual(["indigo"]);
    const updates = await payloads(w, "ticket_milestone.update");
    expect(updates.map((x) => x["color_key"])).toEqual(["coral", undefined]);
  });
});

/** 色つきの選択肢の項目を 1 つ足す（重い＝赤・軽い＝色なし） */
const addField = async (w: World, options: unknown[], name = "重さ"): Promise<Row> =>
  dataOf(
    await send(w, "POST", "/ticket-fields", {
      name,
      field_type: "select",
      kind_ids: [await s.kindId(w, "タスク")],
      options,
    }),
    201,
  );
const optsOf = (f: Row): Opt[] => f["options"] as Opt[];
const pairs = (f: Row): string[] => optsOf(f).map((o) => `${o.name}:${o.color_key}`);
const master = async (w: World, id: unknown): Promise<Row> =>
  (await send(w, "GET", "/ticket-field-master").then(listOf)).find((x) => x["id"] === id)!;

describe("K-1626 追加項目の選択肢の色", () => {
  it("K1626-API-002 足す：色が残り、送らない選択肢は gray。マスタ・種別ごとの項目・種別の一覧の項目・チケットの詳細の全部に同じ色が出る", async () => {
    const w = await fresh();
    const f = await addField(w, [{ name: "重い", color_key: "red" }, { name: "軽い" }]);
    expect(pairs(f)).toEqual(["重い:red", "軽い:gray"]);
    expect(pairs(await master(w, f["id"]))).toEqual(["重い:red", "軽い:gray"]);
    const kind = await s.kindId(w, "タスク");
    const byKind = await listOf(await s.call(w.member, "GET", `/ticket-fields?kind_id=${kind}`));
    expect(pairs(byKind.find((x) => x["id"] === f["id"])!)).toEqual(["重い:red", "軽い:gray"]);
    const kinds = await listOf(await s.call(w.member, "GET", "/ticket_kinds"));
    const inKind = (kinds.find((x) => x["id"] === kind)!["fields"] as Row[]).find((x) => x["id"] === f["id"])!;
    expect(pairs(inKind)).toEqual(["重い:red", "軽い:gray"]);
    const t = await s.ticket(w, { kindId: kind });
    const detail = await dataOf(await s.call(w.member, "GET", `/tickets/${t}`));
    const inDetail = (detail["fields"] as Row[]).find((x) => x["id"] === f["id"])!;
    expect(pairs(inDetail)).toEqual(["重い:red", "軽い:gray"]);
  });

  it("K1626-API-002 直しても消えない：id つきで名前・並び・ほかの欄だけを直すと今の色のまま・色を送った選択肢だけ変わる・新しい選択肢は送った色", async () => {
    const w = await fresh();
    const f = await addField(w, [
      { name: "重い", color_key: "red" },
      { name: "軽い", color_key: "teal" },
      { name: "空" },
    ]);
    const path = `/ticket-fields/${String(f["id"])}`;
    const [heavy, light, empty] = optsOf(f);
    const id = (o: Opt | undefined) => ({ id: o!.id, name: o!.name });
    const moved = await dataOf(
      await send(w, "PATCH", path, { options: [id(light), { id: heavy!.id, name: "とても重い" }, id(empty)] }),
    );
    expect(pairs(moved)).toEqual(["軽い:teal", "とても重い:red", "空:gray"]);
    expect(optsOf(moved).map((o) => o.id)).toEqual([light!.id, heavy!.id, empty!.id]);
    expect(pairs(await dataOf(await send(w, "PATCH", path, { name: "おもさ", required: true })))).toEqual(pairs(moved));
    const recolored = await dataOf(
      await send(w, "PATCH", path, {
        options: [{ ...id(light), color_key: "pink" }, id(heavy), { name: "中くらい", color_key: "amber" }],
      }),
    );
    expect(pairs(recolored)).toEqual(["軽い:pink", "重い:red", "中くらい:amber"]);
    const other = await addField(w, [{ name: "甲", color_key: "blue" }], "別の項目");
    await listOf(await send(w, "POST", "/ticket-fields/order", { field_ids: [other["id"], f["id"]] }));
    expect(pairs(await master(w, f["id"]))).toEqual(pairs(recolored));
  });

  it("K1626-API-002 16 の外は 422（欄 options）・知らない欄も前のまま 422・行は変わらない。DB の関数を直に呼んでも断る", async () => {
    const w = await fresh();
    const f = await addField(w, [{ name: "重い", color_key: "red" }]);
    const heavy = optsOf(f)[0]!;
    for (const color_key of [...OUT, null]) {
      const options = [{ id: heavy.id, name: "重い", color_key }];
      const r = await send(w, "PATCH", `/ticket-fields/${String(f["id"])}`, { options });
      await refused(r, "options", String(color_key));
      const add = { name: "別", field_type: "select", kind_ids: [await s.kindId(w, "タスク")] };
      const c = await send(w, "POST", "/ticket-fields", { ...add, options: [{ name: "甲", color_key }] });
      await refused(c, "options", String(color_key));
    }
    const odd = await send(w, "PATCH", `/ticket-fields/${String(f["id"])}`, {
      options: [{ name: "甲", color: "red" }],
    });
    expect(odd.status).toBe(422);
    expect(pairs(await master(w, f["id"]))).toEqual(["重い:red"]);
    const v = await s.f.admin.query<{ v: Row }>("select app.ticket_field_options_build('[]', $1::jsonb) as v", [
      JSON.stringify([{ name: "甲", color_key: "danger" }]),
    ]);
    expect(v.rows[0]!.v).toEqual({ error: "invalid", field: "options" });
  });

  it("K1626-API-002 ひな形の新しい版で項目を置き換えても、同じ名前の選択肢の色は残る（新しい選択肢は色なし）", async () => {
    const w = await fresh();
    const f = await addField(w, [
      { name: "重い", color_key: "red" },
      { name: "軽い", color_key: "teal" },
    ]);
    const item = { key: "k1626_weight", name: "重さ", field_type: "select", required: false, description: "" };
    await s.f.admin.query("select app.template_apply_one($1, 'field', $2::jsonb)", [
      w.tenantId,
      JSON.stringify({ _row: f["id"], _item: { ...item, options: ["軽い", "中くらい", "重い"], kind_keys: [] } }),
    ]);
    expect(pairs(await master(w, f["id"]))).toEqual(["軽い:teal", "中くらい:gray", "重い:red"]);
  });
});

describe("K-1626 グループの色", () => {
  const patch = async (w: Awaited<ReturnType<typeof h.world>>, body: Row) =>
    h.call(w.admin, "PATCH", `/scopes/${w.jd}`, { body });
  const colorOf = (id: string) => h.one<{ color: string | null }>("select color from scopes where id = $1", [id]);

  it("K1626-API-003 直す：16 の鍵のどれでも 200（前の 6 色を含む）・null で色なしに戻る・色だけの直しで名前は変わらない・証跡の欄に color", async () => {
    await h.ready();
    const w = await h.world();
    expect(OLD_SIX.every((k) => (COLOR_KEYS as readonly string[]).includes(k))).toBe(true);
    for (const k of COLOR_KEYS) {
      const r = await patch(w, { color: k });
      expect(r.status, k).toBe(200);
      expect((await h.json(r)).data, k).toMatchObject({ color: k, name: "受託開発" });
    }
    const cleared = await patch(w, { color: null });
    expect(cleared.status, await cleared.clone().text()).toBe(200);
    expect((await h.json(cleared)).data).toMatchObject({ color: null, name: "受託開発" });
    expect((await colorOf(w.jd)).color).toBeNull();
    const last = await h.rows<{ payload: Row }>(
      "select payload from audit_events where tenant_id = $1 and action = 'scope.update' order by created_at desc, id desc limit 1",
      [w.tenantId],
    );
    expect(last[0]!.payload).toEqual({ fields: ["color"] });
  });

  it("K1626-API-003 足す：16 の鍵を受ける・送らなければ前のまま teal", async () => {
    await h.ready();
    const w = await h.world();
    const add = async (n: number, body: Row) => {
      const r = await h.call(w.admin, "POST", "/scopes", {
        body: { name: `組 ${n}`, ticket_prefix: `Q${n}`, ...body },
      });
      expect(r.status, await r.clone().text()).toBe(201);
      return ((await h.json(r)).data as Row)["color"];
    };
    for (const [i, k] of COLOR_KEYS.entries()) expect(await add(i, { color: k }), k).toBe(k);
    expect(await add(90, {})).toBe("teal");
  });

  it("K1626-API-003 16 の外は 422（欄 color）・色は変わらない・色を送らない直しで色は消えない", async () => {
    await h.ready();
    const w = await h.world();
    expect((await patch(w, { color: "violet" })).status).toBe(200);
    for (const color of OUT) {
      const r = await patch(w, { color });
      expect(r.status, String(color)).toBe(422);
      expect(await r.text(), String(color)).toContain("color");
      const c = await h.call(w.admin, "POST", "/scopes", { body: { name: "新", ticket_prefix: "NW", color } });
      expect(c.status, String(color)).toBe(422);
    }
    expect((await patch(w, { name: "開発" })).status).toBe(200);
    expect((await colorOf(w.jd)).color).toBe("violet");
  });

  it("K1626-API-003 グループを返す口の全部に保存した色が出る：外枠・メンバーの並び・ナレッジの木。色なしは null", async () => {
    const w = await fresh();
    const kid = await s.one(
      "insert into scopes (tenant_id, parent_id, name, color) values ($1, $2, '子', 'pink') returning id",
      [w.tenantId, w.rootScope],
    );
    const shell = (await dataOf(await s.call(w.member, "GET", "/shell")))["groups"] as Row[];
    expect(shell.find((g) => g["id"] === w.rootScope)).toMatchObject({ color_key: null });
    expect(shell.find((g) => g["id"] === kid)).toMatchObject({ color_key: "pink" });
    await s.f.admin.query("update scopes set color = 'violet' where id = $1", [w.rootScope]);
    const again = (await dataOf(await s.call(w.member, "GET", "/shell")))["groups"] as Row[];
    expect(again.find((g) => g["id"] === w.rootScope)).toMatchObject({ color_key: "violet" });
    await s.f.admin.query(
      `insert into scope_memberships (tenant_id, member_id, scope_id, is_primary, role)
       select $1, $2, $3, false, 'member'
        where not exists (select 1 from scope_memberships where member_id = $2 and scope_id = $3)`,
      [w.tenantId, w.member.id, kid],
    );
    const tree = (await dataOf(await s.call(w.member, "GET", "/knowledge/tree")))["groups"] as Row[];
    const inTree = tree.find((g) => g["id"] === kid)!;
    expect(inTree["color_key"]).toBe("pink");
    expect(Object.keys(inTree)).not.toContain("tone");
  });

  it("K1626-API-003 メンバーの並び（getWorkspaceMembers）のグループに色が出る", async () => {
    await h.ready();
    const w = await h.world();
    expect((await patch(w, { color: "brown" })).status).toBe(200);
    const r = await h.call(w.admin, "GET", "/workspace/members");
    expect(r.status, await r.clone().text()).toBe(200);
    const groups = ((await h.json(r)).data as { groups: Row[] }).groups;
    expect(groups.find((g) => g["id"] === w.jd)).toMatchObject({ color_key: "brown" });
    expect(groups.every((g) => "color_key" in g)).toBe(true);
  });
});

describe("K-1626 権限と会社の境目（色だけの直し）", () => {
  it("K1626-API-004 設定を直せない人は 403・別の会社の物は 404・色は変わらない（マイルストーン・追加項目）", async () => {
    const w = await fresh();
    const m = await dataOf(await send(w, "POST", "/ticket_milestones", { ...MILE, color_key: "green" }), 201);
    const f = await addField(w, [{ name: "重い", color_key: "red" }]);
    const options = [{ id: optsOf(f)[0]!.id, name: "重い", color_key: "pink" }];
    const tries: [string, unknown][] = [
      [`/ticket_milestones/${String(m["id"])}`, { color_key: "pink" }],
      [`/ticket-fields/${String(f["id"])}`, { options }],
    ];
    for (const [path, body] of tries) {
      expect((await s.call(w.member, "PATCH", path, body)).status, path).toBe(403);
      expect((await s.call(B.admin, "PATCH", path, body)).status, path).toBe(404);
      expect((await s.call(null, "PATCH", path, body)).status, path).toBe(401);
    }
    expect((await mileRows(w))[0]!["color_key"]).toBe("green");
    expect(pairs(await master(w, f["id"]))).toEqual(["重い:red"]);
  });

  it("K1626-API-004 グループ：マネージャー・メンバー・閲覧のみは 403・別の会社の管理者は 404・色は変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const before = (await h.one<{ color: string | null }>("select color from scopes where id = $1", [w.jd])).color;
    for (const p of [w.mgr, w.member, w.viewer])
      expect((await h.call(p, "PATCH", `/scopes/${w.jd}`, { body: { color: "pink" } })).status, p.name).toBe(403);
    expect((await h.call(w.outsider, "PATCH", `/scopes/${w.jd}`, { body: { color: "pink" } })).status).toBe(404);
    expect((await h.one<{ color: string | null }>("select color from scopes where id = $1", [w.jd])).color).toBe(
      before,
    );
  });
});

interface Prop {
  description?: string;
  enum?: readonly unknown[];
  items?: Prop & { properties?: Record<string, Prop>; required?: readonly string[]; additionalProperties?: boolean };
}
interface ToolDef {
  name: string;
  inputSchema: { type: "object"; properties: Record<string, Prop>; required?: readonly string[] };
}
const toolsOf = async (file: string): Promise<ToolDef[]> =>
  ((await import(`../../../src/mcp/tools/${file}.ts`)) as { tools: ToolDef[] }).tools;
const propOf = async (file: string, name: string, key: string): Promise<Prop> =>
  (await toolsOf(file)).find((t) => t.name === name)!.inputSchema.properties[key]!;
/** 説明の字に 16 の鍵と名前が全部在る（人が確かめる画面にも、この説明の名前が出る） */
const expectNames = (p: Prop, what: string): void => {
  for (const k of COLOR_KEYS) expect(p.description ?? "", `${what} の ${k}`).toContain(`${k}＝${COLOR_NAMES[k]}`);
};

describe("K-1626 MCP の道具", () => {
  it("K1626-API-005 マイルストーンの足す・直すの color_key：enum は契約の 16・必須でない・説明に色の名前", async () => {
    for (const name of ["create_ticket_milestone", "update_ticket_milestone"]) {
      const p = await propOf("ticket_settings_lists", name, "color_key");
      expect(p.enum, name).toEqual([...COLOR_KEYS]);
      expectNames(p, name);
      const t = (await toolsOf("ticket_settings_lists")).find((x) => x.name === name)!;
      expect(t.inputSchema.required, name).not.toContain("color_key");
    }
  });

  it("K1626-API-005 追加項目の足す・直すの options[].color_key：enum は契約の 16・名前だけ必須・説明に色の名前。グループの色の説明も 16", async () => {
    for (const name of ["create_ticket_field", "update_ticket_field"]) {
      const o = (await propOf("ticket_settings_kinds", name, "options")).items!;
      expect(Object.keys(o.properties!).sort(), name).toEqual(["color_key", "id", "name"]);
      expect(o.required, name).toEqual(["name"]);
      expect(o.additionalProperties, name).toBe(false);
      expect(o.properties!["color_key"]!.enum, name).toEqual([...COLOR_KEYS]);
      expectNames(o.properties!["color_key"]!, name);
    }
    for (const name of ["create_scope", "update_scope"]) expectNames(await propOf("org", name, "color"), name);
  });

  it("K1626-API-005 入力の確かめ（checkInput）：選択肢の中の 16 の外・知らない欄・名前なしを番目つきで止め、色なしの前からの形はそのまま通す", async () => {
    const { checkInput } = await import("../../../src/mcp/gate.js");
    const schema = (await toolsOf("ticket_settings_kinds")).find((t) => t.name === "update_ticket_field")!.inputSchema;
    const check = (options: unknown) => checkInput(schema as never, { id: crypto.randomUUID(), options });
    expect(check([{ name: "重い" }, { id: crypto.randomUUID(), name: "軽い", color_key: "red" }])).toEqual([]);
    for (const bad of [{ name: "重い", color_key: "danger" }, { name: "重い", color: "red" }, { color_key: "red" }]) {
      const errs = check([{ name: "甲" }, bad]);
      expect(errs, JSON.stringify(bad)).toHaveLength(1);
      expect(errs[0], JSON.stringify(bad)).toContain("2 番目");
    }
  });
});
