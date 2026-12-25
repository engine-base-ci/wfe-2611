// 葉 K-1613「本人の PC（Bridge）で埋め込みを作る」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   口の振る舞いは新しい hooks のファイル apps/api/src/hooks/embedding.ts（embeddingHooks）。道の値（:id）を持つ口は無いので UUID_PARAM_CASES は空。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  UUID_PARAM_CASES: [],
  BODIES: {
    takeEmbeddingTargets: { model_key: "ruri-v3-310m-int8" }, // K-1613
    putTicketEmbedding: {
      ticket_id: "00000000-0000-4000-8000-000000001613",
      model_key: "ruri-v3-310m-int8",
      content_hash: "0".repeat(64),
      vectors: [[1, 0, 0]],
    }, // K-1613
    takeEmbeddingQueries: { model_key: "ruri-v3-310m-int8", wait_sec: 0 }, // K-1613
  },
};
