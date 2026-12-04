// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json）。手で直さない。DELETE /api/v1/ticket_priorities/:id
// まだ作っていない口。501 で止まることは apps/api/src/contract/authz.test.ts が確かめる。作ったら本物の試験になる（D-128.148）
import { describe, it } from "vitest";

describe("DELETE /api/v1/ticket_priorities/:id", () => {
  // EVENT-DRIVEN: WHEN DELETE /api/v1/ticket_priorities/:id が「種別・状態・項目を、タブごとに足す・直す・並べる・消す」として呼ばれたとき THEN Kaname は「使っているチケットがある種別・状態は消せない。消した項目の値は見えなくなる」を行い 2xx を返す
  it.todo("test_delete_ticket_priorities_id_ok");
  // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
  it.todo("test_delete_ticket_priorities_id_rejected_401");
  // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
  it.todo("test_delete_ticket_priorities_id_rejected_403");
  // UNWANTED: IF 優先度の段が無いか見えないなら、Kaname は 404 と E-PAGE-001 を返し、在るかを漏らさず何も変えない
  it.todo("test_delete_ticket_priorities_id_not_found");
  // UNWANTED: IF 入力が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
  it.todo("test_delete_ticket_priorities_id_rejected_422");
  // UNWANTED: IF 既定の段を消そうとしたなら、Kaname は 409 と E-PRI-003 を返し、段を消さない
  it.todo("test_delete_ticket_priorities_id_conflict");
  // UNWANTED: IF 使っているチケットが在るのに移す先が無いなら、Kaname は 409 と E-PRI-005 と枚数を返し、段を消さない
  it.todo("test_delete_ticket_priorities_id_conflict_2");
  // UNWANTED: IF 移す先が使えないなら、Kaname は 409 と E-PRI-006 を返し、段もチケットも変えない
  it.todo("test_delete_ticket_priorities_id_conflict_3");
  // UNWANTED: IF 書けないなら、Kaname は 503 と E-PAGE-003 を返し、段もチケットも証跡も前のまま残す
  it.todo("test_delete_ticket_priorities_id_session_unresolved");
  // UNWANTED: IF 30/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_delete_ticket_priorities_id_rate_limited");
  // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_delete_ticket_priorities_id_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_delete_ticket_priorities_id_mfa_pending");
  // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
  it.todo("test_delete_ticket_priorities_id_session_unresolved_2");
  // UBIQUITOUS: DELETE /api/v1/ticket_priorities/:id の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
  it.todo("test_delete_ticket_priorities_id_shape");
});
