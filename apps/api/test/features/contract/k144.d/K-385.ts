// 葉 K-385「やり取りに書き込む口（createTicketMessage）」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   口の振る舞いは、葉の hooks のファイル apps/api/src/hooks/ticket-message-post.ts の register を、最初の要求の前に 1 回だけ足す（準備で読まない・answer=8f745003d023）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F6/thread.harness.js")).addThreadHooks(f, ["ticket-message-post"]); // K-385
  },
  UUID_PARAM_CASES: [
    ["K144-API-083", "createTicketMessage", "path", "id"], // K-385
  ],
  BODIES: {
    createTicketMessage: { body: "確認お願いします" }, // K-385（必須の本文を入れて、正しい uuid では 422 にならない体。無いチケットは 404）
  },
};
