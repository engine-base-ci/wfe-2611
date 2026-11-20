// K-435「テスト仕様を直す・OFF にする・消す口（updateTestSpec・deleteTestSpec）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K435-API-…）は 11_tickets/K-435.md の表の行に 1 対 1 で結ぶ。土台は K-434 の test-spec.harness.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形:
//   updateTestSpec  PATCH /api/v1/test_specs/:id  200 { data: TestSpec }
//     体 { version（必須・1 以上の整数）, title?, off_reason?（文字で OFF・null で ON に戻す）, check_kind?, judge_type?, params? }（strict）
//     check_kind・judge_type・params は 1 組で直す：どれかを送るなら check_kind が要り、K-434 の足すときと同じ形（① は型と設定値が要る・②③ は型も設定値も無し）。
//       ②③ に直せば型と設定値は空になる（送らなくてよい）。送らない欄は今のまま。何かが変わったときだけ版が +1・updated_by・updated_at が変わる
//     version が今の版と違えば 409・E-SPEC-020（行は変わらない）。何も変わらない体（同じ値）は 200・版も証跡も動かない
//     OFF の理由は文字が 1 つ以上要る（空・空白だけは 422・欄 off_reason）。誰でも OFF にできる（書けるなら）。チケットが完了なら 409・E-SPEC-001
//   deleteTestSpec  DELETE /api/v1/test_specs/:id  200 { data: TestSpec（deleted_at が入った行・版は変えない） }
//     論理削除（行は残る・検査の結果 checks は残る）。もう消した行・無い行は 404。体も版も受けない
//   証跡：test_spec.update（payload { ticket_id, changed: [欄の名前], off }）・test_spec.delete（payload { ticket_id }）。題名・理由の文は入れない
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { BARE, bareKeys, setupSpecs, type Json, type SpecRow, type World } from "./test-spec.harness.js";

const h = setupSpecs(["test-specs-create", "test-specs-edit"]);

let w: World;
let wb: World;
const fieldsOf = (j: Json): string[] => ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
const patch = (who: World["writer"] | null, id: string, body: unknown, headers?: Record<string, string>) =>
  h.call(who, "PATCH", `/test_specs/${id}`, { body, ...(headers ? { headers } : {}) });
const del = (who: World["writer"] | null, id: string) => h.call(who, "DELETE", `/test_specs/${id}`);
const data = async (r: Response) => (await h.json(r)).data as SpecRow;
const updatedAt = async (id: string) =>
  (
    await h.f.admin.query<{ u: Date }>("select updated_at as u from test_specs where id = $1", [id])
  ).rows[0]!.u.toISOString();

/** チケットとテスト仕様 1 行（準備は DB に直に入れる） */
async function setup(o: Parameters<typeof h.seed>[1] = {}): Promise<{ t: { id: string }; s: SpecRow }> {
  const t = await h.ticket(w);
  return { t, s: await h.seed(t.id, { title: "宛名を確かめる", ...o }) };
}

beforeAll(async () => {
  w = await h.world("K435 会社 A");
  wb = await h.world("K435 会社 B");
}, 60_000);

describe("K-435 テスト仕様を直す（updateTestSpec）", () => {
  it("K435-API-001 題名を直す：200・版 +1・題名は前後の空白を落とす・ほかの欄はそのまま・直した人・証跡 1（題名の文は入れない）", async () => {
    const { t, s } = await setup({
      check_kind: "machine",
      judge_type: "required_field",
      params: { target: "purpose" },
    });
    const r = await patch(w.writer, s.id, { version: 1, title: "　新しい題名 " });
    expect(r.status, await r.clone().text()).toBe(200);
    const d = await data(r);
    expect(d).toMatchObject({
      id: s.id,
      ticket_id: t.id,
      title: "新しい題名",
      version: 2,
      check_kind: "machine",
      judge_type: "required_field",
      params: { target: "purpose" },
      off_reason: null,
      created_by: s.created_by,
      updated_by: w.writer.id,
    });
    expect(await h.row(s.id)).toMatchObject({ title: "新しい題名", version: 2 });
    const a = await h.f.admin.query<{ payload: Record<string, unknown> }>(
      "select payload from audit_events where tenant_id = $1 and action = 'test_spec.update' and target_id = $2",
      [w.tenantId, s.id],
    );
    expect(a.rows.length).toBe(1);
    expect(a.rows[0]!.payload).toMatchObject({ ticket_id: t.id, changed: ["title"], off: false });
    expect(JSON.stringify(a.rows[0]!.payload)).not.toContain("新しい題名");
  });

  it("K435-API-002 OFF にする：理由つきで 200・off_reason が入る・版 +1。担当者でない書ける人も OFF にできる", async () => {
    const { s } = await setup();
    const mate = await h.f.person(w.tenantId, w.rootScope, { name: "もう 1 人の書く人", ticketAbility: "edit" });
    const r = await patch(mate, s.id, { version: 1, off_reason: "今回は手で見る" });
    expect(r.status, await r.clone().text()).toBe(200);
    expect(await data(r)).toMatchObject({ off_reason: "今回は手で見る", version: 2, updated_by: mate.id });
    expect(await h.row(s.id)).toMatchObject({ off_reason: "今回は手で見る", version: 2 });
  });

  it("K435-API-003 ON に戻す：off_reason を null で送ると 200・理由が消える・版 +1", async () => {
    const { s } = await setup({ off_reason: "前は手で見ていた", version: 3 });
    const r = await patch(w.writer, s.id, { version: 3, off_reason: null });
    expect(r.status, await r.clone().text()).toBe(200);
    expect(await data(r)).toMatchObject({ off_reason: null, version: 4 });
    expect((await h.row(s.id))!.off_reason).toBeNull();
  });

  it("K435-API-004 OFF の理由が空・空白だけ・文字でない：422（欄 off_reason）。行も版も変わらない", async () => {
    const { s } = await setup();
    for (const off_reason of ["", "   ", "　\t", 1, true]) {
      const r = await patch(w.writer, s.id, { version: 1, off_reason });
      expect(r.status, JSON.stringify(off_reason)).toBe(422);
      expect(fieldsOf(await h.json(r))).toContain("off_reason");
    }
    expect(await h.row(s.id)).toMatchObject({ off_reason: null, version: 1 });
  });

  it("K435-API-005 OFF のまま題名だけ直す：理由は残る（送らない欄は今のまま）", async () => {
    const { s } = await setup({ off_reason: "手で見る", version: 2 });
    const r = await patch(w.writer, s.id, { version: 2, title: "直した題名" });
    expect(r.status).toBe(200);
    expect(await data(r)).toMatchObject({ title: "直した題名", off_reason: "手で見る", version: 3 });
  });

  it("K435-API-006 種類を変える：① → ③ は型と設定値が空になる（送らない）。③ → ① は型と設定値を一緒に送る", async () => {
    const { s } = await setup({ check_kind: "machine", judge_type: "required_field", params: { target: "purpose" } });
    const r1 = await patch(w.writer, s.id, { version: 1, check_kind: "human" });
    expect(r1.status, await r1.clone().text()).toBe(200);
    expect(await data(r1)).toMatchObject({ check_kind: "human", judge_type: null, params: {}, version: 2 });
    const r2 = await patch(w.writer, s.id, {
      version: 2,
      check_kind: "machine",
      judge_type: "format",
      params: { target: "mail", format: "email" },
    });
    expect(r2.status, await r2.clone().text()).toBe(200);
    expect(await data(r2)).toMatchObject({
      check_kind: "machine",
      judge_type: "format",
      params: { target: "mail", format: "email" },
      version: 3,
    });
  });

  it("K435-API-007 種類・型・設定値の組が誤り：① に型なし・型が 8 つの外・設定値が形違い・② ③ に型や設定値・check_kind なしで型や設定値だけ、は 422。行も版も変わらない", async () => {
    const { s } = await setup({ check_kind: "machine", judge_type: "required_field", params: { target: "purpose" } });
    const bad: [Record<string, unknown>, string][] = [
      [{ check_kind: "machine", params: { target: "x" } }, "judge_type"],
      [{ check_kind: "machine", judge_type: "magic", params: { target: "x" } }, "judge_type"],
      [{ check_kind: "machine", judge_type: "number_calc", params: { target: "x" } }, "params"],
      [{ check_kind: "machine", judge_type: "required_field" }, "params"],
      [{ check_kind: "ai", judge_type: "format" }, "judge_type"],
      [{ check_kind: "human", params: { target: "x" } }, "params"],
      [{ check_kind: "robot" }, "check_kind"],
      [{ judge_type: "format", params: { target: "m", format: "email" } }, "check_kind"],
      [{ params: { target: "x" } }, "check_kind"],
    ];
    for (const [body, field] of bad) {
      const r = await patch(w.writer, s.id, { version: 1, ...body });
      expect(r.status, JSON.stringify(body)).toBe(422);
      expect(fieldsOf(await h.json(r))).toContain(field);
    }
    expect(await h.row(s.id)).toMatchObject({ check_kind: "machine", judge_type: "required_field", version: 1 });
  });

  it("K435-API-008 version が欠け・0・負・小数・文字：422（欄 version）。行は変わらない", async () => {
    const { s } = await setup();
    for (const body of [
      { title: "版なし" },
      { version: 0, title: "0" },
      { version: -1, title: "負" },
      { version: 1.5, title: "小数" },
      { version: "1", title: "文字" },
    ]) {
      const r = await patch(w.writer, s.id, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      expect(fieldsOf(await h.json(r))).toContain("version");
    }
    expect(await h.row(s.id)).toMatchObject({ title: "宛名を確かめる", version: 1 });
  });

  it("K435-API-009 先に直された（version が今の版と違う）：409・E-SPEC-020・体は error と code だけ。行は変わらず、証跡も増えない", async () => {
    const { s } = await setup({ version: 4 });
    const before = await h.audits(w.tenantId, "test_spec.update", s.id);
    for (const version of [3, 5]) {
      const r = await patch(w.writer, s.id, { version, title: "遅れた人の題名" });
      expect(r.status, `版 ${version}`).toBe(409);
      const j = await h.json(r);
      expect(j["code"]).toBe("E-SPEC-020");
      expect(bareKeys(j), "field・details・detail を付けない").toEqual(BARE);
    }
    expect(await h.row(s.id)).toMatchObject({ title: "宛名を確かめる", version: 4 });
    expect(await h.audits(w.tenantId, "test_spec.update", s.id)).toBe(before);
  });

  it("K435-API-010 同時に 2 人が同じ版から直す：1 人は 200・もう 1 人は 409・E-SPEC-020。版は +1 だけ", async () => {
    const { s } = await setup();
    const [r1, r2] = await Promise.all([
      patch(w.writer, s.id, { version: 1, title: "一人目" }),
      patch(w.writer, s.id, { version: 1, title: "二人目" }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    const lose = r1.status === 409 ? r1 : r2;
    expect((await h.json(lose))["code"]).toBe("E-SPEC-020");
    const row = (await h.row(s.id))!;
    expect(row.version).toBe(2);
    expect(["一人目", "二人目"]).toContain(row.title);
  });

  it("K435-API-011 変わらない体（同じ題名・同じ種類・同じ OFF）：200・版も updated_at も証跡も動かない", async () => {
    const { s } = await setup({ off_reason: "手で見る" });
    const at = await updatedAt(s.id);
    const before = await h.audits(w.tenantId, "test_spec.update", s.id);
    const r = await patch(w.writer, s.id, {
      version: 1,
      title: "宛名を確かめる",
      check_kind: "human",
      off_reason: "手で見る",
    });
    expect(r.status, await r.clone().text()).toBe(200);
    expect(await data(r)).toMatchObject({ version: 1, title: "宛名を確かめる" });
    expect(await updatedAt(s.id)).toBe(at);
    expect(await h.audits(w.tenantId, "test_spec.update", s.id)).toBe(before);
  });

  it("K435-API-012 体に入れさせない欄（ticket_id・id・tenant_id・created_by・deleted_at・知らない欄）は 422。行は変わらない", async () => {
    const { s } = await setup();
    const other = await h.ticket(w);
    for (const extra of [
      { ticket_id: other.id },
      { id: randomUUID() },
      { tenant_id: wb.tenantId },
      { created_by: w.viewer.id },
      { deleted_at: "2026-01-01T00:00:00Z" },
      { unknown_field: 1 },
    ]) {
      const r = await patch(w.writer, s.id, { version: 1, title: "入れ替え", ...extra });
      expect(r.status, JSON.stringify(extra)).toBe(422);
    }
    expect(await h.row(s.id)).toMatchObject({ title: "宛名を確かめる", ticket_id: s.ticket_id, version: 1 });
  });

  it("K435-API-013 完了した後・チケットが消された後：完了は 409・E-SPEC-001、消されたチケットは 404。行は変わらない", async () => {
    const done = await setup();
    await h.finish(done.t.id);
    const r = await patch(w.writer, done.s.id, { version: 1, title: "完了後の直し" });
    expect(r.status).toBe(409);
    const j409 = await h.json(r);
    expect(j409["code"]).toBe("E-SPEC-001");
    expect(bareKeys(j409), "field・details・detail を付けない").toEqual(BARE);
    expect(await h.row(done.s.id)).toMatchObject({ title: "宛名を確かめる", version: 1 });
    const gone = await setup();
    await h.removeTicket(gone.t.id);
    expect((await patch(w.writer, gone.s.id, { version: 1, title: "消した後" })).status).toBe(404);
    expect(await h.row(gone.s.id)).toMatchObject({ version: 1 });
  });

  it("K435-API-014 直せない人：読むだけ 403・見えない 404・別の会社 404・ログインなし 401。行は変わらない", async () => {
    const { s } = await setup();
    for (const [who, status] of [
      [w.viewer, 403],
      [w.stranger, 404],
      [wb.writer, 404],
      [null, 401],
    ] as const) {
      const r = await patch(who, s.id, { version: 1, title: "他人の直し" });
      expect(r.status, `${who?.id ?? "未ログイン"}`).toBe(status);
    }
    expect(await h.row(s.id)).toMatchObject({ title: "宛名を確かめる", version: 1 });
  });

  it("K435-API-015 消した行・無い id：404（在るかを漏らさない）", async () => {
    const { s } = await setup({ deleted: true });
    for (const r of [
      await patch(w.writer, s.id, { version: 1, title: "消した行を直す" }),
      await patch(w.writer, randomUUID(), { version: 1, title: "無い行" }),
    ]) {
      expect(r.status).toBe(404);
      expect(bareKeys(await h.json(r)), "field・details・detail を付けない").toEqual(BARE);
    }
    expect((await h.row(s.id))!.version).toBe(1);
  });

  it("K435-API-016 手順 S1 失敗（DB に書く所で落ちる）：503・E-PAGE-003。題名も版も変わらず、証跡も無い。ログに題名・理由を出さない", async () => {
    const { s } = await setup();
    const before = await h.audits(w.tenantId, "test_spec.update", s.id);
    const undo = await h.breakAudit(w.tenantId, "test_spec.update");
    try {
      let status = 0;
      let code: unknown;
      const logs = await h.captureLogs(async () => {
        const r = await patch(w.writer, s.id, { version: 1, title: "秘密の題名XYZ", off_reason: "秘密の理由XYZ" });
        status = r.status;
        code = (await h.json(r))["code"];
      });
      expect(status).toBe(503);
      expect(code).toBe("E-PAGE-003");
      expect(logs).not.toContain("XYZ");
    } finally {
      await undo();
    }
    expect(await h.row(s.id)).toMatchObject({ title: "宛名を確かめる", version: 1, off_reason: null });
    expect(await h.audits(w.tenantId, "test_spec.update", s.id)).toBe(before);
  });

  it("K435-API-017 DB の守り（口を通さずに書く）：OFF の理由を空白だけにする更新・型の名前の外への更新は DB が断る", async () => {
    const { s } = await setup();
    await expect(
      h.f.admin.query("update test_specs set off_reason = '   ' where id = $1", [s.id]),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      h.f.admin.query("update test_specs set check_kind = 'machine', judge_type = 'magic' where id = $1", [s.id]),
    ).rejects.toMatchObject({ code: "23514" });
    expect(await h.row(s.id)).toMatchObject({ off_reason: null, judge_type: null });
  });

  it("K435-API-018 上限：1 分あたりの上限を超えた「直す」は 429・retry_after_sec が付き、行は変わらない", async () => {
    const { s } = await setup();
    const me = await h.f.person(w.tenantId, w.rootScope, { name: "数える人 3", ticketAbility: "edit" });
    h.limit("updateTestSpec", 2);
    try {
      expect((await patch(me, s.id, { version: 1, title: "1" })).status).toBe(200);
      expect((await patch(me, s.id, { version: 2, title: "2" })).status).toBe(200);
      const r = await patch(me, s.id, { version: 3, title: "3" });
      expect(r.status).toBe(429);
      expect(typeof (await h.json(r))["retry_after_sec"]).toBe("number");
    } finally {
      h.limit("updateTestSpec", 100_000);
    }
    expect(await h.row(s.id)).toMatchObject({ title: "2", version: 3 });
  });
});

describe("K-435 テスト仕様を消す（deleteTestSpec）", () => {
  it("K435-API-019 消す：200・deleted_at が入った行を返す・版は変えない・一覧から消える・DB の行は残る・証跡 1（題名の文は入れない）。OFF の行も消せる", async () => {
    const { t, s } = await setup({ off_reason: "手で見る" });
    const keep = await h.seed(t.id, { title: "残す行" });
    const r = await del(w.writer, s.id);
    expect(r.status, await r.clone().text()).toBe(200);
    const d = await data(r);
    expect(d.id).toBe(s.id);
    expect(d.deleted_at).not.toBeNull();
    expect(d.version).toBe(1);
    const row = (await h.row(s.id))!;
    expect(row.deleted_at).not.toBeNull();
    const list = (await h.json(await h.call(w.writer, "GET", `/tickets/${t.id}/test-specs`))).data as SpecRow[];
    expect(list.map((x) => x.id)).toEqual([keep.id]);
    expect(await h.audits(w.tenantId, "test_spec.delete", s.id)).toBe(1);
    const a = await h.f.admin.query<{ payload: Record<string, unknown> }>(
      "select payload from audit_events where tenant_id = $1 and action = 'test_spec.delete' and target_id = $2",
      [w.tenantId, s.id],
    );
    expect(a.rows[0]!.payload).toMatchObject({ ticket_id: t.id });
    expect(JSON.stringify(a.rows[0]!.payload)).not.toContain("宛名を確かめる");
  });

  it("K435-API-020 もう消した行・無い id：404。証跡は増えない", async () => {
    const { s } = await setup();
    expect((await del(w.writer, s.id)).status).toBe(200);
    const before = await h.audits(w.tenantId, "test_spec.delete", s.id);
    for (const r of [await del(w.writer, s.id), await del(w.writer, randomUUID())]) {
      expect(r.status).toBe(404);
      expect(bareKeys(await h.json(r)), "field・details・detail を付けない").toEqual(BARE);
    }
    expect(await h.audits(w.tenantId, "test_spec.delete", s.id)).toBe(before);
  });

  it("K435-API-021 消せない人・状態：読むだけ 403・見えない 404・別の会社 404・ログインなし 401・完了した後 409・E-SPEC-001・消されたチケット 404。行は残る", async () => {
    const { s } = await setup();
    for (const [who, status] of [
      [w.viewer, 403],
      [w.stranger, 404],
      [wb.writer, 404],
      [null, 401],
    ] as const) {
      expect((await del(who, s.id)).status, `${who?.id ?? "未ログイン"}`).toBe(status);
    }
    expect((await h.row(s.id))!.deleted_at).toBeNull();
    const done = await setup();
    await h.finish(done.t.id);
    const r = await del(w.writer, done.s.id);
    expect(r.status).toBe(409);
    const j409 = await h.json(r);
    expect(j409["code"]).toBe("E-SPEC-001");
    expect(bareKeys(j409), "field・details・detail を付けない").toEqual(BARE);
    expect((await h.row(done.s.id))!.deleted_at).toBeNull();
    const gone = await setup();
    await h.removeTicket(gone.t.id);
    expect((await del(w.writer, gone.s.id)).status).toBe(404);
  });

  it("K435-API-022 同時に 2 本で消す：1 本は 200・もう 1 本は 404。証跡は 1 つだけ", async () => {
    const { s } = await setup();
    const [r1, r2] = await Promise.all([del(w.writer, s.id), del(w.writer, s.id)]);
    expect([r1.status, r2.status].sort()).toEqual([200, 404]);
    expect(await h.audits(w.tenantId, "test_spec.delete", s.id)).toBe(1);
  });

  it("K435-API-023 検査の結果（checks）を持つ項目を消す：200。検査の結果の行は残り、項目の行を指したまま読める", async () => {
    const { t, s } = await setup();
    await h.f.admin.query(
      `insert into checks (tenant_id, ticket_id, test_spec_id, spec_version, result, runner, checked_by_member_id)
       values ($1, $2, $3, 1, 'pass', 'human', $4)`,
      [w.tenantId, t.id, s.id, w.writer.id],
    );
    const r = await del(w.writer, s.id);
    expect(r.status, await r.clone().text()).toBe(200);
    expect(await h.count("select count(*) as n from checks where test_spec_id = $1", [s.id])).toBe(1);
    expect((await h.row(s.id))!.deleted_at).not.toBeNull();
  });

  it("K435-API-024 手順 S2 失敗（消す DB の書き込みで落ちる）：503・E-PAGE-003。行は残り、証跡も無い", async () => {
    const { s } = await setup();
    const before = await h.audits(w.tenantId, "test_spec.delete", s.id);
    const undo = await h.breakAudit(w.tenantId, "test_spec.delete");
    try {
      const r = await del(w.writer, s.id);
      expect(r.status).toBe(503);
      expect((await h.json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      await undo();
    }
    expect((await h.row(s.id))!.deleted_at).toBeNull();
    expect(await h.audits(w.tenantId, "test_spec.delete", s.id)).toBe(before);
  });

  it("K435-API-025 上限：1 分あたりの上限を超えた「消す」は 429・retry_after_sec が付き、3 つ目は消えない", async () => {
    const t = await h.ticket(w);
    const ids = [(await h.seed(t.id)).id, (await h.seed(t.id)).id, (await h.seed(t.id)).id];
    const me = await h.f.person(w.tenantId, w.rootScope, { name: "数える人 4", ticketAbility: "edit" });
    h.limit("deleteTestSpec", 2);
    try {
      expect((await del(me, ids[0]!)).status).toBe(200);
      expect((await del(me, ids[1]!)).status).toBe(200);
      const r = await del(me, ids[2]!);
      expect(r.status).toBe(429);
      expect(typeof (await h.json(r))["retry_after_sec"]).toBe("number");
    } finally {
      h.limit("deleteTestSpec", 100_000);
    }
    expect((await h.row(ids[2]!))!.deleted_at).toBeNull();
  });

  it("K435-API-026 完了の確定と同時に直す・消す：チケットの行のロックを待ち、完了が確定した後は 409・E-SPEC-001（行は変わらず証跡も増えない）", async () => {
    for (const op of ["update", "delete"] as const) {
      const { t, s } = await setup();
      const before = await h.audits(w.tenantId, `test_spec.${op}`, s.id);
      const c = await h.f.admin.connect();
      let committed = false;
      try {
        await c.query("begin");
        await c.query("select 1 from tickets where id = $1 for update", [t.id]);
        const pending =
          op === "update" ? patch(w.writer, s.id, { version: 1, title: "完了と同時に直す" }) : del(w.writer, s.id);
        await h.untilLockWaiter(`test_spec_${op}`);
        await c.query(
          `update tickets t set stage_id = d.id, completed_at = now(), completed_by = t.assignee_member_id
             from ticket_stages d where t.id = $1 and d.tenant_id = t.tenant_id and d.key = 'done'`,
          [t.id],
        );
        await c.query("commit");
        committed = true;
        const r = await pending;
        expect(r.status, op).toBe(409);
        const j409 = await h.json(r);
        expect(j409["code"]).toBe("E-SPEC-001");
        expect(bareKeys(j409), "field・details・detail を付けない").toEqual(BARE);
      } finally {
        if (!committed) await c.query("rollback");
        c.release();
      }
      expect(await h.row(s.id), op).toMatchObject({ title: "宛名を確かめる", version: 1, deleted_at: null });
      expect(await h.audits(w.tenantId, `test_spec.${op}`, s.id), op).toBe(before);
    }
  });
});
