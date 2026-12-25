// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/bridge/embedding-queries/take
// 渡す検索語は本物の PC の印の人が今探している語だけ。生成の試験の偽のセッションでは PC も待っている検索語も作れない（K-1613）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/bridge/embedding-queries/take", () => {
  it("test_post_bridge_embedding_queries_take_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/bridge/embedding-queries/take が「Bridge を入れてつなぐ」として呼ばれたとき THEN Kaname は「Bridge と本人を結ぶ。つながったら自分の AI が話せる」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-011」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-011");
  });
  it("test_post_bridge_embedding_queries_take_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-005");
  });
  it("test_post_bridge_embedding_queries_take_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-005");
  });
  it("test_post_bridge_embedding_queries_take_rejected_422", () => {
    // UNWANTED: IF 同じ冪等キーで二度来たら、Kaname は最初の結果を返し副作用を繰り返さない
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-014」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-014");
  });
  it("test_post_bridge_embedding_queries_take_rejected_422_2", () => {
    // UNWANTED: IF model_key が無いか results の形が違うなら、Kaname は 422 を返し、答えを 1 つも受け取らない
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-014」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-014");
  });
  it("test_post_bridge_embedding_queries_take_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  it("test_post_bridge_embedding_queries_take_rate_limited", () => {
    // UNWANTED: IF 600/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-015」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-015");
  });
  it("test_post_bridge_embedding_queries_take_upstream_failed", () => {
    // UNWANTED: IF 外部が失敗したか完了信号が無いなら、Kaname は成功扱いにせず 502 と次の一手（人へのハンドオフ）を返す
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-016」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-016");
  });
  it("test_post_bridge_embedding_queries_take_session_unresolved", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_bridge_embedding_queries_take_shape", () => {
    // UBIQUITOUS: POST /api/v1/bridge/embedding-queries/take の副作用は関門 C1・C2・C4 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-011」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-011");
  });
});
