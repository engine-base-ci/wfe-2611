// K-1521 の画面の試験の材料（切る段で書いた・carry・決め P19 で apps/web/tests/k/ に置く）。
//   値だけ（カードのコードを import しない）。答えは試験の側で K-1519 の okResult・errResult に包む。
//   下書きの形は各道具の葉の md のまま（K-1526 の draft・K-1531 の preview）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）

export const NEW_ID = "11111111-1111-4111-8111-111111111129";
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
export const SATO = "44444444-4444-4444-8444-000000000002";
export const KEIRI = "55555555-5555-4555-8555-000000000001";
export const KIND = "77777777-7777-4777-8777-000000000001";
export const TOKEN = "66666666-6666-4666-8666-666666666666";
export const LABELS = { [SATO]: "佐藤", [KEIRI]: "経理", [KIND]: "作業" };

export const createInput = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  scope_id: KEIRI,
  kind_id: KIND,
  title: T128.title,
  assignee_member_id: SATO,
  due_on: "2026-12-11",
  ...over,
});
/** 作るの下書きの体（K-1526・structuredContent） */
export const createBody = (input = createInput()): Record<string, unknown> => ({
  draft: { tool: "create_ticket", input, can_apply: true, draft_token: TOKEN, labels: LABELS },
});
/** 作った答えの体 */
export const createdBody = (): Record<string, unknown> => ({
  data: { id: NEW_ID, number: "EG-129", title: T128.title },
});

export const updateInput: Record<string, unknown> = {
  ticket_id: T128.id,
  due_on: "2026-12-18",
  start_on: "2026-12-14",
  expected_due_on: "2026-12-11",
  expected_start_on: "2026-12-07",
};
/** 直すの下書きの体（K-1526） */
export const updateBody = (): Record<string, unknown> => ({
  draft: {
    tool: "update_ticket",
    input: updateInput,
    changes: [
      { field: "due_on", before: "2026-12-11", after: "2026-12-18" },
      { field: "start_on", before: "2026-12-07", after: "2026-12-14" },
    ],
    can_apply: true,
    draft_token: TOKEN,
    ticket: T128,
    labels: {},
  },
});

export const handInput: Record<string, unknown> = {
  ticket_id: T121.id,
  kind: "pass",
  to_member_id: SATO,
  reason: "12/9 から休みのため、引き継ぎをお願いします",
  reply_due: "2026-12-15T09:00:00+09:00",
};
/** 渡すの下書きの体（K-1531） */
export const handBody = (): Record<string, unknown> => ({
  draft: {
    tool: "create_ticket_handover",
    input: handInput,
    preview: {
      kinds: ["pass", "offer"],
      blocked: null,
      waiting: null,
      default_reply_due: "2026-12-09T09:00:00+09:00",
      candidates: [{ id: SATO, name: "佐藤", group: { id: KEIRI, name: "経理" }, state: "active" }],
      groups: [{ id: KEIRI, name: "経理" }],
    },
    ticket: T121,
  },
});

export const CONFLICT_TEXT = "ほかの人が先に期限を変えました。開き直してから、もう一度変えてください";
export const REDRAFT_TEXT = "EG-128 の直す案を、今の値でもう一度作ってください";
export const SEND_FAILED = "会話に送れませんでした。もう一度押してください";
export const PLAN_TEXT = "いまのプランでは使えません（作る）";
export const PLAN_WHY_CREATE =
  "今のプランでは、Claude からチケットを作れません。プランは管理者が Kaname で変えられます";
export const AUTH_TEXT = "Kaname へのつなぎが切れました。Claude の設定から Kaname をつなぎ直してください";
export const DOWN_TEXT = "Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）";
