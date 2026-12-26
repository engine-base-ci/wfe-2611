// 葉 K-1945「確認項目を並べ替える」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道の値 :id が uuid の形でなければ 422 になる行と、口を叩くときの体の見本。行 ID は本体と置き場の空き（1945）を取った。
import { randomUUID } from "node:crypto";
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    // 並べ替えの口の振る舞い（葉の hooks のファイルの register・K-326）を、最初の要求の前に 1 回だけ読む // K-1945
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["test-specs-order"]); // K-1945
  },
  UUID_PARAM_CASES: [
    ["K144-API-1945", "reorderTestSpecs", "path", "id"], // K-1945
  ],
  BODIES: {
    reorderTestSpecs: { spec_ids: [randomUUID()] }, // K-1945
  },
};
