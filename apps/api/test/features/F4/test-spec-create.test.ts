// K-434「テスト仕様を読む・足す口（listTestSpecs・createTestSpec）と、①の判定の型の一覧」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K434-API-…）は 11_tickets/K-434.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形（土台 test-spec.harness.ts の頭にも書いた）:
//   listTestSpecs   GET  /api/v1/tickets/:id/test-specs  200 { data: TestSpec[], meta: { limit, judge_types: [{ key, label }], can_edit } }
//     並びは作った順（created_at・id）。消した行は出さない。OFF の行（off_reason あり）も出す。完了後・読むだけの人は読めて can_edit が false
//   createTestSpec  POST /api/v1/tickets/:id/test-specs  201 { data: TestSpec }
//     体 { check_kind, title, judge_type?, params? }（strict）。ticket_id は道から決める。OFF の理由・版・id は体に入れさせない（足したときは ON・版 1）
//     check_kind は machine（①）・ai（②）・human（③）。①は judge_type が 8 つの名前のどれかで params が型ごとの最小限の形。②③は judge_type なし・params は空
//     title は前後の空白を落として 1〜200 字（落とす前の長さが 200 を超えれば 422）。チケットが完了なら 409・E-SPEC-001、消されていれば 404
//   422 の details は { field, message }：title・check_kind・judge_type・params のどれか
// 判定の型の名前（D-125.80・D-150.10。決定ログは「7 つ」と書くが数えると 8 つ）：
//   required_field 必須の欄／number_calc 数値の一致と計算／date_range 日付の前後と範囲／registry_match 登録値との照合／
//   word_list 禁止語と必須語／format 形式／size 文字数と添付／compare 他の成果物や前回との一致
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { BARE, bareKeys, setupSpecs, type Json, type SpecRow, type World } from "./test-spec.harness.js";

const h = setupSpecs(["test-specs-create"]);

const KEYS = [
  "check_kind",
  "created_at",
  "created_by",
  "deleted_at",
  "id",
  "judge_type",
  "off_reason",
  "params",
  "tenant_id",
  "ticket_id",
  "title",
  "updated_at",
  "updated_by",
  "version",
];
const JUDGE_KEYS = [
  "required_field",
  "number_calc",
  "date_range",
  "registry_match",
  "word_list",
  "format",
  "size",
  "compare",
];
const LABELS = [
  "必須の欄",
  "数値の一致と計算",
  "日付の前後と範囲",
  "登録値との照合",
  "禁止語と必須語",
  "形式",
  "文字数と添付",
  "他の成果物や前回との一致",
];
/** 型ごとの最小限の形（通る例と通らない例） */
const PARAMS_OK: Record<string, Record<string, unknown>> = {
  required_field: { target: "purpose" },
  number_calc: { target: "amount", expected: 1000 },
  date_range: { target: "due", after: "2026-01-01" },
  registry_match: { target: "customer", registry: "customers" },
  word_list: { target: "body", forbidden: ["至急"] },
  format: { target: "mail", format: "email" },
  size: { target: "body", max_chars: 2000 },
  compare: { target: "amount", against: "previous" },
};
const PARAMS_BAD: [string, Record<string, unknown>][] = [
  ["required_field", {}],
  ["required_field", { target: "" }],
  ["required_field", { target: "purpose", extra: 1 }],
  ["number_calc", { target: "amount" }],
  ["date_range", { target: "due" }],
  ["date_range", { target: "due", after: "2026/01/01" }],
  ["registry_match", { target: "customer" }],
  ["word_list", { target: "body" }],
  ["word_list", { target: "body", forbidden: [] }],
  ["format", { target: "mail" }],
  ["size", { target: "body" }],
  ["size", { target: "body", max_chars: 0 }],
  ["compare", { target: "amount", against: "other" }],
];

let w: World; // 会社 A
let wb: World; // 会社 B（別の会社）
const fieldsOf = (j: Json): string[] => ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
const listPath = (id: string) => `/tickets/${id}/test-specs`;
const add = (who: World["writer"] | null, ticketId: string, body: unknown, headers?: Record<string, string>) =>
  h.call(who, "POST", listPath(ticketId), { body, ...(headers ? { headers } : {}) });
const human = (title = "請求書の宛名を確かめる") => ({ check_kind: "human", title });

beforeAll(async () => {
  w = await h.world("K434 会社 A");
  wb = await h.world("K434 会社 B");
}, 60_000);

describe("K-434 テスト仕様を読む（listTestSpecs）", () => {
  it("K434-API-001 一覧：作った順・消した行と別のチケットの行は出ない・OFF の行は出る・鍵はちょうど 14", async () => {
    const t = await h.ticket(w);
    const other = await h.ticket(w);
    const a = await h.seed(t.id, { title: "最初" });
    const b = await h.seed(t.id, { title: "OFF の行", off_reason: "今回は手で見る" });
    await h.seed(t.id, { title: "消した行", deleted: true });
    const c = await h.seed(t.id, { check_kind: "machine", judge_type: "required_field", params: { target: "purpose" } });
    await h.seed(other.id, { title: "別のチケットの行" });
    const r = await h.call(w.writer, "GET", listPath(t.id));
    expect(r.status, await r.clone().text()).toBe(200);
    const j = await h.json(r);
    const data = j.data as SpecRow[];
    expect(data.map((x) => x.id)).toEqual([a.id, b.id, c.id]);
    expect(Object.keys(data[0]!).sort()).toEqual(KEYS);
    expect(data[1]!.off_reason).toBe("今回は手で見る");
    expect(data[2]!.params).toEqual({ target: "purpose" });
    expect(r.headers.get("cache-control") ?? "").toContain("no-store");
  });

  it("K434-API-002 一覧の meta：判定の型の 8 つ（名前と言い方・決まった並び）と can_edit・limit", async () => {
    const t = await h.ticket(w);
    const j = await h.json(await h.call(w.writer, "GET", listPath(t.id)));
    const meta = j.meta as { judge_types: { key: string; label: string }[]; can_edit: boolean; limit: number };
    expect(meta.judge_types.map((x) => x.key)).toEqual(JUDGE_KEYS);
    expect(meta.judge_types.map((x) => x.label)).toEqual(LABELS);
    expect(meta.can_edit).toBe(true);
    expect(typeof meta.limit).toBe("number");
    expect(j.data).toEqual([]); // 0 件でも meta は付く
  });

  it("K434-API-003 読むだけの人：200 で読め、can_edit は false（書けるかは口の答えで決める）", async () => {
    const t = await h.ticket(w);
    await h.seed(t.id, { title: "読める行" });
    const r = await h.call(w.viewer, "GET", listPath(t.id));
    expect(r.status).toBe(200);
    const j = await h.json(r);
    expect((j.data as SpecRow[]).length).toBe(1);
    expect((j.meta as { can_edit: boolean }).can_edit).toBe(false);
  });

  it("K434-API-004 完了した後：200 で読め、can_edit は false", async () => {
    const t = await h.ticket(w);
    await h.seed(t.id, { title: "完了前に足した行" });
    await h.finish(t.id);
    const r = await h.call(w.writer, "GET", listPath(t.id));
    expect(r.status).toBe(200);
    const j = await h.json(r);
    expect((j.data as SpecRow[]).length).toBe(1);
    expect((j.meta as { can_edit: boolean }).can_edit).toBe(false);
  });

  it("K434-API-005 見えない・無い・消された・別の会社：どれも 404（在るかを漏らさない）", async () => {
    const t = await h.ticket(w);
    await h.seed(t.id);
    const gone = await h.ticket(w);
    await h.removeTicket(gone.id);
    for (const [who, id, why] of [
      [w.stranger, t.id, "見えない人"],
      [wb.writer, t.id, "別の会社の人"],
      [w.writer, randomUUID(), "無い id"],
      [w.writer, gone.id, "消されたチケット"],
    ] as const) {
      const r = await h.call(who, "GET", listPath(id));
      expect(r.status, why).toBe(404);
      const j = await h.json(r);
      expect(j["error"], why).toBe("not_found");
      expect(bareKeys(j), `${why}：field・details・detail を付けない`).toEqual(BARE);
    }
  });

  it("K434-API-006 ログインしていない：401。読めない", async () => {
    const t = await h.ticket(w);
    const r = await h.call(null, "GET", listPath(t.id));
    expect(r.status).toBe(401);
  });

  it("K434-API-007 上限：1 分あたりの上限を超えた一覧は 429・retry_after_sec が付く", async () => {
    const t = await h.ticket(w);
    const me = await h.f.person(w.tenantId, w.rootScope, { name: "数える人", ticketAbility: "edit" });
    h.limit("listTestSpecs", 2);
    try {
      expect((await h.call(me, "GET", listPath(t.id))).status).toBe(200);
      expect((await h.call(me, "GET", listPath(t.id))).status).toBe(200);
      const r = await h.call(me, "GET", listPath(t.id));
      expect(r.status).toBe(429);
      expect(typeof (await h.json(r))["retry_after_sec"]).toBe("number");
    } finally {
      h.limit("listTestSpecs", 100_000);
    }
  });
});

describe("K-434 テスト仕様を足す（createTestSpec）", () => {
  it("K434-API-008 ① 機械を足す：201・鍵 14・版 1・ON・足した人・DB の行 1・証跡 1・別の GET の一覧に出る", async () => {
    const t = await h.ticket(w);
    const body = { check_kind: "machine", title: "目的が空でない", judge_type: "required_field", params: { target: "purpose" } };
    const r = await add(w.writer, t.id, body);
    expect(r.status, await r.clone().text()).toBe(201);
    const d = (await h.json(r)).data as SpecRow;
    expect(Object.keys(d).sort()).toEqual(KEYS);
    expect(d).toMatchObject({
      ticket_id: t.id,
      tenant_id: w.tenantId,
      check_kind: "machine",
      title: "目的が空でない",
      judge_type: "required_field",
      params: { target: "purpose" },
      version: 1,
      off_reason: null,
      deleted_at: null,
      created_by: w.writer.id,
      updated_by: w.writer.id,
    });
    const rows = await h.rows(t.id);
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ id: d.id, title: "目的が空でない", version: 1, off_reason: null });
    expect(await h.audits(w.tenantId, "test_spec.create", d.id)).toBe(1);
    const got = (await h.json(await h.call(w.writer, "GET", listPath(t.id)))).data as SpecRow[];
    expect(got.map((x) => x.id)).toEqual([d.id]);
  });

  it("K434-API-009 ② AI・③ 人：judge_type を送らない・null で送る・params を省く・空で送る、どれも 201（型なし・設定値は空）", async () => {
    const t = await h.ticket(w);
    const cases = [
      { check_kind: "ai", title: "AI が読んで違和感が無いか" },
      { check_kind: "human", title: "担当者が目で見る", judge_type: null },
      { check_kind: "human", title: "人 その 2", params: {} },
    ];
    for (const body of cases) {
      const r = await add(w.writer, t.id, body);
      expect(r.status, await r.clone().text()).toBe(201);
      const d = (await h.json(r)).data as SpecRow;
      expect(d.judge_type).toBeNull();
      expect(d.params).toEqual({});
      expect(d.check_kind).toBe(body.check_kind);
    }
    expect((await h.rows(t.id)).length).toBe(3);
  });

  it("K434-API-010 題名：前後の空白（全角も）は落として残す・200 字ちょうどは通り・201 字・空・空白だけは 422（欄 title）", async () => {
    const t = await h.ticket(w);
    const ok = await add(w.writer, t.id, human("　 前後に空白 　"));
    expect(ok.status).toBe(201);
    expect(((await h.json(ok)).data as SpecRow).title).toBe("前後に空白");
    expect((await add(w.writer, t.id, human("あ".repeat(200)))).status).toBe(201);
    for (const title of ["あ".repeat(201), "", "   ", "　\t　"]) {
      const r = await add(w.writer, t.id, human(title));
      expect(r.status, `題名「${title.slice(0, 4)}」`).toBe(422);
      const j = await h.json(r);
      expect(j["code"]).toBe("VALIDATION_ERROR");
      expect(fieldsOf(j)).toContain("title");
    }
    expect((await h.rows(t.id)).length).toBe(2);
  });

  it("K434-API-011 種類：machine・ai・human の外・欠け・数は 422（欄 check_kind）", async () => {
    const t = await h.ticket(w);
    for (const body of [
      { title: "種類なし" },
      { check_kind: "robot", title: "知らない種類" },
      { check_kind: "", title: "空の種類" },
      { check_kind: 1, title: "数の種類" },
      { check_kind: "MACHINE", title: "大文字" },
    ]) {
      const r = await add(w.writer, t.id, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      expect(fieldsOf(await h.json(r))).toContain("check_kind");
    }
    expect((await h.rows(t.id)).length).toBe(0);
  });

  it("K434-API-012 判定の型：① で無い・null・8 つの外は 422（欄 judge_type）。② ③ で型を送ると 422（欄 judge_type）", async () => {
    const t = await h.ticket(w);
    const bad: [Record<string, unknown>, string][] = [
      [{ check_kind: "machine", title: "型なし", params: { target: "x" } }, "judge_type"],
      [{ check_kind: "machine", title: "型 null", judge_type: null, params: { target: "x" } }, "judge_type"],
      [{ check_kind: "machine", title: "知らない型", judge_type: "magic", params: { target: "x" } }, "judge_type"],
      [{ check_kind: "machine", title: "型が大文字", judge_type: "REQUIRED_FIELD", params: { target: "x" } }, "judge_type"],
      [{ check_kind: "ai", title: "AI に型", judge_type: "required_field" }, "judge_type"],
      [{ check_kind: "human", title: "人に型", judge_type: "format", params: {} }, "judge_type"],
    ];
    for (const [body, field] of bad) {
      const r = await add(w.writer, t.id, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      expect(fieldsOf(await h.json(r))).toContain(field);
    }
    expect((await h.rows(t.id)).length).toBe(0);
  });

  it("K434-API-013 設定値：型ごとの最小限の形 8 つは通り、足りない・余る・形違い 13 通りは 422（欄 params）。② ③ の設定値は空だけ", async () => {
    const t = await h.ticket(w);
    for (const jt of JUDGE_KEYS) {
      const r = await add(w.writer, t.id, { check_kind: "machine", title: `型 ${jt}`, judge_type: jt, params: PARAMS_OK[jt] });
      expect(r.status, `${jt}: ${await r.clone().text()}`).toBe(201);
    }
    expect((await h.rows(t.id)).length).toBe(8);
    for (const [jt, params] of PARAMS_BAD) {
      const r = await add(w.writer, t.id, { check_kind: "machine", title: `悪い ${jt}`, judge_type: jt, params });
      expect(r.status, `${jt} ${JSON.stringify(params)}`).toBe(422);
      expect(fieldsOf(await h.json(r))).toContain("params");
    }
    for (const kind of ["ai", "human"]) {
      const r = await add(w.writer, t.id, { check_kind: kind, title: `${kind} に設定値`, params: { target: "x" } });
      expect(r.status).toBe(422);
      expect(fieldsOf(await h.json(r))).toContain("params");
    }
    expect((await h.rows(t.id)).length, "悪い物は 1 行も増えない").toBe(8);
  });

  it("K434-API-014 体に入れさせない欄（ticket_id・id・version・off_reason・tenant_id・deleted_at・知らない欄）は 422。行は増えない", async () => {
    const t = await h.ticket(w);
    const other = await h.ticket(w);
    for (const extra of [
      { ticket_id: other.id },
      { id: randomUUID() },
      { version: 5 },
      { off_reason: "最初から OFF" },
      { tenant_id: wb.tenantId },
      { deleted_at: "2026-01-01T00:00:00Z" },
      { created_by: w.viewer.id },
      { unknown_field: 1 },
    ]) {
      const r = await add(w.writer, t.id, { ...human(), ...extra });
      expect(r.status, JSON.stringify(extra)).toBe(422);
    }
    expect((await h.rows(t.id)).length).toBe(0);
    expect((await h.rows(other.id)).length).toBe(0);
  });

  it("K434-API-015 足せない人：読むだけ 403・見えない 404・別の会社 404・消されたチケット 404・ログインなし 401。行も証跡も増えない", async () => {
    const t = await h.ticket(w);
    const gone = await h.ticket(w);
    await h.removeTicket(gone.id);
    const auditsBefore = await h.audits(w.tenantId, "test_spec.create");
    const cases: [World["writer"] | null, string, number][] = [
      [w.viewer, t.id, 403],
      [w.stranger, t.id, 404],
      [wb.writer, t.id, 404],
      [w.writer, gone.id, 404],
      [null, t.id, 401],
    ];
    for (const [who, id, status] of cases) {
      const r = await add(who, id, human());
      expect(r.status, `${who?.id ?? "未ログイン"}`).toBe(status);
    }
    expect((await h.rows(t.id)).length).toBe(0);
    expect((await h.rows(gone.id)).length).toBe(0);
    expect(await h.audits(w.tenantId, "test_spec.create"), "証跡も増えない").toBe(auditsBefore);
  });

  it("K434-API-016 完了した後：足せない 409・E-SPEC-001。行も証跡も増えない（読むのは 200）", async () => {
    const t = await h.ticket(w);
    await h.seed(t.id, { title: "完了前の行" });
    await h.finish(t.id);
    const auditsBefore = await h.audits(w.tenantId, "test_spec.create");
    const r = await add(w.writer, t.id, human());
    expect(r.status).toBe(409);
    const j409 = await h.json(r);
    expect(j409["code"]).toBe("E-SPEC-001");
    expect(bareKeys(j409), "field・details・detail を付けない").toEqual(BARE);
    expect((await h.rows(t.id)).length).toBe(1);
    expect(await h.audits(w.tenantId, "test_spec.create"), "証跡も増えない").toBe(auditsBefore);
  });

  it("K434-API-017 完了の確定と同時：チケットの行のロックを待ち、完了が確定した後は 409・E-SPEC-001（足した行は残らない）", async () => {
    const t = await h.ticket(w);
    const c = await h.f.admin.connect();
    let committed = false;
    try {
      await c.query("begin");
      await c.query("select 1 from tickets where id = $1 for update", [t.id]);
      const pending = add(w.writer, t.id, human("完了と同時に足す"));
      await h.untilLockWaiter("test_spec_create");
      await c.query(
        `update tickets t set stage_id = s.id, completed_at = now(), completed_by = t.assignee_member_id
           from ticket_stages s where t.id = $1 and s.tenant_id = t.tenant_id and s.key = 'done'`,
        [t.id],
      );
      await c.query("commit");
      committed = true;
      const r = await pending;
      expect(r.status).toBe(409);
      expect((await h.json(r))["code"]).toBe("E-SPEC-001");
    } finally {
      if (!committed) await c.query("rollback");
      c.release();
    }
    expect((await h.rows(t.id)).length).toBe(0);
  });

  it("K434-API-018 二度押し（同じ冪等キー）：2 回とも 201・同じ id・行 1・証跡 1", async () => {
    const t = await h.ticket(w);
    const headers = { "idempotency-key": randomUUID() };
    const r1 = await add(w.writer, t.id, human("二度押し"), headers);
    const r2 = await add(w.writer, t.id, human("二度押し"), headers);
    expect([r1.status, r2.status]).toEqual([201, 201]);
    const a = ((await h.json(r1)).data as SpecRow).id;
    const b = ((await h.json(r2)).data as SpecRow).id;
    expect(a).toBe(b);
    expect((await h.rows(t.id)).length).toBe(1);
    expect(await h.audits(w.tenantId, "test_spec.create", a)).toBe(1);
  });

  it("K434-API-019 同時に 2 つ（別の冪等キー）・同じ題名：2 つとも 201 で別の行（同じ題名は足せる。点検が警告にする・K-436）", async () => {
    const t = await h.ticket(w);
    const [r1, r2] = await Promise.all([
      add(w.writer, t.id, human("同じ題名"), { "idempotency-key": randomUUID() }),
      add(w.writer, t.id, human("同じ題名"), { "idempotency-key": randomUUID() }),
    ]);
    expect([r1.status, r2.status]).toEqual([201, 201]);
    const ids = new Set([((await h.json(r1)).data as SpecRow).id, ((await h.json(r2)).data as SpecRow).id]);
    expect(ids.size).toBe(2);
    expect((await h.rows(t.id)).map((x) => x.version)).toEqual([1, 1]);
  });

  it("K434-API-020 手順 S1 失敗（DB に書く所で落ちる）：503・E-PAGE-003。行も証跡も無い。ログに題名を出さない", async () => {
    const t = await h.ticket(w);
    const auditsBefore = await h.audits(w.tenantId, "test_spec.create");
    const undo = await h.breakAudit(w.tenantId, "test_spec.create");
    try {
      let status = 0;
      let code: unknown;
      const logs = await h.captureLogs(async () => {
        const r = await add(w.writer, t.id, human("秘密の題名ABC"));
        status = r.status;
        code = (await h.json(r))["code"];
      });
      expect(status).toBe(503);
      expect(code).toBe("E-PAGE-003");
      expect(logs).not.toContain("秘密の題名ABC");
    } finally {
      await undo();
    }
    expect((await h.rows(t.id)).length, "同じ取引なので行も残らない").toBe(0);
    expect(await h.audits(w.tenantId, "test_spec.create"), "証跡も増えない").toBe(auditsBefore);
  });

  it("K434-API-021 DB の守り（口を通さずに書く）：型の名前の外・② ③ に型・設定値が object でない・種類の外は DB が断る", async () => {
    const t = await h.ticket(w);
    const bad: [string, Parameters<typeof h.seed>[1]][] = [
      ["型の名前の外", { check_kind: "machine", judge_type: "magic", params: { target: "x" } }],
      ["② に型", { check_kind: "ai", judge_type: "required_field" }],
      ["③ に型", { check_kind: "human", judge_type: "format" }],
      ["設定値が配列", { check_kind: "human", params: [] as never }],
      ["種類の外", { check_kind: "robot" as never }],
    ];
    for (const [why, o] of bad) await expect(h.seed(t.id, o), why).rejects.toMatchObject({ code: "23514" });
    expect((await h.rows(t.id)).length).toBe(0);
    // ① で型がまだ決まっていない行は入る（段 6 の AI の案が作る。点検が警告にする・K-436）
    const pending = await h.seed(t.id, { check_kind: "machine", judge_type: null });
    expect(pending.judge_type).toBeNull();
  });

  it("K434-API-022 判定の型の名前は 3 か所で同じ 8 つ：口の定数（言い方つき）・契約の meta・DB の守り", async () => {
    const mod = (await import("../../../src/features/F4/test-spec/judge-types.js")) as {
      JUDGE_TYPES: { key: string; label: string }[];
    };
    expect(mod.JUDGE_TYPES.map((x) => x.key)).toEqual(JUDGE_KEYS);
    expect(mod.JUDGE_TYPES.map((x) => x.label)).toEqual(LABELS);
    const t = await h.ticket(w);
    const meta = (await h.json(await h.call(w.writer, "GET", listPath(t.id)))).meta as { judge_types: { key: string }[] };
    expect(meta.judge_types.map((x) => x.key)).toEqual(mod.JUDGE_TYPES.map((x) => x.key));
    const defs = (
      await h.f.admin.query<{ d: string }>(
        "select pg_get_constraintdef(oid) as d from pg_constraint where conrelid = 'test_specs'::regclass and contype = 'c'",
      )
    ).rows
      .map((x) => x.d)
      .join("\n");
    for (const k of JUDGE_KEYS) expect(defs, `DB の守りに ${k} が無い`).toContain(`'${k}'`);
  });

  it("K434-API-023 種別が必須とする確認の既定の読み方：形の壊れた物は捨て、題名の前後の空白を落とし、必須の印を残す。② ③ に型が付いた件は残す緩い読み（K-436 の点検が使う。K-437 の写しは SQL の確かめで別に決める）", async () => {
    const { readDefaultSpecs } = (await import("../../../src/features/F4/test-spec/defaults.js")) as {
      readDefaultSpecs: (raw: unknown) => {
        check_kind: string;
        title: string;
        judge_type: string | null;
        params: Record<string, unknown>;
        required: boolean;
      }[];
    };
    const got = readDefaultSpecs([
      { check_kind: "human", title: "  宛名を確かめる ", required: true },
      { check_kind: "machine", title: "目的が空でない", judge_type: "required_field", params: { target: "purpose" } },
      { check_kind: "robot", title: "種類が違う" },
      { check_kind: "human", title: "   " },
      { check_kind: "ai", title: "型が付いた ②（緩い読みなので残す。写すかは K-437 が決める）", judge_type: "format" },
      "文字だけ",
      null,
      { check_kind: "human", title: "あ".repeat(201) },
    ]);
    expect(got.map((x) => x.title)).toEqual([
      "宛名を確かめる",
      "目的が空でない",
      "型が付いた ②（緩い読みなので残す。写すかは K-437 が決める）",
    ]);
    expect(got.map((x) => x.required)).toEqual([true, false, false]);
    expect(got[1]).toMatchObject({ check_kind: "machine", judge_type: "required_field", params: { target: "purpose" } });
    expect(readDefaultSpecs(null)).toEqual([]);
    expect(readDefaultSpecs({ check_kind: "human", title: "配列でない" })).toEqual([]);
  });

  it("K434-API-024 上限：1 分あたりの上限を超えた「足す」は 429・retry_after_sec が付き、行は増えない", async () => {
    const t = await h.ticket(w);
    const me = await h.f.person(w.tenantId, w.rootScope, { name: "数える人 2", ticketAbility: "edit" });
    h.limit("createTestSpec", 2);
    try {
      expect((await add(me, t.id, human("1"))).status).toBe(201);
      expect((await add(me, t.id, human("2"))).status).toBe(201);
      const r = await add(me, t.id, human("3"));
      expect(r.status).toBe(429);
      expect(typeof (await h.json(r))["retry_after_sec"]).toBe("number");
    } finally {
      h.limit("createTestSpec", 100_000);
    }
    expect((await h.rows(t.id)).length).toBe(2);
  });
});
