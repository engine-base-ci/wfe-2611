// K-436「テスト仕様の抜けを点検する口（lintTestSpecs・機械で見られる形だけ）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K436-API-…）は 11_tickets/K-436.md の表の行に 1 対 1 で結ぶ。土台は K-434 の test-spec.harness.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形:
//   lintTestSpecs  POST /api/v1/tickets/:id/test-specs/lint  201 { data: { missing: Item[], warnings: Item[] } }（体は空の { }・strict）
//     Item = { code, message, spec_ids: string[], title: string | null }。何も書かない（読むだけ）。AI も PC も呼ばない
//     missing（抜け）：no_specs（ON の項目が 1 つも無い）・required_missing（種別が必須とする確認「title」が ON の項目に無い）
//     warnings（注意）：empty_title（題名が空白だけ）・no_judge_type（① なのに型が無い）・duplicate_title（同じ題名が 2 つ以上・spec_ids に全部）・
//                       required_off（必須の確認が OFF）
//     ON の項目だけを見る（OFF・消した行は他の点検の対象外）。同じ題名は NFKC・空白をまとめる・大文字小文字を同じとして比べる。
//     必須の確認＝その種別の（外していない）区画の kind_sections.default_test_specs のうち required が true の物（読み方は K-434 の readDefaultSpecs）
//     並び：missing は no_specs → 必須の確認の並び。warnings は empty_title → no_judge_type → duplicate_title → required_off の順で、同じ種類は作った順
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { BARE, bareKeys, setupSpecs, type Json, type World } from "./test-spec.harness.js";

const h = setupSpecs(["test-specs-lint"]);

interface Item {
  code: string;
  message: string;
  spec_ids: string[];
  title: string | null;
}
let w: World;
let wb: World;
const lint = (who: World["writer"] | null, ticketId: string, body: unknown = {}) =>
  h.call(who, "POST", `/tickets/${ticketId}/test-specs/lint`, { body });
async function result(who: World["writer"], ticketId: string): Promise<{ missing: Item[]; warnings: Item[] }> {
  const r = await lint(who, ticketId);
  expect(r.status, await r.clone().text()).toBe(201);
  const d = (await h.json(r)).data as { missing: Item[]; warnings: Item[] };
  return d;
}
const codes = (xs: Item[]) => xs.map((x) => x.code);
const mach = { check_kind: "machine" as const, judge_type: "required_field", params: { target: "purpose" } };

beforeAll(async () => {
  w = await h.world("K436 会社 A");
  wb = await h.world("K436 会社 B");
}, 60_000);

describe("K-436 抜けを点検する（lintTestSpecs）", () => {
  it("K436-API-001 抜けが無い：201・missing も warnings も空。答えの鍵は missing と warnings だけ", async () => {
    const t = await h.ticket(w);
    await h.seed(t.id, { title: "目的が空でない", ...mach });
    await h.seed(t.id, { title: "宛名を人が見る" });
    const r = await lint(w.writer, t.id);
    expect(r.status).toBe(201);
    const d = (await h.json(r)).data as Record<string, unknown>;
    expect(Object.keys(d).sort()).toEqual(["missing", "warnings"]);
    expect(d["missing"]).toEqual([]);
    expect(d["warnings"]).toEqual([]);
  });

  it("K436-API-002 項目が 1 つも無い：missing に no_specs だけ（spec_ids は空・題名なし）", async () => {
    const t = await h.ticket(w);
    const d = await result(w.writer, t.id);
    expect(d.missing).toHaveLength(1);
    expect(d.missing[0]).toMatchObject({ code: "no_specs", spec_ids: [], title: null });
    expect(d.missing[0]!.message.length).toBeGreaterThan(0);
    expect(d.warnings).toEqual([]);
  });

  it("K436-API-003 全部 OFF・消した行だけ：no_specs。OFF の行は ほかの点検（型・題名）の対象にならない", async () => {
    const t = await h.ticket(w);
    await h.seed(t.id, { title: "OFF その 1", off_reason: "手で見る", check_kind: "machine", judge_type: null });
    await h.seed(t.id, { title: "   ", off_reason: "手で見る" });
    await h.seed(t.id, { title: "消した行", deleted: true });
    const d = await result(w.writer, t.id);
    expect(codes(d.missing)).toEqual(["no_specs"]);
    expect(d.warnings).toEqual([]);
  });

  it("K436-API-004 ① なのに判定の型が無い：warnings に no_judge_type（その行の id と題名）。型のある ① と ②③ は出ない", async () => {
    const t = await h.ticket(w);
    const bad = await h.seed(t.id, { title: "型がまだ", check_kind: "machine", judge_type: null });
    await h.seed(t.id, { title: "型あり", ...mach });
    await h.seed(t.id, { title: "AI の確認", check_kind: "ai" });
    const d = await result(w.writer, t.id);
    expect(d.missing).toEqual([]);
    expect(d.warnings).toHaveLength(1);
    expect(d.warnings[0]).toMatchObject({ code: "no_judge_type", spec_ids: [bad.id], title: "型がまだ" });
  });

  it("K436-API-005 題名が空白だけ：warnings に empty_title（全角の空白だけも）。空の題名は同じ題名の数に入れない", async () => {
    const t = await h.ticket(w);
    const a = await h.seed(t.id, { title: "   " });
    const b = await h.seed(t.id, { title: "　\t　" });
    await h.seed(t.id, { title: "ふつうの確認" });
    const d = await result(w.writer, t.id);
    expect(d.warnings.map((x) => x.code)).toEqual(["empty_title", "empty_title"]);
    expect(d.warnings.map((x) => x.spec_ids)).toEqual([[a.id], [b.id]]);
    expect(codes(d.warnings)).not.toContain("duplicate_title");
  });

  it("K436-API-006 同じ題名：全角半角・前後や間の空白・大文字小文字をそろえて比べ、1 件にまとめて全部の id を作った順に出す（OFF・消した行は数えない）", async () => {
    const t = await h.ticket(w);
    const a = await h.seed(t.id, { title: "Invoice Check" });
    const b = await h.seed(t.id, { title: "　ｉｎｖｏｉｃｅ　　ＣＨＥＣＫ " });
    const c = await h.seed(t.id, { title: "INVOICE check", check_kind: "ai" });
    await h.seed(t.id, { title: "invoice check", off_reason: "OFF は数えない" });
    await h.seed(t.id, { title: "invoice check", deleted: true });
    await h.seed(t.id, { title: "別の確認" });
    const d = await result(w.writer, t.id);
    expect(d.warnings).toHaveLength(1);
    expect(d.warnings[0]).toMatchObject({ code: "duplicate_title", spec_ids: [a.id, b.id, c.id] });
    expect(d.warnings[0]!.title).toBe("Invoice Check");
  });

  it("K436-API-007 必須の確認が無い：種別の区画の既定（required）の題名が ON の項目に無ければ missing に required_missing（題名つき・既定の並び）", async () => {
    const x = await h.world("K436 既定の会社");
    const t = await h.ticket(x);
    await h.kindDefaults(x, "tests", [
      { check_kind: "human", title: "宛名を確かめる", required: true },
      { check_kind: "machine", title: "目的が空でない", judge_type: "required_field", params: { target: "purpose" }, required: true },
    ]);
    await h.seed(t.id, { title: "ほかの確認" });
    const d = await result(x.writer, t.id);
    expect(d.missing.map((x) => [x.code, x.title])).toEqual([
      ["required_missing", "宛名を確かめる"],
      ["required_missing", "目的が空でない"],
    ]);
    expect(d.missing[0]!.message).toContain("宛名を確かめる");
    expect(d.missing[0]!.spec_ids).toEqual([]);
  });

  it("K436-API-008 必須の確認が在る：題名が NFKC・空白・大文字小文字を直した後で同じなら出ない（② ③ でも ① でもよい）", async () => {
    const x = await h.world("K436 既定の会社");
    const t = await h.ticket(x);
    await h.kindDefaults(x, "tests", [
      { check_kind: "human", title: "Invoice Check", required: true },
      { check_kind: "human", title: "宛名を確かめる", required: true },
    ]);
    await h.seed(t.id, { title: "　ｉｎｖｏｉｃｅ　check " });
    await h.seed(t.id, { title: "宛名を確かめる", check_kind: "machine", ...mach });
    const d = await result(x.writer, t.id);
    expect(d.missing).toEqual([]);
    expect(d.warnings).toEqual([]);
  });

  it("K436-API-009 必須の確認が OFF：missing には出ず、warnings に required_off（OFF の行の id と題名）。ON の同じ題名が 1 つでもあれば出ない", async () => {
    const x = await h.world("K436 既定の会社");
    const t = await h.ticket(x);
    await h.kindDefaults(x, "tests", [
      { check_kind: "human", title: "宛名を確かめる", required: true },
      { check_kind: "human", title: "金額を確かめる", required: true },
    ]);
    const off = await h.seed(t.id, { title: "宛名を確かめる", off_reason: "今回は先方が確認済み" });
    await h.seed(t.id, { title: "金額を確かめる", off_reason: "手で見る" });
    await h.seed(t.id, { title: "金額を確かめる" });
    await h.seed(t.id, { title: "ほかの確認" });
    const d = await result(x.writer, t.id);
    expect(d.missing).toEqual([]);
    expect(d.warnings).toHaveLength(1);
    expect(d.warnings[0]).toMatchObject({ code: "required_off", spec_ids: [off.id], title: "宛名を確かめる" });
  });

  it("K436-API-010 必須として数えない既定：required の印が無い・false・形が壊れた物・外した（hidden）区画の物・種別が違う物。別の区画の既定の必須は数える", async () => {
    const x = await h.world("K436 既定の会社");
    const t = await h.ticket(x);
    await h.kindDefaults(x, "tests", [
      { check_kind: "human", title: "印なし" },
      { check_kind: "human", title: "false", required: false },
      { check_kind: "robot", title: "種類が違う", required: true },
      { check_kind: "human", title: "   ", required: true },
      "文字だけ",
      { check_kind: "human", title: "数える物", required: true },
    ]);
    await h.kindDefaults(x, "done", [{ check_kind: "human", title: "別の区画の必須", required: true }]);
    await h.kindDefaults(x, "free", [{ check_kind: "human", title: "外した区画の必須", required: true }]); // free は mode hidden
    await h.seed(t.id, { title: "ほかの確認" });
    const d = await result(x.writer, t.id);
    expect(d.missing.map((x) => x.title).sort()).toEqual(["別の区画の必須", "数える物"]);
  });

  it("K436-API-011 消した必須の項目は数えない：消した後は required_missing に戻る", async () => {
    const x = await h.world("K436 既定の会社");
    const t = await h.ticket(x);
    await h.kindDefaults(x, "tests", [{ check_kind: "human", title: "宛名を確かめる", required: true }]);
    await h.seed(t.id, { title: "宛名を確かめる", deleted: true });
    await h.seed(t.id, { title: "ほかの確認" });
    const d = await result(x.writer, t.id);
    expect(d.missing.map((x) => [x.code, x.title])).toEqual([["required_missing", "宛名を確かめる"]]);
  });

  it("K436-API-012 並び：missing は no_specs → 必須の確認の並び。warnings は empty_title → no_judge_type → duplicate_title → required_off、同じ種類は作った順（呼ぶたびに同じ並び）", async () => {
    const x = await h.world("K436 既定の会社");
    const t = await h.ticket(x);
    await h.kindDefaults(x, "tests", [
      { check_kind: "human", title: "必須 B", required: true },
      { check_kind: "human", title: "必須 A", required: true },
    ]);
    await h.seed(t.id, { title: "必須 B", off_reason: "OFF" });
    const dupA = await h.seed(t.id, { title: "同じ" });
    const noType = await h.seed(t.id, { title: "型なし", check_kind: "machine", judge_type: null });
    const empty = await h.seed(t.id, { title: " " });
    const dupB = await h.seed(t.id, { title: "同じ" });
    const first = await result(x.writer, t.id);
    expect(codes(first.missing)).toEqual(["required_missing"]);
    expect(first.warnings.map((x) => [x.code, x.spec_ids])).toEqual([
      ["empty_title", [empty.id]],
      ["no_judge_type", [noType.id]],
      ["duplicate_title", [dupA.id, dupB.id]],
      ["required_off", [(await h.rows(t.id))[0]!.id]],
    ]);
    expect(first.missing[0]!.title).toBe("必須 A");
    expect(await result(x.writer, t.id)).toEqual(first);
  });

  it("K436-API-013 何も書かない：呼ぶ前後でテスト仕様の全行・証跡・チケットの更新時刻・AI の実行・PC の仕事の数が同じ", async () => {
    const t = await h.ticket(w);
    await h.seed(t.id, { title: "同じ" });
    await h.seed(t.id, { title: "同じ", check_kind: "machine", judge_type: null });
    const snap = async () => ({
      specs: JSON.stringify(
        (await h.f.admin.query("select * from test_specs where ticket_id = $1 order by id", [t.id])).rows,
      ),
      tickets: JSON.stringify((await h.f.admin.query("select * from tickets where id = $1", [t.id])).rows),
      audits: await h.count("select count(*) as n from audit_events where tenant_id = $1", [w.tenantId]),
      runs: await h.count("select count(*) as n from action_runs where tenant_id = $1", [w.tenantId]),
      jobs: await h.count("select count(*) as n from bridge_jobs where tenant_id = $1", [w.tenantId]),
    });
    const before = await snap();
    const d = await result(w.writer, t.id);
    expect(d.warnings.length).toBeGreaterThan(0);
    expect(await snap()).toEqual(before);
  });

  it("K436-API-014 点検できない人：読むだけ 403・見えない 404・別の会社 404・消されたチケット 404・ログインなし 401", async () => {
    const t = await h.ticket(w);
    const gone = await h.ticket(w);
    await h.removeTicket(gone.id);
    for (const [who, id, status] of [
      [w.viewer, t.id, 403],
      [w.stranger, t.id, 404],
      [wb.writer, t.id, 404],
      [w.writer, gone.id, 404],
      [null, t.id, 401],
      [w.writer, randomUUID(), 404],
    ] as const) {
      const r = await lint(who, id);
      expect(r.status, `${who?.id ?? "未ログイン"}`).toBe(status);
      if (status === 404) expect(bareKeys(await h.json(r)), "field・details・detail を付けない").toEqual(BARE);
    }
  });

  it("K436-API-015 完了した後も点検できる（読むだけ）：201・結果は完了前と同じ見方", async () => {
    const t = await h.ticket(w);
    await h.seed(t.id, { title: "完了前の行" });
    await h.finish(t.id);
    const d = await result(w.writer, t.id);
    expect(d.missing).toEqual([]);
    expect(d.warnings).toEqual([]);
  });

  it("K436-API-016 入力：体は空の { } だけ。欄を入れると 422（strict）、中身は点検されない", async () => {
    const t = await h.ticket(w);
    expect((await lint(w.writer, t.id, { check_kind: "human" })).status).toBe(422);
    expect((await lint(w.writer, t.id, { title: "x" })).status).toBe(422);
    expect((await lint(w.writer, t.id, {})).status).toBe(201);
  });

  it("K436-API-017 ほかのチケット・ほかの会社の項目は混ざらない：同じ題名が別のチケットにあっても、この点検の同じ題名にならない", async () => {
    const t = await h.ticket(w);
    const other = await h.ticket(w);
    const tb = await h.ticket(wb);
    await h.seed(t.id, { title: "同じ題名" });
    await h.seed(other.id, { title: "同じ題名" });
    await h.seed(tb.id, { title: "同じ題名" });
    const d = await result(w.writer, t.id);
    expect(d.missing).toEqual([]);
    expect(d.warnings).toEqual([]);
  });

  it("K436-API-018 数が多くても 1 回で答える：項目 300 個（150 個が同じ題名）で 201・同じ題名は 1 件・spec_ids は 150 個", async () => {
    const t = await h.ticket(w);
    await h.f.admin.query(
      `insert into test_specs (tenant_id, ticket_id, check_kind, title, created_by, updated_by)
       select $1, $2, 'human', case when g <= 150 then '同じ題名' else '確認 ' || g end, $3, $3 from generate_series(1, 300) g`,
      [w.tenantId, t.id, w.writer.id],
    );
    const d = await result(w.writer, t.id);
    expect(d.missing).toEqual([]);
    expect(d.warnings).toHaveLength(1);
    expect(d.warnings[0]!.code).toBe("duplicate_title");
    expect(d.warnings[0]!.spec_ids).toHaveLength(150);
  });

  it("K436-API-019 上限：1 分あたりの上限を超えた点検は 429・retry_after_sec が付く", async () => {
    const t = await h.ticket(w);
    const me = await h.f.person(w.tenantId, w.rootScope, { name: "数える人 5", ticketAbility: "edit" });
    h.limit("lintTestSpecs", 2);
    try {
      expect((await lint(me, t.id)).status).toBe(201);
      expect((await lint(me, t.id)).status).toBe(201);
      const r = await lint(me, t.id);
      expect(r.status).toBe(429);
      expect(typeof ((await h.json(r)) as Json)["retry_after_sec"]).toBe("number");
    } finally {
      h.limit("lintTestSpecs", 100_000);
    }
  });
});
