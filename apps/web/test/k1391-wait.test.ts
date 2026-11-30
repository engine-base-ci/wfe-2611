// K-1391「受け持ちの spec 21 本の、goto の直後でない生の toHaveURL（類 ⑥）を expectArrived に、作り物の口の記録を poll せずに読む所（類 ①）を expect.poll に替える」の検査（親 K-1378・字を読むだけ）。
// 行 ID（K1391-WA-001）は 11_tickets/K-1391.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の K-1385 の ./_lib/arrive-shape.ts と K-1379 の ./_lib/wait-class.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { groupArrive } from "./_lib/arrive-shape";
import { TESTS, groupCheck, recordNow, visibleThenRead } from "./_lib/wait-class";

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
] as const;

describe("K-1391 受け持ちの待ち方", () => {
  it("K1391-WA-001 受け持ちの 21 ファイルが全部在り、goto の直後でない生の toHaveURL・poll せずに口を数える文・poll せずに口の記録を読む文・見えた直後に poll せずに口の数・記録を読む文が 0（expectArrived 5 以上）", () => {
    const a = groupArrive(MINE);
    expect(a.missing, "受け持ちの無いファイル").toEqual([]);
    expect(a.bad, "goto の直後でない生の toHaveURL").toEqual([]);
    expect(a.arrived, "expectArrived で確かめる所").toBeGreaterThanOrEqual(5);
    expect(groupCheck(MINE).bad, "poll せずに口を数える所").toEqual([]);
    const rec = MINE.flatMap((f) => recordNow(readFileSync(join(TESTS, f), "utf8"), f).map((l) => `${f}:${l}`));
    expect(rec, "poll せずに口の記録を読む所").toEqual([]);
    const seen = MINE.flatMap((f) => visibleThenRead(readFileSync(join(TESTS, f), "utf8")).map((l) => `${f}:${l}`));
    expect(seen, "見えた直後に poll せずに口の数・記録を読む所").toEqual([]);
  });
});
