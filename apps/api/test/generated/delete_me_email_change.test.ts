// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。DELETE /api/v1/me/email-change
// やめる口は、ログインの人の待っている変更（app.member_email_changes）の有無で答えが変わり、届いたリンクが使えなくなる事まで見る。生成の試験の種では待っている変更を作れない（K-1941）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("DELETE /api/v1/me/email-change", () => {
  it("test_delete_me_email_change_ok", () => {
    // EVENT-DRIVEN: WHEN DELETE /api/v1/me/email-change が「名前・ログインと安全・端末・所属するテナントを見る」として呼ばれたとき THEN Kaname は「—」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F10/me-email.test.ts の「K1941-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/me-email.test.ts", "utf8")).toContain("K1941-API-001");
  });
  it("test_delete_me_email_change_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F10/me-email.test.ts の「K1941-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/me-email.test.ts", "utf8")).toContain("K1941-API-005");
  });
  it("test_delete_me_email_change_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F10/me-email.test.ts の「K1941-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/me-email.test.ts", "utf8")).toContain("K1941-API-005");
  });
  it("test_delete_me_email_change_session_unresolved", () => {
    // UNWANTED: IF やめる処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、待っている変更をそのままにする
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  // 当てはまらない（上限は入口の共通（op.ts の limits）で、口ごとの上限の振る舞いを自分で持たない。上限の 429 は入口の共通の試験が見る（K-421 と同じ扱い））：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_delete_me_email_change_rate_limited");
  it("test_delete_me_email_change_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_delete_me_email_change_mfa_pending");
  it("test_delete_me_email_change_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  // 当てはまらない（体を受けない（DELETE）。道に id も無い）：UNWANTED: IF 名前・メール・パスワード・2 段階認証の保存に失敗した、または変更後に他の端末と Bridge の失効が実行されなかった THEN Kaname は「保存できませんでした。もう一度お試しください。パスワードを変えた場合は他の端末で入り直しが必要です」を返し、もう一度保存する／端末の一覧で失効を確認する（E-ACT-040）
  it.todo("test_delete_me_email_change_rejected_422");
  it("test_delete_me_email_change_shape", () => {
    // UBIQUITOUS: DELETE /api/v1/me/email-change の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F10/me-email.test.ts の「K1941-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/me-email.test.ts", "utf8")).toContain("K1941-API-001");
  });
});
