// K-1520「Claude の中のカード：1 本を確かめる」の単体の試験（画面の外の、決まった形だけ）：
//   道具の答え（get_ticket・run_get）→ カードの値・押せるか・会話に送る字（apps/mcp-ui/cards/ticket/ticket-shape.ts）。ブラウザ・口は使わない。
//   行 ID は 11_tickets/K-1520.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { describe, expect, it } from "vitest";
import {
  TICKET_TEXT,
  askMessage,
  askOf,
  readReply,
  sentText,
  shapeTicket,
  ticketPath,
} from "../cards/ticket/ticket-shape";
import type { ToolResultLike as ToolReply } from "../lib/outcome";

// 物語の今日は 2026-11-02（日本の時刻）。11/02 10:30 JST ＝ 01:30 UTC
const NOW = new Date("2026-11-02T01:30:00Z");

/** getTicket の答えの data（TicketDetail・apps/api/src/features/F4/create-ticket/hooks.ts の形）の要る欄だけ */
function detail(over: Record<string, unknown> = {}, ticket: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ticket: {
      id: "11111111-1111-4111-8111-111111111111",
      number: "EG-119",
      title: "問い合わせ（山田様）に一次返信する",
      due_on: "2026-11-04",
      updated_at: "2026-11-02T01:12:00Z",
      completed_at: null,
      ...ticket,
    },
    stage: { id: "s1", key: "doing", name: "作業中", color_key: "indigo" },
    assignee: { id: "m1", display_name: "高本" },
    completed: null,
    spec_count: 3,
    spec_unchecked: 2,
    ...over,
  };
}
const ok = (data: unknown): ToolReply => ({
  isError: false,
  structuredContent: { data },
  content: [{ type: "text", text: "{}" }],
});
const bad = (status: number, code: string | null = null): ToolReply => ({
  isError: true,
  structuredContent: { status, code },
  content: [{ type: "text", text: "x" }],
});
/** run_get の答えの data（K-1532 の ClaudeRunView）の要る欄だけ */
function runView(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ticket: {
      id: "11111111-1111-4111-8111-111111111111",
      number: "EG-119",
      title: "t",
      stage: "doing",
      assignee: null,
    },
    run: null,
    busy: null,
    can: { start: true, why: null, stop: false },
    ...over,
  };
}
const view = (over: Record<string, unknown> = {}, ticket: Record<string, unknown> = {}) => {
  const v = shapeTicket(detail(over, ticket), NOW);
  if (!v) throw new Error("shapeTicket が null");
  return v;
};

describe("K-1520 1 本のカードの値", () => {
  it("K1520-SH-001 shapeTicket：番号・題名・段（key と名前と色の鍵）・担当・期限・確認項目・最後の更新の値と id", () => {
    expect(view()).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      number: "EG-119",
      title: "問い合わせ（山田様）に一次返信する",
      stageKey: "doing",
      stageName: "作業中",
      stageColor: "indigo",
      assignee: "高本",
      due: "11/04（あと 2 日）",
      late: false,
      specs: "3 つのうち 1 つ済み",
      updated: "11/02 10:12",
      done: false,
    });
  });

  it("K1520-SH-002 shapeTicket：期限の字（なし・今日・明日・過ぎた・完了は日付だけ）と、日本の日付の境目", () => {
    expect(view({}, { due_on: null }).due).toBe("なし");
    expect(view({}, { due_on: "2026-11-02" }).due).toBe("11/02（今日）");
    expect(view({}, { due_on: "2026-11-03" }).due).toBe("11/03（あと 1 日）");
    const late = view({}, { due_on: "2026-10-31" });
    expect(late.due).toBe("10/31（期限切れ）");
    expect(late.late).toBe(true);
    const done = view(
      { stage: { id: "s9", key: "done", name: "完了" }, completed: { at: "2026-10-30T08:20:00Z", by: "鈴木" } },
      { due_on: "2026-10-31", completed_at: "2026-10-30T08:20:00Z" },
    );
    expect(done.due).toBe("10/31");
    expect(done.late).toBe(false);
    expect(done.done).toBe(true);
    // 11/02 23:59 JST（14:59 UTC）はまだ 11/02・11/03 00:00 JST（15:00 UTC）は次の日
    expect(shapeTicket(detail({}, { due_on: "2026-11-02" }), new Date("2026-11-02T14:59:00Z"))?.due).toBe(
      "11/02（今日）",
    );
    expect(shapeTicket(detail({}, { due_on: "2026-11-02" }), new Date("2026-11-02T15:00:00Z"))?.due).toBe(
      "11/02（期限切れ）",
    );
  });

  it("K1520-SH-003 shapeTicket：確認項目の字（0 件・全部済み・一部）と担当なし・段なし", () => {
    expect(view({ spec_count: 0, spec_unchecked: 0 }).specs).toBe("なし");
    expect(view({ spec_count: 2, spec_unchecked: 0 }).specs).toBe("2 つ全部済み");
    expect(view({ spec_count: 5, spec_unchecked: 5 }).specs).toBe("5 つのうち 0 つ済み");
    expect(view({ assignee: null }).assignee).toBe("なし");
    const noStage = view({ stage: null });
    expect(noStage.stageKey).toBeNull();
    expect(noStage.stageName).toBe("—");
  });

  it("K1520-SH-004 shapeTicket：最後の更新は日本の時刻 MM/DD HH:mm・形の違う答えは null", () => {
    expect(view({}, { updated_at: "2026-11-01T15:05:00Z" }).updated).toBe("11/02 00:05");
    expect(shapeTicket(null, NOW)).toBeNull();
    expect(shapeTicket({ ticket: null }, NOW)).toBeNull();
    expect(shapeTicket({ ticket: { id: 1, number: "EG-1", title: "t" } }, NOW)).toBeNull();
    expect(shapeTicket(detail({}, { title: 5 }), NOW)).toBeNull();
  });

  it("K1520-SH-005 readReply：2xx は data・401 はログイン・404 は開けない・プランの断りはプラン・ほかは読めない", () => {
    expect(readReply(ok({ a: 1 }))).toEqual({ kind: "ok", data: { a: 1 } });
    expect(readReply(bad(401))).toEqual({ kind: "auth" });
    expect(readReply(bad(404, "NOT_FOUND"))).toEqual({ kind: "notfound" });
    expect(readReply(bad(403, "MCP_PLAN_CLOSED"))).toEqual({ kind: "plan" });
    // 状態の数が先（K-1519 の outcomeOf・K1519-UNIT-001）：401 に MCP_PLAN_CLOSED が付いてもログイン切れ
    expect(readReply(bad(401, "MCP_PLAN_CLOSED"))).toEqual({ kind: "auth" });
    for (const r of [bad(403, "FORBIDDEN"), bad(429), bad(500), bad(503, "E-PAGE-003")]) {
      expect(readReply(r)).toEqual({ kind: "error" });
    }
    // 形が違う答え（structuredContent が無い isError・data が物でない 2xx・空）も読めない扱い（成功にしない）
    expect(readReply({ isError: true, content: [{ type: "text", text: "x" }] })).toEqual({ kind: "error" });
    expect(readReply({ isError: false, structuredContent: { data: "x" } })).toEqual({ kind: "error" });
    expect(readReply({ isError: false })).toEqual({ kind: "error" });
    expect(readReply(null)).toEqual({ kind: "error" });
  });

  it("K1520-SH-006 askOf：run_get の can・プラン・ログイン・開けない・待つ間 → 押せるかと理由の字", () => {
    const v = view();
    expect(askOf(v, "pending", NOW)).toEqual({ kind: "wait" });
    expect(askOf(v, ok(runView()), NOW)).toEqual({ kind: "ok" });
    expect(askOf(v, ok(runView({ can: { start: false, why: "role", stop: false } })), NOW)).toEqual({
      kind: "off",
      reason: "role",
      why: TICKET_TEXT.whyRole,
    });
    expect(askOf(v, bad(403, "MCP_PLAN_CLOSED"), NOW)).toEqual({
      kind: "off",
      reason: "plan",
      why: TICKET_TEXT.whyPlan,
    });
    expect(askOf(v, ok(runView({ can: { start: false, why: "empty", stop: false } })), NOW)).toEqual({
      kind: "off",
      reason: "empty",
      why: TICKET_TEXT.whyEmpty,
    });
    const checking = view({ stage: { id: "s4", key: "checking", name: "確認中" } });
    expect(askOf(checking, ok(runView({ can: { start: false, why: "stage", stop: false } })), NOW)).toEqual({
      kind: "off",
      reason: "stage",
      why: "「確認中」のチケットは Claude に頼めません。",
    });
    expect(askOf(v, bad(401), NOW)).toEqual({ kind: "auth" });
    expect(askOf(v, bad(404, "E-PAGE-001"), NOW)).toEqual({ kind: "notfound" });
    // 読めない（503・形違い）は押せる（押しても会話に送るだけ・頼む前の確かめは実行の進みのカード K-1522）
    expect(askOf(v, bad(503, "E-PAGE-003"), NOW)).toEqual({ kind: "ok" });
    expect(askOf(v, ok("x"), NOW)).toEqual({ kind: "ok" });
    // 知らない why・can の無い data も押せる（形違いを押せない形にしない・投げない）
    expect(askOf(v, ok(runView({ can: { start: false, why: "zzz", stop: false } })), NOW)).toEqual({ kind: "ok" });
    expect(askOf(v, ok({ ticket: {} }), NOW)).toEqual({ kind: "ok" });
  });

  it("K1520-SH-007 askOf：進めている（Claude は始めた時刻つき・別の実行は時刻なし・PC の AI）と、完了は run_get より先", () => {
    const v = view();
    const claude = runView({
      run: { id: "r1", status: "running", started_at: "2026-11-02T01:42:00Z" },
      busy: { run_id: "r1", agent: "claude", by: { id: "m1", name: "高本" } },
      can: { start: false, why: "busy", stop: true },
    });
    expect(askOf(v, ok(claude), NOW)).toEqual({
      kind: "off",
      reason: "busy",
      why: "Claude が 10:42 から進めています。1 本のチケットで頼めるのは 1 つずつです。",
    });
    const other = runView({
      run: { id: "r0", status: "done", started_at: "2026-11-01T01:00:00Z" },
      busy: { run_id: "r2", agent: "claude", by: { id: "m2", name: "鈴木" } },
      can: { start: false, why: "busy", stop: false },
    });
    expect(askOf(v, ok(other), NOW)).toEqual({
      kind: "off",
      reason: "busy",
      why: "Claude が進めています。1 本のチケットで頼めるのは 1 つずつです。",
    });
    const pc = runView({
      busy: { run_id: "r3", agent: "pc", by: { id: "m1", name: "高本" } },
      can: { start: false, why: "busy", stop: false },
    });
    expect(askOf(v, ok(pc), NOW)).toEqual({
      kind: "off",
      reason: "busy",
      why: "PC の AI が進めています。1 本のチケットで頼めるのは 1 つずつです。",
    });
    const done = view({
      stage: { id: "s9", key: "done", name: "完了" },
      completed: { at: "2026-10-30T08:20:00Z", by: "鈴木" },
    });
    expect(askOf(done, null, NOW)).toEqual({ kind: "off", reason: "done", why: TICKET_TEXT.whyDone });
    expect(askOf(done, "pending", NOW)).toEqual({ kind: "off", reason: "done", why: TICKET_TEXT.whyDone });
  });

  it("K1520-SH-008 会話に送る字・送った後の字・Kaname の道・決まった字", () => {
    const v = view();
    expect(askMessage(v)).toBe("EG-119「問い合わせ（山田様）に一次返信する」を進めて");
    expect(sentText(v)).toBe("「EG-119 を進めて」を会話に送りました");
    expect(ticketPath(v.id)).toBe("/tickets/11111111-1111-4111-8111-111111111111");
    expect(ticketPath("a/b?c")).toBe("/tickets/a%2Fb%3Fc");
    expect(TICKET_TEXT).toMatchObject({
      whyRole: "閲覧のみの役割では Claude に頼めません。役割は管理者が変えられます。",
      whyPlan: "このワークスペースのプランでは、Claude にチケットを頼めません。プランは管理者が変えられます。",
      whyDone: "完了したチケットです。頼むことはありません。",
      whyEmpty: "実施事項がまだありません。Kaname で実施事項を書いてから頼んでください。",
      sendFailed: "会話に送れませんでした。もう一度押してください。",
      openFailed: "Kaname を開けませんでした。もう一度押してください。",
      noWeb: "Kaname の場所を受け取れませんでした。会話でもう一度チケットを頼んでください。",
      headFallback: "チケット",
      cancelledTitle: "読み込みを取りやめました",
      cancelledBody: "もう一度読むと、チケットを表示します。",
    });
  });
});
