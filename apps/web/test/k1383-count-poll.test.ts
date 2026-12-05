// K-1383「受け持ちの spec（k825・k831・k832・k839・k840）の、poll せずにその場で口を数えて 1 回以上を期待する 70 か所を、着くのを待つ形に直す」の検査（K-1378 の子・字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K13xx-CP-001・親 K-1378 の番号）は 11_tickets/K-1383.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の葉 K-1379 の ./_lib/wait-class.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { groupArrive } from "./_lib/arrive-shape";
import { groupCheck } from "./_lib/wait-class";

/** K-1383 の受け持ち（apps/web/tests からの道）。兄弟の葉どうし同じファイルを持たない */
const MINE = [
  "k/k825-audit.spec.ts",
  "k/k831-settings.spec.ts",
  "k/k832-delete-ws.spec.ts",
  "k/k839-profile.spec.ts",
  "k/k840-email-change.spec.ts",
] as const;

describe("K-1383 受け持ちの数えの待ち", () => {
  it("K1383-CP-001 受け持ちの 5 ファイルが全部在り、poll せずに作り物の口の記録・数を読んで 1 件以上・中身を期待する文（K-1379 の 1 つの決まり・場所を問わない）が 0・poll で待って数える文が 70 以上", () => {
    const r = groupCheck(MINE);
    expect(r.missing, "受け持ちの無いファイル").toEqual([]);
    expect(r.bad, "poll せずに口を数えて 1 回以上を期待する所").toEqual([]);
    expect(r.polls, "poll で待って数える文").toBeGreaterThanOrEqual(70);
  });

  it("K1383-AR-001 受け持ちのうち押した直後の生の toHaveURL を持っていた 3 ファイル（k825 1・k839 1・k840 1）：押した直後の生の toHaveURL が 0・expectArrived が 3 以上（受け持ちの全部で見る）", () => {
    const r = groupArrive(MINE);
    expect(r.missing, "受け持ちの無いファイル").toEqual([]);
    expect(r.bad, "押した直後の生の toHaveURL").toEqual([]);
    expect(r.arrived, "expectArrived で確かめる所").toBeGreaterThanOrEqual(3);
  });
});
