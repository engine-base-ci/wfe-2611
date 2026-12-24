// K-1395「どの葉も持っていなかった spec 21 本（K-1379 の決まり (b) の一覧「持ち主なし」42 本の後半）の、route の手当てで書き込まれる作り物の口の記録を poll せずに読んで 1 件以上・中身を期待する 120 か所を expect.poll に替える」の検査（親 K-1378・字を読むだけ・ブラウザなし）。
// 行 ID（K1395-WA-001）は 11_tickets/K-1395.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の葉 K-1379 の ./_lib/wait-class.ts（readNow を groupCheck が当てる）。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TESTS, groupCheck, stripComments } from "./_lib/wait-class";

/** K-1395 の受け持ち（apps/web/tests からの道・チケットの carry: と同じ 21 本）。兄弟の葉どうし同じファイルを持たない。
 *  v1.0.4 K-1443：作る面の期限の小窓の試験 k/k444-due.spec.ts（expect.poll 8 か所）は作る面から形が無くなって消したので、受け持ちは 20 本・poll の下限は 266 − 8。
 *  K-765：前の会話の画面（/ai/chat）の試験 screens/clone-chat.spec.ts（expect.poll 8 か所）は丸ごと消したので、受け持ちは 19 本・poll の下限は 258 − 8 */
const MINE = [
  "k/k450-test-spec.spec.ts",
  "k/k569-items.spec.ts",
  "k/k573-nospecs.spec.ts",
  "k/k574-change-lines.spec.ts",
  "k/k630-request-ref.spec.ts",
  "k/k703-knowledge-complete-guard.spec.ts",
  "k/k734-stop.spec.ts",
  "k/k735-withdraw.spec.ts",
  "k/k740-checks.spec.ts",
  "k/k743-self-edit.spec.ts",
  "k/k745-return-next.spec.ts",
  "k/k747-dry-run.spec.ts",
  "k/k751-history.spec.ts",
  "k/k769-bulk.spec.ts",
  "k/k855-login-invitation.spec.ts",
  "k/k874-guest-invite.spec.ts",
  "k/k877-guest-join.spec.ts",
  "k/k905-ticket-guest-share.spec.ts",
  "k/k928-guest-group-edit.spec.ts",
] as const;

/** 受け持ちの注釈の外の expect.poll の数（口の数え・口の記録のどれを読むかを問わない） */
const allPolls = (): number =>
  MINE.filter((f) => existsSync(join(TESTS, f))).reduce(
    (n, f) => n + (stripComments(readFileSync(join(TESTS, f), "utf8")).match(/expect\s*\.poll\(/g) ?? []).length,
    0,
  );

describe("K-1395 受け持ちの記録の読みの待ち", () => {
  it("K1395-WA-001 受け持ちの 19 ファイルが全部在り（読んだ本数 19・v1.0.4 K-1443 で k444 を、K-765 で clone-chat を消した）、poll せずに作り物の口の記録・数を読んで 1 件以上・中身を期待する文（K-1379 の決まり (b) の readNow）が 0・poll で待って読む文が 250 以上", () => {
    const c = groupCheck(MINE);
    expect(c.missing, "受け持ちの無いファイル").toEqual([]);
    expect(MINE.length - c.missing.length, "読んだ受け持ちの本数").toBeGreaterThanOrEqual(19);
    expect(c.bad, "poll せずに作り物の口の記録・数を読む所（K-1379 の決まり (b)・場所を問わない）").toEqual([]);
    expect(allPolls(), "poll で待って読む文（数え・記録の読みを問わない）").toBeGreaterThanOrEqual(250);
  });
});
