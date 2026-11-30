// K-1390「受け持ちの spec 17 本の、goto の直後でない生の toHaveURL（類 ⑥）を expectArrived に、作り物の口の記録を poll せずに読む所（類 ①）を expect.poll に替える」の検査（親 K-1378・字を読むだけ）。
// 行 ID（K1390-WA-001）は 11_tickets/K-1390.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の K-1385 の ./_lib/arrive-shape.ts と K-1379 の ./_lib/wait-class.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { groupArrive } from "./_lib/arrive-shape";
import { TESTS, groupCheck, recordNow, stripComments } from "./_lib/wait-class";

/** 類 ①（K-1375）：見えた（.toBeVisible();）次の行で、poll せずに口の数・記録・長さ（count・calls・length）を読む文。
 *  読む関数で包んだ読み（pathsOf(m)…length）・.length).toBe(<変数>)・空の並びも含む。.ticket-flow/local.yaml の cut.shapes の 1 つ目と同じ字 */
const VISIBLE_THEN_READ = /\.toBeVisible\(\);[ \t]*\n[ \t]*expect\([^\n]*\b(?:count|calls|length)\b/g;
const visibleThenRead = (text: string): number[] => {
  const code = stripComments(text);
  return [...code.matchAll(VISIBLE_THEN_READ)].map((m) => code.slice(0, m.index!).split("\n").length + 1);
};

/** K-1390 の受け持ち（apps/web/tests からの道）。同じ段の K-1338 の carry:（skeleton/k454-compose-edit-versions.spec.ts）と
 *  K-1341 の tests:（k/k1341-shell-host.spec.ts）と重なる 2 本は、depends_on（K-1338・K-1341）で順を持つ */
const MINE = [
  "features/F3/connect-pc.spec.ts",
  "k/k260-create-settle.spec.ts",
  "k/k316-login.spec.ts",
  "k/k335-invite-new.spec.ts",
  "k/k336-invite-signed.spec.ts",
  "k/k363-remove-pc.spec.ts",
  "k/k372-credentials-add.spec.ts",
  "k/k395-progress.spec.ts",
  "k/k420-members-invite.spec.ts",
  "k/k443-parent.spec.ts",
  "k/k453-home-suggest.spec.ts",
  "k/k478-filter.spec.ts",
  "k/k580-create-links.spec.ts",
  "screens/account-gone.spec.ts",
  "skeleton/k342-terms-then-enter.spec.ts",
  "skeleton/k454-compose-edit-versions.spec.ts",
  "k/k1341-shell-host.spec.ts",
] as const;

describe("K-1390 受け持ちの待ち方", () => {
  it("K1390-WA-001 受け持ちの 17 ファイルが全部在り、goto の直後でない生の toHaveURL・poll せずに口を数える文・poll せずに口の記録を読む文・見えた直後に口の数・記録を読む文が 0（expectArrived 36 以上）", () => {
    const a = groupArrive(MINE);
    expect(a.missing, "受け持ちの無いファイル").toEqual([]);
    expect(a.bad, "goto の直後でない生の toHaveURL").toEqual([]);
    expect(a.arrived, "expectArrived で確かめる所").toBeGreaterThanOrEqual(36);
    expect(groupCheck(MINE).bad, "poll せずに口を数える所").toEqual([]);
    const rec = MINE.flatMap((f) => recordNow(readFileSync(join(TESTS, f), "utf8"), f).map((l) => `${f}:${l}`));
    expect(rec, "poll せずに口の記録を読む所").toEqual([]);
    const seen = MINE.flatMap((f) => visibleThenRead(readFileSync(join(TESTS, f), "utf8")).map((l) => `${f}:${l}`));
    expect(seen, "見えた直後に poll せずに口の数・記録を読む所").toEqual([]);
  });
});
