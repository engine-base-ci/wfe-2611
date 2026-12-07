// 葉 K-1494「一覧の口 listTickets に節目の絞り込み milestone_id を足す」（v1.0.4）が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   足す欄は名前が _id で終わる問い合わせなので、契約は uuid（qtype）・入口が uuid でない値を口の前に 422 にする（op.ts の uuidParamIssues）。
//   uuid でない値は 422・欄 milestone_id・理由 uuid、正しい uuid・空の値は 422 にしない。口は作り済み（ticketHooks）なので準備（setup）は要らない。
//   行 ID は置き場の空き（2250）を取った（2210〜2213 は K-1423・K-1449、2240・2241 は節目のマスタの書く口 K-1491）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  UUID_PARAM_CASES: [
    ["K144-API-2250", "listTickets", "query", "milestone_id"], // K-1494
  ],
};
