// K-433「版を読む口（listTicketVersions）と戻す口（restoreTicketVersion）」の単体の試験（口と DB・本物の Postgres）。名前の頭の行 ID（K433-API-…）は 11_tickets/K-433.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
// 履歴は K-432 の口（updateTicketSection）で作る。戻す口は K-432 の DB の関数（app.ticket_section_set）を呼ぶので、版・やり取りの行・証跡の書き方は K-432 と同じ。
//
// 試験が決める口の形（契約は 05_flow/screen_api.d/K-433.py で足す）:
//   listTicketVersions   GET /api/v1/tickets/:id/versions?section_key=&cursor=&limit=（120 回／分／人・そのチケットを見られる人）
//     200 { data: Version[], meta: { limit, next_cursor } }・Cache-Control: private, no-store
//     Version = { section_key, label, version, body, edited_by: { id, name } | null, edited_at, edited_by_clone, is_current }（差分は口が作らない＝本文をそのまま返す）
//     並び：新しい順（edited_at の降順・同じ時刻なら区画の位置の昇順・版の降順）。section_key を省くとチケット全体。消した区画の版は出さない
//     cursor は何件目から（数字）・limit は 1〜200（既定 50）
//   restoreTicketVersion POST /api/v1/tickets/:id/versions/:v/restore（60 回／分／人・書ける人）
//     入力（strict・どちらも必須）: { section_key: string, current_version: integer(>=1) }（current_version＝今見ている最新の版。合わなければ 409）
//     201 { data: { key, label, body, version, position, order, changed, removed } }（K-432 の答えと同じ形）
//     409 E-SEC-004（K-432 と同じ・先に直された）／E-SEC-020（戻す先が今の中身と同じ）。404 は E-PAGE-001。404・409 には field・details を付けない
//   戻すと新しい版が 1 つ増え、版の行は消えない（追記だけ・D-150.14）。やり取りの変更の 1 行・証跡（ticket.section.restore）は同じ取引
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { withTenant } from "@kaname/db/context";
import type { Fixture, Person } from "../fixture.js";
import { makeSectionFixture } from "./ticket-sections.harness.js";

let f: Fixture;
let T: { tenantId: string; rootScope: string };
let O: { tenantId: string; rootScope: string };
let writer: Person; // 鈴木
let mate: Person; // 佐藤（担当者）
let viewer: Person;
let outsider: Person;
let task: { id: string };

type Json = Record<string, unknown> & { data?: unknown; meta?: Record<string, unknown> };
const json = async (r: Response) => (await r.json()) as Json;
const jst = (days = 0) => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
const FIRST = "月末の請求を出す";
const newTicket = async (): Promise<string> => {
  const r = await f.req("POST", "/tickets", {
    body: {
      scope_id: T.rootScope,
      kind_id: task.id,
      title: "請求書を送る",
      assignee_member_id: mate.id,
      due_on: jst(3),
      sections: { purpose: FIRST, done: "- 先方が受け取った", todo: "- 作る\n- 送る" },
    },
    headers: writer.auth,
  });
  expect(r.status, await r.clone().text()).toBe(201);
  return String(((await json(r)).data as Record<string, unknown>)["id"]);
};
const patch = async (who: Person, id: string, key: string, b: unknown) => {
  const r = await f.req("PATCH", `/tickets/${id}/sections/${key}`, { body: b, headers: who.auth });
  expect(r.status, await r.clone().text()).toBe(200);
};
/** 目的の履歴：版 1（作成）→ 版 2（佐藤）→ 版 3（鈴木） */
const history = async (): Promise<string> => {
  const id = await newTicket();
  await patch(mate, id, "purpose", { version: 1, text: "佐藤の直し" });
  await patch(writer, id, "purpose", { version: 2, text: "鈴木の直し" });
  return id;
};
const list = (who: Person | null, id: string, q = "") =>
  f.req("GET", `/tickets/${id}/versions${q}`, { headers: who?.auth ?? {} });
const restore = (who: Person | null, id: string, v: string | number, b: unknown, headers: Record<string, string> = {}) =>
  f.req("POST", `/tickets/${id}/versions/${v}/restore`, { body: b, headers: { ...(who?.auth ?? {}), ...headers } });
const rows = async (r: Response) => {
  expect(r.status, await r.clone().text()).toBe(200);
  const j = await json(r);
  return { data: j.data as Record<string, unknown>[], meta: j.meta! };
};
const tag = (data: Record<string, unknown>[]) => data.map((x) => `${x["section_key"]}:${x["version"]}`);
const secRow = async (id: string, key: string) =>
  (
    await f.admin.query<{ version: number; position: number; body: { text?: string; label?: string }; deleted_at: string | null }>(
      "select version, position, body, deleted_at from ticket_sections where ticket_id = $1 and section_key = $2",
      [id, key],
    )
  ).rows[0];
const verRows = async (id: string, key: string) =>
  (
    await f.admin.query<{ version: number; body: { text?: string }; edited_by: string | null }>(
      `select v.version, v.body, v.edited_by from ticket_section_versions v
         join ticket_sections s on s.id = v.section_id where s.ticket_id = $1 and s.section_key = $2 order by v.version`,
      [id, key],
    )
  ).rows;
const changeLines = async (id: string) =>
  (
    await f.admin.query<{ body: string; changes: Record<string, unknown>[] }>(
      "select body, changes from ticket_messages where ticket_id = $1 and kind = 'change' order by created_at, id",
      [id],
    )
  ).rows;
const audits = async (id: string, like = 'ticket.section.%') =>
  (
    await f.admin.query<{ action: string; payload: Record<string, unknown> }>(
      "select action, payload from audit_events where target_id = $1 and action like $2 order by created_at, id",
      [id, like],
    )
  ).rows;
const count = async (sql: string, p: unknown[] = []) => Number((await f.admin.query<{ n: string }>(sql, p)).rows[0]!.n);
const fields = (j: Json) => ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
const noFieldNoDetails = (j: Json) => {
  expect(j["field"]).toBeUndefined();
  expect(j["details"]).toBeUndefined();
};
const injectFail = async (table: string, cond: string): Promise<() => Promise<void>> => {
  const n = `k433_${randomUUID().replace(/-/g, "").slice(0, 10)}`;
  await f.admin.query(
    `create or replace function ${n}() returns trigger language plpgsql as $$ begin raise exception 'k433 injected' using errcode = 'XX000'; end $$`,
  );
  await f.admin.query(`create trigger ${n} before insert on ${table} for each row when (${cond}) execute function ${n}()`);
  return async () => {
    await f.admin.query(`drop trigger if exists ${n} on ${table}`);
    await f.admin.query(`drop function if exists ${n}()`);
  };
};

beforeAll(async () => {
  f = await makeSectionFixture(["ticket-sections", "ticket-versions"]);
  for (const op of ["createTicket", "updateTicketSection", "restoreTicketVersion", "listTicketVersions"]) f.limits[op] = 10_000;
  T = await f.company("K433 の会社", "EG");
  O = await f.company("K433 の別の会社", "OT");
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

describe("K-433 版を読む：状態 × 入口 × 利用者の状態（口・本物の DB）", () => {
  it("K433-API-001 区画の版の一覧：新しい順・今の版に印・書いた人の名前・本文そのまま（差分は返さない）・貯めない", async () => {
    const id = await history();
    const r = await list(writer, id, "?section_key=purpose");
    expect(r.headers.get("cache-control")).toMatch(/private/);
    expect(r.headers.get("cache-control")).toMatch(/no-store/);
    const { data, meta } = await rows(r);
    expect(tag(data)).toEqual(["purpose:3", "purpose:2", "purpose:1"]);
    expect(Object.keys(data[0]!).sort()).toEqual([
      "body",
      "edited_at",
      "edited_by",
      "edited_by_clone",
      "is_current",
      "label",
      "section_key",
      "version",
    ]);
    expect(data[0]).toMatchObject({
      label: "目的",
      body: { text: "鈴木の直し" },
      edited_by: { id: writer.id, name: "鈴木" },
      edited_by_clone: false,
      is_current: true,
    });
    expect(data[1]).toMatchObject({ body: { text: "佐藤の直し" }, edited_by: { id: mate.id, name: "佐藤" }, is_current: false });
    expect(data[2]).toMatchObject({ body: { text: FIRST }, is_current: false });
    expect(meta).toMatchObject({ limit: 50, next_cursor: null });
  });

  it("K433-API-002 区画を省くとチケット全体：新しい順で、同じ時刻なら区画の位置の順", async () => {
    const id = await history();
    const { data } = await rows(await list(writer, id));
    expect(tag(data)).toEqual(["purpose:3", "purpose:2", "purpose:1", "done:1", "todo:1"]);
  });

  it("K433-API-003 ページ：limit 2 → 次の分は next_cursor（何件目から）で続き、最後は next_cursor が null", async () => {
    const id = await history();
    const p1 = await rows(await list(writer, id, "?limit=2"));
    expect(tag(p1.data)).toEqual(["purpose:3", "purpose:2"]);
    expect(p1.meta).toMatchObject({ limit: 2, next_cursor: "2" });
    const p2 = await rows(await list(writer, id, "?limit=2&cursor=2"));
    expect(tag(p2.data)).toEqual(["purpose:1", "done:1"]);
    expect(p2.meta["next_cursor"]).toBe("4");
    const p3 = await rows(await list(writer, id, "?limit=2&cursor=4"));
    expect(tag(p3.data)).toEqual(["todo:1"]);
    expect(p3.meta["next_cursor"]).toBeNull();
  });

  it("K433-API-004 見える範囲：閲覧のみの人は読める・別の会社の人・無い id は入口が 404・NOT_FOUND、消したチケットは口が 404・E-PAGE-001（field も details も付けない）", async () => {
    const id = await history();
    expect(tag((await rows(await list(viewer, id, "?section_key=purpose"))).data)).toHaveLength(3);
    for (const [who, tid] of [
      [outsider, id],
      [writer, randomUUID()],
    ] as const) {
      const r = await list(who, tid);
      expect(r.status).toBe(404);
      const j = await json(r);
      expect(j["code"]).toBe("NOT_FOUND"); // 入口の行の確かめ（4.1）が先に止める
      noFieldNoDetails(j);
    }
    const gone = await history();
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [gone]);
    const rg = await list(writer, gone);
    expect(rg.status).toBe(404);
    const jg = await json(rg);
    expect(jg["code"]).toBe("E-PAGE-001"); // 消したチケットは入口を通り、口が断る
    noFieldNoDetails(jg);
  });

  it("K433-API-005 区画：無い鍵・形の違う鍵・消した自由欄は 404・E-PAGE-001。消した自由欄の版は、チケット全体の一覧にも出ない", async () => {
    const id = await history();
    await patch(writer, id, "free_a1", { text: "メモ", label: "メモ" });
    await patch(writer, id, "free_a1", { version: 1, remove: true });
    for (const key of ["nokey", "A-b", "free_a1"]) {
      const r = await list(writer, id, `?section_key=${key}`);
      expect(r.status, key).toBe(404);
      expect((await json(r))["code"]).toBe("E-PAGE-001");
    }
    expect(tag((await rows(await list(writer, id))).data).some((x) => x.startsWith("free_a1"))).toBe(false);
  });

  it("K433-API-006 入力：limit が範囲の外・cursor が数字でないは 422（入口の共通の形）・ログインしていないは 401", async () => {
    const id = await history();
    for (const q of ["?limit=0", "?limit=201", "?cursor=x"]) expect((await list(writer, id, q)).status, q).toBe(422);
    expect((await list(null, id)).status).toBe(401);
  });
});

describe("K-433 版を戻す：状態 × 入口 × 利用者の状態（口・本物の DB）", () => {
  it("K433-API-007 版 1 に戻す：201・新しい版 4 が 1 つ増え、中身は版 1・版 1〜3 の行は消えない（追記だけ）", async () => {
    const id = await history();
    const r = await restore(writer, id, 1, { section_key: "purpose", current_version: 3 });
    expect(r.status, await r.clone().text()).toBe(201);
    const d = (await json(r)).data as Record<string, unknown>;
    expect(Object.keys(d).sort()).toEqual(["body", "changed", "key", "label", "order", "position", "removed", "version"]);
    expect(d).toMatchObject({
      key: "purpose",
      label: "目的",
      body: { text: FIRST },
      version: 4,
      position: 10,
      order: ["purpose", "done", "todo"],
      changed: true,
      removed: false,
    });
    expect(await secRow(id, "purpose")).toMatchObject({ version: 4, body: { text: FIRST } });
    const v = await verRows(id, "purpose");
    expect(v.map((x) => x.version)).toEqual([1, 2, 3, 4]);
    expect(v.map((x) => x.body.text)).toEqual([FIRST, "佐藤の直し", "鈴木の直し", FIRST]);
    expect(v[3]!.edited_by).toBe(writer.id);
    // 別の GET（版の一覧）でも新しい版が先頭に出る
    const { data } = await rows(await list(writer, id, "?section_key=purpose"));
    expect(tag(data)).toEqual(["purpose:4", "purpose:3", "purpose:2", "purpose:1"]);
  });

  it("K433-API-008 やり取りに「戻した」の 1 行・証跡（ticket.section.restore）に戻した元の版。本文の文字はどちらにも入らない", async () => {
    const id = await history();
    await f.admin.query("delete from ticket_messages where ticket_id = $1 and kind = 'change'", [id]);
    await restore(writer, id, 1, { section_key: "purpose", current_version: 3 });
    const lines = await changeLines(id);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      body: "鈴木が「目的」を版 1 の中身に戻した（版 3 → 4）",
      changes: [{ field: "section", from: "版 3", to: "版 4", note: "目的 ・ 版 1 に戻した" }],
    });
    const a = await audits(id, "ticket.section.restore");
    expect(a).toHaveLength(1);
    expect(Object.keys(a[0]!.payload).sort()).toEqual(["from_version", "restored_from", "section_key", "ticket_id", "to_version"]);
    expect(a[0]!.payload["restored_from"]).toBe(1);
    expect(JSON.stringify([lines, a])).not.toContain(FIRST);
  });

  it("K433-API-009 今見ている版が古い（先に直された）：409・E-SEC-004・先に直した人の名前の文・field も details も付けない・何も変わらない", async () => {
    const id = await history();
    const r = await restore(mate, id, 1, { section_key: "purpose", current_version: 2 });
    expect(r.status).toBe(409);
    const j = await json(r);
    expect(j["code"]).toBe("E-SEC-004");
    expect(j["message"]).toBe("鈴木さんが先に直しました。読み直してから、もう一度直してください");
    noFieldNoDetails(j);
    expect(await secRow(id, "purpose")).toMatchObject({ version: 3, body: { text: "鈴木の直し" } });
    expect((await verRows(id, "purpose")).map((x) => x.version)).toEqual([1, 2, 3]);
  });

  it("K433-API-010 戻す先が今の中身と同じ：409・E-SEC-020「もう同じ中身です」・版は増えない", async () => {
    const id = await history();
    const r = await restore(writer, id, 3, { section_key: "purpose", current_version: 3 });
    expect(r.status).toBe(409);
    const j = await json(r);
    expect(j["code"]).toBe("E-SEC-020");
    expect(j["message"]).toBe("もう同じ中身です");
    noFieldNoDetails(j);
    expect((await verRows(id, "purpose")).map((x) => x.version)).toEqual([1, 2, 3]);
  });

  it("K433-API-011 無い物：無い版・無い区画・消した自由欄・数字でない道の v（abc・0・01）は 404・E-PAGE-001（行は増えない）", async () => {
    const id = await history();
    await patch(writer, id, "free_a1", { text: "メモ", label: "メモ" });
    await patch(writer, id, "free_a1", { version: 1, remove: true });
    for (const [v, b] of [
      [99, { section_key: "purpose", current_version: 3 }],
      [1, { section_key: "nokey", current_version: 1 }],
      [1, { section_key: "free_a1", current_version: 1 }],
      [2, { section_key: "done", current_version: 1 }],
      ["abc", { section_key: "purpose", current_version: 3 }],
      ["0", { section_key: "purpose", current_version: 3 }],
      ["01", { section_key: "purpose", current_version: 3 }],
    ] as const) {
      const r = await restore(writer, id, v, b);
      expect(r.status, JSON.stringify(b)).toBe(404);
      const j = await json(r);
      expect(j["code"]).toBe("E-PAGE-001");
      noFieldNoDetails(j);
    }
    expect((await verRows(id, "purpose")).map((x) => x.version)).toEqual([1, 2, 3]);
  });

  it("K433-API-012 見える範囲と権限：閲覧のみの人は 403・別の会社の人は 404・NOT_FOUND・ログインしていないは 401・何も書かない", async () => {
    const id = await history();
    const b = { section_key: "purpose", current_version: 3 };
    const rv = await restore(viewer, id, 1, b);
    expect(rv.status).toBe(403);
    expect((await json(rv))["code"]).toBe("FORBIDDEN");
    const ro = await restore(outsider, id, 1, b);
    expect(ro.status).toBe(404);
    expect((await json(ro))["code"]).toBe("NOT_FOUND"); // 入口の行の確かめ（4.1）が先に止める
    expect((await restore(null, id, 1, b)).status).toBe(401);
    expect((await secRow(id, "purpose"))!.version).toBe(3);
  });

  it("K433-API-013 入力：知らない欄（本文・番号）は 422（strict・field は body）・section_key か current_version が無い・current_version が 0 は 422（欄の名前が出る）", async () => {
    const id = await history();
    for (const b of [
      { section_key: "purpose", current_version: 3, text: "x" },
      { section_key: "purpose", current_version: 3, number: "EG-9" },
    ]) {
      expect((await restore(writer, id, 1, b)).status, JSON.stringify(b)).toBe(422);
    }
    const bad: [string, unknown][] = [
      ["section_key", { current_version: 3 }],
      ["current_version", { section_key: "purpose" }],
      ["current_version", { section_key: "purpose", current_version: 0 }],
    ];
    for (const [field, b] of bad) {
      const r = await restore(writer, id, 1, b);
      expect(r.status, JSON.stringify(b)).toBe(422);
      expect(fields(await json(r)), JSON.stringify(b)).toContain(field);
    }
    expect((await secRow(id, "purpose"))!.version).toBe(3);
  });

  it("K433-API-014 2 つの画面で同時に戻す：1 本は 201・1 本は 409（E-SEC-004）・新しい版は 1 つだけ", async () => {
    const id = await history();
    const b = { section_key: "purpose", current_version: 3 };
    const rs = await Promise.all([restore(writer, id, 1, b), restore(mate, id, 2, b)]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await json(rs.find((r) => r.status === 409)!))["code"]).toBe("E-SEC-004");
    expect((await verRows(id, "purpose")).map((x) => x.version)).toEqual([1, 2, 3, 4]);
  });

  it("K433-API-015 同じ冪等キーで 2 回：2 回とも 201 で同じ答え・版は 1 つだけ増え、やり取りの行も 1 つ", async () => {
    const id = await history();
    const b = { section_key: "purpose", current_version: 3 };
    const k = { "idempotency-key": randomUUID() };
    const r1 = await restore(writer, id, 1, b, k);
    const r2 = await restore(writer, id, 1, b, k);
    expect([r1.status, r2.status]).toEqual([201, 201]);
    expect(((await json(r2)).data as Record<string, unknown>)["version"]).toBe(4);
    expect((await verRows(id, "purpose")).map((x) => x.version)).toEqual([1, 2, 3, 4]);
    expect((await changeLines(id)).filter((l) => l.body.includes("戻した"))).toHaveLength(1);
  });

  it("K433-API-016 手順 S1 失敗（版の行が書けない）：503・E-PAGE-003・区画も版もやり取りも証跡も残らない・ログに本文が出ない", async () => {
    const id = await history();
    const before = (await changeLines(id)).length;
    const drop = await injectFail("ticket_section_versions", `new.ticket_id = '${id}'`);
    const logs: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" ")));
    try {
      const r = await restore(writer, id, 1, { section_key: "purpose", current_version: 3 });
      expect(r.status).toBe(503);
      expect((await json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      spy.mockRestore();
      await drop();
    }
    expect(await secRow(id, "purpose")).toMatchObject({ version: 3, body: { text: "鈴木の直し" } });
    expect((await verRows(id, "purpose")).map((x) => x.version)).toEqual([1, 2, 3]);
    expect((await changeLines(id)).length).toBe(before);
    expect(await audits(id, "ticket.section.restore")).toHaveLength(0);
    expect(logs.some((l) => l.includes("[ticket-section]"))).toBe(true);
    expect(logs.join("\n")).not.toContain(FIRST);
  });

  it("K433-API-017 戻すと確認が古くなる：実施事項を戻すと版が進み、古い版を持った完了の小窓は todo_changed で止まる", async () => {
    const id = await newTicket();
    await patch(writer, id, "todo", { version: 1, text: "- [x] 作る\n- [x] 送る" });
    const r = await restore(writer, id, 1, { section_key: "todo", current_version: 2 });
    expect(r.status, await r.clone().text()).toBe(201);
    expect((await secRow(id, "todo"))).toMatchObject({ version: 3, body: { text: "- 作る\n- 送る" } });
    const ctx = { tenantId: T.tenantId, userId: writer.id, role: "member" as const, stepUpAt: null };
    const out = await withTenant(
      f.pool,
      ctx,
      async (cl) =>
        (
          await cl.query<{ v: { error?: string } }>("select app.ticket_complete($1, $2::integer[], $3, $4) as v", [
            id,
            [0, 1],
            2,
            true,
          ])
        ).rows[0]!.v,
    );
    expect(out.error).toBe("todo_changed");
  });

  it("K433-API-018 戻しても並びも別の区画も変わらない・二重書きの食い違いが 0（区画の版・中身が版の行の最新と同じ）", async () => {
    const id = await history();
    await restore(writer, id, 2, { section_key: "purpose", current_version: 3 });
    expect(await secRow(id, "done")).toMatchObject({ version: 1, position: 20 });
    expect(await secRow(id, "todo")).toMatchObject({ version: 1, position: 50 });
    expect(await secRow(id, "purpose")).toMatchObject({ version: 4, position: 10, body: { text: "佐藤の直し" } });
    const bad = await count(
      `select count(*) as n from ticket_sections s where s.ticket_id = $1 and (
         s.version <> (select max(v.version) from ticket_section_versions v where v.section_id = s.id)
         or s.body is distinct from (select v.body from ticket_section_versions v where v.section_id = s.id and v.version = s.version))`,
      [id],
    );
    expect(bad).toBe(0);
  });

  it("K433-API-019 自由欄を戻すと名前も戻る：版 1 の名前と本文に戻り、新しい版 3 になる", async () => {
    const id = await newTicket();
    await patch(writer, id, "free_a1", { text: "調べたこと", label: "調査メモ" });
    await patch(writer, id, "free_a1", { version: 1, text: "調べ直した", label: "調査の記録" });
    const r = await restore(writer, id, 1, { section_key: "free_a1", current_version: 2 });
    expect(r.status, await r.clone().text()).toBe(201);
    const d = (await json(r)).data as Record<string, unknown>;
    expect(d).toMatchObject({ key: "free_a1", label: "調査メモ", version: 3, body: { text: "調べたこと", label: "調査メモ" } });
    expect((await secRow(id, "free_a1"))!.body).toEqual({ text: "調べたこと", label: "調査メモ" });
  });
});
