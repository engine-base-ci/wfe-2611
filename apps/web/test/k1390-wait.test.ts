// K-1390「受け持ちの spec 17 本の、goto の直後でない生の toHaveURL（類 ⑥）を expectArrived に、作り物の口の記録を poll せずに読む所（類 ①）を expect.poll に替える」の検査（親 K-1378・字を読むだけ）。
// 類 ① の読みは K-1379 の正本 readNow（場所を問わない 1 つの決まり・切る段の scope_cmd の cut_check.py wait が流すのと同じ正本）を groupCheck で使う。行 ID（K1390-WA-001）は 11_tickets/K-1390.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の K-1385 の ./_lib/arrive-shape.ts と K-1379 の ./_lib/wait-class.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { groupArrive } from "./_lib/arrive-shape";
import { groupCheck } from "./_lib/wait-class";

/** K-1390 の受け持ち（apps/web/tests からの道）。同じ段の K-1338 の carry:（skeleton/k454-compose-edit-versions.spec.ts）と
 *  K-1341 の tests:（k/k1341-shell-host.spec.ts）と重なる 2 本は、depends_on（K-1338・K-1341）で順を持つ。
 *  k395-progress・k478-filter は K-1507（R-161）で 800 行の上限のため、分けた先（-more.spec.ts）と共通の取り出し（-kit.ts）に分けたので 4 本を足す */
const MINE = [
  "features/F3/connect-pc.spec.ts",
  "k/k260-create-settle.spec.ts",
  "k/k316-login.spec.ts",
  "k/k335-invite-new.spec.ts",
  "k/k336-invite-signed.spec.ts",
  "k/k363-remove-pc.spec.ts",
  "k/k372-credentials-add.spec.ts",
  "k/k395-progress.spec.ts",
  "k/k395-progress-more.spec.ts",
  "k/k395-progress-kit.ts",
  "k/k420-members-invite.spec.ts",
  "k/k443-parent.spec.ts",
  "k/k453-home-suggest.spec.ts",
  "k/k478-filter.spec.ts",
  "k/k478-filter-more.spec.ts",
  "k/k478-filter-kit.ts",
  "k/k580-create-links.spec.ts",
  "screens/account-gone.spec.ts",
  "skeleton/k342-terms-then-enter.spec.ts",
  "skeleton/k454-compose-edit-versions.spec.ts",
  "k/k1341-shell-host.spec.ts",
] as const;

describe("K-1390 受け持ちの待ち方", () => {
  it("K1390-WA-001 受け持ちの 21 ファイルが全部在り、goto の直後でない生の toHaveURL・poll せずに作り物の口の記録・数を読んで 1 件以上・中身を期待する文（K-1379 の 1 つの決まり・場所を問わない）が 0（expectArrived 36 以上）", () => {
    const a = groupArrive(MINE);
    expect(a.missing, "受け持ちの無いファイル").toEqual([]);
    expect(a.bad, "goto の直後でない生の toHaveURL").toEqual([]);
    expect(a.arrived, "expectArrived で確かめる所").toBeGreaterThanOrEqual(36);
    expect(
      groupCheck(MINE).bad,
      "poll せずに作り物の口の記録・数を読む所（K-1379 の 1 つの決まり・場所を問わない）",
    ).toEqual([]);
  });
});
