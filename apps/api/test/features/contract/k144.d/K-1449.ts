// 葉 K-1449「一覧の口 listTickets に kind_ids・assignee_ids（uuid をコンマで 8 個まで）を足す」（v1.0.4）が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   足す欄は名前が _ids で終わる問い合わせなので、契約は uuid の並び（qtype）・入口はコンマで割って 1 つずつ uuid を確かめる（op.ts の uuidParamIssues）。
//   uuid でない値は 422・欄 <名前>・理由 uuid、正しい uuid・空の値は 422 にしない。口は作り済み（ticketHooks）なので準備（setup）は要らない。
//   行 ID は本体と置き場の空き（2212・2213）を取った。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  UUID_PARAM_CASES: [
    ["K144-API-2212", "listTickets", "query", "kind_ids"], // K-1449
    ["K144-API-2213", "listTickets", "query", "assignee_ids"], // K-1449
  ],
};
