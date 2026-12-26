// 葉 K-1934 の運営の口（中を見ている間の見るだけの一覧と 1 件）が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   運営の口（auth: ops）は、本体の叩き手が運営の人（opsPerson）で叩く。どちらも読む口で体は無い。
//   一覧は種類（kind）を省くとチケットなので、:id だけで叩いて正しい uuid は 422 にならない（無い会社は 404）
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["ops-peek-items"]); // K-1934（K144-API-2520・2521）
  },
  UUID_PARAM_CASES: [
    ["K144-API-2520", "listOpsPeekItems", "path", "id"], // K-1934
    ["K144-API-2521", "getOpsPeekItem", "path", "id"], // K-1934
  ],
};
