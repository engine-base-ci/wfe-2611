// 葉 K-1532「Claude 自身がチケットの仕事をする口（getTicketClaudeRun・startTicketClaudeRun・reportClaudeRunProgress・finishClaudeRun）」（v1.0.5）が、
//   共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。道の値 :id が uuid の形でなければ 422 になる行。
//   行 ID は本体と置き場の空き（15321〜15324：葉の番号から取り、ほかの係とぶつからない所）を取った。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    // Claude の実行の口は、葉の hooks のファイルを最初の要求のときに 1 回だけ読む（準備で読まない・まだ無いファイルで準備ごと落とさないため）// K-1532
    const { leafHooks } = await import("../../F3/leaf-hooks.js");
    leafHooks(f, ["claude-run"]); // K-1532
  },
  UUID_PARAM_CASES: [
    ["K144-API-15321", "getTicketClaudeRun", "path", "id"], // K-1532
    ["K144-API-15322", "startTicketClaudeRun", "path", "id"], // K-1532
    ["K144-API-15323", "reportClaudeRunProgress", "path", "id"], // K-1532
    ["K144-API-15324", "finishClaudeRun", "path", "id"], // K-1532
  ],
  BODIES: {
    startTicketClaudeRun: {}, // K-1532
    reportClaudeRunProgress: { kind: "note", text: "進み" }, // K-1532
    finishClaudeRun: { outcome: "failed", reason: "試し" }, // K-1532
  },
};
