// K-1387「受け持ちの spec 23 本の、押した直後の生の toHaveURL 43 か所を expectArrived（着いて落ち着くのを待つ）に替える」の検査（親 K-1378・字を読むだけ・ブラウザなし）。AR-002 は K-1379 の ./_lib/wait-class.ts の 1 つの決まり（類 ①）を受け持ちのファイルに当てる。
// テストの名前の頭の行 ID（K1387-AR-001）は 11_tickets/K-1387.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の葉 K-1385 の ./_lib/arrive-shape.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { groupArrive } from "./_lib/arrive-shape";
import { groupCheck } from "./_lib/wait-class";

/** K-1387 の受け持ち（apps/web/tests からの道）。兄弟の葉どうし同じファイルを持たない */
const MINE = [
  "k/k315-help.spec.ts",
  "k/k318-security.spec.ts",
  "k/k319-security-setup.spec.ts",
  "k/k320-password-reset.spec.ts",
  "k/k338-seed-once.spec.ts",
  "k/k368-pc-browser.spec.ts",
  "k/k375-bridge-reinstall.spec.ts",
  "k/k393-thread-post.spec.ts",
  "k/k397-decisions.spec.ts",
  "k/k398-decision-revise.spec.ts",
  "k/k431-stage5-mock.spec.ts",
  "k/k442-create-body.spec.ts",
  "k/k447-body-edit.spec.ts",
  "k/k449-versions.spec.ts",
  "k/k458-more-menu.spec.ts",
  "k/k467-bell-notices.spec.ts",
  "k/k471-search-panel.spec.ts",
  "k/k479-save-view.spec.ts",
  "k/k480-overview.spec.ts",
  "k/k486-stopped-band.spec.ts",
  "k/k572-complete-notice.spec.ts",
  "k/k579-item-restore.spec.ts",
  "k/k590-delete-restore.spec.ts",
] as const;

describe("K-1387 受け持ちの押した後の URL の確かめ", () => {
  it("K1387-AR-001 受け持ちの 23 ファイルが全部在り、押した直後の生の toHaveURL が 0・expectArrived が 43 以上", () => {
    const r = groupArrive(MINE);
    expect(r.missing, "受け持ちの無いファイル").toEqual([]);
    expect(r.bad, "押した直後の生の toHaveURL").toEqual([]);
    expect(r.arrived, "expectArrived で確かめる所").toBeGreaterThanOrEqual(43);
  });

  it("K1387-AR-002 受け持ちのファイルに、poll せずに作り物の口の記録・数を読んで 1 件以上・中身を期待する文・記録を別の名前に入れる文・読みの名前で終わらない読む関数が 0（K-1379 の 1 つの決まり・場所を問わない・2026-11-30）", () => {
    const c = groupCheck(MINE);
    expect(c.missing, "受け持ちの無いファイル").toEqual([]);
    expect(c.bad, "poll せずに作り物の口の記録・数を読む所").toEqual([]);
  });
});
