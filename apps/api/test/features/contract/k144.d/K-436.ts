// 葉 K-436「テスト仕様の抜けを点検する口（lintTestSpecs）」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道の uuid（チケットの id）が正しい形でなければ 422・欄 id になる行。正しい uuid では 404 の道を回る。行 ID は K-434 の頭の注を見る（524）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["test-specs-lint"]); // K-436（点検：K144-API-524）
  },
  UUID_PARAM_CASES: [
    ["K144-API-524", "lintTestSpecs", "path", "id"], // K-436
  ],
  BODIES: {
    lintTestSpecs: {}, // K-436
  },
};
