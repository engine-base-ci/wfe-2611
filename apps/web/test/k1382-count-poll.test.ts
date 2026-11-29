// K-1382「受け持ちの spec（k720・k805・k806・k809・k818・k819・k820・k821・k822）の、poll せずにその場で口を数えて 1 回以上を期待する 80 か所を、着くのを待つ形に直す」の検査（K-1378 の子・字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K1378-CP-…・親 K-1378 の番号）は 11_tickets/K-1382.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の葉 K-1379 の ./_lib/wait-class.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { groupCheck } from "./_lib/wait-class";

/** K-1382 の受け持ち（apps/web/tests からの道）。兄弟の葉どうし同じファイルを持たない */
const MINE = [
  "k/k720-settings-fields-add.spec.ts",
  "k/k805-group-add.spec.ts",
  "k/k806-group-edit.spec.ts",
  "k/k809-invite-rows.spec.ts",
  "k/k818-members-list.spec.ts",
  "k/k819-member-detail.spec.ts",
  "k/k820-member-groups.spec.ts",
  "k/k821-member-suspend.spec.ts",
  "k/k822-member-remove.spec.ts",
] as const;

describe("K-1382 受け持ちの数えの待ち", () => {
  it("K1378-CP-003 受け持ちの 9 ファイルが全部在り、poll せずに口を数えて 1 回以上を期待する文が 0・poll で待って数える文が 80 以上", () => {
    const r = groupCheck(MINE);
    expect(r.missing, "受け持ちの無いファイル").toEqual([]);
    expect(r.bad, "poll せずに口を数えて 1 回以上を期待する所").toEqual([]);
    expect(r.polls, "poll で待って数える文").toBeGreaterThanOrEqual(80);
  });
});
