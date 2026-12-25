// 葉 K-1676「決めた履歴をチケットで絞る（listApprovalHistory の ticket_id）」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   listApprovalHistory に uuid の問い合わせができたので、入口の uuid の行を 1 つ足す（K144-SHAPE-017）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["approval-history"]); // K-1676（K144-API-15325）
  },
  UUID_PARAM_CASES: [
    ["K144-API-15325", "listApprovalHistory", "query", "ticket_id"], // K-1676
  ],
};
