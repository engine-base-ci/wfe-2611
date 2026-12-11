// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/tickets/:id/claude-run
// Claude の実行の口は、チケットの実施事項・段・走っている実行・頼んだ人かどうか・10 分の時刻で答えが変わる。生成の試験の偽のセッションと種ではその組を作れない（K-1532）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/tickets/:id/claude-run", () => {
  it("test_get_tickets_id_claude_run_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/tickets/:id/claude-run が「「AI に任せる」を押す」として呼ばれたとき THEN Kaname は「チケットのセッションを開く・実行を記録する」を行い 2xx を返す（自動側：責任者の自分の AI が、確認項目を 1 つずつ確かめながら成果物を作り、確かめられた物にだけチェックを付けて終わりを知らせる。守らせ方は 4 つの重ね（別の AI の突き合わせは入れない））
    // 本物の試験：apps/api/test/features/F5/claude-run.test.ts の「K1532-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/claude-run.test.ts", "utf8")).toContain("K1532-API-001");
  });
  it("test_get_tickets_id_claude_run_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F5/claude-run.test.ts の「K1532-API-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/claude-run.test.ts", "utf8")).toContain("K1532-API-003");
  });
  // 本物の試験はまだ無い（apps/api/test/features/F5/claude-run.test.ts）：UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
  it.todo("test_get_tickets_id_claude_run_rejected_403");
  it("test_get_tickets_id_claude_run_not_found", () => {
    // UNWANTED: IF チケットか実行が無いか見えないなら、Kaname は 404 と E-PAGE-001 を返し、在るかを漏らさず何も変えない
    // 本物の試験：apps/api/test/features/F5/claude-run.test.ts の「K1532-API-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/claude-run.test.ts", "utf8")).toContain("K1532-API-003");
  });
  it("test_get_tickets_id_claude_run_rejected_422", () => {
    // UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
    // 本物の試験：apps/api/test/features/contract/k144.d/K-1532.ts の「K144-API-15321」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144.d/K-1532.ts", "utf8")).toContain("K144-API-15321");
  });
  it("test_get_tickets_id_claude_run_session_unresolved", () => {
    // UNWANTED: IF 書けないなら、Kaname は 503 と E-PAGE-003 を返し、実行もチケットも前のまま残す
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_tickets_id_claude_run_rate_limited", () => {
    // UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F5/claude-run-finish.test.ts の「K1532-API-047」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/claude-run-finish.test.ts", "utf8")).toContain("K1532-API-047");
  });
  it("test_get_tickets_id_claude_run_upstream_failed", () => {
    // UNWANTED: IF 外部が失敗したか完了信号が無いなら、Kaname は成功扱いにせず 502 と次の一手（人へのハンドオフ）を返す
    // 本物の試験：apps/api/test/features/F5/claude-run.test.ts の「K1532-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/claude-run.test.ts", "utf8")).toContain("K1532-API-008");
  });
  it("test_get_tickets_id_claude_run_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_tickets_id_claude_run_mfa_pending");
  it("test_get_tickets_id_claude_run_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_tickets_id_claude_run_shape", () => {
    // UBIQUITOUS: GET /api/v1/tickets/:id/claude-run の副作用は関門 C2・C3・C5 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F5/claude-run.test.ts の「K1532-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/claude-run.test.ts", "utf8")).toContain("K1532-API-001");
  });
});
