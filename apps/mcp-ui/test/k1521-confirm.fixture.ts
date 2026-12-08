// K-1521 の試験の材料（切る段で書いた・carry）。試験だけが読む。カードに届く道具の答え（K-1526・K-1531・K-1533・K-1538 の下書き＝structuredContent.draft、
//   K-1516 の toResult の断り＝isError と structuredContent { status, code }・本文は利用者に見せる字）を組み、confirmView を決まった今で呼ぶ。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { confirmView, type ConfirmView, type ShapeInput, type ToolReply } from "../cards/confirm/confirm-shape";

export type { ToolReply };

// 物語の今は 2026-12-06（日）10:42（日本の時刻）＝ 01:42 UTC
export const NOW = new Date("2026-12-06T01:42:00Z");
export const T128 = {
  id: "11111111-1111-4111-8111-111111111128",
  number: "EG-128",
  title: "セイコー商事の 11 月分の請求書を送る",
};
export const T121 = {
  id: "11111111-1111-4111-8111-111111111121",
  number: "EG-121",
  title: "展示会の案内状の文面を決める",
};
export const NEW_ID = "11111111-1111-4111-8111-111111111129";
export const SATO = "44444444-4444-4444-8444-000000000002";
export const TANAKA = "44444444-4444-4444-8444-000000000003";
export const KEIRI = "55555555-5555-4555-8555-000000000001";
export const EIGYO = "55555555-5555-4555-8555-000000000002";
export const KIND = "77777777-7777-4777-8777-000000000001";
export const TOKEN = "66666666-6666-4666-8666-666666666666";
export const LABELS = { [SATO]: "佐藤", [KEIRI]: "経理", [KIND]: "作業" };
/** 作るの下書きの「Kaname で開く」：道と、K-1519 の kanameUrl が符号化して付ける組（並びのまま） */
export const OPEN_CREATE = {
  path: "/tickets",
  query: [
    ["new", "1"],
    ["title", T128.title],
  ],
};
export const SUB_CREATE = "作るとあなたの名前で作られ、記録に「あなた（Claude から）」と残ります";
export const ROLE_WHY = "できるようにするには、ワークスペースの管理者に役割を頼んでください";
/** 下絵 cf-off-role の閲覧のみの理由（K-1526 の作るの下書きの reason のまま） */
export const VIEWER_REASON =
  "閲覧のみの役割では作れません。作れるようにするには、ワークスペースの管理者に役割を頼んでください";
/** 下絵 cf-off-plan の作るのプランの理由 */
export const PLAN_WHY_CREATE =
  "今のプランでは、Claude からチケットを作れません。プランは管理者が Kaname で変えられます";

export const ok = (structuredContent: Record<string, unknown>): ToolReply => ({
  isError: false,
  structuredContent,
  content: [{ type: "text", text: "下書きを作りました。カードで確かめて押してください" }],
});
export const bad = (status: number, code: string | null, text: string): ToolReply => ({
  isError: true,
  structuredContent: { status, code },
  content: [{ type: "text", text }],
});
/** プランで閉じた断り（K-1516 の toResult・K-1519 の outcomeOf が code で読む） */
export const planText = (label: string): ToolReply => ({
  isError: true,
  structuredContent: { status: 403, code: "MCP_PLAN_CLOSED", group: "tickets" },
  content: [{ type: "text", text: `いまのプランでは使えません（${label}）` }],
});

export const createInput = (over: Record<string, unknown> = {}) => ({
  scope_id: KEIRI,
  kind_id: KIND,
  title: T128.title,
  assignee_member_id: SATO,
  due_on: "2026-12-11",
  ...over,
});
export const createDraft = (input = createInput(), over: Record<string, unknown> = {}): ToolReply =>
  ok({ draft: { tool: "create_ticket", input, can_apply: true, draft_token: TOKEN, labels: LABELS, ...over } });

export const updateInput = {
  ticket_id: T128.id,
  due_on: "2026-12-18",
  start_on: "2026-12-14",
  expected_due_on: "2026-12-11",
  expected_start_on: "2026-12-07",
};
export const CHANGES = [
  { field: "due_on", before: "2026-12-11", after: "2026-12-18" },
  { field: "start_on", before: "2026-12-07", after: "2026-12-14" },
];
export const updateDraft = (over: Record<string, unknown> = {}): ToolReply =>
  ok({
    draft: {
      tool: "update_ticket",
      input: updateInput,
      changes: CHANGES,
      can_apply: true,
      draft_token: TOKEN,
      ticket: T128,
      labels: {},
      ...over,
    },
  });

export const REASON = "12/9 から休みのため、引き継ぎをお願いします";
export const handInput = (over: Record<string, unknown> = {}) => ({
  ticket_id: T121.id,
  kind: "pass",
  to_member_id: SATO,
  reason: REASON,
  reply_due: "2026-12-15T09:00:00+09:00",
  ...over,
});
export const preview = (over: Record<string, unknown> = {}) => ({
  kinds: ["pass", "offer"],
  blocked: null,
  waiting: null,
  default_reply_due: "2026-12-09T09:00:00+09:00",
  candidates: [{ id: SATO, name: "佐藤", group: { id: KEIRI, name: "経理" }, state: "active" }],
  groups: [{ id: KEIRI, name: "経理" }],
  ...over,
});
export const handDraft = (
  input: Record<string, unknown> = handInput(),
  pv: Record<string, unknown> = preview(),
): ToolReply => ok({ draft: { tool: "create_ticket_handover", input, preview: pv, ticket: T121 } });

export const base = (over: Partial<ShapeInput>): ShapeInput => ({
  tool: "create_ticket",
  args: null,
  reply: null,
  phase: { at: "shown" },
  stopped: null,
  now: NOW,
  memory: { last: null, done: null },
  ...over,
});
export const view = (over: Partial<ShapeInput>): ConfirmView => confirmView(base(over));
export const act = (v: ConfirmView, key: string) => v.acts.find((a) => a.key === key);

export const DRAFT_FACTS = [
  { label: "題名", value: T128.title },
  { label: "担当者", value: "佐藤" },
  { label: "期限", value: "12/11（金）" },
  { label: "グループ", value: "経理" },
];
export const OPEN = { key: "open", label: "Kaname で開く", variant: "outlined", off: false };
export const EMPTY = { badge: null, why: null, note: null, sent: null, callout: null, skel: false, busy: false };
