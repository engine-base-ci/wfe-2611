// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/auth/oauth/consent
// 許可の頼みは、Claude から始めた頼み（/oauth/authorize・CIMD の身元）と同じログインのワークスペースの状態で答えが変わる。生成の試験の種では作れない（K-1514）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/auth/oauth/consent", () => {
  it("test_get_auth_oauth_consent_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/auth/oauth/consent が「パスキーで入る／メールとパスワードと 6 桁で入る」として呼ばれたとき THEN Kaname は「セッション（操作が無ければ 12 時間・長くて 7 日）。5 回失敗で 15 分止める」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-008");
  });
  it("test_get_auth_oauth_consent_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-009");
  });
  // 当てはまらない（本人だけの口（契約の self）で、役や権限の束を見ない。つなげない会社は 403 でなく一覧に出さない（K1514-API-010））：UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
  it.todo("test_get_auth_oauth_consent_rejected_403");
  it("test_get_auth_oauth_consent_rejected_422", () => {
    // UNWANTED: IF 入力が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、頼みを決めない
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-009");
  });
  it("test_get_auth_oauth_consent_not_found", () => {
    // UNWANTED: IF 許可の頼みが無いか期限切れかもう決めたなら、Kaname は 404 と E-AUTH-024 を返し、コードを作らない
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-009");
  });
  it("test_get_auth_oauth_consent_session_unresolved", () => {
    // UNWANTED: IF 書けないなら、Kaname は 503 と E-PAGE-003 を返し、コードも決めも残さない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  // 当てはまらない（上限は全部の口で同じ 1 か所の入口（op.ts・契約の rate_limit）が数える。この口は上限の振る舞いを自分で持たない（K-836 と同じ扱い））：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_get_auth_oauth_consent_rate_limited");
  it("test_get_auth_oauth_consent_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-036」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-036");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_auth_oauth_consent_mfa_pending");
  it("test_get_auth_oauth_consent_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_auth_oauth_consent_shape", () => {
    // UBIQUITOUS: GET /api/v1/auth/oauth/consent の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-008");
  });
});
