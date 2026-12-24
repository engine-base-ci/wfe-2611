// K-1389「受け持ちの spec 21 本の、押した直後の生の toHaveURL 52 か所を expectArrived（着いて落ち着くのを待つ）に替える」の検査（親 K-1378・字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K1389-AR-001）は 11_tickets/K-1389.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の葉 K-1385 の ./_lib/arrive-shape.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { groupArrive } from "./_lib/arrive-shape";

/** K-1389 の受け持ち（apps/web/tests からの道）。兄弟の葉どうし同じファイルを持たない。
 *  K-765：前の会話の画面（/ai/chat）の試験 screens/bridge-loop.spec.ts（expectArrived 1 か所）・screens/qa-a2-chat-errors.spec.ts（2 か所）は丸ごと消したので、受け持ちは 19 本・expectArrived の下限は 52 − 3 */
const MINE = [
  "reachability.spec.ts",
  "screens/invite-accept.spec.ts",
  "screens/login.spec.ts",
  "screens/onboard-draft.spec.ts",
  "screens/onboard-golive.spec.ts",
  "screens/onboard-interview.spec.ts",
  "screens/onboard-testrun.spec.ts",
  "screens/qa-b-bridge-setup.spec.ts",
  "screens/qa-c-onboard.spec.ts",
  "screens/setup-gate.spec.ts",
  "screens/wizard-next.spec.ts",
  "shared.spec.ts",
  "shell-ops.spec.ts",
  "skeleton/k770-talk-create-check-approve.spec.ts",
  "skeleton/k772-room-queue-bulk.spec.ts",
  "skeleton/m1-signup-verify-terms.spec.ts",
  "skeleton/m2-bridge-ticket.spec.ts",
  "skeleton/m3-delegate-approve-complete.spec.ts",
  "screens/setup-steps-links.spec.ts",
] as const;

describe("K-1389 受け持ちの押した後の URL の確かめ", () => {
  it("K1389-AR-001 受け持ちの 19 ファイルが全部在り（K-765 で bridge-loop・qa-a2-chat-errors を消した）、押した直後の生の toHaveURL が 0・expectArrived が 49 以上", () => {
    const r = groupArrive(MINE);
    expect(r.missing, "受け持ちの無いファイル").toEqual([]);
    expect(r.bad, "押した直後の生の toHaveURL").toEqual([]);
    expect(r.arrived, "expectArrived で確かめる所").toBeGreaterThanOrEqual(49);
  });
});
