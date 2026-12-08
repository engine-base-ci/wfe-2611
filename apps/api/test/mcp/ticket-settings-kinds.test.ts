// K-1539「MCP の道具（M14a・12 個）：チケットの設定 1」の単体の試験の 前半：道具の形と種別（本物の Postgres・本物の口の入口・偽のログイン）。
//   テストの名前の頭の行 ID は 11_tickets/K-1539.md の表の行に 1 対 1 で結ぶ（この本は K1539-TOOL-001〜005・K1539-API-001〜017・042・044）。
//   試験が決める道具の形と ApiCall の渡し方は mcp-settings.harness.ts の頭の書き。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENDPOINTS } from "@kaname/contracts";
import { COLOR_KEYS } from "../../src/features/F9/settings/kinds.js";
import { FIELD_TYPES } from "../../src/features/F4/ticket-fields/shape.js";
import type { Json, Settings, World } from "../features/F9/settings.harness.js";
import {
  apiAs,
  call,
  direct,
  failed,
  fresh,
  ids,
  liveKinds,
  MSG,
  NAMES,
  ok,
  queryOf,
  record,
  startMcpSettings,
  tool,
  tools,
  type Called,
  type Name,
} from "./mcp-settings.harness.js";

let s: Settings;
let A: World;
let B: World;
beforeAll(async () => {
  ({ s, A, B } = await startMcpSettings());
});
afterAll(async () => {
  await s?.close();
});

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
    const hints = Object.fromEntries((await tools()).map((t) => [t.name, [t.readOnly, t.destructive]]));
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
    const ops = Object.fromEntries((await tools()).map((t) => [t.name, [...t.operationIds]]));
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

  it("K1539-TOOL-005 入力の形（inputSchema）：物・知らない欄は断る・欄と必須がちょうど・色と型と選び方は enum・limit は整数・欄ごとに説明", async () => {
    const want: Record<Name, [string[], string[]]> = {
      list_ticket_kinds: [["cursor", "limit"], []],
      create_ticket_kind: [
        ["body_template", "color_key", "name"],
        ["color_key", "name"],
      ],
      update_ticket_kind: [["body_template", "color_key", "id", "name"], ["id"]],
      delete_ticket_kind: [["id"], ["id"]],
      reorder_ticket_kinds: [["kind_ids"], ["kind_ids"]],
      list_kind_template_updates: [["cursor", "limit"], []],
      apply_kind_template_update: [
        ["choice", "id"],
        ["choice", "id"],
      ],
      list_ticket_fields: [["cursor", "kind_id", "limit"], []],
      create_ticket_field: [
        ["description", "field_type", "kind_ids", "name", "options", "required"],
        ["field_type", "kind_ids", "name"],
      ],
      update_ticket_field: [["description", "field_type", "id", "kind_ids", "name", "options", "required"], ["id"]],
      delete_ticket_field: [["id"], ["id"]],
      reorder_ticket_fields: [["field_ids"], ["field_ids"]],
    };
    for (const n of NAMES) {
      const sc = (await tool(n)).inputSchema;
      expect([sc.type, sc.additionalProperties], n).toEqual(["object", false]);
      expect(Object.keys(sc.properties).sort(), n).toEqual(want[n][0]);
      expect([...(sc.required ?? [])].sort(), n).toEqual(want[n][1]);
      for (const [k, v] of Object.entries(sc.properties))
        expect((v.description ?? "").trim().length, `${n}.${k}`).toBeGreaterThan(0);
      // 識別子の欄は checkInput に任せる印として description に「uuid」（PM14 の決め P13 の足し）
      for (const k of ["id", "kind_id", "kind_ids", "field_ids"].filter((x) => x in sc.properties))
        expect(sc.properties[k]!.description ?? "", `${n}.${k} の印`).toMatch(/uuid/i);
    }
    const prop = async (n: Name, k: string) => (await tool(n)).inputSchema.properties[k]!;
    expect((await prop("create_ticket_kind", "color_key")).enum).toEqual([...COLOR_KEYS]);
    expect((await prop("update_ticket_kind", "color_key")).enum).toEqual([...COLOR_KEYS]);
    expect((await prop("create_ticket_field", "field_type")).enum).toEqual([...FIELD_TYPES]);
    expect((await prop("update_ticket_field", "field_type")).enum).toEqual([...FIELD_TYPES]);
    expect((await prop("apply_kind_template_update", "choice")).enum).toEqual(["change", "keep"]);
    for (const n of ["list_ticket_kinds", "list_kind_template_updates", "list_ticket_fields"] as const)
      expect([(await prop(n, "limit")).type, (await prop(n, "cursor")).type], n).toEqual(["integer", "string"]);
    for (const [n, k] of [
      ["reorder_ticket_kinds", "kind_ids"],
      ["reorder_ticket_fields", "field_ids"],
      ["create_ticket_field", "kind_ids"],
    ] as const)
      expect([(await prop(n, k)).type, (await prop(n, k)).items?.type], `${n}.${k}`).toEqual(["array", "string"]);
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
    const r = record(200, { data: [], meta: {} });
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

  it("K1539-API-009 別の会社の種別を直す：isError・404 E-PAGE-001・文「見つかりません（消されたか、見る権限がありません）」・相手の行は変わらない", async () => {
    const theirs = await s.kindId(A, "会議");
    const text = failed(
      await call("update_ticket_kind", { id: theirs, name: "のっとり" }, apiAs(B.admin)),
      404,
      "E-PAGE-001",
    );
    expect(text).toBe(MSG.notFound);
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

describe("権限の変わり目", () => {
  const grant = (w: World, who: string): Promise<unknown> =>
    s.f.admin.query(
      "insert into permissions (tenant_id, grantee_member_id, target_kind_id, ability_id, scope_id) values ($1, $2, 'ticket_kinds', 'edit', null)",
      [w.tenantId, who],
    );

  it("K1539-API-042 種別の edit を外した直後に作る（同じログインのまま）：isError・403・行は増えない", async () => {
    const w = await fresh("権限を外す");
    ok(await call("create_ticket_kind", { name: "外す前", color_key: "teal" }, apiAs(w.admin)));
    await s.f.admin.query(
      "delete from permissions where tenant_id = $1 and grantee_member_id = $2 and target_kind_id = 'ticket_kinds'",
      [w.tenantId, w.admin.id],
    );
    const n1 = (await liveKinds(w)).length;
    failed(await call("create_ticket_kind", { name: "外した後", color_key: "teal" }, apiAs(w.admin)), 403);
    expect((await liveKinds(w)).length).toBe(n1);
  });

  it("K1539-API-044 種別の edit を付けた直後に作る（入り直さない）：前は 403・付けた後は作れて行が 1 増える", async () => {
    const w = await fresh("権限を付ける");
    failed(await call("create_ticket_kind", { name: "付ける前", color_key: "teal" }, apiAs(w.member)), 403);
    await grant(w, w.member.id);
    const n0 = (await liveKinds(w)).length;
    const data = ok(await call("create_ticket_kind", { name: "付けた後", color_key: "teal" }, apiAs(w.member))) as Json;
    expect(data["name"]).toBe("付けた後");
    expect((await liveKinds(w)).length).toBe(n0 + 1);
  });
});
