// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。PUT /api/v1/ops/mcp_plan_caps
// 版・今の可否・使った回数で答えが変わり、可否と記録と鈴を書く。種では作れない（K-1517）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("PUT /api/v1/ops/mcp_plan_caps", () => {
  it("test_put_ops_mcp_plan_caps_ok", () => {
    // EVENT-DRIVEN: WHEN PUT /api/v1/ops/mcp_plan_caps が「新しい版の案（前後の差・いまの顧客の扱い・理由）を作り、値段を決められる別の人が影響を見て決めるか差し戻す」として呼ばれたとき THEN Kaname は「決めるといまの顧客にお知らせを出し、記録に残す（消せない）」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F12/ops-mcp-plan-caps.test.ts の「K1517-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-mcp-plan-caps.test.ts", "utf8")).toContain("K1517-API-007");
  });
  it("test_put_ops_mcp_plan_caps_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F12/ops-mcp-plan-caps.test.ts の「K1517-API-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-mcp-plan-caps.test.ts", "utf8")).toContain("K1517-API-004");
  });
  it("test_put_ops_mcp_plan_caps_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F12/ops-mcp-plan-caps.test.ts の「K1517-API-014」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-mcp-plan-caps.test.ts", "utf8")).toContain("K1517-API-014");
  });
  it("test_put_ops_mcp_plan_caps_rejected_422", () => {
    // UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
    // 本物の試験：apps/api/test/features/F12/ops-mcp-plan-caps.test.ts の「K1517-API-015」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-mcp-plan-caps.test.ts", "utf8")).toContain("K1517-API-015");
  });
  it("test_put_ops_mcp_plan_caps_conflict", () => {
    // UNWANTED: IF 送られた版が今の版と違い中身も違うなら、Kaname は 409 と E-OPS-027 と先に変えた人の名前と時刻を返し、可否も記録も鈴も書かない
    // 本物の試験：apps/api/test/features/F12/ops-mcp-plan-caps.test.ts の「K1517-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-mcp-plan-caps.test.ts", "utf8")).toContain("K1517-API-012");
  });
  // 本物の試験はまだ無い（apps/api/test/features/F12/ops-mcp-plan-caps.test.ts）：UNWANTED: IF 運営の DB の関数が行が無いと知らせたなら、Kaname は 404 を返し、何も変えない
  it.todo("test_put_ops_mcp_plan_caps_not_found");
  it("test_put_ops_mcp_plan_caps_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（PUT の既定の上限（入口の共通・K-144）。この口だけの上限は持たない）：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_put_ops_mcp_plan_caps_rate_limited");
  // 当てはまらない（運営の人は顧客の規約の同意を持たない（K-944））：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_put_ops_mcp_plan_caps_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_put_ops_mcp_plan_caps_mfa_pending");
  it("test_put_ops_mcp_plan_caps_session_unresolved", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_put_ops_mcp_plan_caps_shape", () => {
    // UBIQUITOUS: PUT /api/v1/ops/mcp_plan_caps の副作用は関門 C2・C4・C6 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F12/ops-mcp-plan-caps.test.ts の「K1517-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-mcp-plan-caps.test.ts", "utf8")).toContain("K1517-API-007");
  });
});
