// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/me/usage
// 使った量は、Bridge が届けた窓の行（agent_usage_snapshots）と、同じログインの人のほかのワークスペースのメンバーの行の組み合わせで答えが変わる。生成の試験の種ではその行を作れない（K-1960）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/me/usage", () => {
  it("test_get_me_usage_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/me/usage が「自分のAIの使用量を見る」として呼ばれたとき THEN Kaname は「agent_usage_snapshots の最新」を行い 2xx を返す（自動側：Bridge が Claude Code から受け取った使用量（5 時間の枠・週の枠・いつ戻るか）を出す。近い・達したら会話にも案内）
    // 本物の試験：apps/api/test/features/F3/my-usage.test.ts の「K1960-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/my-usage.test.ts", "utf8")).toContain("K1960-API-001");
  });
  it("test_get_me_usage_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F3/my-usage.test.ts の「K1960-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/my-usage.test.ts", "utf8")).toContain("K1960-API-006");
  });
  // 当てはまらない（本人だけの口で役を見ない（閲覧のみの人も自分の分は読める・受けは K1960-API-005））：UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
  it.todo("test_get_me_usage_rejected_403");
  // 当てはまらない（入力を受けない GET（問い合わせ・体の形の確かめは入口の共通・K-144））：UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
  it.todo("test_get_me_usage_rejected_422");
  it("test_get_me_usage_session_unresolved", () => {
    // UNWANTED: IF 使った量を読む処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、作った数を返さない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  // 当てはまらない（上限は入口の共通（op.ts の limits）で、口ごとの上限の振る舞いを自分で持たない。上限の 429 は入口の共通の試験が見る（K-421 と同じ扱い））：UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_get_me_usage_rate_limited");
  it("test_get_me_usage_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_me_usage_mfa_pending");
  it("test_get_me_usage_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_me_usage_shape", () => {
    // UBIQUITOUS: GET /api/v1/me/usage の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F3/my-usage.test.ts の「K1960-API-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/my-usage.test.ts", "utf8")).toContain("K1960-API-002");
  });
});
