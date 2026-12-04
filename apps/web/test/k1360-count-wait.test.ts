// K-1360「操作の直後に、作り物の口の記録の数を poll せずに 1 回だけ読む」を字で止める試験の、K-1357 の受け持ちの外（揺れの類 ① の残り）。
// テストの名前の頭の行 ID（K1360-CNT-…）は 11_tickets/K-1360.md の表のマスに 1 対 1 で結ぶ。字を読む道具は K-1357 の ./_lib/count-wait.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { inK1357, scanTree } from "./_lib/count-wait";

const TESTS = join(dirname(fileURLToPath(import.meta.url)), "..", "tests");

describe("K-1360 記録の数を待って読む（K-1357 の外）", () => {
  it("K1360-CNT-001 受け持ち（tests/k の k6〜k9 で始まる番号のファイル・道具・screens・skeleton ほか全部）：読んだファイル 200 本以上で、赤 0（直す前の木では 26 ファイル・42 か所、同じ字の await expect を待ちに数えない形に広げた後はさらに 13 ファイル・24 か所）", () => {
    const { files, hits } = scanTree(TESTS, (r) => !inK1357(r));
    expect(files, "読んだファイル（何も読まない回を止める）").toBeGreaterThanOrEqual(200);
    expect(hits.map((h) => `${h.file}:${h.line} ${h.text}`)).toEqual([]);
  });

  it("K1360-CNT-002 全部の木：apps/web/tests の .ts 全部（K-1357 の受け持ちも合わせて 300 本以上）で赤 0。新しく書かれた同じ形も段の全部の CI のこの行が返す", () => {
    const { files, hits } = scanTree(TESTS, () => true);
    expect(files).toBeGreaterThanOrEqual(300);
    expect(hits).toEqual([]);
  });

  it("K1360-CNT-003 直した形：揺れた K708-UI-017（並べ替えの口の数）と k912 の頼みの数は poll で読む（期待の数は前のまま）", () => {
    const k708 = readFileSync(join(TESTS, "k/k708-settings-stages.spec.ts"), "utf8");
    expect(k708).toMatch(/await expect\.poll\(\(\) => mk\.count\("reorderStages"\)\)\.toBe\(1\)/);
    const k912 = readFileSync(join(TESTS, "k/k912-portal-request.spec.ts"), "utf8");
    expect(k912).not.toMatch(/^\s*expect\(calls\(w, "POST", [^\n]*\)\)\.toHaveLength\([1-9]\)/m);
    expect(k912).toContain('await expect.poll(() => calls(w, "POST", /portal\\/requests$/).length).toBe(1);');
  });
});
