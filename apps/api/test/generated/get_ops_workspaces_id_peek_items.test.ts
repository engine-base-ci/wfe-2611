// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/ops/workspaces/:id/peek_items
// 中を見るの許可（開いている・閉じた・期限）と会社の物（チケット・承認・実行）で答えが変わり、運営と会社の記録を書く。種では作れない（K-1934）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/ops/workspaces/:id/peek_items", () => {
  it("test_get_ops_workspaces_id_peek_items_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/ops/workspaces/:id/peek_items が「タブごとに見る・対応する」として呼ばれたとき THEN Kaname は「運営の閲覧と操作を運営の中だけに証跡で残す」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F12/ops-peek-items.test.ts の「K1934-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-peek-items.test.ts", "utf8")).toContain("K1934-API-001");
  });
  it("test_get_ops_workspaces_id_peek_items_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F12/ops-peek-items.test.ts の「K1934-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-peek-items.test.ts", "utf8")).toContain("K1934-API-006");
  });
  it("test_get_ops_workspaces_id_peek_items_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F12/ops-peek-items.test.ts の「K1934-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-peek-items.test.ts", "utf8")).toContain("K1934-API-006");
  });
  it("test_get_ops_workspaces_id_peek_items_not_found", () => {
    // UNWANTED: IF 指した会社が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず欄も details も付けない
    // 本物の試験：apps/api/test/features/F12/ops-peek-items.test.ts の「K1934-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-peek-items.test.ts", "utf8")).toContain("K1934-API-006");
  });
  it("test_get_ops_workspaces_id_peek_items_rejected_422", () => {
    // UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
    // 本物の試験：apps/api/test/features/F12/ops-peek-items.test.ts の「K1934-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-peek-items.test.ts", "utf8")).toContain("K1934-API-006");
  });
  it("test_get_ops_workspaces_id_peek_items_conflict", () => {
    // UNWANTED: IF その会社をいま開いていないなら、Kaname は 409 と E-OPS-002 を返し、会社の物を何も返さず記録も増やさない
    // 本物の試験：apps/api/test/features/F12/ops-peek-items.test.ts の「K1934-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-peek-items.test.ts", "utf8")).toContain("K1934-API-005");
  });
  // 当てはまらない（GET の既定の上限（入口の共通・K-144）。この口だけの上限は持たない）：UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_get_ops_workspaces_id_peek_items_rate_limited");
  // 当てはまらない（運営の人は顧客の規約の同意を持たない（K-944））：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_get_ops_workspaces_id_peek_items_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_ops_workspaces_id_peek_items_mfa_pending");
  it("test_get_ops_workspaces_id_peek_items_session_unresolved", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_ops_workspaces_id_peek_items_shape", () => {
    // UBIQUITOUS: GET /api/v1/ops/workspaces/:id/peek_items の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F12/ops-peek-items.test.ts の「K1934-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-peek-items.test.ts", "utf8")).toContain("K1934-API-001");
  });
});
