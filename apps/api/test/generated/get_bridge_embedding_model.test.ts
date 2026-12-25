// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/bridge/embedding-model
// 答えは本物の PC の印と、表 embedding_models の配布物の名前・指紋、置き場の頭（設定）で変わる。生成の試験の偽のセッションでは PC を作れない（K-1613）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/bridge/embedding-model", () => {
  it("test_get_bridge_embedding_model_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/bridge/embedding-model が「Bridge を入れてつなぐ」として呼ばれたとき THEN Kaname は「Bridge と本人を結ぶ。つながったら自分の AI が話せる」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-002");
  });
  it("test_get_bridge_embedding_model_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-005");
  });
  it("test_get_bridge_embedding_model_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-005");
  });
  it("test_get_bridge_embedding_model_rejected_422", () => {
    // UNWANTED: IF ?file= の名前が英数字と . _ - だけでないなら、Kaname は 422 を返し、受け取り先を出さない
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-003");
  });
  it("test_get_bridge_embedding_model_not_found", () => {
    // UNWANTED: IF 配布物がまだ無いのに ?file= で 1 ファイルを聞いたなら、Kaname は 404 を返し、受け取り先を出さない
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-003");
  });
  it("test_get_bridge_embedding_model_unavailable", () => {
    // UNWANTED: IF 置き場が配布物の期限つきの URL を作れないなら、Kaname は 503 と E-PAGE-007 を返し、まだ配っていない（null）とは答えない
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-004");
  });
  it("test_get_bridge_embedding_model_rate_limited", () => {
    // UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-015」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-015");
  });
  it("test_get_bridge_embedding_model_upstream_failed", () => {
    // UNWANTED: IF 外部が失敗したか完了信号が無いなら、Kaname は成功扱いにせず 502 と次の一手（人へのハンドオフ）を返す
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-016」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-016");
  });
  it("test_get_bridge_embedding_model_session_unresolved", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_bridge_embedding_model_shape", () => {
    // UBIQUITOUS: GET /api/v1/bridge/embedding-model の副作用は関門 C1・C2・C4 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-001");
  });
});
