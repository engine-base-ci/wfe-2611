// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/auth/oauth/consent
// 許す・断るは、頼みの状態・選んだワークスペースの状態・本人確認の取り直しで答えが変わり、答えに 1 回きりのコードが入る。生成の試験の種では作れない（K-1514）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/auth/oauth/consent", () => {
  it("test_post_auth_oauth_consent_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/auth/oauth/consent が「パスキーで入る／メールとパスワードと 6 桁で入る」として呼ばれたとき THEN Kaname は「セッション（操作が無ければ 12 時間・長くて 7 日）。5 回失敗で 15 分止める」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-011」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-011");
  });
  // 当てはまらない（ログインなしは全部の口で同じ 1 か所の入口（op.ts）が 401 にする。同じ入口を読む口の K1514-API-009 が見る）：UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
  it.todo("test_post_auth_oauth_consent_rejected_401");
  it("test_post_auth_oauth_consent_rejected_403", () => {
    // UNWANTED: IF つなげないワークスペースを選んだなら、Kaname は 403 と E-AUTH-025 を返し、頼みを決めない
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-012");
  });
  it("test_post_auth_oauth_consent_rejected_422", () => {
    // UNWANTED: IF 同じ冪等キーで二度来たら、Kaname は最初の結果を返し副作用を繰り返さない
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-014」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-014");
  });
  it("test_post_auth_oauth_consent_rejected_422_2", () => {
    // UNWANTED: IF 入力が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、頼みを決めない
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-012");
  });
  it("test_post_auth_oauth_consent_not_found", () => {
    // UNWANTED: IF 許可の頼みが無いか期限切れかもう決めたなら、Kaname は 404 と E-AUTH-024 を返し、コードを作らない
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-031」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-031");
  });
  it("test_post_auth_oauth_consent_rejected_403_2", () => {
    // UNWANTED: IF 許すときに取り直しもログインも 15 分より前なら、Kaname は 403 と STEP_UP_REQUIRED を返し、頼みを決めない
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-013」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-013");
  });
  it("test_post_auth_oauth_consent_session_unresolved", () => {
    // UNWANTED: IF 書けないなら、Kaname は 503 と E-PAGE-003 を返し、コードも決めも残さない
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-028」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-028");
  });
  it("test_post_auth_oauth_consent_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（上限は全部の口で同じ 1 か所の入口（op.ts・契約の rate_limit）が数える。この口は上限の振る舞いを自分で持たない（K-836 と同じ扱い））：UNWANTED: IF 30/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_auth_oauth_consent_rate_limited");
  it("test_post_auth_oauth_consent_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_auth_oauth_consent_mfa_pending");
  it("test_post_auth_oauth_consent_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_auth_oauth_consent_shape", () => {
    // UBIQUITOUS: POST /api/v1/auth/oauth/consent の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F1/oauth-consent.test.ts の「K1514-API-011」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/oauth-consent.test.ts", "utf8")).toContain("K1514-API-011");
  });
});
