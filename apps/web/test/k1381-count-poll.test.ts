// K-1381「受け持ちの spec（k693・k694・k696・k707・k708・k709）の、poll せずにその場で口を数えて 1 回以上を期待する 94 か所を、着くのを待つ形に直す」の検査（K-1378 の子・字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K1378-CP-…・親 K-1378 の番号）は 11_tickets/K-1381.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の葉 K-1379 の ./_lib/wait-class.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { groupCheck } from "./_lib/wait-class";

/** K-1381 の受け持ち（apps/web/tests からの道）。兄弟の葉どうし同じファイルを持たない */
const MINE = [
  "k/k693-knowledge-share-copy.spec.ts",
  "k/k694-knowledge-approvals.spec.ts",
  "k/k696-knowledge-review.spec.ts",
  "k/k707-settings-kinds.spec.ts",
  "k/k708-settings-stages.spec.ts",
  "k/k709-settings-fields.spec.ts",
] as const;

describe("K-1381 受け持ちの数えの待ち", () => {
  it("K1378-CP-002 受け持ちの 6 ファイルが全部在り、poll せずに口を数えて 1 回以上を期待する文が 0・poll で待って数える文が 94 以上", () => {
    const r = groupCheck(MINE);
    expect(r.missing, "受け持ちの無いファイル").toEqual([]);
    expect(r.bad, "poll せずに口を数えて 1 回以上を期待する所").toEqual([]);
    expect(r.polls, "poll で待って数える文").toBeGreaterThanOrEqual(94);
  });
});
