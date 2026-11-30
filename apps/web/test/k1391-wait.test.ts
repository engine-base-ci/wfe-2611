// K-1391「受け持ちの spec 46 本（2026-11-30 に K-1379 の 1 つの決まりで 25 本を足した）の、goto の直後でない生の toHaveURL（類 ⑥）を expectArrived に、作り物の口の記録を poll せずに読む所（類 ①）を expect.poll に替える」の検査（親 K-1378・字を読むだけ）。
// 行 ID（K1391-WA-001）は 11_tickets/K-1391.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の K-1385 の ./_lib/arrive-shape.ts と K-1379 の ./_lib/wait-class.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { groupArrive } from "./_lib/arrive-shape";
import { groupCheck } from "./_lib/wait-class";

/** K-1391 の受け持ち（apps/web/tests からの道）。兄弟の葉どうし同じファイルを持たない。k1342 は同じ段の K-1342 の tests: と重なり、depends_on（K-1342）で順を持つ */
const MINE = [
  "k/k1003-ops-setup.spec.ts",
  "k/k1015-notice-write.spec.ts",
  "k/k1016-template-update.spec.ts",
  "k/k1108-invoice-template.spec.ts",
  "k/k1111-template-edit.spec.ts",
  "k/k423-invite-link-join.spec.ts",
  "k/k756-done.spec.ts",
  "k/k899-guest-avatar-draft.spec.ts",
  "k/k946-ops-shell.spec.ts",
  "k/k965-ws-list.spec.ts",
  "k/k971-ws-tenant.spec.ts",
  "k/k972-ws-dialogs.spec.ts",
  "k/k976-inbox.spec.ts",
  "k/k980-notices.spec.ts",
  "k/k986-team.spec.ts",
  "k/k994-templates.spec.ts",
  "k/k1342-shell-host-rest.spec.ts",
  "k/k413-sender-actions.spec.ts",
  "k/k452-links.spec.ts",
  "k/k481-calendar.spec.ts",
  "k/k484-due-change.spec.ts",
  // K-1379 の 1 つの決まり（場所を問わない・2026-11-30）で新しく当たった、どの葉も持っていなかったファイル（25 本）
  "bridge/k379-bridge-chrome.spec.ts",
  "k/k1114-signup-ip.spec.ts",
  "k/k1340-shell-links.spec.ts",
  "k/k1356-hydration-gate.spec.ts",
  "k/k211-auth-loading-center.spec.ts",
  "k/k219-canvas-boards.spec.ts",
  "k/k230-bridge-content.spec.ts",
  "k/k237-screen-budget.spec.ts",
  "k/k317-login-passkey.spec.ts",
  "k/k349-connect-pc-split.spec.ts",
  "k/k411-pass-detail.spec.ts",
  "k/k412-answer-handover.spec.ts",
  "k/k446-duplicate.spec.ts",
  "k/k466-shell-badges.spec.ts",
  "k/k482-gantt.spec.ts",
  "k/k571-detail-body.spec.ts",
  "k/k577-doc-view.spec.ts",
  "k/k600-f7-list-slots.spec.ts",
  "k/k642-choice.spec.ts",
  "k/k777-proposal.spec.ts",
  "screens/onboard-tools.spec.ts",
  "skeleton/k591-approval-bell-detail-read.spec.ts",
  "skeleton/k597-delete-cascades-to-f8-f5.spec.ts",
  "skeleton/k598-revoke-hides-bell-search-saved.spec.ts",
  "skeleton/k920-guest-sharing.spec.ts",
] as const;

describe("K-1391 受け持ちの待ち方", () => {
  it("K1391-WA-001 受け持ちの 46 ファイルが全部在り、goto の直後でない生の toHaveURL・poll せずに作り物の口の記録・数を読んで 1 件以上・中身を期待する文（K-1379 の 1 つの決まり・場所を問わない）が 0（expectArrived 5 以上）", () => {
    const a = groupArrive(MINE);
    expect(a.missing, "受け持ちの無いファイル").toEqual([]);
    expect(a.bad, "goto の直後でない生の toHaveURL").toEqual([]);
    expect(a.arrived, "expectArrived で確かめる所").toBeGreaterThanOrEqual(5);
    expect(
      groupCheck(MINE).bad,
      "poll せずに作り物の口の記録・数を読む所（K-1379 の 1 つの決まり・場所を問わない）",
    ).toEqual([]);
  });
});
