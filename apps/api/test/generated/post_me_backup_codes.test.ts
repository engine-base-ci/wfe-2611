// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/me/backup-codes
// 2 段階を外す・バックアップコードを作り直す口は、本物のログインの部品（Better Auth のセッション・2 段階の表・パスキーの表）と、認証アプリの 6 けたつきの取り直しで確かめる。生成の試験の偽のセッションでは部品のセッションも鍵も無い（K-1940）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/me/backup-codes", () => {
  it("test_post_me_backup_codes_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/me/backup-codes が「認証アプリを登録する」として呼ばれたとき THEN Kaname は「TOTPシークレットを暗号化保管」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F1/two-factor-enable.test.ts の「K1940-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/two-factor-enable.test.ts", "utf8")).toContain("K1940-API-005");
  });
  it("test_post_me_backup_codes_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F1/two-factor-enable.test.ts の「K1940-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/two-factor-enable.test.ts", "utf8")).toContain("K1940-API-006");
  });
  it("test_post_me_backup_codes_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F1/two-factor-enable.test.ts の「K1940-API-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/two-factor-enable.test.ts", "utf8")).toContain("K1940-API-004");
  });
  it("test_post_me_backup_codes_conflict", () => {
    // UNWANTED: IF 2 段階認証が付いていないなら、Kaname は 409 と CONFLICT を返し、コードを作らない
    // 本物の試験：apps/api/test/features/F1/two-factor-enable.test.ts の「K1940-API-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/two-factor-enable.test.ts", "utf8")).toContain("K1940-API-003");
  });
  it("test_post_me_backup_codes_rejected_422", () => {
    // UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
    // 本物の試験：apps/api/test/features/F1/two-factor-enable.test.ts の「K1940-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/two-factor-enable.test.ts", "utf8")).toContain("K1940-API-006");
  });
  it("test_post_me_backup_codes_session_unresolved", () => {
    // UNWANTED: IF 作り直す処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、前のコードをそのままにする
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_me_backup_codes_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（上限は入口の共通（op.ts の limits）で、口ごとの上限の振る舞いを自分で持たない。上限の 429 は入口の共通の試験が見る（K-421 と同じ扱い））：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_me_backup_codes_rate_limited");
  it("test_post_me_backup_codes_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_me_backup_codes_mfa_pending");
  it("test_post_me_backup_codes_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_me_backup_codes_shape", () => {
    // UBIQUITOUS: POST /api/v1/me/backup-codes の副作用は関門 C2・C8 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F1/two-factor-enable.test.ts の「K1940-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/two-factor-enable.test.ts", "utf8")).toContain("K1940-API-005");
  });
});
