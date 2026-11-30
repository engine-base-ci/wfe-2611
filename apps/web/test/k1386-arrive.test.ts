// K-1386「受け持ちの spec 19 本の、押した直後の生の toHaveURL 58 か所を expectArrived（着いて落ち着くのを待つ）に替える」の検査（親 K-1378・字を読むだけ・ブラウザなし）。AR-002 は K-1379 の ./_lib/wait-class.ts の 1 つの決まり（類 ①）を受け持ちのファイルに当てる。
// テストの名前の頭の行 ID（K1386-AR-001）は 11_tickets/K-1386.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の葉 K-1385 の ./_lib/arrive-shape.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { groupArrive } from "./_lib/arrive-shape";
import { groupCheck } from "./_lib/wait-class";

/** K-1386 の受け持ち（apps/web/tests からの道）。兄弟の葉どうし同じファイルを持たない */
const MINE = [
  "features/F1/sign-up.spec.ts",
  "features/F1/terms.spec.ts",
  "features/F1/verify-email.spec.ts",
  "features/F4/create-ticket.spec.ts",
  "features/F5/approve-complete-return.spec.ts",
  "features/F5/delegate.spec.ts",
  "k/k138-shell.spec.ts",
  "k/k220-bridge-shell.spec.ts",
  "k/k221-login-frame.spec.ts",
  "k/k224-create-frame.spec.ts",
  "k/k226-ticket-detail.spec.ts",
  "k/k228-bands.spec.ts",
  "k/k231-approvals.spec.ts",
  "k/k232-legal-page.spec.ts",
  "k/k235-first-load.spec.ts",
  "k/k251-ticket-list-mine.spec.ts",
  "k/k252-ticket-list-all.spec.ts",
  "k/k255-signup-waiting.spec.ts",
  "k/k256-verify-consent.spec.ts",
] as const;

describe("K-1386 受け持ちの押した後の URL の確かめ", () => {
  it("K1386-AR-001 受け持ちの 19 ファイルが全部在り、押した直後の生の toHaveURL が 0・expectArrived が 58 以上", () => {
    const r = groupArrive(MINE);
    expect(r.missing, "受け持ちの無いファイル").toEqual([]);
    expect(r.bad, "押した直後の生の toHaveURL").toEqual([]);
    expect(r.arrived, "expectArrived で確かめる所").toBeGreaterThanOrEqual(58);
  });

  it("K1386-AR-002 受け持ちのファイルに、poll せずに作り物の口の記録・数を読んで 1 件以上・中身を期待する文・記録を別の名前に入れる文・読みの名前で終わらない読む関数が 0（K-1379 の 1 つの決まり・場所を問わない・2026-11-30）", () => {
    const c = groupCheck(MINE);
    expect(c.missing, "受け持ちの無いファイル").toEqual([]);
    expect(c.bad, "poll せずに作り物の口の記録・数を読む所").toEqual([]);
  });
});
