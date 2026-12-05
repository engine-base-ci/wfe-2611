// K-1528「MCP の道具（M3・8 個）：スレッドと決定」の試験（/mcp の本物の口・中で呼ぶ本物の API と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1528-API-…）は 11_tickets/K-1528.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 土台：人とチケットは段 7 の土台 apps/api/test/features/F6/thread.harness.ts（高本 boss・佐藤 writer・鈴木 viewer〔閲覧のみ〕・田中 manager・伊藤 stranger〔見えない〕・別の会社の人 outsider）。
//   MCP は K-1516 の土台 apps/api/test/mcp/mcp.harness.ts の addMcp(f)：call(p, 道具, args) → { isError, structuredContent, content }・list(p)・closeGroup／openGroup(会社, まとまり)。
//   成功の structuredContent は API の答えの体そのまま（{ data, meta? }）。失敗は isError true・structuredContent { status, code, field?, details? }（API の答えのまま）。
//   args が inputSchema に合わないときは API を呼ばずに 422・VALIDATION_ERROR・field。まとまりが閉じていれば API を呼ばずに 403・文「いまのプランでは使えません」。
import { beforeAll, describe, expect, it } from "vitest";
import { addMcp } from "./mcp.harness.js";
import { setupThread, type Person, type Ticket } from "../features/F6/thread.harness.js";

type Sc = Record<string, unknown> & { data?: unknown; meta?: Record<string, unknown>; status?: number; code?: string; field?: string };
type Res = { isError?: boolean; structuredContent?: Sc; content?: { type: string; text: string }[] };
type Kit = {
  list: (p: Person) => Promise<{ name: string; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean } }[]>;
  call: (p: Person, name: string, args: Record<string, unknown>) => Promise<Res>;
  closeGroup: (tenantId: string, group: string) => Promise<void>;
  openGroup: (tenantId: string, group: string) => Promise<void>;
};

const h = setupThread([
  "ticket-timeline",
  "ticket-message-post",
  "ticket-message-edit",
  "ticket-decisions",
  "ticket-decision-update",
]);
let m: Kit;
beforeAll(() => {
  m = addMcp(h.f) as unknown as Kit;
  for (const op of ["listTicketDecisions", "createTicketDecision", "updateTicketDecision"]) h.f.limits[op] = 10_000;
});

const PLAN_CLOSED = "いまのプランでは使えません";
const sc = (r: Res): Sc => r.structuredContent ?? {};
const err = (r: Res) => ({ isError: r.isError === true, status: sc(r).status, code: sc(r).code });
const msgs = (t: Ticket) => h.num("select count(*) as n from ticket_messages where ticket_id = $1 and kind = 'post'", [t.id]);
const msg = (id: string) =>
  h.one<{ body: string; author_member_id: string; created_by: string; edited_at: Date | null; deleted_at: Date | null; reactions: Record<string, unknown> }>(
    "select body, author_member_id, created_by, edited_at, deleted_at, reactions from ticket_messages where id = $1",
    [id],
  );
const decisions = (t: Ticket) => h.num("select count(*) as n from ticket_decisions where ticket_id = $1", [t.id]);
const rest = async (p: Person, path: string) => h.json(await h.req(p, "GET", path));
const addDecision = async (p: Person, t: Ticket, text = "支払いは翌月末") => {
  const j = await h.json(await h.req(p, "POST", `/tickets/${t.id}/decisions`, { text }));
  return ((j.data as { decision: { id: string } }).decision).id;
};
const stageOf = (t: Ticket) =>
  h.one<{ key: string }>("select s.key from tickets t join ticket_stages s on s.id = t.stage_id where t.id = $1", [t.id]);
const withClosed = async <R>(tenant: string, group: string, body: () => Promise<R>): Promise<R> => {
  await m.closeGroup(tenant, group);
  try {
    return await body();
  } finally {
    await m.openGroup(tenant, group);
  }
};

const TOOLS: [string, boolean, boolean][] = [
  ["list_ticket_timeline", true, false],
  ["post_ticket_message", false, false],
  ["update_ticket_message", false, false],
  ["delete_ticket_message", false, true],
  ["star_ticket_message", false, false],
  ["list_ticket_decisions", true, false],
  ["create_ticket_decision", false, false],
  ["update_ticket_decision", false, false],
];

describe("K-1528 道具の一覧", () => {
  it("K1528-API-001 tools/list に 8 個が出て、readOnlyHint・destructiveHint が表どおり", async () => {
    const list = await m.list(h.writer);
    for (const [name, ro, de] of TOOLS) {
      const t = list.find((x) => x.name === name);
      expect(t, name).toBeDefined();
      expect(t!.annotations?.readOnlyHint === true, name).toBe(ro);
      expect(t!.annotations?.destructiveHint === true, name).toBe(de);
    }
  });
});

describe("K-1528 やり取りを読む", () => {
  it("K1528-API-002 list_ticket_timeline の答えは、同じ人の REST（GET /tickets/:id/timeline）の体と同じ", async () => {
    const t = await h.ticket();
    await h.post(t, h.writer, { body: "1", at: 3 });
    await h.post(t, h.boss, { body: "2", at: 2 });
    await h.post(t, null, { kind: "system", body: "仕組みの行", at: 1 });
    const r = await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id });
    expect(r.isError === true).toBe(false);
    expect(sc(r)).toEqual(await rest(h.boss, `/tickets/${t.id}/timeline`));
    expect((sc(r).data as unknown[]).length).toBe(3);
  });

  it("K1528-API-003 絞り talk・limit 2 は REST の同じ問い合わせと同じ。仕組みの行は出ず 2 件", async () => {
    const t = await h.ticket();
    for (const [i, b] of ["a", "b", "c"].entries()) await h.post(t, h.writer, { body: b, at: 10 - i });
    await h.post(t, null, { kind: "system", body: "仕組みの行", at: 1 });
    const r = await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id, filter: "talk", limit: 2 });
    expect(sc(r)).toEqual(await rest(h.boss, `/tickets/${t.id}/timeline?filter=talk&limit=2`));
    expect((sc(r).data as { kind: string }[]).map((x) => x.kind)).toEqual(["post", "post"]);
  });

  it("K1528-API-004 入力：limit 0・101、filter が決まった値でない、ticket_id が uuid でない・前後に空白 は 422・VALIDATION_ERROR・欄の名前", async () => {
    const t = await h.ticket();
    for (const [args, field] of [
      [{ ticket_id: t.id, limit: 0 }, "limit"],
      [{ ticket_id: t.id, limit: 101 }, "limit"],
      [{ ticket_id: t.id, filter: "everything" }, "filter"],
      [{ ticket_id: "TL-1" }, "ticket_id"],
      [{ ticket_id: ` ${t.id} ` }, "ticket_id"],
    ] as [Record<string, unknown>, string][]) {
      const r = await m.call(h.boss, "list_ticket_timeline", args);
      expect(err(r), JSON.stringify(args)).toEqual({ isError: true, status: 422, code: "VALIDATION_ERROR" });
      expect(sc(r).field, JSON.stringify(args)).toBe(field);
    }
  });

  it("K1528-API-005 id の表記ゆらぎ：大文字の uuid でも同じチケットを読む（答えは小文字の時と同じ）", async () => {
    const t = await h.ticket();
    await h.post(t, h.writer, { body: "大文字" });
    const lower = await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id });
    const upper = await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id.toUpperCase() });
    expect(upper.isError === true).toBe(false);
    expect(sc(upper)).toEqual(sc(lower));
  });

  it("K1528-API-006 守り：見えない人・別の会社の人・消したチケットは 404・E-PAGE-001 で data を返さない", async () => {
    const t = await h.ticket();
    await h.post(t, h.writer, { body: "見せない" });
    for (const p of [h.stranger, h.outsider]) {
      const r = await m.call(p, "list_ticket_timeline", { ticket_id: t.id });
      expect(err(r)).toEqual({ isError: true, status: 404, code: "E-PAGE-001" });
      expect(sc(r).data).toBeUndefined();
      expect(JSON.stringify(r)).not.toContain("見せない");
    }
    await h.f.admin.query("update tickets set deleted_at = now(), deleted_by = $2 where id = $1", [t.id, h.boss.id]);
    expect(err(await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id }))).toEqual({
      isError: true,
      status: 404,
      code: "E-PAGE-001",
    });
  });

  it("K1528-API-007 読むだけ：呼んでも最後に開いた時刻の行（app.ticket_thread_seen）はできない", async () => {
    const t = await h.ticket();
    await h.post(t, h.writer, { body: "1" });
    await m.call(h.boss, "list_ticket_timeline", { ticket_id: t.id });
    expect(await h.num("select count(*) as n from app.ticket_thread_seen where ticket_id = $1", [t.id])).toBe(0);
  });
});

describe("K-1528 やり取りに書く", () => {
  it("K1528-API-008 閲覧のみの人も書ける：kind post の 1 件が返り、書いた人と作った人は本人の行が 1 つ・REST の読みに出る", async () => {
    const t = await h.ticket();
    const r = await m.call(h.viewer, "post_ticket_message", { ticket_id: t.id, body: "見積もりを確認しました" });
    expect(r.isError === true).toBe(false);
    const d = sc(r).data as { id: string; kind: string; message: { body: string } };
    expect([d.kind, d.message.body]).toEqual(["post", "見積もりを確認しました"]);
    const row = await msg(d.id);
    expect([row.author_member_id, row.created_by]).toEqual([h.viewer.id, h.viewer.id]);
    expect(await msgs(t)).toBe(1);
    const ids = ((await rest(h.boss, `/tickets/${t.id}/timeline`)).data as { id: string }[]).map((x) => x.id);
    expect(ids).toContain(d.id);
  });

  it("K1528-API-009 本文が空白だけ（半角・全角・改行）は 422・E-VAL-027・欄 body。行は 0", async () => {
    const t = await h.ticket();
    for (const body of ["   ", "　　", "\n\n"]) {
      const r = await m.call(h.writer, "post_ticket_message", { ticket_id: t.id, body });
      expect(err(r)).toEqual({ isError: true, status: 422, code: "E-VAL-027" });
      expect(sc(r).field).toBe("body");
    }
    expect(await msgs(t)).toBe(0);
  });

  it("K1528-API-010 段の欄（stage_key）を渡すと 422・VALIDATION_ERROR・欄 stage_key。行は 0・段は作業中のまま", async () => {
    const t = await h.ticket({ stage: "doing" });
    const r = await m.call(h.boss, "post_ticket_message", { ticket_id: t.id, body: "保留にします", stage_key: "hold" });
    expect(err(r)).toEqual({ isError: true, status: 422, code: "VALIDATION_ERROR" });
    expect(sc(r).field).toBe("stage_key");
    expect(await msgs(t)).toBe(0);
    expect((await stageOf(t)).key).toBe("doing");
  });

  it("K1528-API-011 @ に見えない人を入れると 404・E-PAGE-001。行も知らせも 0", async () => {
    const t = await h.ticket();
    const r = await m.call(h.writer, "post_ticket_message", {
      ticket_id: t.id,
      body: "@伊藤 見てください",
      mention_member_ids: [h.stranger.id],
    });
    expect(err(r)).toEqual({ isError: true, status: 404, code: "E-PAGE-001" });
    expect(await msgs(t)).toBe(0);
    expect(await h.num("select count(*) as n from notifications where member_id = $1", [h.stranger.id])).toBe(0);
  });

  it("K1528-API-012 同じ args で 2 回呼ぶと 2 行（冪等キーを付けない・REST のキー無しと同じ）", async () => {
    const t = await h.ticket();
    const a = await m.call(h.writer, "post_ticket_message", { ticket_id: t.id, body: "2 回送る" });
    const b = await m.call(h.writer, "post_ticket_message", { ticket_id: t.id, body: "2 回送る" });
    expect((sc(a).data as { id: string }).id).not.toBe((sc(b).data as { id: string }).id);
    expect(await msgs(t)).toBe(2);
  });

  it("K1528-API-013 守り：見えない人・別の会社の人は 404。消したチケットにも 404。どれも行は 0", async () => {
    const t = await h.ticket();
    for (const p of [h.stranger, h.outsider])
      expect(err(await m.call(p, "post_ticket_message", { ticket_id: t.id, body: "入る" }))).toEqual({
        isError: true,
        status: 404,
        code: "E-PAGE-001",
      });
    await h.f.admin.query("update tickets set deleted_at = now(), deleted_by = $2 where id = $1", [t.id, h.boss.id]);
    expect(err(await m.call(h.writer, "post_ticket_message", { ticket_id: t.id, body: "消した" })).status).toBe(404);
    expect(await msgs(t)).toBe(0);
  });
});

describe("K-1528 書き込みを直す・消す・☆", () => {
  it("K1528-API-014 書いた本人が直す：本文が変わり edited_at が入る", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "見積もりは 10 万円" });
    const r = await m.call(h.writer, "update_ticket_message", { message_id: id, body: "見積もりは 12 万円" });
    expect((sc(r).data as { message: { body: string } }).message.body).toBe("見積もりは 12 万円");
    const row = await msg(id);
    expect(row.body).toBe("見積もりは 12 万円");
    expect(row.edited_at).not.toBeNull();
  });

  it("K1528-API-015 書いた本人でない人（マネージャーも）が直すと 403・FORBIDDEN。本文はそのまま", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "元の本文" });
    for (const p of [h.manager, h.boss])
      expect(err(await m.call(p, "update_ticket_message", { message_id: id, body: "上書き" }))).toEqual({
        isError: true,
        status: 403,
        code: "FORBIDDEN",
      });
    expect((await msg(id)).body).toBe("元の本文");
  });

  it("K1528-API-016 書いた本人が消す：kind deleted の 1 件が返り、deleted_at が入る", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "消す" });
    const r = await m.call(h.writer, "delete_ticket_message", { message_id: id });
    expect((sc(r).data as { kind: string }).kind).toBe("deleted");
    expect((await msg(id)).deleted_at).not.toBeNull();
  });

  it("K1528-API-017 消す守り：本人でもマネージャーでもない人（書ける人・閲覧のみ）は 403 で消えない。マネージャーは消せて by_manager true", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "人の書き込み" });
    for (const p of [h.boss, h.viewer])
      expect(err(await m.call(p, "delete_ticket_message", { message_id: id })).status).toBe(403);
    expect((await msg(id)).deleted_at).toBeNull();
    const r = await m.call(h.manager, "delete_ticket_message", { message_id: id });
    expect((sc(r).data as { deleted: { by_manager: boolean } }).deleted.by_manager).toBe(true);
  });

  it("K1528-API-018 もう消した書き込みを消す・直す・☆ は 404・E-PAGE-001", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "古い id" });
    await m.call(h.writer, "delete_ticket_message", { message_id: id });
    for (const [name, args] of [
      ["delete_ticket_message", { message_id: id }],
      ["update_ticket_message", { message_id: id, body: "x" }],
      ["star_ticket_message", { message_id: id }],
    ] as [string, Record<string, unknown>][])
      expect(err(await m.call(h.writer, name, args)), name).toEqual({ isError: true, status: 404, code: "E-PAGE-001" });
  });

  it("K1528-API-019 ☆：押すと付き（starred true・stars 1）、もう一度押すと外れる（false・0）。閲覧のみの人も押せる", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "☆" });
    const a = sc(await m.call(h.viewer, "star_ticket_message", { message_id: id })).data as { starred: boolean; stars: number };
    expect([a.starred, a.stars]).toEqual([true, 1]);
    const b = sc(await m.call(h.viewer, "star_ticket_message", { message_id: id })).data as { starred: boolean; stars: number };
    expect([b.starred, b.stars]).toEqual([false, 0]);
  });

  it("K1528-API-020 ☆ の守り：見えない人・別の会社の人は 404。印は変わらない", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "☆ させない" });
    const before = (await msg(id)).reactions;
    for (const p of [h.stranger, h.outsider])
      expect(err(await m.call(p, "star_ticket_message", { message_id: id })).status).toBe(404);
    expect((await msg(id)).reactions).toEqual(before);
  });
});

describe("K-1528 決定", () => {
  it("K1528-API-021 list_ticket_decisions：REST と同じ体。書ける人は meta.can_write true・閲覧のみは false", async () => {
    const t = await h.ticket();
    await addDecision(h.writer, t);
    const w = await m.call(h.writer, "list_ticket_decisions", { ticket_id: t.id });
    expect(sc(w)).toEqual(await rest(h.writer, `/tickets/${t.id}/decisions`));
    expect(sc(w).meta).toEqual({ can_write: true });
    expect((sc(w).data as unknown[]).length).toBe(1);
    expect(sc(await m.call(h.viewer, "list_ticket_decisions", { ticket_id: t.id })).meta).toEqual({ can_write: false });
  });

  it("K1528-API-022 list_ticket_decisions の守り：別の会社の人・見えない人は 404", async () => {
    const t = await h.ticket();
    for (const p of [h.outsider, h.stranger])
      expect(err(await m.call(p, "list_ticket_decisions", { ticket_id: t.id }))).toEqual({
        isError: true,
        status: 404,
        code: "E-PAGE-001",
      });
  });

  it("K1528-API-023 create_ticket_decision：書ける人が足すと決定の行 1・決めた人は本人・やり取りに 1 行", async () => {
    const t = await h.ticket();
    const before = await h.num("select count(*) as n from ticket_messages where ticket_id = $1", [t.id]);
    const r = await m.call(h.writer, "create_ticket_decision", { ticket_id: t.id, text: "支払いは翌月末", reason: "先方の締め日" });
    expect(r.isError === true).toBe(false);
    const d = (sc(r).data as { decision: { id: string } }).decision;
    const row = await h.one<{ text: string; decided_by: string; created_by: string }>(
      "select text, decided_by, created_by from ticket_decisions where id = $1",
      [d.id],
    );
    expect(row).toEqual({ text: "支払いは翌月末", decided_by: h.writer.id, created_by: h.writer.id });
    expect(await h.num("select count(*) as n from ticket_messages where ticket_id = $1", [t.id])).toBe(before + 1);
  });

  it("K1528-API-024 create_ticket_decision の守り：閲覧のみの人は 403・FORBIDDEN、別の会社の人は 404。行は 0", async () => {
    const t = await h.ticket();
    expect(err(await m.call(h.viewer, "create_ticket_decision", { ticket_id: t.id, text: "決めた" }))).toEqual({
      isError: true,
      status: 403,
      code: "FORBIDDEN",
    });
    expect(err(await m.call(h.outsider, "create_ticket_decision", { ticket_id: t.id, text: "決めた" })).status).toBe(404);
    expect(await decisions(t)).toBe(0);
  });

  it("K1528-API-025 create_ticket_decision の入力：決めたことが空白だけは 422・E-VAL-042・欄 text。決めた人が別の会社の人は 404・欄 decided_by_member_id。行は 0", async () => {
    const t = await h.ticket();
    const a = await m.call(h.writer, "create_ticket_decision", { ticket_id: t.id, text: "　 " });
    expect(err(a)).toEqual({ isError: true, status: 422, code: "E-VAL-042" });
    expect(sc(a).field).toBe("text");
    const b = await m.call(h.writer, "create_ticket_decision", {
      ticket_id: t.id,
      text: "決めた",
      decided_by_member_id: h.outsider.id,
    });
    expect(err(b)).toEqual({ isError: true, status: 404, code: "E-PAGE-001" });
    expect(sc(b).field).toBe("decided_by_member_id");
    expect(await decisions(t)).toBe(0);
  });

  it("K1528-API-026 update_ticket_decision revise：新しい行ができ、古い行に改めた先の印。同じ古い id でもう一度改めると 409・E-CONF-031 で行は増えない", async () => {
    const t = await h.ticket();
    const old = await addDecision(h.writer, t);
    const r = await m.call(h.writer, "update_ticket_decision", { decision_id: old, action: "revise", text: "翌々月末", reason: "先方の都合" });
    const nu = (sc(r).data as { decision: { id: string } }).decision.id;
    expect(nu).not.toBe(old);
    expect((await h.one<{ s: string | null }>("select superseded_by_id as s from ticket_decisions where id = $1", [old])).s).toBe(nu);
    expect(await decisions(t)).toBe(2);
    const again = await m.call(h.writer, "update_ticket_decision", { decision_id: old, action: "revise", text: "もう一度" });
    expect(err(again)).toEqual({ isError: true, status: 409, code: "E-CONF-031" });
    expect(await decisions(t)).toBe(2);
  });

  it("K1528-API-027 update_ticket_decision cancel：理由つきで取り消す・理由が空白だけは 422・E-VAL-045・欄 reason", async () => {
    const t = await h.ticket();
    const id = await addDecision(h.writer, t);
    const bad = await m.call(h.writer, "update_ticket_decision", { decision_id: id, action: "cancel", reason: "  " });
    expect(err(bad)).toEqual({ isError: true, status: 422, code: "E-VAL-045" });
    expect(sc(bad).field).toBe("reason");
    const ok = await m.call(h.writer, "update_ticket_decision", { decision_id: id, action: "cancel", reason: "先方が撤回" });
    expect(ok.isError === true).toBe(false);
    expect(
      await h.one<{ r: string; c: boolean }>("select cancel_reason as r, cancelled_at is not null as c from ticket_decisions where id = $1", [id]),
    ).toEqual({ r: "先方が撤回", c: true });
  });

  it("K1528-API-028 update_ticket_decision の入力と守り：action が promote は 422・VALIDATION_ERROR・欄 action。閲覧のみの人は 403。どれも変わらない", async () => {
    const t = await h.ticket();
    const id = await addDecision(h.writer, t);
    const a = await m.call(h.writer, "update_ticket_decision", { decision_id: id, action: "promote" });
    expect(err(a)).toEqual({ isError: true, status: 422, code: "VALIDATION_ERROR" });
    expect(sc(a).field).toBe("action");
    expect(err(await m.call(h.viewer, "update_ticket_decision", { decision_id: id, action: "cancel", reason: "x" })).status).toBe(403);
    expect(
      await h.one<{ s: string | null; c: Date | null }>("select superseded_by_id as s, cancelled_at as c from ticket_decisions where id = $1", [id]),
    ).toEqual({ s: null, c: null });
  });
});

describe("K-1528 プランのまとまり", () => {
  it("K1528-API-029 話す（talk）が閉じた会社：書く・直す・消す・☆ は 403「いまのプランでは使えません」で何も変わらない。読む（view）は使える", async () => {
    const t = await h.ticket();
    const id = await h.post(t, h.writer, { body: "閉じる前の書き込み" });
    await withClosed(h.T.tenantId, "talk", async () => {
      for (const [name, args] of [
        ["post_ticket_message", { ticket_id: t.id, body: "閉じた" }],
        ["update_ticket_message", { message_id: id, body: "閉じた" }],
        ["delete_ticket_message", { message_id: id }],
        ["star_ticket_message", { message_id: id }],
      ] as [string, Record<string, unknown>][]) {
        const r = await m.call(h.writer, name, args);
        expect(err(r).isError, name).toBe(true);
        expect(err(r).status, name).toBe(403);
        expect(r.content?.[0]?.text ?? "", name).toContain(PLAN_CLOSED);
      }
      expect((await m.call(h.writer, "list_ticket_timeline", { ticket_id: t.id })).isError === true).toBe(false);
    });
    const row = await msg(id);
    expect([row.body, row.deleted_at, row.reactions]).toEqual(["閉じる前の書き込み", null, {}]);
    expect(await msgs(t)).toBe(1);
  });

  it("K1528-API-030 作る（create）が閉じた会社：create_ticket_decision は 403「いまのプランでは使えません」・行 0。update_ticket_decision（更新）は使える", async () => {
    const t = await h.ticket();
    const id = await addDecision(h.writer, t);
    await withClosed(h.T.tenantId, "create", async () => {
      const r = await m.call(h.writer, "create_ticket_decision", { ticket_id: t.id, text: "閉じた" });
      expect(err(r).status).toBe(403);
      expect(r.content?.[0]?.text ?? "").toContain(PLAN_CLOSED);
      expect(await decisions(t)).toBe(1);
      expect((await m.call(h.writer, "update_ticket_decision", { decision_id: id, action: "cancel", reason: "使える" })).isError === true).toBe(false);
    });
  });

  it("K1528-API-031 更新（update）が閉じた会社：update_ticket_decision は 403「いまのプランでは使えません」で決定は変わらない", async () => {
    const t = await h.ticket();
    const id = await addDecision(h.writer, t);
    await withClosed(h.T.tenantId, "update", async () => {
      const r = await m.call(h.writer, "update_ticket_decision", { decision_id: id, action: "revise", text: "閉じた" });
      expect(err(r).status).toBe(403);
      expect(r.content?.[0]?.text ?? "").toContain(PLAN_CLOSED);
    });
    expect(await decisions(t)).toBe(1);
  });

  it("K1528-API-032 見る（view）が閉じた会社：list_ticket_timeline・list_ticket_decisions は 403「いまのプランでは使えません」で data を返さない。別の会社は閉じていない", async () => {
    const t = await h.ticket();
    await h.post(t, h.writer, { body: "閉じた会社の書き込み" });
    await withClosed(h.T.tenantId, "view", async () => {
      for (const name of ["list_ticket_timeline", "list_ticket_decisions"]) {
        const r = await m.call(h.writer, name, { ticket_id: t.id });
        expect(err(r).status, name).toBe(403);
        expect(r.content?.[0]?.text ?? "", name).toContain(PLAN_CLOSED);
        expect(sc(r).data, name).toBeUndefined();
      }
      const other = await h.ticket({ tenant: h.O.tenantId, scope: h.O.rootScope, assignee: h.outsider, creator: h.outsider });
      expect((await m.call(h.outsider, "list_ticket_timeline", { ticket_id: other.id })).isError === true).toBe(false);
    });
  });
});

describe("K-1528 失敗", () => {
  it("K1528-API-033 守りの判定（見えるか）で例外：list_ticket_timeline と post_ticket_message は 503・E-PAGE-003。行は 0・例外の文を返さない", async () => {
    const title = `守りを壊す ${Date.now()}`;
    const t = await h.ticket({ title });
    await h.breakVisible(title, async () => {
      for (const [name, args] of [
        ["list_ticket_timeline", { ticket_id: t.id }],
        ["post_ticket_message", { ticket_id: t.id, body: "落ちる" }],
      ] as [string, Record<string, unknown>][]) {
        const r = await m.call(h.writer, name, args);
        expect(err(r), name).toEqual({ isError: true, status: 503, code: "E-PAGE-003" });
        expect(JSON.stringify(r), name).not.toContain("守りを壊した");
      }
    });
    expect(await msgs(t)).toBe(0);
  });
});
