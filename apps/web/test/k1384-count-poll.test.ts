// K-1384「受け持ちの spec（k841・k842・k843・k844・k931・k953・k956・k960・k962・k1007・k1008）の、poll せずにその場で口を数えて 1 回以上を期待する 100 か所を、着くのを待つ形に直す」の検査（K-1378 の子・字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K13xx-CP-001・親 K-1378 の番号）は 11_tickets/K-1384.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の葉 K-1379 の ./_lib/wait-class.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { groupArrive } from "./_lib/arrive-shape";
import { groupCheck } from "./_lib/wait-class";

/** K-1384 の受け持ち（apps/web/tests からの道）。兄弟の葉どうし同じファイルを持たない */
const MINE = [
  "k/k841-leave-ws.spec.ts",
  "k/k842-sessions.spec.ts",
  "k/k843-notify.spec.ts",
  "k/k844-me-menu.spec.ts",
  "k/k931-guest-suspend-remove.spec.ts",
  "k/k953-inquiry-ask.spec.ts",
  "k/k956-help-home.spec.ts",
  "k/k960-billing.spec.ts",
  "k/k962-plan-change.spec.ts",
  "k/k1007-inquiry-thread.spec.ts",
  "k/k1008-stop-peek.spec.ts",
] as const;

describe("K-1384 受け持ちの数えの待ち", () => {
  it("K1384-CP-001 受け持ちの 11 ファイルが全部在り、poll せずに作り物の口の記録・数を読んで 1 件以上・中身を期待する文（K-1379 の 1 つの決まり・場所を問わない）が 0・poll で待って数える文が 100 以上", () => {
    const r = groupCheck(MINE);
    expect(r.missing, "受け持ちの無いファイル").toEqual([]);
    expect(r.bad, "poll せずに口を数えて 1 回以上を期待する所").toEqual([]);
    expect(r.polls, "poll で待って数える文").toBeGreaterThanOrEqual(100);
  });

  it("K1384-AR-001 受け持ちのうち押した直後の生の toHaveURL を持っていた 8 ファイル（k841 6・k842 1・k843 1・k844 5・k953 3・k956 3・k962 2・k1008 3）：押した直後の生の toHaveURL が 0・expectArrived が 24 以上（受け持ちの全部で見る）", () => {
    const r = groupArrive(MINE);
    expect(r.missing, "受け持ちの無いファイル").toEqual([]);
    expect(r.bad, "押した直後の生の toHaveURL").toEqual([]);
    expect(r.arrived, "expectArrived で確かめる所").toBeGreaterThanOrEqual(24);
  });
});
