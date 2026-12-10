// 葉 K-1524「つないだ AI を見る・取り消す（revokeAiConnection・revokeMyAiConnection）」（v1.0.5）が、
//   共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。道の値 :id が uuid の形でなければ 422 になる行。
//   行 ID は本体と置き場の空き（15241〜15242：葉の番号から取り、ほかの係とぶつからない所）を取った。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["ai-connections"]); // K-1524（K144-API-15241〜15242・本人の口 revokeMyAiConnection が 501 にならない）
  },
  UUID_PARAM_CASES: [
    ["K144-API-15241", "revokeAiConnection", "path", "id"], // K-1524
    ["K144-API-15242", "revokeMyAiConnection", "path", "id"], // K-1524
  ],
};
