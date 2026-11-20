// 葉 K-386「書き込みを直す・消す・☆ の口（updateTicketMessage・deleteTicketMessage・starTicketMessage）」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   口の振る舞いは、葉の hooks のファイル apps/api/src/hooks/ticket-message-edit.ts の register を、最初の要求の前に 1 回だけ足す（準備で読まない・answer=8f745003d023）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F6/thread.harness.js")).addThreadHooks(f, ["ticket-message-edit"]); // K-386
  },
  UUID_PARAM_CASES: [
    ["K144-API-084", "updateTicketMessage", "path", "id"], // K-386
    ["K144-API-085", "deleteTicketMessage", "path", "id"], // K-386
    ["K144-API-086", "starTicketMessage", "path", "id"], // K-386
  ],
  BODIES: {
    updateTicketMessage: { body: "直した" }, // K-386（必須の本文を入れて、正しい uuid では 422 にならない体。無い書き込みは 404）
    starTicketMessage: {}, // K-386（体は空の形）
  },
};
