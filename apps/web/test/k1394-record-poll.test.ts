// K-1394「どの葉も持っていなかった spec 21 本（K-1379 の決まり (b) の一覧「持ち主なし」42 本の前半）の、route の手当てで書き込まれる作り物の口の記録を poll せずに読んで 1 件以上・中身を期待する 127 か所を expect.poll に替える」の検査（親 K-1378・字を読むだけ・ブラウザなし）。
// 行 ID（K1394-WA-001）は 11_tickets/K-1394.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の葉 K-1379 の ./_lib/wait-class.ts（readNow を groupCheck が当てる）。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TESTS, groupCheck, stripComments } from "./_lib/wait-class";

/** K-1394 の受け持ち（apps/web/tests からの道・チケットの carry: の 16 本と、当たり違いだけを持つ替えの無い 5 本（approve-complete-live・fidelity・k1301・k1338・k265））。兄弟の葉どうし同じファイルを持たない */
const MINE = [
  "features/F5/approve-complete-complete.spec.ts",
  "features/F5/approve-complete-live.spec.ts",
  "features/F5/approve-complete-sweep.spec.ts",
  "fidelity/fidelity.spec.ts",
  "k/k1019-pwned.spec.ts",
  "k/k1153-item-edit.spec.ts",
  "k/k1301-mobile-list-wrap.spec.ts",
  "k/k1338-welcome.spec.ts",
  "k/k229-modals.spec.ts",
  "k/k264-stopped-complete.spec.ts",
  "k/k265-approve-settle.spec.ts",
  "k/k339-reply-gate.spec.ts",
  "k/k356-credentials-list-add.spec.ts",
  "k/k357-credentials-edit-check.spec.ts",
  "k/k361-claude-code.spec.ts",
  "k/k374-os-warning.spec.ts",
  "k/k392-thread-read.spec.ts",
  "k/k394-thread-edit.spec.ts",
  "k/k396-thread-post-stage.spec.ts",
  "k/k414-offer.spec.ts",
  "k/k415-distribute.spec.ts",
] as const;

/** 受け持ちの注釈の外の expect.poll の数（口の数え・口の記録のどれを読むかを問わない） */
const allPolls = (): number =>
  MINE.filter((f) => existsSync(join(TESTS, f))).reduce(
    (n, f) => n + (stripComments(readFileSync(join(TESTS, f), "utf8")).match(/expect\s*\.poll\(/g) ?? []).length,
    0,
  );

describe("K-1394 受け持ちの記録の読みの待ち", () => {
  it("K1394-WA-001 受け持ちの 21 ファイルが全部在り（読んだ本数 21）、poll せずに作り物の口の記録・数を読んで 1 件以上・中身を期待する文（K-1379 の決まり (b) の readNow）が 0・poll で待って読む文が 217 以上", () => {
    const c = groupCheck(MINE);
    expect(c.missing, "受け持ちの無いファイル").toEqual([]);
    expect(MINE.length - c.missing.length, "読んだ受け持ちの本数").toBeGreaterThanOrEqual(21);
    expect(c.bad, "poll せずに作り物の口の記録・数を読む所（K-1379 の決まり (b)・場所を問わない）").toEqual([]);
    expect(allPolls(), "poll で待って読む文（数え・記録の読みを問わない）").toBeGreaterThanOrEqual(217);
  });
});
