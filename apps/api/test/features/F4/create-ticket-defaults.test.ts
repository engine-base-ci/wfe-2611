// K-437「作るとき種別の既定のテスト仕様を写す（app.ticket_create）と、選べなくなった・親が深すぎるの断りを 404・409 に直す」の単体の試験（口・本物の DB）。
// 名前の頭の行 ID（K437-API-…）は 11_tickets/K-437.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。
//   既定のテスト仕様 ＝ kind_sections.default_test_specs（区画ごとの jsonb の配列）。作る時点の種別の形を写す（D-150.12）
//   1 項目の形 ＝ { check_kind: machine|ai|human, title: 1〜200 字, judge_type?: 文字, params?: 入れ物 }（K-434 の createTestSpec の入力と同じ形）
//   作るときの業務の型（D-150.11）：入力 work_type_id（任意）。無ければ候補（app.work_type_candidates）が 1 つのときだけ自動で入り、0 件・複数なら選ばないまま作れる。
//   入力があれば app.work_type_pick（K-439・{id,name,version} か null）で確かめ、null は 404（E-WT-001・欄なし）。選んだ時点の今の版を work_type_version に残す（選んだ版のまま）
//   前からの createTicket の試験（create-ticket.test.ts・K-60）は K-437 が carry で替えた版（404・409 の期待）。ここは足す分だけ
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { KanameError } from "@kaname/errors";
import { ticketHooks } from "../../../src/hooks/tickets.js";
import { TITLE_MAX } from "../../../src/features/F4/create-ticket/input.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";

let f: Fixture;
let T: { tenantId: string; rootScope: string };
let O: { tenantId: string; rootScope: string };
let writer: Person;
let mate: Person;
let viewer: Person;
let outsider: Person;
let task: { id: string };
let issue: { id: string };
let otherTask: { id: string };

const json = async (r: Response) => (await r.json()) as Record<string, unknown> & { data?: Record<string, unknown> };
const jst = (days = 0) => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
const body = (extra: Record<string, unknown> = {}) => ({
  scope_id: T.rootScope,
  kind_id: task.id,
  title: "請求書を送る",
  assignee_member_id: mate.id,
  due_on: jst(3),
  sections: { purpose: "月末の請求を出す", done: "先方が受け取った", todo: "- 作る\n- 送る" },
  ...extra,
});
const create = (who: Person, b: unknown = body(), headers: Record<string, string> = {}) =>
  f.req("POST", "/tickets", { body: b, headers: { ...who.auth, ...headers } });
const createOk = async (who: Person, b: unknown = body()) => {
  const r = await create(who, b);
  expect(r.status, await r.clone().text()).toBe(201);
  return (await json(r)).data as Record<string, unknown>;
};
const count = async (sql: string, p: unknown[] = []) => Number((await f.admin.query<{ n: string }>(sql, p)).rows[0]!.n);
const ticketsIn = (tenant: string) => count("select count(*) as n from tickets where tenant_id = $1", [tenant]);
const specsOf = async (ticketId: unknown) =>
  (
    await f.admin.query<{
      check_kind: string;
      title: string;
      judge_type: string | null;
      params: Record<string, unknown>;
      version: number;
      off_reason: string | null;
      created_by: string | null;
      tenant_id: string;
    }>(
      "select check_kind, title, judge_type, params, version, off_reason, created_by, tenant_id from test_specs where ticket_id = $1 and deleted_at is null order by title",
      [ticketId],
    )
  ).rows;
/** 種別の区画の既定のテスト仕様を置く（null で外す） */
const setDefaults = (kindId: string, sectionKey: string, v: unknown) =>
  f.admin.query("update kind_sections set default_test_specs = $3::jsonb where kind_id = $1 and section_key = $2", [
    kindId,
    sectionKey,
    v === null ? null : JSON.stringify(v),
  ]);
const clearDefaults = (kindId: string) =>
  f.admin.query("update kind_sections set default_test_specs = null where kind_id = $1", [kindId]);

// ① 機械の項目は K-434 の 8 つの判定の型から選び、設定値は型ごとの最小限の形だけ（word_list：target と、禁止語 forbidden・必須語 required の文字の並び）
/** 選べない・見えない選び先の断り（控え帳 2026-11-21 01:15・20:50）：404 で、欄（field）・details・detail は付けない（在るかを漏らさない）。409 も同じ */
const noFields = (j: Record<string, unknown>, label = "") => {
  for (const k of ["field", "details", "detail"]) expect(k in j, `${label} ${k}`).toBe(false);
};
const gone = (status: number, j: Record<string, unknown>, code = "E-PAGE-001", label = "") => {
  expect(status, label).toBe(404);
  expect(j["code"], label).toBe(code);
  noFields(j, label);
};

const SPEC_M = {
  check_kind: "machine",
  title: "目的に禁止語が入っていない",
  judge_type: "word_list",
  params: { target: "purpose", forbidden: ["至急", "ASAP"], required: ["請求"] },
};
const SPEC_A = { check_kind: "ai", title: "文面がていねいか", params: {} };
const SPEC_H = { check_kind: "human", title: "先方の担当者が内容を見た" };

// 業務の型（運営の会社の全社向けの型。候補の条件は K-439：kind_id が work_type・消していない・current_version の版が active）
const OPS = "00000000-0000-4000-8000-000000000001";
let stash: string[] = [];
const made: string[] = [];
/** 運営の型を 1 つ置く（各試験の終わりに消した扱いになる）。version は current_version の版 */
async function skill(o: {
  name: string;
  kind?: string;
  scope?: string | null;
  deleted?: boolean;
  draftOnly?: boolean;
}) {
  const key = `k437-${Math.random().toString(36).slice(2, 10)}`;
  const id = (
    await f.admin.query<{ id: string }>(
      `insert into skills (tenant_id, key, name, kind_id, purpose, current_version, scope_id, deleted_at)
       values ($1, $2, $3, $4, $5, 1, $6, $7) returning id`,
      [OPS, key, o.name, o.kind ?? "work_type", `${o.name}ための型`, o.scope ?? null, o.deleted ? new Date() : null],
    )
  ).rows[0]!.id;
  await f.admin.query(
    "insert into skill_versions (skill_id, version, state, fields, released_at) values ($1, 1, $2, '{}'::jsonb, now())",
    [id, o.draftOnly ? "draft" : "active"],
  );
  made.push(id);
  return id;
}
const nextVersion = async (id: string, version: number) => {
  await f.admin.query(
    "insert into skill_versions (skill_id, version, state, fields, released_at) values ($1, $2, 'active', '{}'::jsonb, now())",
    [id, version],
  );
  await f.admin.query("update skills set current_version = $2 where id = $1", [id, version]);
};
const typeOf = async (ticketId: unknown) =>
  (
    await f.admin.query<{ work_type_id: string | null; work_type_version: number | null }>(
      "select work_type_id, work_type_version from tickets where id = $1",
      [ticketId],
    )
  ).rows[0]!;

beforeAll(async () => {
  f = await makeFixture([ticketHooks]);
  f.limits["createTicket"] = 10_000;
  T = await f.company("K437 の会社", "EG");
  O = await f.company("K437 の別の会社", "OT");
  writer = await f.person(T.tenantId, T.rootScope, { name: "書く人", ticketAbility: "edit" });
  mate = await f.person(T.tenantId, T.rootScope, { name: "担当の人", ticketAbility: "edit" });
  viewer = await f.person(T.tenantId, T.rootScope, { name: "見るだけの人", ticketAbility: "view" });
  outsider = await f.person(O.tenantId, O.rootScope, { name: "別の会社の人", ticketAbility: "edit" });
  const kinds = (await json(await f.req("GET", "/ticket_kinds", { headers: writer.auth }))).data as unknown as {
    id: string;
    name: string;
  }[];
  task = kinds.find((k) => k.name === "タスク")!;
  issue = kinds.find((k) => k.name === "課題")!;
  const ok = (await json(await f.req("GET", "/ticket_kinds", { headers: outsider.auth }))).data as unknown as {
    id: string;
    name: string;
  }[];
  otherTask = ok.find((k) => k.name === "タスク")!;
  // 今ある業務の型は消した扱いにして始める（終わりに戻す）。候補が 0 件の所から各試験が型を置く
  stash = (
    await f.admin.query<{ id: string }>(
      "select id from skills where tenant_id = $1 and kind_id = 'work_type' and deleted_at is null",
      [OPS],
    )
  ).rows.map((r) => r.id);
  await f.admin.query("update skills set deleted_at = now() where id = any($1::uuid[])", [stash]);
}, 60_000);
afterEach(async () => {
  await f.admin.query("update skills set deleted_at = now() where id = any($1::uuid[])", [made.splice(0)]);
});
afterAll(async () => {
  if (f) {
    await f.admin.query("update skills set deleted_at = now() where id = any($1::uuid[])", [made.splice(0)]);
    await f.admin.query("update skills set deleted_at = null where id = any($1::uuid[])", [stash]);
    await f.close();
  }
});

describe("K-437 作るとき種別の既定のテスト仕様を写す（口・本物の DB）", () => {
  it("K437-API-001 既定あり（3 つの種類）× 作る：test_specs が 3 行。値は写し元のとおり・版 1・OFF の理由なし・作った人と同じ会社", async () => {
    await clearDefaults(task.id);
    await setDefaults(task.id, "done", [SPEC_M, SPEC_A]);
    await setDefaults(task.id, "purpose", [SPEC_H]);
    const t = await createOk(writer);
    const rows = await specsOf(t["id"]);
    expect(rows.map((r) => r.title).sort()).toEqual(
      ["先方の担当者が内容を見た", "目的に禁止語が入っていない", "文面がていねいか"].sort(),
    );
    const m = rows.find((r) => r.check_kind === "machine")!;
    expect(m).toMatchObject({
      judge_type: "word_list",
      params: { target: "purpose", forbidden: ["至急", "ASAP"], required: ["請求"] },
      version: 1,
      off_reason: null,
      created_by: writer.id,
      tenant_id: T.tenantId,
    });
    expect(rows.find((r) => r.check_kind === "ai")).toMatchObject({ judge_type: null, params: {}, version: 1 });
    expect(rows.find((r) => r.check_kind === "human")).toMatchObject({ judge_type: null, params: {}, version: 1 });
    // 写した後に元の既定を壊しても、写した行の中身（語の並びの要素と並び順まで）は変わらない（値で写している）
    await setDefaults(task.id, "done", [
      { check_kind: "machine", title: "書き換えた", judge_type: "required_field", params: { target: "done" } },
    ]);
    expect((await specsOf(t["id"])).find((r) => r.check_kind === "machine")!.params).toEqual({
      target: "purpose",
      forbidden: ["至急", "ASAP"],
      required: ["請求"],
    });
    await clearDefaults(task.id);
  });

  it("K437-API-002 作った後に種別の既定を書き換える：前に作ったチケットは変わらず、次に作るチケットは新しい中身（作る時点の形・D-150.12・E3）", async () => {
    await clearDefaults(task.id);
    await setDefaults(task.id, "done", [SPEC_A]);
    const before = await createOk(writer);
    await setDefaults(task.id, "done", [SPEC_H, { check_kind: "ai", title: "もう 1 つ足した" }]);
    const after = await createOk(writer);
    expect((await specsOf(before["id"])).map((r) => r.title)).toEqual([SPEC_A.title]);
    expect((await specsOf(after["id"])).map((r) => r.title).sort()).toEqual([SPEC_H.title, "もう 1 つ足した"].sort());
    await clearDefaults(task.id);
  });

  it("K437-API-003 既定なし（null・空の配列）の種別 × 作る：201・test_specs は 0 行", async () => {
    await clearDefaults(task.id);
    const a = await createOk(writer);
    expect(await specsOf(a["id"])).toHaveLength(0);
    await setDefaults(task.id, "done", []);
    const b = await createOk(writer);
    expect(await specsOf(b["id"])).toHaveLength(0);
    await clearDefaults(task.id);
  });

  it("K437-API-004 外した区画（mode hidden）・消した区画の既定は写さない。使っている区画の分だけ写る", async () => {
    await clearDefaults(task.id);
    await setDefaults(task.id, "done", [SPEC_A]);
    await setDefaults(task.id, "free", [SPEC_H]); // タスクの自由欄は初めから外してある（hidden）
    await setDefaults(task.id, "risks", [{ check_kind: "human", title: "消した区画の分" }]);
    await f.admin.query("update kind_sections set deleted_at = now() where kind_id = $1 and section_key = 'risks'", [
      task.id,
    ]);
    try {
      const t = await createOk(writer);
      expect((await specsOf(t["id"])).map((r) => r.title)).toEqual([SPEC_A.title]);
    } finally {
      await f.admin.query("update kind_sections set deleted_at = null where kind_id = $1 and section_key = 'risks'", [
        task.id,
      ]);
      await clearDefaults(task.id);
    }
  });

  it("K437-API-005 別の種別・別の会社の既定は混ざらない（作る種別の既定だけ）", async () => {
    await clearDefaults(task.id);
    await clearDefaults(issue.id);
    await clearDefaults(otherTask.id);
    await setDefaults(issue.id, "done", [{ check_kind: "human", title: "課題の分" }]);
    await setDefaults(otherTask.id, "done", [{ check_kind: "human", title: "別の会社のタスクの分" }]);
    await setDefaults(task.id, "done", [SPEC_A]);
    try {
      const t = await createOk(writer);
      expect((await specsOf(t["id"])).map((r) => r.title)).toEqual([SPEC_A.title]);
      expect(
        await count("select count(*) as n from test_specs where tenant_id = $1 and title = '課題の分'", [T.tenantId]),
      ).toBe(0);
    } finally {
      await clearDefaults(task.id);
      await clearDefaults(issue.id);
      await clearDefaults(otherTask.id);
    }
  });

  it("K437-API-006 形の合わない項目は飛ばして、合う項目だけ写す：201（種類が 3 つ以外・題名が空・201 字・オブジェクトでない・params の形違い・① で型が無い／型が 8 つの外／設定値が形違い・② ③ に型や設定値がある）", async () => {
    await clearDefaults(task.id);
    await setDefaults(task.id, "done", [
      SPEC_A,
      { check_kind: "robot", title: "種類が違う" },
      { check_kind: "human", title: "   " },
      { check_kind: "human", title: "あ".repeat(201) },
      "文字だけの項目",
      { check_kind: "ai", title: "params が配列", params: [1, 2] },
      { check_kind: "machine", title: "① で型が無い", params: { target: "purpose" } },
      { check_kind: "machine", title: "型が 8 つの外", judge_type: "number_match", params: { target: "purpose" } },
      { check_kind: "machine", title: "設定値が形違い（target が無い）", judge_type: "required_field", params: {} },
      {
        check_kind: "machine",
        title: "設定値に余計な鍵",
        judge_type: "required_field",
        params: { target: "purpose", extra: 1 },
      },
      { check_kind: "human", title: "② ③ に型がある", judge_type: "required_field", params: { target: "purpose" } },
      { check_kind: "ai", title: "② ③ に設定値がある", params: { x: 1 } },
      { check_kind: "human", title: "あ".repeat(200) },
      { check_kind: "human", title: "\t　前後の空白（全角・タブ）　 " },
      { check_kind: "machine", title: "合う機械の項目", judge_type: "required_field", params: { target: "purpose" } },
    ]);
    try {
      const t = await createOk(writer);
      // 前後の空白は K-434 の足す口と同じ落とし方（半角に加え全角の空白・タブも落とす）で、落とした題名で残る
      expect((await specsOf(t["id"])).map((r) => r.title).sort()).toEqual(
        [SPEC_A.title, "あ".repeat(200), "前後の空白（全角・タブ）", "合う機械の項目"].sort(),
      );
    } finally {
      await clearDefaults(task.id);
    }
  });

  it("K437-API-007 区画の既定が配列でない（オブジェクト・文字・数）：全部飛ばして 201。チケットも区画も作られる", async () => {
    await clearDefaults(task.id);
    await setDefaults(task.id, "done", { check_kind: "ai", title: "配列でない" });
    await setDefaults(task.id, "purpose", "文字だけ");
    await setDefaults(task.id, "todo", 7);
    try {
      const t = await createOk(writer);
      expect(await specsOf(t["id"])).toHaveLength(0);
      expect(await count("select count(*) as n from ticket_sections where ticket_id = $1", [t["id"]])).toBe(3);
    } finally {
      await clearDefaults(task.id);
    }
  });

  it("K437-API-008 同じ題名の項目が 2 つ：2 つとも写す（同じ題名の点検は lintTestSpecs＝K-436 が見る。作る口では断らない）", async () => {
    await clearDefaults(task.id);
    await setDefaults(task.id, "done", [SPEC_A, { ...SPEC_A }]);
    try {
      const t = await createOk(writer);
      expect(await specsOf(t["id"])).toHaveLength(2);
    } finally {
      await clearDefaults(task.id);
    }
  });

  it("K437-API-009 担当者は、書ける人なら誰でも指定できる（D-150.7）：別の人を担当者にして 201・その人の受け箱に「担当になりました」。見るだけの権限の人を担当者にしても同じ（答えで変わる物 7）", async () => {
    for (const p of [mate, viewer]) {
      const t = await createOk(writer, body({ assignee_member_id: p.id }));
      expect(t["assignee_member_id"]).toBe(p.id);
      const n = await f.admin.query<{ member_id: string; event_kind_id: string }>(
        "select member_id, event_kind_id from notifications where payload->>'ticket_id' = $1",
        [t["id"]],
      );
      expect(n.rows).toEqual([{ member_id: p.id, event_kind_id: "ticket.assigned" }]);
    }
  });

  it("K437-API-010 種別（消した・書いている間に消された）× 作る：404・E-PAGE-001・欄なし・何も作られない", async () => {
    const k = (
      await f.admin.query<{ id: string }>(
        "insert into ticket_kinds (tenant_id, name) values ($1, '消す種別') returning id",
        [T.tenantId],
      )
    ).rows[0]!.id;
    await f.admin.query("update ticket_kinds set deleted_at = now() where id = $1", [k]);
    const before = await ticketsIn(T.tenantId);
    const r = await create(writer, body({ kind_id: k }));
    gone(r.status, await json(r));
    expect(await ticketsIn(T.tenantId)).toBe(before);
  });

  it("K437-API-011 担当者（抜けた・止められた・ワークスペースを抜けた）× 作る：404・E-PAGE-001・欄なし・何も作られない", async () => {
    const gone = await f.person(T.tenantId, T.rootScope, { name: "抜けた人" });
    await f.admin.query("update members set deleted_at = now() where id = $1", [gone.id]);
    const stop = await f.person(T.tenantId, T.rootScope, { name: "止められた人" });
    await f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [stop.id]);
    const left = await f.person(T.tenantId, T.rootScope, { name: "ワークスペースを抜けた人" });
    await f.admin.query("insert into tenant_memberships (tenant_id, member_id, status) values ($1, $2, 'left')", [
      T.tenantId,
      left.id,
    ]);
    const before = await ticketsIn(T.tenantId);
    for (const p of [gone, stop, left]) {
      const r = await create(writer, body({ assignee_member_id: p.id }));
      gone(r.status, await json(r), "E-PAGE-001", p.id);
    }
    expect(await ticketsIn(T.tenantId)).toBe(before);
  });

  it("K437-API-012 知らせる人（抜けた）× 作る：404・E-PAGE-001・欄なし・何も作られない。受け箱も増えない", async () => {
    const gone = await f.person(T.tenantId, T.rootScope, { name: "抜けた知らせる人" });
    await f.admin.query("update members set deleted_at = now() where id = $1", [gone.id]);
    const before = await ticketsIn(T.tenantId);
    const notes = await count("select count(*) as n from notifications where tenant_id = $1", [T.tenantId]);
    const r = await create(writer, body({ notify_member_ids: [viewer.id, gone.id] }));
    gone(r.status, await json(r));
    expect(await ticketsIn(T.tenantId)).toBe(before);
    expect(await count("select count(*) as n from notifications where tenant_id = $1", [T.tenantId])).toBe(notes);
  });

  it("K437-API-013 別の会社の種別・担当者・知らせる人 × 作る：同じ 404・E-PAGE-001・欄なし。「ある」ことも相手の名前も返さない", async () => {
    const before = await ticketsIn(T.tenantId);
    for (const [extra, field] of [
      [{ kind_id: otherTask.id }, "kind_id"],
      [{ assignee_member_id: outsider.id }, "assignee_member_id"],
      [{ notify_member_ids: [outsider.id] }, "notify_member_ids"],
    ] as const) {
      const r = await create(writer, body(extra));
      const text = await r.text();
      gone(r.status, JSON.parse(text), "E-PAGE-001", field);
      expect(text, field).not.toContain("別の会社の人");
    }
    expect(await ticketsIn(T.tenantId)).toBe(before);
  });

  it("K437-API-014 親が深すぎる（3 段目を親にする）× 作る：409・E-VAL-015・欄・details なし・何も作られない。2 段目までは 201", async () => {
    const a = await createOk(writer);
    const b = await createOk(writer, body({ parent_ticket_id: a["id"] }));
    const c = await createOk(writer, body({ parent_ticket_id: b["id"] }));
    expect(c["parent_ticket_id"]).toBe(b["id"]);
    const before = await ticketsIn(T.tenantId);
    const r = await create(writer, body({ parent_ticket_id: c["id"] }));
    expect(r.status).toBe(409);
    const j = await json(r);
    expect(j["code"]).toBe("E-VAL-015");
    noFields(j);
    expect(await ticketsIn(T.tenantId)).toBe(before);
  });

  it("K437-API-015 前から同じ番号のまま：親が無い・消えた・別の会社 → 404・E-PAGE-001／書けないグループ・別の会社のグループ → 403／必須の区画が空 → 409・E-VAL-013・欄なし（PM の決め 2026-11-21 02:00：DB の種別の形で決まる物は契約に書けない）", async () => {
    const p = await createOk(writer);
    await f.admin.query("update tickets set deleted_at = now(), deleted_by = $2 where id = $1", [p["id"], writer.id]);
    const r1 = await create(writer, body({ parent_ticket_id: p["id"] }));
    gone(r1.status, await json(r1));
    const r2 = await create(writer, body({ scope_id: O.rootScope }));
    expect(r2.status).toBe(403);
    const r3 = await create(writer, body({ sections: { purpose: "", done: "x", todo: "y" } }));
    expect(r3.status).toBe(409);
    const j3 = await json(r3);
    expect(j3["code"]).toBe("E-VAL-013");
    noFields(j3);
  });

  it("K437-API-016 答えの体：404・409 にも code・正本の文（message）が付き、欄（field）・details・detail は付かない。404 の文は「見つかりませんでした」・409 の文は 4 つ（親子は 3 段まで・期限は今日か後・開始日は期限より前・必須の区画は書かないと作れない）", async () => {
    const k = (
      await f.admin.query<{ id: string }>(
        "insert into ticket_kinds (tenant_id, name) values ($1, '消す種別 2') returning id",
        [T.tenantId],
      )
    ).rows[0]!.id;
    await f.admin.query("update ticket_kinds set deleted_at = now() where id = $1", [k]);
    const r404 = await create(writer, body({ kind_id: k }));
    const j404 = await json(r404);
    gone(r404.status, j404);
    expect(j404["message"]).toBe("見つかりませんでした。消されたか、見る権限が無いかもしれません");
    const a = await createOk(writer);
    const b = await createOk(writer, body({ parent_ticket_id: a["id"] }));
    const c = await createOk(writer, body({ parent_ticket_id: b["id"] }));
    const r409 = await create(writer, body({ parent_ticket_id: c["id"] }));
    const j409 = await json(r409);
    expect(r409.status).toBe(409);
    expect(j409["message"]).toBe("チケットの親子は 3 段までです。ほかの親を選んでください");
    noFields(j409);
    // 契約に書けない断り（今日で決まる期限・DB の種別の形で決まる必須の区画）も 409・欄なし（PM の決め 2026-11-21 02:00）
    const rDue = await create(writer, body({ due_on: jst(-2) }));
    const jDue = await json(rDue);
    expect(rDue.status).toBe(409);
    expect(jDue["code"]).toBe("E-VAL-012");
    expect(jDue["message"]).toBe("期限は今日か、それより後の日にしてください");
    noFields(jDue);
    // 欄どうしの比べ合い（開始が期限より後）も契約に書けないので 409・欄なし（PM の決め 2026-11-21・D-150.34・番号 E-VAL-028）
    const rStart = await create(writer, body({ start_on: jst(10), due_on: jst(3) }));
    const jStart = await json(rStart);
    expect(rStart.status).toBe(409);
    expect(jStart["code"]).toBe("E-VAL-028");
    expect(jStart["message"]).toBe("開始日は期限より前の日にしてください");
    noFields(jStart);
    const rSec = await create(writer, body({ sections: { purpose: "", done: "x", todo: "y" } }));
    const jSec = await json(rSec);
    expect(rSec.status).toBe(409);
    expect(jSec["code"]).toBe("E-VAL-013");
    expect(jSec["message"]).toBe("この区画は書かないと作れません");
    noFields(jSec);
  });

  it("K437-API-017 エラーの正本と契約：E-VAL-012・E-VAL-013・E-VAL-015・E-VAL-028 は conflict（409）・E-PAGE-001 は 404 で、口が返す状態と正本から引いた状態が同じ。契約の createTicket の 4xx に 404 の E-PAGE-001・E-WT-001 と 409 の E-VAL-012・E-VAL-013・E-VAL-015・E-VAL-028 があり、404 の E-VAL-014 は無い（選べない選び先は E-PAGE-001）。正本（errors.json）に E-VAL-014 が無い（口がもう出さない番号は外した）。契約の入力の形が期限に format: date・開始に空か format: date の anyOf・題名に pattern を持ち、createTicket の 422 に x-unexpressible-422 が無い（UNEXPRESSIBLE_422 の createTicket が空）", async () => {
    expect(new KanameError("E-VAL-015").status).toBe(409);
    expect(new KanameError("E-VAL-012").status).toBe(409);
    expect(new KanameError("E-VAL-013").status).toBe(409);
    expect(new KanameError("E-VAL-028").status).toBe(409);
    expect(new KanameError("E-PAGE-001").status).toBe(404);
    const eps = JSON.parse(
      readFileSync(fileURLToPath(new URL("../../../../../08_api/endpoints.json", import.meta.url)), "utf8"),
    ) as {
      endpoints: { operation_id?: string; outputs_4xx: { status: number; code: string }[] }[];
    };
    const e = eps.endpoints.find((x) => x.operation_id === "createTicket")!;
    const pairs = e.outputs_4xx.map((o) => `${o.status} ${o.code}`);
    expect(pairs).toContain("404 E-PAGE-001");
    expect(pairs).toContain("404 E-WT-001");
    expect(pairs).toContain("409 E-VAL-015");
    expect(pairs).toContain("409 E-VAL-012");
    expect(pairs).toContain("409 E-VAL-013");
    expect(pairs).toContain("409 E-VAL-028");
    expect(pairs).not.toContain("404 E-VAL-014");
    expect(pairs).not.toContain("422 E-VAL-014");
    const cat = JSON.parse(
      readFileSync(fileURLToPath(new URL("../../../../../07_qa/test-specs/errors.json", import.meta.url)), "utf8"),
    ) as { errors: { id: string }[] };
    expect(cat.errors.map((x) => x.id)).not.toContain("E-VAL-014");
    // 契約の借りを全部この葉が持つ（PM の決め 2026-11-21 05:50）：暦に無い日付は format: date・題名の空白だけは pattern で契約が断り、
    // UNEXPRESSIBLE_422 の createTicket は空（createTicket の 422 に x-unexpressible-422 が無い）
    const oa = readFileSync(fileURLToPath(new URL("../../../../../08_api/openapi.yaml", import.meta.url)), "utf8");
    const input = /\n {4}TicketCreateInput:\n([\s\S]*?)\n {4}[A-Za-z]\w*:\n/.exec(oa)?.[1] ?? "";
    expect(input).not.toBe("");
    const prop = (name: string) =>
      new RegExp(`\\n {8}${name}:\\n([\\s\\S]*?)(?=\\n {8}[a-z_]+:\\n|$)`).exec(input)?.[1] ?? "";
    expect(prop("due_on")).toContain("format: date");
    expect(prop("start_on")).toContain("anyOf");
    expect(prop("start_on")).toContain("format: date");
    expect(prop("title")).toContain("pattern: \\S");
    // 題名の長さ：契約の maxLength と口の TITLE_MAX が同じ定数（D-150.34・題名は NFKC で整えず生の字で数える・PM の決め 06:40）
    const titleMax = /\n\s+maxLength: (\d+)/.exec(prop("title"))?.[1];
    expect(Number(titleMax), "契約の title の maxLength").toBe(TITLE_MAX);
    const from = oa.indexOf("      operationId: createTicket\n");
    expect(from).toBeGreaterThan(0);
    const op = oa.slice(from, oa.indexOf("\n  /", from));
    expect(op).not.toContain("x-unexpressible-422");
  });

  it("K437-API-018 失敗（手順 S1）：既定のテスト仕様を書く所で DB が落ちる：500・チケットも区画も版も test_specs も受け箱も残らない（全部戻る）", async () => {
    await clearDefaults(task.id);
    await setDefaults(task.id, "done", [SPEC_A, { check_kind: "human", title: "途中で落ちる項目" }]);
    await f.admin.query(`create or replace function app.k437_fail() returns trigger language plpgsql as $$ begin
      if new.title = '途中で落ちる項目' then raise exception 'k437 試験の失敗'; end if; return new; end $$`);
    await f.admin.query(
      "create trigger k437_fail before insert on test_specs for each row execute function app.k437_fail()",
    );
    const before = await ticketsIn(T.tenantId);
    const specs = await count("select count(*) as n from test_specs where tenant_id = $1", [T.tenantId]);
    const secs = await count("select count(*) as n from ticket_sections where tenant_id = $1", [T.tenantId]);
    const notes = await count("select count(*) as n from notifications where tenant_id = $1", [T.tenantId]);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect((await create(writer)).status).toBe(500);
    } finally {
      spy.mockRestore();
      await f.admin.query("drop trigger k437_fail on test_specs");
      await f.admin.query("drop function app.k437_fail()");
      await clearDefaults(task.id);
    }
    expect(await ticketsIn(T.tenantId)).toBe(before);
    expect(await count("select count(*) as n from test_specs where tenant_id = $1", [T.tenantId])).toBe(specs);
    expect(await count("select count(*) as n from ticket_sections where tenant_id = $1", [T.tenantId])).toBe(secs);
    expect(await count("select count(*) as n from notifications where tenant_id = $1", [T.tenantId])).toBe(notes);
  });

  it("K437-API-019 失敗（手順 S2）：担当者への知らせ（受け箱の行）を書く所で DB が落ちる：500・写したはずの test_specs も残らない", async () => {
    await clearDefaults(task.id);
    await setDefaults(task.id, "done", [SPEC_A]);
    await f.admin.query(`create or replace function app.k437_fail2() returns trigger language plpgsql as $$ begin
      if new.event_kind_id = 'ticket.assigned' and new.payload->>'title' = '知らせで落ちる' then raise exception 'k437 試験の失敗 2'; end if; return new; end $$`);
    await f.admin.query(
      "create trigger k437_fail2 before insert on notifications for each row execute function app.k437_fail2()",
    );
    const before = await ticketsIn(T.tenantId);
    const specs = await count("select count(*) as n from test_specs where tenant_id = $1", [T.tenantId]);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect((await create(writer, body({ title: "知らせで落ちる" }))).status).toBe(500);
    } finally {
      spy.mockRestore();
      await f.admin.query("drop trigger k437_fail2 on notifications");
      await f.admin.query("drop function app.k437_fail2()");
      await clearDefaults(task.id);
    }
    expect(await ticketsIn(T.tenantId)).toBe(before);
    expect(await count("select count(*) as n from test_specs where tenant_id = $1", [T.tenantId])).toBe(specs);
  });

  it("K437-API-020 二度押し（同じ冪等キー）：同じチケットを返す。test_specs は 1 回分だけ（二重に入らない）", async () => {
    await clearDefaults(task.id);
    await setDefaults(task.id, "done", [SPEC_A, SPEC_H]);
    try {
      const key = { "idempotency-key": randomUUID() };
      const r1 = await create(writer, body(), key);
      const r2 = await create(writer, body(), key);
      expect(r1.status).toBe(201);
      expect(r2.status).toBe(201);
      const id1 = ((await json(r1)).data as Record<string, unknown>)["id"];
      expect(((await json(r2)).data as Record<string, unknown>)["id"]).toBe(id1);
      expect(await specsOf(id1)).toHaveLength(2);
    } finally {
      await clearDefaults(task.id);
    }
  });

  it("K437-API-021 同時に 2 人が作る：それぞれのチケットに既定が 1 回ずつ入る。番号は重ならない", async () => {
    await clearDefaults(task.id);
    await setDefaults(task.id, "done", [SPEC_A]);
    try {
      const [a, b] = await Promise.all([
        create(writer, body({ title: "同時 1" })),
        create(mate, body({ title: "同時 2" })),
      ]);
      expect(a.status).toBe(201);
      expect(b.status).toBe(201);
      const ta = (await json(a)).data as Record<string, unknown>;
      const tb = (await json(b)).data as Record<string, unknown>;
      expect(ta["number"]).not.toBe(tb["number"]);
      expect(await specsOf(ta["id"])).toHaveLength(1);
      expect(await specsOf(tb["id"])).toHaveLength(1);
    } finally {
      await clearDefaults(task.id);
    }
  });

  it("K437-API-022 守り：ログにチケットの題名と既定の項目の題名が出ない", async () => {
    await clearDefaults(task.id);
    await setDefaults(task.id, "done", [{ check_kind: "human", title: "ログに出してはいけない項目の題名" }]);
    const logs: string[] = [];
    const spies = (["log", "info", "warn", "error"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" "))),
    );
    try {
      await createOk(writer, body({ title: "ログに出してはいけない題名" }));
    } finally {
      for (const s of spies) s.mockRestore();
      await clearDefaults(task.id);
    }
    const all = logs.join("\n");
    expect(all).not.toContain("ログに出してはいけない題名");
    expect(all).not.toContain("ログに出してはいけない項目の題名");
  });

  it("K437-API-024 業務の型：候補が 1 つ・入力なし × 作る：その型が自動で入る（work_type_id と、そのときの今の版 work_type_version）。別の GET の詳細でも同じ", async () => {
    const id = await skill({ name: "請求書を作る" });
    const t = await createOk(writer);
    expect(t["work_type_id"]).toBe(id);
    expect(t["work_type_version"]).toBe(1);
    expect(await typeOf(t["id"])).toEqual({ work_type_id: id, work_type_version: 1 });
    const d = (await json(await f.req("GET", `/tickets/${t["id"]}`, { headers: writer.auth }))).data!;
    expect((d["ticket"] as Record<string, unknown>)["work_type_id"]).toBe(id);
  });

  it("K437-API-025 業務の型：候補が 0 件・複数で、入力なし × 作る：どちらも 201・型は空のまま（選ばないまま作れる・D-150.11）", async () => {
    const none = await createOk(writer);
    expect(await typeOf(none["id"])).toEqual({ work_type_id: null, work_type_version: null });
    await skill({ name: "型 A" });
    await skill({ name: "型 B" });
    const many = await createOk(writer);
    expect(await typeOf(many["id"])).toEqual({ work_type_id: null, work_type_version: null });
  });

  it("K437-API-026 業務の型：入力の work_type_id（候補が複数のうちの 1 つ・候補が 1 つのときの同じ型）× 作る：その型とそのときの今の版", async () => {
    const a = await skill({ name: "型 A" });
    const b = await skill({ name: "型 B" });
    const t = await createOk(writer, body({ work_type_id: b }));
    expect(await typeOf(t["id"])).toEqual({ work_type_id: b, work_type_version: 1 });
    await f.admin.query("update skills set deleted_at = now() where id = $1", [a]);
    const u = await createOk(writer, body({ work_type_id: b }));
    expect(await typeOf(u["id"])).toEqual({ work_type_id: b, work_type_version: 1 });
  });

  it("K437-API-027 業務の型：選べない型（無い id・別の種類の型・消した型・下書きの版だけの型・会社の型）× 作る：404・E-WT-001・欄なし・何も作られない・受け箱も増えない", async () => {
    await skill({ name: "候補に出る型" });
    const bad = [
      randomUUID(),
      await skill({ name: "目標の型", kind: "goal" }),
      await skill({ name: "消した型", deleted: true }),
      await skill({ name: "下書きだけの型", draftOnly: true }),
      await skill({ name: "会社の型", scope: T.rootScope }),
    ];
    const before = await ticketsIn(T.tenantId);
    const notes = await count("select count(*) as n from notifications where tenant_id = $1", [T.tenantId]);
    for (const id of bad) {
      const r = await create(writer, body({ work_type_id: id }));
      gone(r.status, await json(r), "E-WT-001", id);
    }
    expect(await ticketsIn(T.tenantId)).toBe(before);
    expect(await count("select count(*) as n from notifications where tenant_id = $1", [T.tenantId])).toBe(notes);
  });

  it("K437-API-028 業務の型：型の新しい版が出た後 × 作る：前に作ったチケットは選んだ版のまま・次に作るチケットは新しい版", async () => {
    const id = await skill({ name: "請求書を作る" });
    const before = await createOk(writer);
    await nextVersion(id, 2);
    const after = await createOk(writer);
    expect(await typeOf(before["id"])).toEqual({ work_type_id: id, work_type_version: 1 });
    expect(await typeOf(after["id"])).toEqual({ work_type_id: id, work_type_version: 2 });
  });

  it("K437-API-029 業務の型：work_type_id の形（uuid でない・空・null・数）× 作る：422・欄 work_type_id・何も作られない", async () => {
    const before = await ticketsIn(T.tenantId);
    for (const v of ["abc", "", null, 7]) {
      const r = await create(writer, body({ work_type_id: v }));
      expect(r.status, String(v)).toBe(422);
      expect(JSON.stringify((await json(r))["details"]), String(v)).toContain("work_type_id");
    }
    expect(await ticketsIn(T.tenantId)).toBe(before);
  });

  it("K437-API-023 権限・口を直に：見るだけの人は 403・別の会社のグループは 403・ログインなしは 401。どれも test_specs は増えない。アプリの役は写しの内側の関数を直に呼べない", async () => {
    await clearDefaults(task.id);
    await setDefaults(task.id, "done", [SPEC_A]);
    const specs = await count("select count(*) as n from test_specs where tenant_id = $1", [T.tenantId]);
    try {
      expect((await create(viewer)).status).toBe(403);
      expect((await create(writer, body({ scope_id: O.rootScope }))).status).toBe(403);
      expect((await f.req("POST", "/tickets", { body: body() })).status).toBe(401);
    } finally {
      await clearDefaults(task.id);
    }
    expect(await count("select count(*) as n from test_specs where tenant_id = $1", [T.tenantId])).toBe(specs);
    // 写しの内側の関数は、作る関数の中からだけ呼ぶ（アプリの役には渡さない）
    const priv = await f.admin.query<{ copy: boolean; create: boolean }>(
      "select has_function_privilege('kaname_app', 'app.ticket_default_specs_copy(uuid,uuid)', 'execute') as copy, has_function_privilege('kaname_app', 'app.ticket_create(jsonb)', 'execute') as create",
    );
    expect(priv.rows[0]).toEqual({ copy: false, create: true });
  });
});
