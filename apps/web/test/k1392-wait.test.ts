// K-1392「段 v1.0.1 が本線に足した本人確認の取り直しの spec 4 本（k1316・k1317・k1318・k1319）の、poll せずに口の数・記録を読む 12 か所を expect.poll に、goto の直後でない生の toHaveURL 1 か所を expectArrived に替える」の検査（親 K-1378・字を読むだけ・ブラウザなし）。
// 行 ID（K1392-WA-001）は 11_tickets/K-1392.md の表のマスに 1 対 1 で結ぶ。字を読む道具は兄弟の K-1385 の ./_lib/arrive-shape.ts と K-1379 の ./_lib/wait-class.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { groupArrive } from "./_lib/arrive-shape";
import { TESTS, groupCheck, stripComments } from "./_lib/wait-class";

/** K-1392 の受け持ち（apps/web/tests からの道）。兄弟の葉どうし同じファイルを持たない */
const MINE = [
  "k/k1316-known-step-up.spec.ts",
  "k/k1317-ops-step-up.spec.ts",
  "k/k1318-members-step-up.spec.ts",
  "k/k1319-customer-step-up.spec.ts",
] as const;

/** 受け持ちの注釈の外の expect.poll の数（口の数え・口の記録・頼みの並びのどれを読むかを問わない） */
const allPolls = (): number =>
  MINE.reduce(
    (n, f) => n + (stripComments(readFileSync(join(TESTS, f), "utf8")).match(/expect\s*\.poll\(/g) ?? []).length,
    0,
  );

describe("K-1392 受け持ちの待ち方", () => {
  it("K1392-WA-001 受け持ちの 4 ファイルが全部在り、goto の直後でない生の toHaveURL・poll せずに作り物の口の記録・数を読んで 1 件以上・中身を期待する文（K-1379 の 1 つの決まり・場所を問わない）が 0（poll で待って数える文 12 以上・数え以外の poll がちょうど 6・expectArrived 1 以上）", () => {
    const a = groupArrive(MINE);
    expect(a.missing, "受け持ちの無いファイル").toEqual([]);
    expect(a.bad, "goto の直後でない生の toHaveURL").toEqual([]);
    expect(a.arrived, "expectArrived で確かめる所").toBeGreaterThanOrEqual(1);
    const c = groupCheck(MINE);
    expect(c.bad, "poll せずに作り物の口の記録・数を読む所（K-1379 の 1 つの決まり・場所を問わない）").toEqual([]);
    expect(c.polls, "poll で待って数える文").toBeGreaterThanOrEqual(12);
    // 数え以外の poll は今の数ちょうど（6）：k1316 の deletes・k1317 の m.bodies.add 2・count(m, …)・ups・k1319 の planBodies(mk)。
    // readNow が拾えない書き戻し（v1.0.3 で直す穴）でも、替えた所を 1 つ戻せば数が割れて赤になる
    expect(allPolls() - c.polls, "poll で待って記録・頼みの並びを読む文（数え以外の poll）").toBe(6);
  });
});
