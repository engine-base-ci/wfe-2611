// 葉 K-1423「優先度の段を足す・直す・並べる・消す」（v1.0.4）が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道の値 :id が uuid の形でなければ 422 になる行（直す口・消す口）。行 ID は本体と置き場の空き（2210・2211）を取った。
//   テストはチケットを作る人が書き、実装する人は変えない。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    // 優先度の口の振る舞い（葉の hooks のファイルの register・K-326）を、最初の要求の前に 1 回だけ読む // K-1423
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["ticket-priorities"]); // K-1423
  },
  UUID_PARAM_CASES: [
    ["K144-API-2210", "updateTicketPriority", "path", "id"], // K-1423
    ["K144-API-2211", "deleteTicketPriority", "path", "id"], // K-1423
  ],
};
