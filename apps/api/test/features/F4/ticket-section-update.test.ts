// K-432「区画を直す口（updateTicketSection）」の単体の試験（口と DB・本物の Postgres）。名前の頭の行 ID（K432-API-…）は 11_tickets/K-432.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形（契約は 05_flow/screen_api.d/K-432.py で足す）:
//   updateTicketSection  PATCH /api/v1/tickets/:id/sections/:key（60 回／分／人）
//     入力（strict）: { version?: integer(>=1), text?: string, label?: string(1〜60), position?: integer(0〜19), remove?: true }
//       version  今見ている版。区画がもう在るときは、text・label・remove をするなら要る。区画をこれから足すときは送らない。並べ替えだけのときは見ない
//       text     本文。形は区画の中身の形（文章・箇条書き・チェックリスト・表・日付）を 1 つの文字にした物（下の「本文の持ち方」）
//       label    自由欄（key が free か free_ で始まる物）の名前
//       position 並べ替えの位置（0 から数える・今ある区画の数を超えたら末尾）
//       remove   自由欄を消す
//     200 { data: { key, label, body, version, position, order, changed, removed } }（order＝今ある区画の key の並び）
//     409 E-SEC-004（先に直された・「〇〇さんが先に直しました。読み直してから、もう一度直してください」）／E-SEC-005（必須の区画は空にできない）／
//         E-SEC-006（区画は 20 まで）／E-SEC-007（名前を付けられるのは自由欄だけ）／E-SEC-008（消せるのは自由欄だけ）。404・409 には field・details を付けない（控え帳）
//   本文の持ち方：区画の body は { text } の 1 つの文字（createTicket の sections・F5 の実施事項「- [x]」の読みと同じ）。自由欄だけ { text, label }
//   DB：app.ticket_section_set(p_ticket, p_key, p jsonb) が区画の行・版の行・やり取りの変更の 1 行・証跡を 1 つの取引で書く（二重書き・lessons L-002）
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { withTenant } from "@kaname/db/context";
import type { Fixture, Person } from "../fixture.js";
import { makeSectionFixture } from "./ticket-sections.harness.js";

let f: Fixture;
let T: { tenantId: string; rootScope: string };
let O: { tenantId: string; rootScope: string };
let writer: Person; // 鈴木（書ける人）
let mate: Person; // 佐藤（担当者・書ける人）
let viewer: Person; // 見るだけの人
let outsider: Person; // 別の会社の人
let task: { id: string };

type Json = Record<string, unknown> & { data?: Record<string, unknown> };
const json = async (r: Response) => (await r.json()) as Json;
const jst = (days = 0) => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
const FIRST = "月末の請求を出す";
const body = (extra: Record<string, unknown> = {}) => ({
  scope_id: T.rootScope,
  kind_id: task.id,
  title: "請求書を送る",
  assignee_member_id: mate.id,
  due_on: jst(3),
  sections: { purpose: FIRST, done: "- 先方が受け取った", todo: "- 作る\n- 送る" },
  ...extra,
});
const newTicket = async (extra: Record<string, unknown> = {}): Promise<string> => {
  const r = await f.req("POST", "/tickets", { body: body(extra), headers: writer.auth });
  expect(r.status, await r.clone().text()).toBe(201);
  return String((await json(r)).data!["id"]);
};
const patch = (who: Person | null, id: string, key: string, b: unknown, headers: Record<string, string> = {}) =>
  f.req("PATCH", `/tickets/${id}/sections/${key}`, { body: b, headers: { ...(who?.auth ?? {}), ...headers } });
const ok = async (r: Response) => {
  expect(r.status, await r.clone().text()).toBe(200);
  return (await json(r)).data!;
};
const secRow = async (id: string, key: string) =>
  (
    await f.admin.query<{
      version: number;
      position: number;
      body: { text?: string; label?: string };
      deleted_at: string | null;
    }>("select version, position, body, deleted_at from ticket_sections where ticket_id = $1 and section_key = $2", [id, key])
  ).rows[0];
const verRows = async (id: string, key: string) =>
  (
    await f.admin.query<{ version: number; body: { text?: string }; edited_by: string | null; edited_by_clone: boolean }>(
      `select v.version, v.body, v.edited_by, v.edited_by_clone from ticket_section_versions v
         join ticket_sections s on s.id = v.section_id where s.ticket_id = $1 and s.section_key = $2 order by v.version`,
      [id, key],
    )
  ).rows;
const changeLines = async (id: string) =>
  (
    await f.admin.query<{ body: string; changes: Record<string, unknown>[]; author_member_id: string }>(
      "select body, changes, author_member_id from ticket_messages where ticket_id = $1 and kind = 'change' order by created_at, id",
      [id],
    )
  ).rows;
const audits = async (id: string) =>
  (
    await f.admin.query<{ action: string; target_type: string; choke_point_id: string; payload: Record<string, unknown> }>(
      "select action, target_type, choke_point_id, payload from audit_events where target_id = $1 and action like 'ticket.section.%' order by created_at, id",
      [id],
    )
  ).rows;
const count = async (sql: string, p: unknown[] = []) => Number((await f.admin.query<{ n: string }>(sql, p)).rows[0]!.n);
const fields = (j: Json) => ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
const sectionsOf = async (id: string, who: Person = writer) =>
  ((await json(await f.req("GET", `/tickets/${id}`, { headers: who.auth }))).data!["sections"] as {
    key: string;
    label: string;
    body: { text?: string; label?: string };
    version: number;
  }[]);
/** 失敗を差し込む：そのチケットの行を書くとき（表 table の insert）だけ落とす。ほかの試験の行には当たらない */
const injectFail = async (table: string, cond: string): Promise<() => Promise<void>> => {
  const n = `k432_${randomUUID().replace(/-/g, "").slice(0, 10)}`;
  await f.admin.query(
    `create or replace function ${n}() returns trigger language plpgsql as $$ begin raise exception 'k432 injected' using errcode = 'XX000'; end $$`,
  );
  await f.admin.query(`create trigger ${n} before insert on ${table} for each row when (${cond}) execute function ${n}()`);
  return async () => {
    await f.admin.query(`drop trigger if exists ${n} on ${table}`);
    await f.admin.query(`drop function if exists ${n}()`);
  };
};
const noFieldNoDetails = (j: Json) => {
  expect(j["field"]).toBeUndefined();
  expect(j["details"]).toBeUndefined();
};

beforeAll(async () => {
  f = await makeSectionFixture(["ticket-sections"]);
  f.limits["createTicket"] = 10_000;
  f.limits["updateTicketSection"] = 10_000;
  T = await f.company("K432 の会社", "EG");
  O = await f.company("K432 の別の会社", "OT");
  writer = await f.person(T.tenantId, T.rootScope, { name: "鈴木", ticketAbility: "edit" });
  mate = await f.person(T.tenantId, T.rootScope, { name: "佐藤", ticketAbility: "edit" });
  viewer = await f.person(T.tenantId, T.rootScope, { name: "見るだけの人", ticketAbility: "view" });
  outsider = await f.person(O.tenantId, O.rootScope, { name: "別の会社の人", ticketAbility: "edit" });
  const kinds = (await json(await f.req("GET", "/ticket_kinds", { headers: writer.auth }))).data as unknown as {
    id: string;
    name: string;
  }[];
  task = kinds.find((k) => k.name === "タスク")!;
}, 60_000);
afterAll(async () => {
  await f?.close();
});

describe("K-432 区画を直す：状態 × 入口 × 利用者の状態（口・本物の DB）", () => {
  it("K432-API-001 区画がある × 書ける人が目的を直す：200・版が 1 つ増え、区画の行と版の行が同じ中身になる", async () => {
    const id = await newTicket();
    const d = await ok(await patch(writer, id, "purpose", { version: 1, text: "月末の請求を 2 回に分けて出す" }));
    expect(Object.keys(d).sort()).toEqual(["body", "changed", "key", "label", "order", "position", "removed", "version"]);
    expect(d).toMatchObject({
      key: "purpose",
      label: "目的",
      body: { text: "月末の請求を 2 回に分けて出す" },
      version: 2,
      position: 10,
      order: ["purpose", "done", "todo"],
      changed: true,
      removed: false,
    });
    expect(await secRow(id, "purpose")).toMatchObject({ version: 2, body: { text: "月末の請求を 2 回に分けて出す" } });
    const v = await verRows(id, "purpose");
    expect(v.map((x) => x.version)).toEqual([1, 2]);
    expect(v[0]!.body).toEqual({ text: FIRST });
    expect(v[1]).toMatchObject({ body: { text: "月末の請求を 2 回に分けて出す" }, edited_by: writer.id, edited_by_clone: false });
    // 別の GET で読み直しても同じ（作成の答えだけで合格にしない）
    const s = (await sectionsOf(id)).find((x) => x.key === "purpose")!;
    expect(s).toMatchObject({ version: 2, body: { text: "月末の請求を 2 回に分けて出す" } });
  });

  it("K432-API-002 やり取りに変更の 1 行・証跡 1 行が残り、どちらにも本文の文字は入らない", async () => {
    const id = await newTicket();
    const text = "秘密の中身 ABC-123";
    const notices = () => count("select count(*) as n from notifications where payload->>'ticket_id' = $1", [id]);
    const noticesBefore = await notices();
    await ok(await patch(writer, id, "purpose", { version: 1, text }));
    expect(await notices()).toBe(noticesBefore); // 本文を直しても担当者に知らせない（D-150.29）
    const lines = await changeLines(id);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      body: "鈴木が「目的」を直した（版 1 → 2）",
      changes: [{ field: "section", from: "版 1", to: "版 2", note: "目的" }],
      author_member_id: writer.id,
    });
    const a = await audits(id);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ action: "ticket.section.update", target_type: "tickets", choke_point_id: "C2" });
    expect(Object.keys(a[0]!.payload).sort()).toEqual(["from_version", "section_key", "ticket_id", "to_version"]);
    expect(JSON.stringify([lines, a])).not.toContain("ABC-123");
  });

  it("K432-API-003 担当者は書く権限が無くても直せる（担当者＝書ける人・D-128.115）", async () => {
    const solo = await f.person(T.tenantId, T.rootScope, { name: "担当だけの人" });
    const id = await newTicket({ assignee_member_id: solo.id });
    const d = await ok(await patch(solo, id, "purpose", { version: 1, text: "担当が直した" }));
    expect(d["version"]).toBe(2);
    expect((await changeLines(id))[0]!.body).toBe("担当だけの人が「目的」を直した（版 1 → 2）");
  });

  it("K432-API-004 版が古い：409・E-SEC-004・先に直した人の名前の文・field も details も付けない・書いた中身は残らない", async () => {
    const id = await newTicket();
    await ok(await patch(mate, id, "purpose", { version: 1, text: "佐藤が先に直した" }));
    const r = await patch(writer, id, "purpose", { version: 1, text: "鈴木の直し" });
    expect(r.status).toBe(409);
    const j = await json(r);
    expect(j["error"]).toBe("conflict");
    expect(j["code"]).toBe("E-SEC-004");
    expect(j["message"]).toBe("佐藤さんが先に直しました。読み直してから、もう一度直してください");
    noFieldNoDetails(j);
    expect(await secRow(id, "purpose")).toMatchObject({ version: 2, body: { text: "佐藤が先に直した" } });
    expect((await verRows(id, "purpose")).map((x) => x.version)).toEqual([1, 2]);
    expect(await changeLines(id)).toHaveLength(1);
  });

  it("K432-API-005 2 つの画面で同時に保存：1 本は 200・1 本は 409（E-SEC-004）・版は 1 つしか増えない", async () => {
    const id = await newTicket();
    const rs = await Promise.all([
      patch(writer, id, "purpose", { version: 1, text: "鈴木の直し" }),
      patch(mate, id, "purpose", { version: 1, text: "佐藤の直し" }),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const loser = rs.find((r) => r.status === 409)!;
    expect((await json(loser))["code"]).toBe("E-SEC-004");
    expect((await verRows(id, "purpose")).map((x) => x.version)).toEqual([1, 2]);
    expect((await secRow(id, "purpose"))!.version).toBe(2);
    expect(await changeLines(id)).toHaveLength(1);
  });

  it("K432-API-006 同じ中身で保存：200・changed false・版もやり取りの行も増えない", async () => {
    const id = await newTicket();
    const d = await ok(await patch(writer, id, "purpose", { version: 1, text: FIRST }));
    expect(d).toMatchObject({ changed: false, version: 1, removed: false });
    expect((await verRows(id, "purpose")).map((x) => x.version)).toEqual([1]);
    expect(await changeLines(id)).toHaveLength(0);
    expect(await audits(id)).toHaveLength(0);
  });

  it("K432-API-007 区画がもう在るのに version を送らない：409・E-SEC-004（誰かが先に足した。今の版を書いたのが本人なら名前なしの文）", async () => {
    const id = await newTicket();
    const r = await patch(writer, id, "purpose", { text: "version なし" });
    expect(r.status).toBe(409);
    const j = await json(r);
    expect(j["code"]).toBe("E-SEC-004");
    // 今の版を書いたのが呼んだ本人（作った本人）のときは、名前を出さず「ほかの画面で」の文にする
    expect(j["message"]).toBe("ほかの画面で先に直されました。読み直してから、もう一度直してください");
    noFieldNoDetails(j);
    expect((await secRow(id, "purpose"))!.version).toBe(1);
  });

  it("K432-API-008 必須の区画（目的）を空にする：409・E-SEC-005「この区画は書かないと残せません」・空白だけも同じ・中身は変わらない", async () => {
    const id = await newTicket();
    for (const text of ["", "   ", "\n \n"]) {
      const r = await patch(writer, id, "purpose", { version: 1, text });
      expect(r.status).toBe(409);
      const j = await json(r);
      expect(j["code"]).toBe("E-SEC-005");
      expect(j["message"]).toBe("この区画は書かないと残せません");
      noFieldNoDetails(j);
    }
    expect(await secRow(id, "purpose")).toMatchObject({ version: 1, body: { text: FIRST } });
    expect(await changeLines(id)).toHaveLength(0);
  });

  it("K432-API-009 必須でない区画（前提と制約）は空にできる：200・行は残り中身が空の新しい版になる", async () => {
    const id = await newTicket({
      sections: { purpose: FIRST, done: "- 受け取った", todo: "- 送る", constraints: "- 月末まで" },
    });
    const d = await ok(await patch(writer, id, "constraints", { version: 1, text: "" }));
    expect(d).toMatchObject({ version: 2, body: { text: "" }, changed: true });
    expect(await secRow(id, "constraints")).toMatchObject({ version: 2, deleted_at: null });
  });

  it("K432-API-010 まだ無い区画（種別の見出し「相手」）を足す：version を送らず 200・版 1・並びの末尾・やり取りに「足した」", async () => {
    const id = await newTicket();
    const d = await ok(await patch(writer, id, "counterpart", { text: "先方の経理 山田様" }));
    expect(d).toMatchObject({
      key: "counterpart",
      label: "相手",
      body: { text: "先方の経理 山田様" },
      version: 1,
      position: 60,
      order: ["purpose", "done", "todo", "counterpart"],
      changed: true,
    });
    expect((await verRows(id, "counterpart")).map((x) => x.version)).toEqual([1]);
    const lines = await changeLines(id);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      body: "鈴木が「相手」を足した",
      changes: [{ field: "section", from: null, to: "版 1", note: "相手" }],
    });
  });

  it("K432-API-011 このチケットの種別に無い鍵・別の口が持つ区画（テスト仕様・成果物・決定ログ）：404・E-PAGE-001・field も details も付けない・行は増えない", async () => {
    const id = await newTicket();
    const before = await count("select count(*) as n from ticket_sections where ticket_id = $1", [id]);
    for (const key of ["nokey", "happening", "impact", "tests", "artifacts", "decisions"]) {
      const r = await patch(writer, id, key, { text: "x" });
      expect(r.status, key).toBe(404);
      const j = await json(r);
      expect(j["code"]).toBe("E-PAGE-001");
      noFieldNoDetails(j);
    }
    expect(await count("select count(*) as n from ticket_sections where ticket_id = $1", [id])).toBe(before);
  });

  it("K432-API-012 自由欄を足す：free_ で始まる鍵と名前で 200・名前は body に残る・種別の隠れた自由欄（free）は名前なしで足せる", async () => {
    const id = await newTicket();
    const d = await ok(await patch(writer, id, "free_a1b2", { text: "調べたこと", label: "調査メモ" }));
    expect(d).toMatchObject({
      key: "free_a1b2",
      label: "調査メモ",
      body: { text: "調べたこと", label: "調査メモ" },
      version: 1,
      order: ["purpose", "done", "todo", "free_a1b2"],
    });
    const s = (await sectionsOf(id)).find((x) => x.key === "free_a1b2")!;
    expect(s.body).toEqual({ text: "調べたこと", label: "調査メモ" });
    const k = await ok(await patch(writer, id, "free", { text: "ひとこと" }));
    expect(k).toMatchObject({ key: "free", label: "自由欄", version: 1 });
  });

  it("K432-API-013 自由欄の名前を変える：新しい版・やり取りに「名前」の変更が 1 行ぶん入る", async () => {
    const id = await newTicket();
    await ok(await patch(writer, id, "free_a1b2", { text: "調べたこと", label: "調査メモ" }));
    const d = await ok(await patch(writer, id, "free_a1b2", { version: 1, label: "調査の記録" }));
    expect(d).toMatchObject({ version: 2, label: "調査の記録", body: { text: "調べたこと", label: "調査の記録" } });
    const lines = await changeLines(id);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.changes).toEqual([{ field: "section_label", from: "調査メモ", to: "調査の記録" }]);
  });

  it("K432-API-014 自由欄を消す：200・removed true・詳細から消える・版の行は残る（追記だけ）・もう一度は 404", async () => {
    const id = await newTicket();
    await ok(await patch(writer, id, "free_a1b2", { text: "調べたこと", label: "調査メモ" }));
    const d = await ok(await patch(writer, id, "free_a1b2", { version: 1, remove: true }));
    expect(d).toMatchObject({ key: "free_a1b2", removed: true, order: ["purpose", "done", "todo"] });
    expect((await secRow(id, "free_a1b2"))!.deleted_at).not.toBeNull();
    expect((await verRows(id, "free_a1b2")).map((x) => x.version)).toEqual([1]);
    expect((await sectionsOf(id)).map((x) => x.key)).toEqual(["purpose", "done", "todo"]);
    expect((await audits(id)).map((a) => a.action)).toEqual(["ticket.section.update", "ticket.section.remove"]);
    const lines = await changeLines(id);
    expect(lines.at(-1)).toMatchObject({
      body: "鈴木が「調査メモ」を消した",
      changes: [{ field: "section", from: "版 1", to: null, note: "調査メモ" }],
    });
    expect((await patch(writer, id, "free_a1b2", { version: 1, text: "戻す" })).status).toBe(404);
  });

  it("K432-API-015 自由欄でない区画は消せない：必須の目的も、必須でない前提と制約も 409・E-SEC-008・行は残る", async () => {
    const id = await newTicket({
      sections: { purpose: FIRST, done: "- 受け取った", todo: "- 送る", constraints: "- 月末まで" },
    });
    for (const key of ["purpose", "constraints"]) {
      const r = await patch(writer, id, key, { version: 1, remove: true });
      expect(r.status, key).toBe(409);
      const j = await json(r);
      expect(j["code"]).toBe("E-SEC-008");
      noFieldNoDetails(j);
      expect((await secRow(id, key))!.deleted_at).toBeNull();
    }
  });

  it("K432-API-016 自由欄でない区画に名前を付ける：409・E-SEC-007・中身も版も変わらない", async () => {
    const id = await newTicket();
    const r = await patch(writer, id, "purpose", { version: 1, text: "別の中身", label: "好きな名前" });
    expect(r.status).toBe(409);
    const j = await json(r);
    expect(j["code"]).toBe("E-SEC-007");
    noFieldNoDetails(j);
    expect(await secRow(id, "purpose")).toMatchObject({ version: 1, body: { text: FIRST } });
  });

  it("K432-API-017 区画は 1 チケット 20 まで：20 個目までは 200・21 個目は 409・E-SEC-006・行は増えない", async () => {
    const id = await newTicket(); // 3 つ
    for (let i = 1; i <= 17; i++) {
      const key = `free_s${String(i).padStart(2, "0")}`;
      expect((await patch(writer, id, key, { text: `メモ ${i}`, label: `メモ ${i}` })).status, key).toBe(200);
    }
    expect(await count("select count(*) as n from ticket_sections where ticket_id = $1 and deleted_at is null", [id])).toBe(20);
    const r = await patch(writer, id, "free_s18", { text: "21 個目", label: "21 個目" });
    expect(r.status).toBe(409);
    const j = await json(r);
    expect(j["code"]).toBe("E-SEC-006");
    noFieldNoDetails(j);
    expect(await count("select count(*) as n from ticket_sections where ticket_id = $1", [id])).toBe(20);
  });

  it("K432-API-018 並べ替え：目的を末尾へ。200・order と位置が変わる・版の行もやり取りの行も増えない", async () => {
    const id = await newTicket();
    const d = await ok(await patch(writer, id, "purpose", { position: 2 }));
    expect(d).toMatchObject({ key: "purpose", order: ["done", "todo", "purpose"], position: 30, version: 1, changed: true });
    const pos = (
      await f.admin.query<{ section_key: string; position: number }>(
        "select section_key, position from ticket_sections where ticket_id = $1 order by position",
        [id],
      )
    ).rows;
    expect(pos).toEqual([
      { section_key: "done", position: 10 },
      { section_key: "todo", position: 20 },
      { section_key: "purpose", position: 30 },
    ]);
    expect((await sectionsOf(id)).map((x) => x.key)).toEqual(["done", "todo", "purpose"]);
    expect((await verRows(id, "purpose")).map((x) => x.version)).toEqual([1]);
    expect(await changeLines(id)).toHaveLength(0);
    expect((await audits(id)).map((a) => a.action)).toEqual(["ticket.section.reorder"]);
  });

  it("K432-API-019 並べ替えだけのときは version を見ない：別の人が中身を直した後でも、古い version のままで通る", async () => {
    const id = await newTicket();
    await ok(await patch(mate, id, "purpose", { version: 1, text: "佐藤が直した" }));
    const d = await ok(await patch(writer, id, "purpose", { version: 1, position: 0 }));
    expect(d).toMatchObject({ order: ["purpose", "done", "todo"], version: 2, body: { text: "佐藤が直した" } });
  });

  it("K432-API-020 見えない物：別の会社の人・無い id は入口が 404・NOT_FOUND、消したチケットは口が 404・E-PAGE-001（有ることを漏らさない）", async () => {
    const id = await newTicket();
    for (const [who, tid] of [
      [outsider, id],
      [writer, randomUUID()],
    ] as const) {
      const r = await patch(who, tid, "purpose", { version: 1, text: "x" });
      expect(r.status).toBe(404);
      const j = await json(r);
      expect(j["code"]).toBe("NOT_FOUND");
      noFieldNoDetails(j);
    }
    const gone = await newTicket();
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [gone]);
    const rg = await patch(writer, gone, "purpose", { version: 1, text: "x" });
    expect(rg.status).toBe(404);
    const jg = await json(rg);
    expect(jg["code"]).toBe("E-PAGE-001");
    noFieldNoDetails(jg);
    expect((await secRow(id, "purpose"))!.version).toBe(1);
  });

  it("K432-API-021 見えるが書けない人（閲覧のみ）：403・何も変わらない", async () => {
    const id = await newTicket();
    const r = await patch(viewer, id, "purpose", { version: 1, text: "見るだけの人が書いた" });
    expect(r.status).toBe(403);
    expect((await json(r))["code"]).toBe("FORBIDDEN");
    expect(await secRow(id, "purpose")).toMatchObject({ version: 1, body: { text: FIRST } });
    expect(await count("select count(*) as n from ticket_section_versions where ticket_id = $1", [id])).toBe(3);
  });

  it("K432-API-022 ログインしていない：401・何も書かない", async () => {
    const id = await newTicket();
    const r = await patch(null, id, "purpose", { version: 1, text: "x" });
    expect(r.status).toBe(401);
    expect((await secRow(id, "purpose"))!.version).toBe(1);
  });

  it("K432-API-023 入力：知らない欄（番号・区画の id・作った人）は 422（strict・field は body）・形の誤り・何も変えない体は 422（形の誤りは欄ごとの理由）・何も書かない", async () => {
    const id = await newTicket();
    for (const b of [
      { version: 1, text: "x", number: "EG-9" },
      { version: 1, text: "x", section_id: randomUUID() },
      { version: 1, text: "x", created_by: writer.id },
    ]) {
      expect((await patch(writer, id, "purpose", b)).status, JSON.stringify(b)).toBe(422);
    }
    const bad: [string, unknown][] = [
      ["version", { version: 0, text: "x" }],
      ["version", { version: "1", text: "x" }],
      ["text", { version: 1, text: 5 }],
      ["position", { position: -1 }],
      ["position", { position: 20 }],
      ["remove", { version: 1, remove: false }],
      ["label", { version: 1, label: "" }],
      ["label", { version: 1, label: "あ".repeat(61) }],
    ];
    for (const [field, b] of bad) {
      const r = await patch(writer, id, "free", b);
      expect(r.status, JSON.stringify(b)).toBe(422);
      expect(fields(await json(r)), JSON.stringify(b)).toContain(field);
    }
    for (const b of [{}, { version: 1 }]) {
      expect((await patch(writer, id, "purpose", b)).status, JSON.stringify(b)).toBe(422);
    }
    expect(await secRow(id, "free")).toBeUndefined();
    expect((await secRow(id, "purpose"))!.version).toBe(1);
  });

  it("K432-API-024 完了したチケットも本文を直せる：200・版が増える（版に残るので戻せる・D-150.30）", async () => {
    const id = await newTicket();
    await f.admin.query(
      "update tickets set completed_at = now(), completed_by = $2, stage_id = (select id from ticket_stages where tenant_id = $3 and key = 'done') where id = $1",
      [id, writer.id, T.tenantId],
    );
    const d = await ok(await patch(writer, id, "todo", { version: 1, text: "- [x] 作る\n- [x] 送る" }));
    expect(d["version"]).toBe(2);
  });

  it("K432-API-025 手順 S1 失敗（区画の行は書けたが版の行が書けない）：503・E-PAGE-003・区画も版もやり取りも証跡も残らない・ログに本文が出ない", async () => {
    const id = await newTicket();
    const drop = await injectFail("ticket_section_versions", `new.ticket_id = '${id}'`);
    const logs: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" ")));
    try {
      const r = await patch(writer, id, "purpose", { version: 1, text: "ログに出してはいけない本文" });
      expect(r.status).toBe(503);
      expect((await json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      spy.mockRestore();
      await drop();
    }
    expect(await secRow(id, "purpose")).toMatchObject({ version: 1, body: { text: FIRST } });
    expect((await verRows(id, "purpose")).map((x) => x.version)).toEqual([1]);
    expect(await changeLines(id)).toHaveLength(0);
    expect(await audits(id)).toHaveLength(0);
    expect(logs.some((l) => l.includes("[ticket-section]"))).toBe(true);
    expect(logs.join("\n")).not.toContain("ログに出してはいけない本文");
    expect(logs.join("\n")).not.toContain("請求書を送る");
  });

  it("K432-API-026 手順 S2 失敗（やり取りの変更の 1 行が書けない）：503・E-PAGE-003・区画も版も残らない", async () => {
    const id = await newTicket();
    const drop = await injectFail("ticket_messages", `new.ticket_id = '${id}' and new.kind = 'change'`);
    try {
      const r = await patch(writer, id, "purpose", { version: 1, text: "直す" });
      expect(r.status).toBe(503);
      expect((await json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      await drop();
    }
    expect(await secRow(id, "purpose")).toMatchObject({ version: 1, body: { text: FIRST } });
    expect((await verRows(id, "purpose")).map((x) => x.version)).toEqual([1]);
    expect(await audits(id)).toHaveLength(0);
  });

  it("K432-API-027 手順 S3 失敗（証跡が書けない）：503・E-PAGE-003・区画も版もやり取りも残らない（証跡だけ落ちても、書いた物を生かしたまま返さない）", async () => {
    const id = await newTicket();
    const drop = await injectFail("audit_events", `new.target_id = '${id}' and new.action like 'ticket.section.%'`);
    try {
      const r = await patch(writer, id, "purpose", { version: 1, text: "直す" });
      expect(r.status).toBe(503);
      expect((await json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      await drop();
    }
    expect(await secRow(id, "purpose")).toMatchObject({ version: 1, body: { text: FIRST } });
    expect((await verRows(id, "purpose")).map((x) => x.version)).toEqual([1]);
    expect(await changeLines(id)).toHaveLength(0);
  });

  it("K432-API-028 二重書きの食い違いが 0：どの区画も、区画の版・中身が版の行の最新と同じ。版の行はアプリの役では書き換えられない（追記だけ）", async () => {
    const id = await newTicket();
    await ok(await patch(writer, id, "purpose", { version: 1, text: "2 回目" }));
    await ok(await patch(mate, id, "purpose", { version: 2, text: "3 回目" }));
    await ok(await patch(writer, id, "free_x1", { text: "メモ", label: "メモ" }));
    await ok(await patch(writer, id, "purpose", { position: 3 }));
    await ok(await patch(writer, id, "free_x1", { version: 1, remove: true }));
    const bad = await count(
      `select count(*) as n from ticket_sections s where s.tenant_id = $1 and (
         s.version <> (select max(v.version) from ticket_section_versions v where v.section_id = s.id)
         or s.body is distinct from (select v.body from ticket_section_versions v where v.section_id = s.id and v.version = s.version))`,
      [T.tenantId],
    );
    expect(bad).toBe(0);
    expect(await count("select count(*) as n from ticket_sections where tenant_id = $1", [T.tenantId])).toBeGreaterThan(5);
    await expect(f.pool.query("update ticket_section_versions set body = '{}'::jsonb")).rejects.toThrow(/permission denied/);
    await expect(f.pool.query("delete from ticket_section_versions")).rejects.toThrow(/permission denied/);
  });

  it("K432-API-029 版の列だけで「確認が古くなる」が分かる：実施事項を直すと、古い版を持った完了の小窓は todo_changed で止まる", async () => {
    const id = await newTicket();
    await ok(await patch(writer, id, "todo", { version: 1, text: "- [x] 作る\n- 送る" }));
    const ctx = { tenantId: T.tenantId, userId: writer.id, role: "member" as const, stepUpAt: null };
    const r = await withTenant(
      f.pool,
      ctx,
      async (cl) =>
        (
          await cl.query<{ v: { error?: string } }>("select app.ticket_complete($1, $2::integer[], $3, $4) as v", [
            id,
            [1],
            1,
            true,
          ])
        ).rows[0]!.v,
    );
    expect(r.error).toBe("todo_changed");
    expect((await secRow(id, "todo"))!.version).toBe(2);
  });

  it("K432-API-030 本文（text）を送らずに足す：position だけ・label だけでも 200・空の本文の版 1 ができる（空の見出しを足せる）", async () => {
    const id = await newTicket();
    const a = await ok(await patch(writer, id, "counterpart", { position: 0 }));
    expect(a).toMatchObject({ key: "counterpart", body: { text: "" }, version: 1, order: ["counterpart", "purpose", "done", "todo"] });
    const b = await ok(await patch(writer, id, "free_e1", { label: "空の見出し" }));
    expect(b).toMatchObject({ key: "free_e1", label: "空の見出し", body: { text: "", label: "空の見出し" }, version: 1 });
    expect((await verRows(id, "free_e1")).map((x) => x.version)).toEqual([1]);
  });
});
