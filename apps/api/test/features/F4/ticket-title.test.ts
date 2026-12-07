// K-1456「updateTicket の組『題名』」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1456-API-…）は 11_tickets/K-1456.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める口の形（口と欄ごとの処理の表は K-387。この葉が組 ticketTitle を表の末尾に足す）:
//   updateTicket  PATCH /api/v1/tickets/:id   body：title（字）
//     200 { data: { ticket: { id, number, updated_at, title }, changed, message_id: null } }
//     題名は作るときと同じ決まり（D-150.34）：送った字のまま受け（入口の NFKC を当てない）、前後の空白だけ落とす・送った字で 201 字以上は 422
//     422 VALIDATION_ERROR 欄 title「題名を入れてください」「題名は 200 文字までです」／403 FORBIDDEN／404 E-PAGE-001／503 E-PAGE-003
//     段は見ない（完了・承認待ち・実行中でも直せる）。同じ題名は何も書かず changed false。知らせ（受け箱）は出さない
//   更新の行と証跡は、取引の終わりに K-1464 の引き金 tickets_change_people が K-1462 の app.ticket_change_log で書く：
//     changes [{ field: "title", from, to }]・本文「〈名前〉 が題名を変えた」・証跡 action ticket.change
// DB の関数（packages/db/migrations/20261202120000_ticket_title_set.sql）:
//   app.ticket_title_set(p_ticket uuid, p jsonb) returns jsonb … p は { title }。
//     答え { ticket, changed, message_id: null } か { error: not_member | not_found | not_writable | guard_failed | bad_title | title_empty | title_long, field? }
//
// 口の振る舞い（K-387 の apps/api/src/hooks/ticket-update.ts の register）は、試験の本体（it の中）の ready() で 1 回だけ読む。
//   まだ無いファイルを準備で読んで準備ごと落とさないため（準備の赤と本体の赤を分ける・answer=8f745003d023）。
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { withTenant } from "@kaname/db/context";
import { ticketHooks } from "../../../src/hooks/tickets.js";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";
import {
  changeRows,
  failInsert,
  fieldRows,
  mkTicket,
  ticketAudits,
  type World as LogWorld,
} from "./change-log.harness.js";

let f: Fixture;
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..", "..", "..");
let loaded = false;
async function ready(): Promise<void> {
  if (loaded) return;
  const m = (await import(join(HERE, "..", "..", "..", "src", "hooks", "ticket-update.ts"))) as {
    register: HookModule;
  };
  Object.assign(f.hooks, m.register.make({ appPool: f.pool } as unknown as HookDeps));
  loaded = true;
}
beforeAll(async () => {
  f = await makeFixture([ticketHooks]);
}, 60_000);
afterAll(async () => {
  await f?.close();
});

type Json = Record<string, unknown>;
const asJson = async (r: Response): Promise<Json> => (await r.json()) as Json;
const sorted = (o: object): string[] => Object.keys(o).sort();
const noExtra = (j: Json): void => {
  for (const k of ["field", "details", "detail"]) expect(Object.keys(j), `${k} を付けない`).not.toContain(k);
};
const EMPTY_MSG = "題名を入れてください";
const LONG_MSG = "題名は 200 文字までです";

interface World extends LogWorld {
  viewer: Person;
  stranger: Person;
}
async function world(): Promise<World> {
  await ready();
  const c = await f.company(`K1456 の会社 ${Math.random().toString(36).slice(2, 7)}`, "TT");
  const kindId = (
    await f.admin.query<{ id: string }>(
      "select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null",
      [c.tenantId],
    )
  ).rows[0]!.id;
  const boss = await f.person(c.tenantId, c.rootScope, { name: "高本", ticketAbility: "edit" });
  const sato = await f.person(c.tenantId, c.rootScope, { name: "佐藤", ticketAbility: "edit" });
  const viewer = await f.person(c.tenantId, c.rootScope, { name: "読むだけの人", ticketAbility: "view" });
  // 見えない人は根の下の別のグループの席に置く（根の席の人は根のチケットが見える）
  const otherScope = (
    await f.admin.query<{ id: string }>(
      "insert into scopes (tenant_id, name, ticket_prefix, parent_id) values ($1, '別のグループ', 'OT', $2) returning id",
      [c.tenantId, c.rootScope],
    )
  ).rows[0]!.id;
  const stranger = await f.person(c.tenantId, otherScope, { name: "見えない人", ticketAbility: null });
  return { tenantId: c.tenantId, root: c.rootScope, kindId, boss, sato, viewer, stranger };
}
const mk = (w: World, o: { title?: string; stage?: string; assignee?: string | null } = {}) =>
  mkTicket(f, w, { title: o.title ?? "前の題名", stage: o.stage ?? "doing", assignee: o.assignee });
const titleOf = async (id: string): Promise<{ title: string; updated_at: Date; stage: string }> =>
  (
    await f.admin.query<{ title: string; updated_at: Date; stage: string }>(
      "select t.title, t.updated_at, s.key as stage from tickets t join ticket_stages s on s.id = t.stage_id where t.id = $1",
      [id],
    )
  ).rows[0]!;
const titleRows = (id: string) => fieldRows(f, id, "title");
const inboxOf = async (ticketId: string): Promise<number> =>
  Number(
    (
      await f.admin.query<{ n: string }>("select count(*) as n from notifications where payload->>'ticket_id' = $1", [
        ticketId,
      ])
    ).rows[0]!.n,
  );
const patch = (who: Person | null, id: string, body: unknown) =>
  f.req("PATCH", `/tickets/${id}`, { headers: who ? who.auth : {}, body });
async function patchOk(who: Person, id: string, body: unknown): Promise<Json> {
  const r = await patch(who, id, body);
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await asJson(r))["data"] ?? {}) as Json;
}
async function refuse422(r: Response, label: string, message?: string): Promise<void> {
  const text = await r.text();
  expect(r.status, `${label}: ${text}`).toBe(422);
  const j = JSON.parse(text) as Json;
  expect(j["code"], label).toBe("VALIDATION_ERROR");
  const d = (j["details"] ?? []) as { field: string; message: string }[];
  expect(
    d.map((x) => x.field),
    label,
  ).toEqual(["title"]);
  if (message) expect(d[0]!.message, label).toBe(message);
}
const titleSet = (who: Person, ticket: string, p: object): Promise<Json> =>
  withTenant(
    f.pool,
    { tenantId: who.tenantId, userId: who.id, role: "member", stepUpAt: null },
    async (cl) =>
      (
        await cl.query<{ v: Json }>("select app.ticket_title_set($1::uuid, $2::jsonb) as v", [
          ticket,
          JSON.stringify(p),
        ])
      ).rows[0]!.v,
  );

/** fn の間だけ、その会社の tickets の題名の update を DB の例外で落とす（ほかの会社・ほかの試験に効かせない） */
async function failTitleUpdate(tenantId: string, fn: () => Promise<void>): Promise<void> {
  const name = `k1456_fail_${Math.random().toString(36).slice(2, 8)}`;
  await f.admin.query(
    `create function public.${name}() returns trigger language plpgsql as $$
     begin if new.tenant_id = '${tenantId}'::uuid and new.title is distinct from old.title then raise exception 'K-1456 の試験でわざと落とした'; end if; return new; end $$`,
  );
  await f.admin.query(`create trigger ${name} before update on tickets for each row execute function public.${name}()`);
  try {
    await fn();
  } finally {
    await f.admin.query(`drop trigger if exists ${name} on tickets`);
    await f.admin.query(`drop function if exists public.${name}()`);
  }
}

describe("K-1456 題名の組（updateTicket・本物の DB）", () => {
  it("K1456-API-001 担当者が題名を直す：200・答えの ticket の鍵は id・number・title・updated_at・changed true・message_id null。列が変わり、更新の行が 1 つ（title・前 → 後・本文「高本 が題名を変えた」・書いたのは高本）と証跡 ticket.change が 1 つ。受け箱は 0", async () => {
    const w = await world();
    const t = await mk(w);
    const d = await patchOk(w.boss, t.id, { title: "見積を送る" });
    expect(sorted(d)).toEqual(["changed", "message_id", "ticket"]);
    expect(d["changed"]).toBe(true);
    expect(d["message_id"]).toBeNull();
    const tk = d["ticket"] as Json;
    expect(sorted(tk)).toEqual(["id", "number", "title", "updated_at"]);
    expect(tk).toMatchObject({ id: t.id, number: t.number, title: "見積を送る" });
    expect((await titleOf(t.id)).title).toBe("見積を送る");
    const rows = await changeRows(f, t.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.changes).toEqual([{ field: "title", from: "前の題名", to: "見積を送る" }]);
    expect(rows[0]).toMatchObject({
      body: "高本 が題名を変えた",
      author_member_id: w.boss.id,
      created_by: w.boss.id,
      actor_kind: "member",
    });
    const au = await ticketAudits(f, t.id);
    expect(au).toHaveLength(1);
    expect(au[0]!.actor_member_id).toBe(w.boss.id);
    expect(au[0]!.payload["fields"]).toEqual(["title"]);
    expect(await inboxOf(t.id)).toBe(0);
  });

  it("K1456-API-002 前後の空白（半角・全角・タブ・改行）だけ落として入る。途中の空白はそのまま", async () => {
    const w = await world();
    const t = await mk(w);
    await patchOk(w.boss, t.id, { title: "　 見積を送る\t\n" });
    expect((await titleOf(t.id)).title).toBe("見積を送る");
    await patchOk(w.boss, t.id, { title: "見積 を 送る" });
    expect((await titleOf(t.id)).title).toBe("見積 を 送る");
  });

  it("K1456-API-003 NFKC で整えない：「㌔の件①ＡＢＣ」は字のまま入り、更新の行の to も同じ字", async () => {
    const w = await world();
    const t = await mk(w);
    await patchOk(w.boss, t.id, { title: "㌔の件①ＡＢＣ" });
    expect((await titleOf(t.id)).title).toBe("㌔の件①ＡＢＣ");
    const rows = await titleRows(t.id);
    expect(rows.at(-1)!.changes).toEqual([{ field: "title", from: "前の題名", to: "㌔の件①ＡＢＣ" }]);
  });

  it("K1456-API-004 空の字・半角の空白だけ・全角の空白だけ：422 VALIDATION_ERROR 欄 title「題名を入れてください」。列・更新の行・証跡は前のまま", async () => {
    const w = await world();
    const t = await mk(w);
    for (const bad of ["", "   ", "　　"])
      await refuse422(await patch(w.boss, t.id, { title: bad }), JSON.stringify(bad), EMPTY_MSG);
    expect((await titleOf(t.id)).title).toBe("前の題名");
    expect(await changeRows(f, t.id)).toHaveLength(0);
    expect(await ticketAudits(f, t.id)).toHaveLength(0);
  });

  it("K1456-API-005 長さは送った字で数える：200 字・絵文字 200 個・「㌔」200 個（NFKC で 400 字になる）は通り、201 字は 422「題名は 200 文字までです」", async () => {
    const w = await world();
    const t = await mk(w);
    for (const ok of ["あ".repeat(200), "😀".repeat(200), "㌔".repeat(200)]) {
      await patchOk(w.boss, t.id, { title: ok });
      const now = (await titleOf(t.id)).title;
      expect(now, ok.slice(0, 2)).toBe(ok);
      expect([...now].length).toBe(200);
    }
    await refuse422(await patch(w.boss, t.id, { title: "あ".repeat(201) }), "201 字", LONG_MSG);
    expect((await titleOf(t.id)).title).toBe("㌔".repeat(200));
  });

  it("K1456-API-006 字でない（数・null・並び・真偽）：どれも 422 VALIDATION_ERROR 欄 title・列は前のまま", async () => {
    const w = await world();
    const t = await mk(w);
    for (const bad of [5, null, ["題名"], true]) {
      const r = await patch(w.boss, t.id, { title: bad });
      const text = await r.text();
      expect(r.status, JSON.stringify(bad)).toBe(422);
      expect(text, JSON.stringify(bad)).toContain("title");
      expect((JSON.parse(text) as Json)["code"], JSON.stringify(bad)).toBe("VALIDATION_ERROR");
    }
    expect((await titleOf(t.id)).title).toBe("前の題名");
  });

  it("K1456-API-007 今と同じ題名・前後の空白だけ違う同じ題名（二度押し）：200・changed false・message_id null・更新時刻・更新の行・証跡が増えない", async () => {
    const w = await world();
    const t = await mk(w);
    const before = await titleOf(t.id);
    for (const same of ["前の題名", " 前の題名　"]) {
      const d = await patchOk(w.boss, t.id, { title: same });
      expect(d["changed"], same).toBe(false);
      expect(d["message_id"], same).toBeNull();
    }
    expect((await titleOf(t.id)).updated_at.toISOString()).toBe(before.updated_at.toISOString());
    expect(await changeRows(f, t.id)).toHaveLength(0);
    expect(await ticketAudits(f, t.id)).toHaveLength(0);
  });

  it("K1456-API-008 担当者でない書ける人（佐藤）が直す：200・更新の行の書いた人は佐藤・担当者の受け箱の行は 0", async () => {
    const w = await world();
    const t = await mk(w, { assignee: w.boss.id });
    await patchOk(w.sato, t.id, { title: "佐藤が直した" });
    const rows = await titleRows(t.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ author_member_id: w.sato.id, body: "佐藤 が題名を変えた" });
    expect(await inboxOf(t.id)).toBe(0);
  });

  it("K1456-API-009 変えられない人：見るだけ 403・見えない人・別の会社の人・無い id・消したチケットは 404（体に field・details・detail が無い）・止められた人 403・ログインなし 401。列・更新の行は前のまま", async () => {
    const w = await world();
    const other = await world();
    const t = await mk(w);
    const gone = await mk(w);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [gone.id]);
    const stopped = await f.person(w.tenantId, w.root, { name: "止められた人", ticketAbility: "edit" });
    await f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [stopped.id]);
    const body = { title: "直せないはず" };
    expect((await patch(w.viewer, t.id, body)).status).toBe(403);
    for (const [r, label] of [
      [await patch(w.stranger, t.id, body), "見えない人"],
      [await patch(other.boss, t.id, body), "別の会社の人"],
      [await patch(w.boss, randomUUID(), body), "無い id"],
      [await patch(w.boss, gone.id, body), "消したチケット"],
    ] as const) {
      expect(r.status, label).toBe(404);
      const j = await asJson(r);
      expect(["NOT_FOUND", "E-PAGE-001"], label).toContain(j["code"]);
      noExtra(j);
    }
    expect((await patch(stopped, t.id, body)).status).toBe(403);
    expect((await patch(null, t.id, body)).status).toBe(401);
    expect((await titleOf(t.id)).title).toBe("前の題名");
    expect((await titleOf(gone.id)).title).toBe("前の題名");
    expect(await changeRows(f, t.id)).toHaveLength(0);
  });

  it("K1456-API-010 段は見ない：完了したチケット・承認待ちの段・実行中の段でも 200 で題名が変わり、段は前のまま", async () => {
    const w = await world();
    for (const stage of ["done", "awaiting_approval", "running"]) {
      const t = await mk(w, { stage });
      if (stage === "done") await f.admin.query("update tickets set completed_at = now() where id = $1", [t.id]);
      await patchOk(w.boss, t.id, { title: `${stage} でも直せる` });
      const now = await titleOf(t.id);
      expect(now.title, stage).toBe(`${stage} でも直せる`);
      expect(now.stage, stage).toBe(stage);
    }
  });

  it("K1456-API-011 ほかの組と一緒：題名と優先度（高・理由つき）は 200 で両方入り、更新の行は 2 つ。題名と自分を親にする要求は 409 E-TKT-001 で題名も変わらず更新の行は 0", async () => {
    const w = await world();
    const t = await mk(w);
    await patchOk(w.boss, t.id, { title: "急ぎの件", priority: "high", priority_reason: "先方が急ぐ" });
    expect((await titleOf(t.id)).title).toBe("急ぎの件");
    expect(
      (await f.admin.query<{ priority: string }>("select priority from tickets where id = $1", [t.id])).rows[0]!
        .priority,
    ).toBe("high");
    expect(await changeRows(f, t.id)).toHaveLength(2);
    expect(await titleRows(t.id)).toHaveLength(1);
    const u = await mk(w);
    const r = await patch(w.boss, u.id, { title: "書かれない", parent_ticket_id: u.id });
    expect(r.status).toBe(409);
    expect((await asJson(r))["code"]).toBe("E-TKT-001");
    expect((await titleOf(u.id)).title).toBe("前の題名");
    expect(await changeRows(f, u.id)).toHaveLength(0);
  });

  it("K1456-API-012 組に無い欄と一緒：題名と担当者は 422 E-VAL-018 で欄は assignee_member_id だけ、題名と番号は欄 number だけ（title は欄に出ない）。題名は変わらない", async () => {
    const w = await world();
    const t = await mk(w);
    for (const [extra, field] of [
      [{ assignee_member_id: w.sato.id }, "assignee_member_id"],
      [{ number: "ZZ-1" }, "number"],
    ] as const) {
      const r = await patch(w.boss, t.id, { title: "書かれない", ...extra });
      const text = await r.text();
      expect(r.status, field).toBe(422);
      const j = JSON.parse(text) as Json;
      expect(j["code"], field).toBe("E-VAL-018");
      expect(
        ((j["details"] ?? []) as { field: string }[]).map((x) => x.field),
        field,
      ).toEqual([field]);
    }
    expect((await titleOf(t.id)).title).toBe("前の題名");
  });

  it("K1456-API-013 失敗（手順 S1）：題名の列を書く所で DB が落ちる → 503・E-PAGE-003・題名・更新の行・証跡は前のまま・答えとログに題名の字が出ない。戻れば同じ要求が 200", async () => {
    const w = await world();
    const t = await mk(w);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await failTitleUpdate(w.tenantId, async () => {
        const r = await patch(w.boss, t.id, { title: "落ちる題名の字" });
        const text = await r.text();
        expect(r.status).toBe(503);
        expect((JSON.parse(text) as Json)["code"]).toBe("E-PAGE-003");
        expect(text).not.toContain("落ちる題名の字");
        expect(text).not.toContain("わざと落とした");
      });
      expect(spy.mock.calls.flat().map(String).join("\n")).not.toContain("落ちる題名の字");
    } finally {
      spy.mockRestore();
    }
    expect((await titleOf(t.id)).title).toBe("前の題名");
    expect(await changeRows(f, t.id)).toHaveLength(0);
    expect(await ticketAudits(f, t.id)).toHaveLength(0);
    await patchOk(w.boss, t.id, { title: "落ちる題名の字" });
    expect((await titleOf(t.id)).title).toBe("落ちる題名の字");
  });

  it("K1456-API-014 失敗（手順 S2）：取引の終わりに更新の行（ticket_messages）を書く所で DB が落ちる → 503・E-PAGE-003・題名は前のまま（commit ごと戻る）・証跡 ticket.change は 0", async () => {
    const w = await world();
    const t = await mk(w);
    await failInsert(f, "ticket_messages", w.tenantId, async () => {
      const r = await patch(w.boss, t.id, { title: "残らない題名" });
      expect(r.status).toBe(503);
      expect((await asJson(r))["code"]).toBe("E-PAGE-003");
    });
    expect((await titleOf(t.id)).title).toBe("前の題名");
    expect(await changeRows(f, t.id)).toHaveLength(0);
    expect(await ticketAudits(f, t.id)).toHaveLength(0);
  });

  it("K1456-API-015 DB の 2 層目（関数 app.ticket_title_set を直に）：見るだけ not_writable・止められた人 not_member・別の会社の人 not_found・空の字 title_empty・201 字 title_long・数 bad_title（field title）。列は前のまま。範囲内なら changed true・message_id null", async () => {
    const w = await world();
    const other = await world();
    const t = await mk(w);
    const stopped = await f.person(w.tenantId, w.root, { name: "止められた人", ticketAbility: "edit" });
    await f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [stopped.id]);
    expect(await titleSet(w.viewer, t.id, { title: "x" })).toMatchObject({ error: "not_writable" });
    expect(await titleSet(stopped, t.id, { title: "x" })).toMatchObject({ error: "not_member" });
    expect(await titleSet(other.boss, t.id, { title: "x" })).toMatchObject({ error: "not_found" });
    expect(await titleSet(w.boss, t.id, { title: "　 " })).toMatchObject({ error: "title_empty", field: "title" });
    expect(await titleSet(w.boss, t.id, { title: "あ".repeat(201) })).toMatchObject({
      error: "title_long",
      field: "title",
    });
    expect(await titleSet(w.boss, t.id, { title: 5 })).toMatchObject({ error: "bad_title", field: "title" });
    expect((await titleOf(t.id)).title).toBe("前の題名");
    const ok = await titleSet(w.boss, t.id, { title: "直に直した" });
    expect(ok).toMatchObject({ changed: true, message_id: null });
    expect((ok["ticket"] as Json)["title"]).toBe("直に直した");
  });

  it("K1456-API-016 関数の答えの言葉 → 答え（errors.ts の replyOf）：not_found 404 E-PAGE-001／not_member・not_writable 403 FORBIDDEN／bad_title・title_empty・title_long 422 欄 title と決めた文／guard_failed・知らない言葉・空 503 E-PAGE-003。404・503 の体に field・details・detail が無い", async () => {
    const m = (await import(join(HERE, "..", "..", "..", "src", "features", "F4", "ticket-title", "errors.ts"))) as {
      replyOf: (r: { error?: unknown; field?: unknown }, where: string) => { status: number; body: unknown };
    };
    const where = "題名を直す";
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const gone = m.replyOf({ error: "not_found" }, where);
      expect(gone.status).toBe(404);
      expect(gone.body).toMatchObject({ code: "E-PAGE-001" });
      noExtra(gone.body as Json);
      for (const word of ["not_member", "not_writable"]) {
        const r = m.replyOf({ error: word }, where);
        expect(r.status, word).toBe(403);
        expect(r.body, word).toMatchObject({ code: "FORBIDDEN" });
      }
      for (const [word, msg] of [
        ["title_empty", EMPTY_MSG],
        ["title_long", LONG_MSG],
        ["bad_title", null],
      ] as const) {
        const r = m.replyOf({ error: word, field: "title" }, where);
        expect(r.status, word).toBe(422);
        const b = r.body as Json;
        expect(b["code"], word).toBe("VALIDATION_ERROR");
        const d = b["details"] as { field: string; message: string }[];
        expect(
          d.map((x) => x.field),
          word,
        ).toEqual(["title"]);
        if (msg) expect(d[0]!.message, word).toBe(msg);
      }
      for (const word of ["guard_failed", "何かの言葉", undefined]) {
        const r = m.replyOf({ error: word }, where);
        expect(r.status, String(word)).toBe(503);
        expect(r.body, String(word)).toMatchObject({ code: "E-PAGE-003" });
        noExtra(r.body as Json);
      }
    } finally {
      spy.mockRestore();
    }
  });

  it("K1456-API-017 同時に 2 人が別の題名に直す：どちらも 200・更新の行は 2 つで、2 つ目の from は 1 つ目の to・今の題名は 2 つ目の to", async () => {
    const w = await world();
    const t = await mk(w);
    const rs = await Promise.all([
      patch(w.boss, t.id, { title: "高本の題名" }),
      patch(w.sato, t.id, { title: "佐藤の題名" }),
    ]);
    expect(rs.map((r) => r.status)).toEqual([200, 200]);
    const rows = await titleRows(t.id);
    expect(rows).toHaveLength(2);
    const [a, b] = rows.map((r) => r.changes.find((c) => c.field === "title")!);
    expect(a!.from).toBe("前の題名");
    expect(b!.from).toBe(a!.to);
    expect((await titleOf(t.id)).title).toBe(b!.to);
  });

  it("K1456-API-018 直した後に詳細（getTicket）と一覧（listTickets）を開き直す：どちらも新しい題名", async () => {
    const w = await world();
    const t = await mk(w);
    await patchOk(w.boss, t.id, { title: "開き直す題名" });
    const g = await f.req("GET", `/tickets/${t.id}`, { headers: w.boss.auth });
    expect(g.status).toBe(200);
    expect((((await asJson(g))["data"] as Json)["ticket"] as Json)["title"]).toBe("開き直す題名");
    const l = await f.req("GET", `/tickets?view=all&scope_id=${w.root}`, { headers: w.boss.auth });
    expect(l.status).toBe(200);
    const row = ((await asJson(l))["data"] as Json[]).find((x) => x["id"] === t.id);
    expect(row?.["title"]).toBe("開き直す題名");
  });

  it("K1456-API-019 契約と正本の字：openapi.yaml と schemas.ts の updateTicket の入力に title が在り、K-387 の断片の title の値域は \\S と 200。E-VAL-018 の when（_base.json）と K-387 の断片の E-VAL-018 の trigger に「題名」の語が無い", () => {
    const yaml = readFileSync(join(ROOT, "08_api", "openapi.yaml"), "utf-8");
    const at = yaml.indexOf("x-operation: updateTicket\n");
    expect(at, "openapi.yaml に updateTicket が在る").toBeGreaterThan(0);
    expect(yaml.slice(Math.max(0, at - 3000), at + 3000)).toContain("title");
    const schemas = readFileSync(join(ROOT, "packages", "contracts", "src", "schemas.ts"), "utf-8");
    const inputAt = schemas.indexOf("export const TicketUpdateInput = ");
    expect(inputAt).toBeGreaterThan(0);
    expect(schemas.slice(inputAt, schemas.indexOf("});", inputAt))).toMatch(/\btitle: z\.string\(\)/);
    const piece = readFileSync(join(ROOT, "05_flow", "screen_api.d", "K-387.py"), "utf-8");
    expect(piece).toMatch(/"title": \{"pattern": "\\\\S", "maxLength": 200\}/);
    const valLine = piece.split("\n").find((l) => l.includes("まだ変えられない欄"));
    expect(valLine, "E-VAL-018 の trigger が在る").toBeTruthy();
    expect(valLine).not.toContain("題名");
    const base = JSON.parse(readFileSync(join(ROOT, "07_qa", "test-specs", "errors.d", "_base.json"), "utf-8")) as {
      errors: { id: string; when: string }[];
    };
    const when = base.errors.find((e) => e.id === "E-VAL-018")!.when;
    const updatePart = when.slice(when.indexOf("updateTicket"));
    expect(updatePart).not.toMatch(/まだ変えられない欄（[^）]*題名/);
  });
});
