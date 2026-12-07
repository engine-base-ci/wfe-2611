// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/bridge/probes/:id/result
// 答えは本物の PC の印と、その PC に渡した今の確かめ（challenge・頼んだ時刻）で変わる。生成の試験の偽のセッションでは PC も確かめも作れない（K-1510）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/bridge/probes/:id/result", () => {
  it("test_post_bridge_probes_id_result_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/bridge/probes/:id/result が「Bridge を入れてつなぐ」として呼ばれたとき THEN Kaname は「Bridge と本人を結ぶ。つながったら自分の AI が話せる」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F3/bridge-probe.test.ts の「K1510-API-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/bridge-probe.test.ts", "utf8")).toContain("K1510-API-002");
  });
  it("test_post_bridge_probes_id_result_rejected_401", () => {
    // UNWANTED: IF PC の印が無いか外した PC の印なら、Kaname は 401 を返し、確かめを変えない
    // 本物の試験：apps/api/test/features/F3/bridge-probe.test.ts の「K1510-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/bridge-probe.test.ts", "utf8")).toContain("K1510-API-012");
  });
  it("test_post_bridge_probes_id_result_rejected_403", () => {
    // UNWANTED: IF PC の印でない人が答えを返そうとしたなら、Kaname は 403 を返し、確かめを変えない
    // 本物の試験：apps/api/test/features/F3/bridge-probe.test.ts の「K1510-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/bridge-probe.test.ts", "utf8")).toContain("K1510-API-012");
  });
  it("test_post_bridge_probes_id_result_not_found", () => {
    // UNWANTED: IF その PC の答えを待っている今の確かめでないなら、Kaname は 404 と E-CONN-020 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F3/bridge-probe.test.ts の「K1510-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/bridge-probe.test.ts", "utf8")).toContain("K1510-API-006");
  });
  it("test_post_bridge_probes_id_result_rejected_422", () => {
    // UNWANTED: IF 同じ冪等キーで二度来たら、Kaname は最初の結果を返し副作用を繰り返さない
    // 本物の試験：apps/api/test/features/F3/bridge-probe.test.ts の「K1510-API-013」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/bridge-probe.test.ts", "utf8")).toContain("K1510-API-013");
  });
  // 本物の試験はまだ無い（apps/api/test/features/F3/bridge-probe.test.ts）：UNWANTED: IF 答えの形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、確かめを変えない
  it.todo("test_post_bridge_probes_id_result_rejected_422_2");
  it("test_post_bridge_probes_id_result_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 本物の試験はまだ無い（apps/api/test/features/F3/bridge-probe.test.ts）：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_bridge_probes_id_result_rate_limited");
  it("test_post_bridge_probes_id_result_upstream_failed", () => {
    // UNWANTED: IF 外部が失敗したか完了信号が無いなら、Kaname は成功扱いにせず 502 と次の一手（人へのハンドオフ）を返す
    // 本物の試験：apps/api/test/features/F3/bridge-probe.test.ts の「K1510-API-016」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/bridge-probe.test.ts", "utf8")).toContain("K1510-API-016");
  });
  it("test_post_bridge_probes_id_result_session_unresolved", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_bridge_probes_id_result_shape", () => {
    // UBIQUITOUS: POST /api/v1/bridge/probes/:id/result の副作用は関門 C1・C2・C4 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F3/bridge-probe.test.ts の「K1510-API-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/bridge-probe.test.ts", "utf8")).toContain("K1510-API-002");
  });
});
