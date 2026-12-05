// K-1539「MCP の道具（M14a・12 個）：チケットの設定 1（種別・ひな形・項目）」の単体の試験（本物の Postgres・本物の口の入口・偽のログイン）。
//   テストの名前の頭の行 ID（K1539-TOOL-… / K1539-API-…）は 11_tickets/K-1539.md の表の行に 1 対 1 で結ぶ。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（チケットの「前提と制約」）：
//   - apps/api/src/mcp/tools/ticket_settings_kinds.ts が `tools`（12 個の道具の配列・下の並び）を出す。道具の型は K-1516 の apps/api/src/mcp/types.ts の McpTool
//     （name・title・description・input（zod）・annotations・group・ops・card・run(args, api)）。
//   - 道具は口を中で呼ぶだけ（K-1516 の ApiCall＝ (operationId, { params, query, body }) => Response）。判定（役割・権限・値の決まり）は口が持つ。
//   - 答え：口が 2xx なら isError なし・structuredContent.data に口の data。2xx でなければ isError: true・content[0].text に口の message・
//     structuredContent に status と code（K-1516 の fromApi）。
//   試験では ApiCall を 2 つの形で渡す：apiAs（契約の ENDPOINTS から道を引き、その人の偽のログインで本物の口を叩く）と
//   record（呼ばれた物を控え、決めた答えを返す。ひな形の新しい版の 2 つ・429 の形だけに使う）。
//   道具のファイルは最初の試験の中で読む（準備で読まない：切る段の smoke でまだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
//   土台は settings.harness.ts（K-704 が運ぶ）を読むだけで、変えない。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { ENDPOINTS } from "@kaname/contracts";
import type { Person } from "../fixture.js";
import { startSettings, type Json, type Settings, type World } from "../F9/settings.harness.js";

type ApiArgs = { params?: Record<string, string>; query?: Record<string, unknown>; body?: unknown };
type ApiCall = (operationId: string, a?: ApiArgs) => Promise<Response>;
interface Result {
  content: { type: string; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}
interface Tool {
  name: string;
  title: string;
  description: string;
  input: { safeParse: (v: unknown) => { success: boolean; data?: unknown } };
  annotations: { readOnlyHint: boolean; destructiveHint: boolean };
  group: string;
  ops: readonly string[];
  card: string | null;
  run: (args: unknown, api: ApiCall) => Promise<Result>;
}

const NAMES = [
  "list_ticket_kinds",
  "create_ticket_kind",
  "update_ticket_kind",
  "delete_ticket_kind",
  "reorder_ticket_kinds",
  "list_kind_template_updates",
  "apply_kind_template_update",
  "list_ticket_fields",
  "create_ticket_field",
  "update_ticket_field",
  "delete_ticket_field",
  "reorder_ticket_fields",
] as const;
type Name = (typeof NAMES)[number];

let s: Settings;
let A: World;
let B: World;
beforeAll(async () => {
  s = await startSettings([
    "ticket-kinds-write",
    "ticket-fields-read",
    "ticket-fields-write",
    "ticket-fields-edit",
    "kind-template-updates",
  ]);
  A = await s.world("MCP 設定 A");
  B = await s.world("MCP 設定 B");
});
afterAll(async () => {
  await s?.close();
});

let loaded: Tool[] | null = null;
const tools = async (): Promise<Tool[]> =>
  (loaded ??= ((await import("../../../src/mcp/tools/ticket_settings_kinds.js")) as { tools: Tool[] }).tools);
const tool = async (name: Name): Promise<Tool> => {
  const t = (await tools()).find((x) => x.name === name);
  expect(t, name).toBeDefined();
  return t!;
};

/** 呼ばれた operationId の控え（apiAs も record も残す） */
interface Called {
  op: string;
  a: ApiArgs;
}
/** 契約の ENDPOINTS から道を引き、その人（null はログインなし）で本物の口を叩く */
const apiAs = (who: Person | null, calls: Called[] = []): ApiCall => {
  return async (op, a = {}) => {
    calls.push({ op, a });
    const e = ENDPOINTS.find((x) => x.operationId === op);
    if (!e) throw new Error(`契約に無い operationId：${op}`);
    const path = e.path
      .replace(/^\/api\/v1/, "")
      .replace(/:(\w+)/g, (_m, k: string) => encodeURIComponent(String(a.params?.[k] ?? "")));
    const q = new URLSearchParams(
      Object.entries(a.query ?? {})
        .filter(([, v]) => v !== undefined && v !== null)
        .map(([k, v]) => [k, String(v)]),
    ).toString();
    return s.call(who, e.method, q ? `${path}?${q}` : path, a.body);
  };
};
const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
/** 呼ばれた物を控え、決めた答え（毎回同じ）を返す */
const record = (r: Response): { calls: Called[]; api: ApiCall } => {
  const calls: Called[] = [];
  return {
    calls,
    api: async (op, a = {}) => {
      calls.push({ op, a });
      return r.clone();
    },
  };
};
/** 入力を道具の形で確かめてから呼ぶ（K-1516 の口と同じ順） */
const call = async (name: Name, args: unknown, api: ApiCall): Promise<Result> => {
  const t = await tool(name);
  const p = t.input.safeParse(args);
  expect(p.success, `${name} の入力 ${JSON.stringify(args)}`).toBe(true);
  return t.run(p.data, api);
};
const ok = (r: Result): unknown => {
  expect(r.isError ?? false, r.content[0]?.text).toBe(false);
  return r.structuredContent?.["data"];
};
const failed = (r: Result, status: number, code?: string): string => {
  expect(r.isError, JSON.stringify(r)).toBe(true);
  expect(r.structuredContent?.["status"]).toBe(status);
  if (code !== undefined) expect(r.structuredContent?.["code"]).toBe(code);
  return r.content[0]?.text ?? "";
};
const direct = async (who: Person, path: string): Promise<unknown> => {
  const r = await s.call(who, "GET", path);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await s.json(r)).data;
};
const queryOf = (c: Called): Record<string, string> =>
  Object.fromEntries(
    Object.entries(c.a.query ?? {})
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => [k, String(v)]),
  );
const liveKinds = async (w: World): Promise<{ id: string; name: string; color_key: string | null }[]> =>
  (
    await s.f.admin.query(
      "select id, name, color_key from ticket_kinds where tenant_id = $1 and deleted_at is null order by position, id",
      [w.tenantId],
    )
  ).rows;
const liveFields = async (w: World): Promise<{ id: string; name: string; field_type: string }[]> =>
  (
    await s.f.admin.query(
      "select id, name, field_type from custom_fields where tenant_id = $1 and deleted_at is null order by position, id",
      [w.tenantId],
    )
  ).rows;
const fresh = (label: string): Promise<World> => s.world(`MCP 設定 ${label}`);
const ids = (rows: unknown): string[] => (rows as { id: string }[]).map((x) => x.id);

describe("道具の形", () => {
  it("K1539-TOOL-001 12 個の名前がこの並びで 1 つずつ・題と説明は空でない・カードは無い", async () => {
    const all = await tools();
    expect(all.map((t) => t.name)).toEqual([...NAMES]);
    for (const t of all) {
      expect(t.title.trim().length, t.name).toBeGreaterThan(0);
      expect(t.description.trim().length, t.name).toBeGreaterThan(0);
      expect(t.card, t.name).toBeNull();
    }
  });

  it("K1539-TOOL-002 読むだけ・戻せないの印：読むだけは一覧 3 つ・戻せないは種別を消す・ひな形を取り込む・項目を消すの 3 つ", async () => {
    const hints = Object.fromEntries(
      (await tools()).map((t) => [t.name, [t.annotations.readOnlyHint, t.annotations.destructiveHint]]),
    );
    expect(hints).toEqual({
      list_ticket_kinds: [true, false],
      create_ticket_kind: [false, false],
      update_ticket_kind: [false, false],
      delete_ticket_kind: [false, true],
      reorder_ticket_kinds: [false, false],
      list_kind_template_updates: [true, false],
      apply_kind_template_update: [false, true],
      list_ticket_fields: [true, false],
      create_ticket_field: [false, false],
      update_ticket_field: [false, false],
      delete_ticket_field: [false, true],
      reorder_ticket_fields: [false, false],
    });
  });

  it("K1539-TOOL-003 トグルのまとまり：一覧 3 つは settings_read・ほかの 9 つは settings_write", async () => {
    const groups = Object.fromEntries((await tools()).map((t) => [t.name, t.group]));
    const read = ["list_ticket_kinds", "list_kind_template_updates", "list_ticket_fields"];
    for (const n of NAMES) expect(groups[n], n).toBe(read.includes(n) ? "settings_read" : "settings_write");
  });

  it("K1539-TOOL-004 呼ぶ口：道具ごとの operationId がこの通り・全部が契約に在り・13 口がちょうど 1 回ずつ", async () => {
    const ops = Object.fromEntries((await tools()).map((t) => [t.name, [...t.ops]]));
    expect(ops).toEqual({
      list_ticket_kinds: ["listTicketKinds"],
      create_ticket_kind: ["createTicketKind"],
      update_ticket_kind: ["updateTicketKind"],
      delete_ticket_kind: ["deleteTicketKind"],
      reorder_ticket_kinds: ["reorderTicketKinds"],
      list_kind_template_updates: ["listKindTemplateUpdates"],
      apply_kind_template_update: ["applyKindTemplateUpdate"],
      list_ticket_fields: ["listTicketFields", "listTicketFieldMaster"],
      create_ticket_field: ["createTicketField"],
      update_ticket_field: ["updateTicketField"],
      delete_ticket_field: ["deleteTicketField"],
      reorder_ticket_fields: ["reorderTicketFields"],
    });
    const flat = Object.values(ops).flat();
    expect(new Set(flat).size).toBe(13);
    expect(flat.length).toBe(13);
    for (const op of flat)
      expect(
        ENDPOINTS.some((e) => e.operationId === op),
        op,
      ).toBe(true);
  });

  it("K1539-TOOL-005 入力の形：uuid でない id・欠けた id・空の並び・8 つの外の色と型・選び方の外・知らない欄・上限の外の limit は断り、正しい形は通す", async () => {
    const bad: [Name, unknown][] = [
      ["update_ticket_kind", { id: "abc", name: "x" }],
      ["delete_ticket_kind", {}],
      ["reorder_ticket_kinds", { kind_ids: [] }],
      ["reorder_ticket_kinds", { kind_ids: ["x"] }],
      ["create_ticket_kind", { name: "x", color_key: "red" }],
      ["create_ticket_kind", { name: "x", color_key: "teal", tenant_id: randomUUID() }],
      ["apply_kind_template_update", { id: randomUUID(), choice: "maybe" }],
      ["apply_kind_template_update", { choice: "keep" }],
      ["list_ticket_fields", { kind_id: "x" }],
      ["list_ticket_kinds", { limit: 0 }],
      ["list_ticket_kinds", { limit: 201 }],
      ["create_ticket_field", { name: "x", field_type: "text", kind_ids: [randomUUID()] }],
      ["update_ticket_field", { id: randomUUID(), field_type: "text" }],
      ["delete_ticket_field", { id: 1 }],
      ["reorder_ticket_fields", { field_ids: [] }],
    ];
    for (const [n, v] of bad)
      expect((await tool(n)).input.safeParse(v).success, `${n} ${JSON.stringify(v)}`).toBe(false);
    const good: [Name, unknown][] = [
      ["list_ticket_kinds", {}],
      ["list_ticket_kinds", { cursor: "20", limit: 200 }],
      ["create_ticket_kind", { name: "見積", color_key: "teal-light", body_template: null }],
      ["update_ticket_kind", { id: randomUUID(), color_key: "plum" }],
      ["delete_ticket_kind", { id: randomUUID() }],
      ["reorder_ticket_kinds", { kind_ids: [randomUUID()] }],
      ["list_kind_template_updates", {}],
      ["apply_kind_template_update", { id: randomUUID(), choice: "change" }],
      ["list_ticket_fields", {}],
      ["list_ticket_fields", { kind_id: randomUUID() }],
      [
        "create_ticket_field",
        { name: "重さ", field_type: "multi_select", kind_ids: [randomUUID()], options: [{ name: "軽い" }] },
      ],
      ["update_ticket_field", { id: randomUUID(), name: "重み", required: true }],
      ["delete_ticket_field", { id: randomUUID() }],
      ["reorder_ticket_fields", { field_ids: [randomUUID()] }],
    ];
    for (const [n, v] of good)
      expect((await tool(n)).input.safeParse(v).success, `${n} ${JSON.stringify(v)}`).toBe(true);
  });
});

describe("種別（list・create・update・delete・reorder）", () => {
  it("K1539-API-001 種別を読む：メンバーの道具の答えは同じ人が口で読んだ data と同じ（並びも）・最初の 4 つが在る", async () => {
    const calls: Called[] = [];
    const data = ok(await call("list_ticket_kinds", {}, apiAs(A.member, calls)));
    expect(data).toEqual(await direct(A.member, "/ticket_kinds"));
    expect((data as { name: string }[]).map((k) => k.name)).toEqual(
      expect.arrayContaining(["タスク", "課題", "QA", "会議"]),
    );
    expect(calls.map((c) => c.op)).toEqual(["listTicketKinds"]);
  });

  it("K1539-API-002 種別を読む・続き：cursor と limit はそのまま問い合わせに渡し、渡さない物は付けない", async () => {
    const r = record(reply(200, { data: [], meta: {} }));
    ok(await call("list_ticket_kinds", { cursor: "2", limit: 2 }, r.api));
    ok(await call("list_ticket_kinds", {}, r.api));
    expect(r.calls.map((c) => c.op)).toEqual(["listTicketKinds", "listTicketKinds"]);
    expect(queryOf(r.calls[0]!)).toEqual({ cursor: "2", limit: "2" });
    expect(queryOf(r.calls[1]!)).toEqual({});
  });

  it("K1539-API-003 種別を作る：管理者で 1 行増え、答えの data に名前と色・証跡が 1 行（ticket_kind.create・操作した人は管理者）", async () => {
    const w = await fresh("作る");
    const n0 = (await liveKinds(w)).length;
    const a0 = await s.n("select count(*) n from audit_events where tenant_id = $1 and action = 'ticket_kind.create'", [
      w.tenantId,
    ]);
    const data = ok(await call("create_ticket_kind", { name: "見積", color_key: "teal" }, apiAs(w.admin))) as Json;
    expect([data["name"], data["color_key"]]).toEqual(["見積", "teal"]);
    const live = await liveKinds(w);
    expect(live.length).toBe(n0 + 1);
    expect(live.find((k) => k.id === data["id"])?.name).toBe("見積");
    const rows = (
      await s.f.admin.query<{ actor_member_id: string; target_id: string }>(
        "select actor_member_id, target_id from audit_events where tenant_id = $1 and action = 'ticket_kind.create' order by occurred_at, id",
        [w.tenantId],
      )
    ).rows;
    expect(rows.length - a0).toBe(1);
    expect([rows.at(-1)!.actor_member_id, rows.at(-1)!.target_id]).toEqual([w.admin.id, data["id"]]);
  });

  it("K1539-API-004 同じ名前の種別：isError・409 E-KND-001・文「同じ名前の種別がすでにあります」・行は増えない", async () => {
    const w = await fresh("同じ名前");
    ok(await call("create_ticket_kind", { name: "請求", color_key: "plum" }, apiAs(w.admin)));
    const n1 = (await liveKinds(w)).length;
    const text = failed(
      await call("create_ticket_kind", { name: "請求", color_key: "plum" }, apiAs(w.admin)),
      409,
      "E-KND-001",
    );
    expect(text).toBe("同じ名前の種別がすでにあります");
    expect((await liveKinds(w)).length).toBe(n1);
  });

  it("K1539-API-005 11 個目の種別：isError・409 E-KND-002・文「種別は 10 までです」・10 のまま", async () => {
    const w = await fresh("上限");
    for (let i = (await liveKinds(w)).length; i < 10; i += 1) await s.newKind(w, `足した ${i}`, 50 + i);
    const text = failed(
      await call("create_ticket_kind", { name: "あふれ", color_key: "indigo" }, apiAs(w.admin)),
      409,
      "E-KND-002",
    );
    expect(text).toBe("種別は 10 までです");
    expect((await liveKinds(w)).length).toBe(10);
  });

  it("K1539-API-006 表記ゆらぎ：前後の全角空白・タブの付いた名前は落とした名前で入り、落とした名前でもう一度作ると E-KND-001", async () => {
    const w = await fresh("ゆらぎ");
    const data = ok(
      await call("create_ticket_kind", { name: "　\t請求書　", color_key: "sage" }, apiAs(w.admin)),
    ) as Json;
    expect(data["name"]).toBe("請求書");
    failed(await call("create_ticket_kind", { name: "請求書", color_key: "sage" }, apiAs(w.admin)), 409, "E-KND-001");
    expect((await liveKinds(w)).filter((k) => k.name === "請求書")).toHaveLength(1);
  });

  it("K1539-API-007 種別の edit を持たないメンバーが作る：isError・403・行は増えない", async () => {
    const w = await fresh("権限なし 作る");
    const n0 = (await liveKinds(w)).length;
    failed(await call("create_ticket_kind", { name: "権限なし", color_key: "teal" }, apiAs(w.member)), 403);
    expect((await liveKinds(w)).length).toBe(n0);
  });

  it("K1539-API-008 種別を直す：名前と色が変わり、答えの data と DB が同じ・送らないひな形は変わらない", async () => {
    const w = await fresh("直す");
    const id = await s.kindId(w, "課題");
    const before = await s.one("select coalesce(body_template::text, 'null') as id from ticket_kinds where id = $1", [
      id,
    ]);
    const data = ok(
      await call("update_ticket_kind", { id, name: "不具合", color_key: "coral" }, apiAs(w.admin)),
    ) as Json;
    expect([data["id"], data["name"], data["color_key"]]).toEqual([id, "不具合", "coral"]);
    expect((await liveKinds(w)).find((k) => k.id === id)).toMatchObject({ name: "不具合", color_key: "coral" });
    expect(
      await s.one("select coalesce(body_template::text, 'null') as id from ticket_kinds where id = $1", [id]),
    ).toBe(before);
  });

  it("K1539-API-009 別の会社の種別を直す：isError・404 E-PAGE-001・文「見つかりませんでした。消されたか、見る権限が無いかもしれません」・相手の行は変わらない", async () => {
    const theirs = await s.kindId(A, "会議");
    const text = failed(
      await call("update_ticket_kind", { id: theirs, name: "のっとり" }, apiAs(B.admin)),
      404,
      "E-PAGE-001",
    );
    expect(text).toBe("見つかりませんでした。消されたか、見る権限が無いかもしれません");
    expect((await liveKinds(A)).find((k) => k.id === theirs)?.name).toBe("会議");
  });

  it("K1539-API-010 id だけで直す（変える欄なし）：isError・422・行は変わらない", async () => {
    const w = await fresh("空の直し");
    const before = await liveKinds(w);
    failed(await call("update_ticket_kind", { id: before[0]!.id }, apiAs(w.admin)), 422);
    expect(await liveKinds(w)).toEqual(before);
  });

  it("K1539-API-011 使っていない種別を消す：答えの data.id・DB に消した印・種別を読む道具に出ない", async () => {
    const w = await fresh("消す");
    const id = await s.newKind(w, "使わない");
    const data = ok(await call("delete_ticket_kind", { id }, apiAs(w.admin))) as Json;
    expect(data["id"]).toBe(id);
    expect(await s.n("select count(*) n from ticket_kinds where id = $1 and deleted_at is not null", [id])).toBe(1);
    expect(ids(ok(await call("list_ticket_kinds", {}, apiAs(w.member))))).not.toContain(id);
  });

  it("K1539-API-012 チケットが使っている種別を消す：isError・409 E-KND-003・文「この種別を使っているチケットがあるので、消せません」・消えない", async () => {
    const w = await fresh("使っている");
    const id = await s.newKind(w, "使っている");
    await s.ticket(w, { kindId: id });
    const text = failed(await call("delete_ticket_kind", { id }, apiAs(w.admin)), 409, "E-KND-003");
    expect(text).toBe("この種別を使っているチケットがあるので、消せません");
    expect(await s.n("select count(*) n from ticket_kinds where id = $1 and deleted_at is null", [id])).toBe(1);
  });

  it("K1539-API-013 最後の 1 つの種別を消す：isError・409 E-KND-005・文「最後の 1 つの種別は消せません」・1 つ残る", async () => {
    const w = await fresh("最後");
    const all = await liveKinds(w);
    await s.f.admin.query("update ticket_kinds set deleted_at = now() where tenant_id = $1 and id <> $2", [
      w.tenantId,
      all[0]!.id,
    ]);
    const text = failed(await call("delete_ticket_kind", { id: all[0]!.id }, apiAs(w.admin)), 409, "E-KND-005");
    expect(text).toBe("最後の 1 つの種別は消せません");
    expect((await liveKinds(w)).map((k) => k.id)).toEqual([all[0]!.id]);
  });

  it("K1539-API-014 種別の edit を持たないメンバーが消す：isError・403・消えない", async () => {
    const w = await fresh("権限なし 消す");
    const id = await s.newKind(w, "残る");
    failed(await call("delete_ticket_kind", { id }, apiAs(w.member)), 403);
    expect(await s.n("select count(*) n from ticket_kinds where id = $1 and deleted_at is null", [id])).toBe(1);
  });

  it("K1539-API-015 種別を並べる：渡した逆の順になり、答えの data の並びと DB の並びが同じ", async () => {
    const w = await fresh("並べる");
    const want = (await liveKinds(w)).map((k) => k.id).reverse();
    const data = ok(await call("reorder_ticket_kinds", { kind_ids: want }, apiAs(w.admin)));
    expect(ids(data)).toEqual(want);
    expect((await liveKinds(w)).map((k) => k.id)).toEqual(want);
  });

  it("K1539-API-016 並びが古い（読んだ後に 1 つ足された）：isError・409 E-KND-004・文「並びが古くなっています。開き直してください」・並びは変わらない", async () => {
    const w = await fresh("古い並び");
    const read = ids(ok(await call("list_ticket_kinds", {}, apiAs(w.member))));
    await s.newKind(w, "あとから", 99);
    const before = (await liveKinds(w)).map((k) => k.id);
    const text = failed(
      await call("reorder_ticket_kinds", { kind_ids: [...read].reverse() }, apiAs(w.admin)),
      409,
      "E-KND-004",
    );
    expect(text).toBe("並びが古くなっています。開き直してください");
    expect((await liveKinds(w)).map((k) => k.id)).toEqual(before);
  });

  it("K1539-API-017 種別の edit を持たないメンバーが並べる：isError・403・並びは変わらない", async () => {
    const w = await fresh("権限なし 並べる");
    const before = (await liveKinds(w)).map((k) => k.id);
    failed(await call("reorder_ticket_kinds", { kind_ids: [...before].reverse() }, apiAs(w.member)), 403);
    expect((await liveKinds(w)).map((k) => k.id)).toEqual(before);
  });
});

describe("ひな形の新しい版（list_kind_template_updates・apply_kind_template_update）", () => {
  const row = {
    id: randomUUID(),
    part: "kind",
    part_name: "種別",
    from_version: 1,
    to_version: 2,
    released_at: "2026-12-06T00:00:00+09:00",
    diffs: [{ key: "meeting", change: "change" }],
  };

  it("K1539-API-018 届いた版を読む：listKindTemplateUpdates を 1 回呼び、口の data をそのまま返す", async () => {
    const r = record(reply(200, { data: [row], meta: {} }));
    expect(ok(await call("list_kind_template_updates", {}, r.api))).toEqual([row]);
    expect(r.calls.map((c) => c.op)).toEqual(["listKindTemplateUpdates"]);
    expect(queryOf(r.calls[0]!)).toEqual({});
  });

  it("K1539-API-019 tenant_distributions の view を持たないメンバーが読む：isError・403", async () => {
    failed(await call("list_kind_template_updates", {}, apiAs(A.member)), 403);
  });

  it("K1539-API-020 版を取り込む：applyKindTemplateUpdate に道の id と体 { choice } だけを渡し、口の data をそのまま返す", async () => {
    const r = record(reply(200, { data: row, meta: {} }));
    expect(ok(await call("apply_kind_template_update", { id: row.id, choice: "keep" }, r.api))).toEqual(row);
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0]!.op).toBe("applyKindTemplateUpdate");
    expect(r.calls[0]!.a.params).toEqual({ id: row.id });
    expect(r.calls[0]!.a.body).toEqual({ choice: "keep" });
  });

  it("K1539-API-021 もう選んだ版を取り込む：口の 409 E-OPS-025 を isError で返し、文「この版はもう選んであります。別の版を選んでください」", async () => {
    const r = record(
      reply(409, {
        error: "conflict",
        code: "E-OPS-025",
        message: "この版はもう選んであります。別の版を選んでください",
      }),
    );
    const text = failed(
      await call("apply_kind_template_update", { id: row.id, choice: "change" }, r.api),
      409,
      "E-OPS-025",
    );
    expect(text).toBe("この版はもう選んであります。別の版を選んでください");
    expect(r.calls).toHaveLength(1);
  });

  it("K1539-API-022 tenant_distributions の edit を持たないメンバーが取り込む：isError・403・会社の配るものの選びは変わらない", async () => {
    const w = await fresh("取り込み 権限なし");
    const q =
      "select coalesce(string_agg(coalesce(chosen, '-') || ':' || coalesce(version_in_use::text, '-'), ',' order by id), '') as id from tenant_distributions where tenant_id = $1";
    const before = await s.one(q, [w.tenantId]);
    failed(await call("apply_kind_template_update", { id: randomUUID(), choice: "change" }, apiAs(w.member)), 403);
    expect(await s.one(q, [w.tenantId])).toBe(before);
  });
});

describe("項目（list・create・update・delete・reorder）", () => {
  const mkField = async (w: World, name: string, kindIds: string[], extra: Record<string, unknown> = {}) =>
    ok(
      await call(
        "create_ticket_field",
        { name, field_type: "short_text", kind_ids: kindIds, ...extra },
        apiAs(w.admin),
      ),
    ) as Json;

  it("K1539-API-023 種別を渡して項目を読む：listTicketFields に kind_id を付けて呼び、その種別の項目だけ・同じ人が口で読んだ data と同じ", async () => {
    const w = await fresh("項目 種別で読む");
    const task = await s.kindId(w, "タスク");
    const issue = await s.kindId(w, "課題");
    const f1 = await mkField(w, "見積額", [task]);
    const f2 = await mkField(w, "再現手順", [issue]);
    const calls: Called[] = [];
    const data = ok(await call("list_ticket_fields", { kind_id: task }, apiAs(w.member, calls)));
    expect(data).toEqual(await direct(w.member, `/ticket-fields?kind_id=${task}`));
    expect(ids(data)).toContain(f1["id"]);
    expect(ids(data)).not.toContain(f2["id"]);
    expect(calls.map((c) => c.op)).toEqual(["listTicketFields"]);
    expect(queryOf(calls[0]!)).toEqual({ kind_id: task });
  });

  it("K1539-API-024 種別を渡さず項目を読む（管理者）：listTicketFieldMaster を呼び、全部の種別の項目・口のマスタの data と同じ", async () => {
    const w = await fresh("項目 全部");
    const f1 = await mkField(w, "見積額", [await s.kindId(w, "タスク")]);
    const f2 = await mkField(w, "再現手順", [await s.kindId(w, "課題")]);
    const calls: Called[] = [];
    const data = ok(await call("list_ticket_fields", {}, apiAs(w.admin, calls)));
    expect(data).toEqual(await direct(w.admin, "/ticket-field-master"));
    expect(ids(data)).toEqual(expect.arrayContaining([f1["id"], f2["id"]]));
    expect(calls.map((c) => c.op)).toEqual(["listTicketFieldMaster"]);
  });

  it("K1539-API-025 種別を渡さず項目を読む（custom_fields の edit を持たないメンバー）：isError・403", async () => {
    failed(await call("list_ticket_fields", {}, apiAs(A.member)), 403);
  });

  it("K1539-API-026 選ぶ型の項目を作る：答えの data に型・選ぶ物の名前（送った順）・種別・DB に 1 行", async () => {
    const w = await fresh("項目 作る");
    const task = await s.kindId(w, "タスク");
    const n0 = (await liveFields(w)).length;
    const data = await mkField(w, "重さ", [task], {
      field_type: "select",
      required: true,
      options: [{ name: "軽い" }, { name: "重い" }],
    });
    expect(data["field_type"]).toBe("select");
    expect((data["options"] as { name: string }[]).map((o) => o.name)).toEqual(["軽い", "重い"]);
    expect(data["kind_ids"]).toEqual([task]);
    const live = await liveFields(w);
    expect(live.length).toBe(n0 + 1);
    expect(live.find((f) => f.id === data["id"])).toMatchObject({ name: "重さ", field_type: "select" });
  });

  it("K1539-API-027 同じ名前の項目：isError・409 E-FMS-001・文「同じ名前の項目がすでにあります」・行は増えない", async () => {
    const w = await fresh("項目 同じ名前");
    const task = await s.kindId(w, "タスク");
    await mkField(w, "顧客名", [task]);
    const n1 = (await liveFields(w)).length;
    const text = failed(
      await call("create_ticket_field", { name: "顧客名", field_type: "short_text", kind_ids: [task] }, apiAs(w.admin)),
      409,
      "E-FMS-001",
    );
    expect(text).toBe("同じ名前の項目がすでにあります");
    expect((await liveFields(w)).length).toBe(n1);
  });

  it("K1539-API-028 選ぶ物の名前が重なる：isError・409 E-FMS-004・文「同じ名前の選ぶ物があります」・行は増えない", async () => {
    const w = await fresh("項目 選ぶ物の重なり");
    const n0 = (await liveFields(w)).length;
    const text = failed(
      await call(
        "create_ticket_field",
        {
          name: "大きさ",
          field_type: "select",
          kind_ids: [await s.kindId(w, "タスク")],
          options: [{ name: "大" }, { name: " 大 " }],
        },
        apiAs(w.admin),
      ),
      409,
      "E-FMS-004",
    );
    expect(text).toBe("同じ名前の選ぶ物があります");
    expect((await liveFields(w)).length).toBe(n0);
  });

  it("K1539-API-029 custom_fields の edit を持たないメンバーが作る：isError・403・行は増えない", async () => {
    const w = await fresh("項目 権限なし 作る");
    const n0 = (await liveFields(w)).length;
    failed(
      await call(
        "create_ticket_field",
        { name: "権限なし", field_type: "short_text", kind_ids: [await s.kindId(w, "タスク")] },
        apiAs(w.member),
      ),
      403,
    );
    expect((await liveFields(w)).length).toBe(n0);
  });

  it("K1539-API-030 項目を直す：名前と必須が変わり、答えの data と DB が同じ・送らない型は変わらない", async () => {
    const w = await fresh("項目 直す");
    const f = await mkField(w, "担当窓口", [await s.kindId(w, "タスク")]);
    const data = ok(
      await call("update_ticket_field", { id: f["id"], name: "先方の窓口", required: true }, apiAs(w.admin)),
    ) as Json;
    expect([data["id"], data["name"], data["required"], data["field_type"]]).toEqual([
      f["id"],
      "先方の窓口",
      true,
      "short_text",
    ]);
    expect((await liveFields(w)).find((x) => x.id === f["id"])).toMatchObject({
      name: "先方の窓口",
      field_type: "short_text",
    });
  });

  it("K1539-API-031 選ぶ型でない項目に選ぶ物だけを送る：isError・409 E-FMS-005・文「選ぶ型でない項目には、選ぶ物を付けられません」・変わらない", async () => {
    const w = await fresh("項目 選ぶ物だけ");
    const f = await mkField(w, "メモ", [await s.kindId(w, "タスク")]);
    const text = failed(
      await call("update_ticket_field", { id: f["id"], options: [{ name: "A" }] }, apiAs(w.admin)),
      409,
      "E-FMS-005",
    );
    expect(text).toBe("選ぶ型でない項目には、選ぶ物を付けられません");
    expect((await liveFields(w)).find((x) => x.id === f["id"])).toMatchObject({ field_type: "short_text" });
  });

  it("K1539-API-032 値が入っている項目の型を変える：isError・409 E-FMS-002・文「値が入っている項目は、型を変えられません」・型は変わらない", async () => {
    const w = await fresh("項目 型");
    const task = await s.kindId(w, "タスク");
    const f = await mkField(w, "件数", [task]);
    const ticket = await s.ticket(w, { kindId: task });
    await s.f.admin.query(
      "insert into ticket_field_values (tenant_id, ticket_id, field_id, value) values ($1, $2, $3, to_jsonb('3'::text))",
      [w.tenantId, ticket, f["id"]],
    );
    const text = failed(
      await call("update_ticket_field", { id: f["id"], field_type: "number" }, apiAs(w.admin)),
      409,
      "E-FMS-002",
    );
    expect(text).toBe("値が入っている項目は、型を変えられません");
    expect((await liveFields(w)).find((x) => x.id === f["id"])).toMatchObject({ field_type: "short_text" });
  });

  it("K1539-API-033 別の会社の項目を直す・消す：isError・404 E-PAGE-001・相手の項目は名前も生きているのも変わらない", async () => {
    const theirs = await mkField(A, `A の項目 ${randomUUID().slice(0, 6)}`, [await s.kindId(A, "タスク")]);
    failed(
      await call("update_ticket_field", { id: theirs["id"], name: "のっとり" }, apiAs(B.admin)),
      404,
      "E-PAGE-001",
    );
    failed(await call("delete_ticket_field", { id: theirs["id"] }, apiAs(B.admin)), 404, "E-PAGE-001");
    expect((await liveFields(A)).find((x) => x.id === theirs["id"])?.name).toBe(theirs["name"]);
  });

  it("K1539-API-034 項目を消す：答えの data.id・DB に消した印・種別を渡さない読みに出ない", async () => {
    const w = await fresh("項目 消す");
    const f = await mkField(w, "古い欄", [await s.kindId(w, "タスク")]);
    const data = ok(await call("delete_ticket_field", { id: f["id"] }, apiAs(w.admin))) as Json;
    expect(data["id"]).toBe(f["id"]);
    expect(await s.n("select count(*) n from custom_fields where id = $1 and deleted_at is not null", [f["id"]])).toBe(
      1,
    );
    expect(ids(ok(await call("list_ticket_fields", {}, apiAs(w.admin))))).not.toContain(f["id"]);
  });

  it("K1539-API-035 custom_fields の edit を持たないメンバーが消す：isError・403・消えない", async () => {
    const w = await fresh("項目 権限なし 消す");
    const f = await mkField(w, "残る欄", [await s.kindId(w, "タスク")]);
    failed(await call("delete_ticket_field", { id: f["id"] }, apiAs(w.member)), 403);
    expect(await s.n("select count(*) n from custom_fields where id = $1 and deleted_at is null", [f["id"]])).toBe(1);
  });

  it("K1539-API-036 項目を並べる：渡した逆の順になり、答えの data の並びと DB の並びが同じ", async () => {
    const w = await fresh("項目 並べる");
    const task = await s.kindId(w, "タスク");
    await mkField(w, "一", [task]);
    await mkField(w, "二", [task]);
    const want = (await liveFields(w)).map((f) => f.id).reverse();
    const data = ok(await call("reorder_ticket_fields", { field_ids: want }, apiAs(w.admin)));
    expect(ids(data)).toEqual(want);
    expect((await liveFields(w)).map((f) => f.id)).toEqual(want);
  });

  it("K1539-API-037 並びが今の項目と合わない（1 つ足りない）：isError・409 E-FMS-003・文「並びが今の項目と合いません」・並びは変わらない", async () => {
    const w = await fresh("項目 古い並び");
    const task = await s.kindId(w, "タスク");
    await mkField(w, "一", [task]);
    await mkField(w, "二", [task]);
    const before = (await liveFields(w)).map((f) => f.id);
    const text = failed(
      await call("reorder_ticket_fields", { field_ids: before.slice(1) }, apiAs(w.admin)),
      409,
      "E-FMS-003",
    );
    expect(text).toBe("並びが今の項目と合いません");
    expect((await liveFields(w)).map((f) => f.id)).toEqual(before);
  });
});

describe("失敗・ログイン・操作の揺れ", () => {
  it("K1539-API-038 種別の行を書く所で DB が落ちる：isError・503 E-PAGE-003・文は正本の字・行は増えない", async () => {
    const w = await fresh("落ちる");
    const n0 = (await liveKinds(w)).length;
    const fix = await s.breakWrites("ticket_kinds");
    let text = "";
    try {
      text = failed(
        await call("create_ticket_kind", { name: "落ちる", color_key: "teal" }, apiAs(w.admin)),
        503,
        "E-PAGE-003",
      );
    } finally {
      await fix();
    }
    expect(text).toBe("Kaname の調子が悪くなっています。運営が直しています。あなたの操作や PC の問題ではありません");
    expect((await liveKinds(w)).length).toBe(n0);
  });

  it("K1539-API-039 ログインなしで呼ぶ（口が 401）：isError・401・読み・書きとも何も返さない・書かない", async () => {
    const w = await fresh("ログインなし");
    const n0 = (await liveKinds(w)).length;
    const r = await call("list_ticket_kinds", {}, apiAs(null));
    failed(r, 401);
    expect(r.structuredContent?.["data"]).toBeUndefined();
    failed(await call("create_ticket_kind", { name: "誰か", color_key: "teal" }, apiAs(null)), 401);
    expect((await liveKinds(w)).length).toBe(n0);
  });

  it("K1539-API-040 口が 429（上限）：isError・429・道具は自分で呼び直さない（口を呼ぶのは 1 回）", async () => {
    const r = record(
      reply(429, { error: "rate_limited", code: "RATE_LIMITED", message: "少し待ってから", retry_after_sec: 30 }),
    );
    failed(await call("create_ticket_kind", { name: "上限", color_key: "teal" }, r.api), 429, "RATE_LIMITED");
    expect(r.calls).toHaveLength(1);
  });

  it("K1539-API-041 同じ名前の種別を 2 回同時に作る（Claude の言い直し）：1 つは作れ、1 つは E-KND-001・行は 1 つだけ", async () => {
    const w = await fresh("同時");
    const rs = await Promise.all([
      call("create_ticket_kind", { name: "二重", color_key: "amber" }, apiAs(w.admin)),
      call("create_ticket_kind", { name: "二重", color_key: "amber" }, apiAs(w.admin)),
    ]);
    expect(rs.filter((r) => !r.isError)).toHaveLength(1);
    const bad = rs.find((r) => r.isError)!;
    failed(bad, 409, "E-KND-001");
    expect((await liveKinds(w)).filter((k) => k.name === "二重")).toHaveLength(1);
  });
});
