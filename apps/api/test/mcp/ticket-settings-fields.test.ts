// K-1539「MCP の道具（M14a・12 個）：チケットの設定 1」の単体の試験の 後半：ひな形の新しい版・項目・失敗（本物の Postgres・本物の口の入口・偽のログイン）。
//   テストの名前の頭の行 ID は 11_tickets/K-1539.md の表の行に 1 対 1 で結ぶ（この本は K1539-API-018〜041・043）。
//   試験が決める道具の形と ApiCall の渡し方は mcp-settings.harness.ts の頭の書き。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import type { Json, Settings, World } from "../features/F9/settings.harness.js";
import {
  apiAs,
  call,
  direct,
  failed,
  fresh,
  ids,
  liveFields,
  liveKinds,
  ok,
  queryOf,
  record,
  MSG,
  startMcpSettings,
  type Called,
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
    const r = record(200, { data: [row], meta: {} });
    expect(ok(await call("list_kind_template_updates", {}, r.api))).toEqual([row]);
    expect(r.calls.map((c) => c.op)).toEqual(["listKindTemplateUpdates"]);
    expect(queryOf(r.calls[0]!)).toEqual({});
  });

  it("K1539-API-019 tenant_distributions の view を持たないメンバーが読む：isError・403", async () => {
    failed(await call("list_kind_template_updates", {}, apiAs(A.member)), 403);
  });

  it("K1539-API-020 版を取り込む：applyKindTemplateUpdate に道の id と体 { choice } だけを渡し、口の data をそのまま返す", async () => {
    const r = record(200, { data: row, meta: {} });
    expect(ok(await call("apply_kind_template_update", { id: row.id, choice: "keep" }, r.api))).toEqual(row);
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0]!.op).toBe("applyKindTemplateUpdate");
    expect(r.calls[0]!.a.params).toEqual({ id: row.id });
    expect(r.calls[0]!.a.body).toEqual({ choice: "keep" });
  });

  it("K1539-API-021 もう選んだ版を取り込む：口の 409 E-OPS-025 を isError で返し、文「この版はもう選んであります。別の版を選んでください」", async () => {
    const r = record(409, {
      error: "conflict",
      code: "E-OPS-025",
      message: "この版はもう選んであります。別の版を選んでください",
    });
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
    expect(text).toBe("同じ名前の追加項目がすでにあります");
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
    expect(text).toBe("選ぶ型でない追加項目には、選ぶ物を付けられません");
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
    expect(text).toBe("値が入っている追加項目は、型を変えられません");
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
    expect(text).toBe("並びが今の追加項目と合いません");
    expect((await liveFields(w)).map((f) => f.id)).toEqual(before);
  });
});

describe("失敗・ログイン・操作の揺れ", () => {
  it("K1539-API-038 種別の行を書く所で DB が落ちる：isError・503 E-PAGE-003・文は K-1516 の写しの字（E-PAGE-003 つき）・行は増えない", async () => {
    const w = await fresh("落ちる");
    const n0 = (await liveKinds(w)).length;
    const fix = await s.breakWrites("ticket_kinds");
    const r = await call("create_ticket_kind", { name: "落ちる", color_key: "teal" }, apiAs(w.admin)).finally(fix);
    expect(failed(r, 503, "E-PAGE-003")).toBe(MSG.down);
    expect((await liveKinds(w)).length).toBe(n0);
  });

  it("K1539-API-039 ログインなしで呼ぶ（口が 401）：isError・401・読み・書きとも何も返さない・書かない", async () => {
    const w = await fresh("ログインなし");
    const n0 = (await liveKinds(w)).length;
    const r = await call("list_ticket_kinds", {}, apiAs(null));
    expect(failed(r, 401)).toBe(MSG.unauthorized);
    expect(r.structuredContent?.["data"]).toBeUndefined();
    failed(await call("create_ticket_kind", { name: "誰か", color_key: "teal" }, apiAs(null)), 401);
    expect((await liveKinds(w)).length).toBe(n0);
  });

  it("K1539-API-040 口が 429（上限）：isError・429・道具は自分で呼び直さない（口を呼ぶのは 1 回）", async () => {
    const r = record(429, {
      error: "rate_limited",
      code: "RATE_LIMITED",
      message: "少し待ってから",
      retry_after_sec: 30,
    });
    const text = failed(
      await call("create_ticket_kind", { name: "上限", color_key: "teal" }, r.api),
      429,
      "RATE_LIMITED",
    );
    expect(text).toBe(MSG.busy);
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

describe("一覧に混ざらない", () => {
  it("K1539-API-043 別の会社の種別・項目は、種別を読む・項目を読む（種別あり・なし）の答えにも件数にも出ない", async () => {
    const mark = randomUUID().slice(0, 6);
    const aKind = await s.newKind(A, `A だけ ${mark}`, 80);
    const aField = (await call(
      "create_ticket_field",
      { name: `A だけの項目 ${mark}`, field_type: "short_text", kind_ids: [await s.kindId(A, "タスク")] },
      apiAs(A.admin),
    )) as { structuredContent?: Record<string, unknown> };
    const aFieldId = (aField.structuredContent?.["data"] as Json)["id"];
    const kinds = ids(ok(await call("list_ticket_kinds", {}, apiAs(B.admin))));
    expect(kinds).not.toContain(aKind);
    expect(kinds.length).toBe((await liveKinds(B)).length);
    const master = ids(ok(await call("list_ticket_fields", {}, apiAs(B.admin))));
    expect(master).not.toContain(aFieldId);
    expect(master.length).toBe((await liveFields(B)).length);
    const ofTask = ids(ok(await call("list_ticket_fields", { kind_id: await s.kindId(B, "タスク") }, apiAs(B.member))));
    expect(ofTask).not.toContain(aFieldId);
    await s.f.admin.query("update ticket_kinds set deleted_at = now() where id = $1", [aKind]);
  });
});
