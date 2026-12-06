// 葉 K-1510「Bridge の 1 往復の確かめ」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   口の振る舞いは前からの hooks のファイル apps/api/src/hooks/bridge.ts（bridgeHooks）に足すので、setup は要らない。
//   行 ID は K-1510 の枠 K144-API-2510〜2519。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  UUID_PARAM_CASES: [
    ["K144-API-2510", "askDeviceProbe", "path", "id"], // K-1510
    ["K144-API-2511", "reportProbeResult", "path", "id"], // K-1510
  ],
  BODIES: {
    askDeviceProbe: {}, // K-1510
    reportProbeResult: { ok: true, answer: "AAAAAAAA" }, // K-1510
  },
};
