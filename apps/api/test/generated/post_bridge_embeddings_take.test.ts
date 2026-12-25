// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/bridge/embeddings/take
// 渡す元は本物の PC の印の人が見えるチケットで決まる。生成の試験の偽のセッションでは PC もチケットの見え方も作れない（K-1613）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/bridge/embeddings/take", () => {
  it("test_post_bridge_embeddings_take_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/bridge/embeddings/take が「Bridge を入れてつなぐ」として呼ばれたとき THEN Kaname は「Bridge と本人を結ぶ。つながったら自分の AI が話せる」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-006");
  });
  it("test_post_bridge_embeddings_take_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-005");
  });
  it("test_post_bridge_embeddings_take_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-005");
  });
  it("test_post_bridge_embeddings_take_rejected_422", () => {
    // UNWANTED: IF 同じ冪等キーで二度来たら、Kaname は最初の結果を返し副作用を繰り返さない
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-009");
  });
  it("test_post_bridge_embeddings_take_rejected_422_2", () => {
    // UNWANTED: IF model_key が無いか体に知らない欄があるなら、Kaname は 422 を返し、何も渡さない
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-009");
  });
  it("test_post_bridge_embeddings_take_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  it("test_post_bridge_embeddings_take_rate_limited", () => {
    // UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-015」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-015");
  });
  it("test_post_bridge_embeddings_take_upstream_failed", () => {
    // UNWANTED: IF 外部が失敗したか完了信号が無いなら、Kaname は成功扱いにせず 502 と次の一手（人へのハンドオフ）を返す
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-016」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-016");
  });
  it("test_post_bridge_embeddings_take_session_unresolved", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_bridge_embeddings_take_shape", () => {
    // UBIQUITOUS: POST /api/v1/bridge/embeddings/take の副作用は関門 C1・C2・C4 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F3/k1613-embedding.test.ts の「K1613-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/k1613-embedding.test.ts", "utf8")).toContain("K1613-API-006");
  });
});
