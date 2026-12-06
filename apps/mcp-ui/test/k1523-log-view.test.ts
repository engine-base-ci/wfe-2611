// K-1523「Claude の中のカード：記録」の単体の試験（画面の外の、決まった形だけ）：
//   道具の答え（list_audit_events・get_ticket）→ カードの行・範囲の切り替え・頭の字・呼び直す入力（apps/mcp-ui/cards/log/log-view.ts）。ブラウザ・口は使わない。
//   行 ID は 11_tickets/K-1523.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { describe, expect, it } from "vitest";
import {
  LOG_TEXT,
  LOGIN_PATH,
  groupByDay,
  headOf,
  moreLabel,
  openPath,
  pickRows,
  queryFor,
  rangesFor,
  readLog,
  readTicketHead,
  shapeEntry,
} from "../cards/log/log-view";
import type { ToolResultLike as ToolReply } from "../build/outcome";

// 物語の今日は 2026-12-06（日）。10:50 JST ＝ 01:50 UTC
const NOW = new Date("2026-12-06T01:50:00Z");
const TODAY_FROM = "2026-12-05T15:00:00Z"; // 12/06 00:00 JST

/** listAuditEvents の 1 行（apps/api/src/features/F10/audit/list.ts の AuditEntry＋K-1529 の via） */
function entry(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "e1",
    occurred_at: "2026-12-06T01:44:00Z",
    kind: null,
    action: "tickets.update",
    actor: { id: "m-takamoto", name: "高本" },
    target: { type: "tickets", id: "11111111-1111-4111-8111-111111111111", label: "EG-128" },
    text: "期限・担当者を変えた",
    reason: null,
    device: null,
    step_up: false,
    deleted: false,
    via: "claude",
    ...over,
  };
}
const ok = (data: unknown): ToolReply => ({
  isError: false,
  structuredContent: { data },
  content: [{ type: "text", text: "{}" }],
});
const bad = (status: number, code: string | null, text = "x"): ToolReply => ({
  isError: true,
  structuredContent: { status, code },
  content: [{ type: "text", text }],
});
const list = (entries: unknown[], scope = "all", next_cursor: string | null = null) =>
  ok({ entries, next_cursor, scope });

describe("K-1523 記録のカードの決まった形", () => {
  it("K1523-SH-001 readLog：答えの読み分け（成功にしない物を成功にしない）", () => {
    const r = readLog(list([entry()], "self", "c1"));
    expect(r.kind).toBe("ok");
    if (r.kind === "ok") {
      expect(r.scope).toBe("self");
      expect(r.nextCursor).toBe("c1");
      expect(r.entries).toHaveLength(1);
    }
    expect(readLog(bad(401, "UNAUTHENTICATED"))).toEqual({ kind: "auth" });
    // 読み分けは outcomeOf の順のまま：401 は MCP_PLAN_CLOSED より先（K1519-UNIT-001）
    expect(readLog(bad(401, "MCP_PLAN_CLOSED"))).toEqual({ kind: "auth" });
    expect(readLog(bad(403, "MCP_PLAN_CLOSED", "いまのプランでは使えません（記録）"))).toEqual({ kind: "plan" });
    expect(readLog(bad(403, "FORBIDDEN", "この操作をする権限がありません"))).toEqual({
      kind: "closed",
      text: "この操作をする権限がありません",
    });
    expect(readLog(bad(404, "NOT_FOUND", "見つかりません（消されたか、見る権限がありません）"))).toEqual({
      kind: "closed",
      text: "見つかりません（消されたか、見る権限がありません）",
    });
    for (const s of [400, 409, 422]) {
      expect(readLog(bad(s, "E-AUD-001", "入力を受け付けられませんでした（limit：1〜100）"))).toEqual({
        kind: "bad",
        text: "入力を受け付けられませんでした（limit：1〜100）",
      });
    }
    for (const s of [429, 500, 503]) expect(readLog(bad(s, null))).toEqual({ kind: "error" });
    // 器の誤り（K-1519 の callTool が例外を替えた形）も読めない
    expect(readLog(bad(0, "HOST_CALL_FAILED"))).toEqual({ kind: "error" });
    expect(readLog({ isError: true, content: [{ type: "text", text: "x" }] })).toEqual({ kind: "error" });
    expect(readLog(null)).toEqual({ kind: "error" });
    expect(readLog(undefined)).toEqual({ kind: "error" });
    expect(readLog(ok({ entries: "x", next_cursor: null, scope: "all" }))).toEqual({ kind: "error" });
    expect(readLog(ok({ entries: [], next_cursor: null, scope: "everyone" }))).toEqual({ kind: "error" });
    expect(readLog(ok({ entries: [{ id: 1 }], next_cursor: null, scope: "all" }))).toEqual({ kind: "error" });
    // 本文が無い 403・422 は決まった字に倒す
    expect(readLog({ isError: true, structuredContent: { status: 422, code: null } })).toEqual({
      kind: "bad",
      text: LOG_TEXT.badFallback,
    });
  });

  it("K1523-SH-002 shapeEntry：誰が・Claude からの札・何を・どれに", () => {
    const row = shapeEntry(entry(), NOW);
    expect(row).toEqual({
      id: "e1",
      day: "2026-12-06",
      when: "10:44",
      who: "高本",
      via: true,
      text: "期限・担当者を変えた",
      target: { id: "11111111-1111-4111-8111-111111111111", label: "EG-128", open: true },
    });
    expect(shapeEntry(entry({ via: null }), NOW).via).toBe(false);
    expect(shapeEntry(entry({ via: "web" }), NOW).via).toBe(false);
    expect(shapeEntry(entry({ actor: null }), NOW).who).toBe(LOG_TEXT.actorNone);
    // 口の toEntry は actor_name が無いと name: "" を返す
    expect(shapeEntry(entry({ actor: { id: "m1", name: "" } }), NOW).who).toBe(LOG_TEXT.actorNone);
    expect(shapeEntry(entry({ target: { type: "members", id: "m2", label: "佐藤" } }), NOW).target).toBeNull();
    expect(shapeEntry(entry({ target: null }), NOW).target).toBeNull();
    expect(shapeEntry(entry({ target: { type: "tickets", id: "t1", label: null } }), NOW).target).toBeNull();
    expect(shapeEntry(entry({ deleted: true, kind: "deleted" }), NOW).target).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      label: "EG-128",
      open: false,
    });
  });

  it("K1523-SH-003 時刻：今日は HH:mm・ほかの日は MM/DD HH:mm（日本の日付の境目）", () => {
    expect(shapeEntry(entry({ occurred_at: "2026-12-05T06:20:00Z" }), NOW).when).toBe("12/05 15:20");
    expect(shapeEntry(entry({ occurred_at: "2026-12-05T14:59:00Z" }), NOW)).toMatchObject({
      when: "12/05 23:59",
      day: "2026-12-05",
    });
    expect(shapeEntry(entry({ occurred_at: "2026-12-05T15:00:00Z" }), NOW)).toMatchObject({
      when: "00:00",
      day: "2026-12-06",
    });
    expect(shapeEntry(entry({ occurred_at: "2025-12-06T01:44:00Z" }), NOW).when).toBe("2025/12/06 10:44");
  });

  it("K1523-SH-004 rangesFor：範囲の切り替えを出すか・どれを押した形か・どれが灰か", () => {
    expect(rangesFor("all", { from: TODAY_FROM })).toEqual({ on: "all", off: null });
    expect(rangesFor("groups", {})).toEqual({ on: "all", off: null });
    expect(rangesFor("self", { from: TODAY_FROM })).toEqual({ on: "tickets", off: "all" });
    // Claude が人・札・ことば・1 本で絞ったときは出さない
    expect(rangesFor("all", { member_id: "m-sato" })).toBeNull();
    expect(rangesFor("all", { kind: "ai" })).toBeNull();
    expect(rangesFor("self", { q: "請求書" })).toBeNull();
    expect(rangesFor("all", { ticket_id: "11111111-1111-4111-8111-111111111111" })).toBeNull();
  });

  it("K1523-SH-005 queryFor：切り替えで呼び直す入力（期間は Claude の入力のまま・人は get_me の id）", () => {
    const input = { from: TODAY_FROM, to: "2026-12-06T14:59:59Z", limit: 20 };
    expect(queryFor("all", input, "all", null)).toEqual({
      args: { from: TODAY_FROM, to: "2026-12-06T14:59:59Z", limit: 50 },
      ticketsOnly: false,
    });
    expect(queryFor("tickets", input, "all", null)).toEqual({
      args: { from: TODAY_FROM, to: "2026-12-06T14:59:59Z", limit: 50 },
      ticketsOnly: true,
    });
    expect(queryFor("tickets", input, "self", null)).toEqual({
      args: { from: TODAY_FROM, to: "2026-12-06T14:59:59Z", limit: 50 },
      ticketsOnly: false,
    });
    expect(queryFor("me", { from: TODAY_FROM }, "groups", "m-me")).toEqual({
      args: { from: TODAY_FROM, member_id: "m-me", limit: 50 },
      ticketsOnly: false,
    });
    expect(queryFor("all", {}, "all", null)).toEqual({ args: { limit: 50 }, ticketsOnly: false });
  });

  it("K1523-SH-006 pickRows と moreLabel：会話の中は 4 行・全部を見るの字", () => {
    const rows = [
      shapeEntry(entry({ id: "a" }), NOW),
      shapeEntry(entry({ id: "b", target: { type: "members", id: "m2", label: "佐藤" } }), NOW),
      shapeEntry(entry({ id: "c", target: null }), NOW),
    ];
    const raw = [
      entry({ id: "a" }),
      entry({ id: "b", target: { type: "members", id: "m2", label: "佐藤" } }),
      entry({ id: "c", target: null }),
    ];
    expect(pickRows(raw, false, NOW).map((r) => r.id)).toEqual(rows.map((r) => r.id));
    expect(pickRows(raw, true, NOW).map((r) => r.id)).toEqual(["a"]);
    expect(moreLabel(7, false)).toBe("全部を見る（ほか 3 件）");
    expect(moreLabel(7, true)).toBe("全部を見る（ほか 3 件以上）");
    expect(moreLabel(4, true)).toBe("全部を見る");
    expect(moreLabel(4, false)).toBeNull();
    expect(moreLabel(0, false)).toBeNull();
  });

  it("K1523-SH-007 headOf：頭の題と下の字（今日・期間・1 本・範囲・役割）", () => {
    const rows = [shapeEntry(entry(), NOW)];
    expect(headOf({ input: { from: TODAY_FROM }, range: "all", scope: "all", ticket: null, rows, now: NOW })).toEqual({
      title: "今日の記録",
      sub: "会社全体・新しい順。Claude からの操作は名前のあとに札",
    });
    expect(headOf({ input: {}, range: "all", scope: "all", ticket: null, rows, now: NOW }).title).toBe("記録");
    expect(
      headOf({ input: { from: "2026-12-01T15:00:00Z" }, range: "all", scope: "all", ticket: null, rows, now: NOW })
        .title,
    ).toBe("記録");
    expect(
      headOf({ input: { from: TODAY_FROM }, range: "all", scope: "groups", ticket: null, rows, now: NOW }).sub,
    ).toBe("管理するグループの記録・新しい順。Claude からの操作は名前のあとに札");
    expect(
      headOf({ input: { from: TODAY_FROM }, range: "tickets", scope: "self", ticket: null, rows, now: NOW }).sub,
    ).toBe("自分の操作と、見られるチケットの記録・新しい順");
    expect(
      headOf({ input: { from: TODAY_FROM }, range: "tickets", scope: "all", ticket: null, rows, now: NOW }).sub,
    ).toBe("チケットの記録・新しい順。Claude からの操作は名前のあとに札");
    expect(headOf({ input: { from: TODAY_FROM }, range: "me", scope: "all", ticket: null, rows, now: NOW }).sub).toBe(
      "自分の操作・新しい順。Claude からの操作は名前のあとに札",
    );
    expect(headOf({ input: { kind: "ai" }, range: null, scope: "all", ticket: null, rows, now: NOW }).sub).toBe(
      "新しい順。Claude からの操作は名前のあとに札",
    );
    // 読み込み中・取りやめの頭（行なし・range は rangesFor("all", input)?.on ?? null）：絞りなしは下絵 lg-loading の SUB_ALL（P23）
    expect(
      headOf({ input: { from: TODAY_FROM }, range: "all", scope: "all", ticket: null, rows: [], now: NOW }),
    ).toEqual({
      title: "今日の記録",
      sub: "会社全体・新しい順。Claude からの操作は名前のあとに札",
    });
    // 読み込み中で Claude が絞った入力（range null）は絞りの字
    expect(headOf({ input: { q: "請求書" }, range: null, scope: "all", ticket: null, rows: [], now: NOW })).toEqual({
      title: "記録",
      sub: "新しい順。Claude からの操作は名前のあとに札",
    });
    const tid = "11111111-1111-4111-8111-111111111111";
    const one = { input: { ticket_id: tid }, range: null, scope: "all" as const, rows, now: NOW };
    expect(headOf({ ...one, ticket: { number: "EG-128", title: "セイコー商事の 11 月分の請求書を送る" } })).toEqual({
      title: "EG-128 の記録",
      sub: "セイコー商事の 11 月分の請求書を送る・新しい順",
    });
    expect(headOf({ ...one, ticket: null })).toEqual({ title: "EG-128 の記録", sub: "新しい順" });
    expect(headOf({ ...one, ticket: null, rows: [] })).toEqual({ title: "チケットの記録", sub: "新しい順" });
  });

  it("K1523-SH-008 readTicketHead：get_ticket の答えから番号と題名（読めなければ null）", () => {
    expect(readTicketHead(ok({ ticket: { id: "t", number: "EG-128", title: "請求書を送る" } }))).toEqual({
      number: "EG-128",
      title: "請求書を送る",
    });
    expect(readTicketHead(bad(404, "NOT_FOUND"))).toBeNull();
    expect(readTicketHead(bad(503, null))).toBeNull();
    expect(readTicketHead(ok({ ticket: { id: "t", number: 128, title: "x" } }))).toBeNull();
    expect(readTicketHead(null)).toBeNull();
  });

  it("K1523-SH-009 groupByDay：広い形の日の見出し（新しい日から・曜日つき）", () => {
    const rows = [
      shapeEntry(entry({ id: "a", occurred_at: "2026-12-06T01:44:00Z" }), NOW),
      shapeEntry(entry({ id: "b", occurred_at: "2026-12-05T23:55:00Z" }), NOW),
      shapeEntry(entry({ id: "c", occurred_at: "2026-12-05T06:20:00Z" }), NOW),
    ];
    const g = groupByDay(rows, NOW);
    expect(g.map((d) => d.label)).toEqual(["今日 12/06（日）", "12/05（土）"]);
    expect(g.map((d) => d.rows.map((r) => r.id))).toEqual([["a", "b"], ["c"]]);
  });

  it("K1523-SH-010 開く道と決まった字", () => {
    expect(openPath({})).toBe("/audit");
    expect(openPath({ from: TODAY_FROM })).toBe("/audit");
    expect(openPath({ ticket_id: "a/b c" })).toBe("/tickets/a%2Fb%20c");
    expect(LOGIN_PATH).toBe("/login");
    expect(LOG_TEXT).toMatchObject({
      open: "Kaname で開く",
      via: "Claude から",
      actorNone: "Kaname",
      whyAll: "会社全体の記録は管理者とマネージャーが見られます",
      nothingToday: "今日の記録はまだありません",
      nothingAny: "記録はまだありません",
      nothingBody: "チケットを作る・直す・渡すと、ここに新しい順に並びます",
      nohitTitle: "条件に合う記録はありません",
      nohitBody: "範囲を変えるか、Kaname で探してください",
      errorTitle: "記録を読めませんでした",
      errorBody: "Kaname とつながりませんでした。少し待ってから、もう一度読んでください",
      retry: "もう一度読む",
      closedTitle: "記録を開けません",
      planBody: "今のプランでは、Claude から記録を見られません。プランは管理者が Kaname で変えられます",
      badFallback: "入力を受け付けられませんでした",
      authTitle: "Kaname へのログインが切れました",
      authBody: "もう一度ログインすると、記録をこのまま見られます",
      login: "Kaname にログインする",
      switchFailed: "記録を読めませんでした。もう一度押してください。",
      meFailed: "自分の操作を読めませんでした。もう一度押してください。",
      openFailed: "Kaname を開けませんでした。もう一度押してください。",
      fullFailed: "広い形で開けませんでした。Kaname で開いてください。",
      fullOff: "この画面では全画面にできません。",
      loadMore: "続きを読む",
      cancelledTitle: "読み込みを取りやめました",
      cancelledBody: "もう一度読むと、記録を表示します。",
      noWeb: "Kaname の場所を受け取れませんでした。会話でもう一度記録を頼んでください。",
    });
    expect(LOG_TEXT.ranges).toEqual([
      { key: "me", label: "自分の操作" },
      { key: "tickets", label: "見られるチケット" },
      { key: "all", label: "会社全体" },
    ]);
  });
});
