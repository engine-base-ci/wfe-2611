// 葉 K-405「詳細で渡しの今と記録を読む口（listTicketHandovers）」の葉のファイル（置き方は README.md・K-378）。
//   入口の uuid の行：道の値 id が uuid でなければ、口の振る舞いに入る前に 422（欄 id・理由 uuid）。口の振る舞い（hooks）は
//   この葉の hooks のファイル apps/api/src/hooks/handovers-read.ts の register で足す（本体の土台に無いので、準備で 1 回だけ読む）。
//   読むのは準備（setup）の中の動的 import（この葉が入った木にだけ在るファイル。範囲の地図は ci_scope.d/K-405.json の reads_ok）。
//   行 ID は段 9 の枠（K144-API-9NN：十の位が葉の番号の下 1 けた。K-405 は 950〜959）。本体と段 4・段 7 の葉の番号とぶつからない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import type { HookDeps, HookModule } from "../../../../src/hooks/registry.js";
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    const mod = (await import("../../../../src/hooks/handovers-read.js")) as { register: HookModule };
    Object.assign(f.hooks, mod.register.make({ appPool: f.pool } as unknown as HookDeps));
  },
  UUID_PARAM_CASES: [["K144-API-950", "listTicketHandovers", "path", "id"]],
};
