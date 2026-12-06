// K-1385「押した直後の生の toHaveURL を、着いて落ち着くのを待つ道具 expectArrived に替え、書き戻しを字で止める」の字の検査（親 K-1378・ブラウザなし）。
//   行 ID（K1385-SH-…）は 11_tickets/K-1385.md の表のマスに 1 対 1 で結ぶ。字を読む道具は ./_lib/arrive-shape.ts。
//   SH-001 は木の全部を見るので、書き替えの葉（K-1380〜K-1384・K-1386〜K-1389）が段の枝にそろって緑になる。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RAW_AFTER_NON_GOTO, arrivedCount, rawUrl } from "./_lib/arrive-shape";
import { allSpecs, rel } from "./_lib/wait-class";

describe("K-1385 押した後・移った後の URL の確かめ（1 つの決まり）", () => {
  it("K1385-SH-001 本物の木：apps/web/tests の spec に、goto の直後でない生の toHaveURL が 0（expectArrived が 400 以上・読んだ spec 300 本以上）", () => {
    const specs = allSpecs();
    const bad = specs.flatMap((p) => rawUrl(readFileSync(p, "utf8")).map((l) => `${rel(p)}:${l}`));
    const arrived = specs.reduce((n, p) => n + arrivedCount(readFileSync(p, "utf8")), 0);
    expect(specs.length, "読んだ spec の数").toBeGreaterThanOrEqual(300);
    expect(arrived, "expectArrived で確かめる所").toBeGreaterThanOrEqual(400);
    expect(bad, "goto の直後でない生の toHaveURL").toEqual([]);
  });

  it("K1385-SH-002 作りもの：goto の直後でない生の toHaveURL（押す・打つ・手伝いの関数・答えを放す・時計・戻る・読み直し・画面の確かめの後・文つき・b.page）は赤、goto の直後・not.toHaveURL・expectArrived・注釈の中は数えない", () => {
    const url = "await expect(page).toHaveURL(/\\/b$/);";
    const red = [
      "await a.click();",
      'await page.keyboard.type("x");',
      "await agree(page);",
      "m.hold.open();",
      "await page.clock.resume();",
      "await page.goBack();",
      "await page.reload();",
      "await expect(box).toBeVisible();",
      'await expect.poll(() => mk.count("a")).toBe(1);',
    ];
    for (const prev of red) expect(rawUrl(`test("x", async () => {\n  ${prev}\n  ${url}\n});`), prev).toEqual([3]);
    expect(rawUrl('await a.click();\nawait expect(page, "移った先").toHaveURL(/x/);'), "文つき").toEqual([2]);
    expect(rawUrl("await a.click();\nawait expect(b.page).toHaveURL(/x/);"), "b.page").toEqual([2]);
    expect(rawUrl("await a.click();\nawait expect(page).toHaveURL(\n  /x/,\n);"), "折れた形").toEqual([2]);
    const green = [
      `await page.goto("/a");\n  ${url}`,
      `await page.goto(\n    "/a",\n  );\n  ${url}`,
      "await a.click();\n  await expect(page).not.toHaveURL(/\\/b$/);",
      "await a.click();\n  await expectArrived(page, /\\/b$/);",
      `await a.click();\n  // ${url}`,
      `/* await a.click();\n  ${url} */`,
    ];
    for (const s of green) expect(rawUrl(`test("x", async () => {\n  ${s}\n});`), s).toEqual([]);
    expect(arrivedCount(green.join("\n"))).toBe(1);
    // PM に返す cut.shapes の rx（RAW_AFTER_NON_GOTO）は rawUrl と同じ所を当てる：赤も緑も、折れた goto・間の空の行・間の注釈の行・注釈の中の .goto(・続けて 2 つも同じ数
    const n = (t: string) => [...t.matchAll(RAW_AFTER_NON_GOTO)].length;
    const wrap = (s: string) => `test("x", async () => {\n  ${s}\n});\n`;
    const same = [
      ...red.map((prev) => `${prev}\n  ${url}`),
      ...green,
      `await a.click();\n\n  ${url}`,
      `await a.click();\n  // 移った先\n  ${url}`,
      `await page.goto("/a");\n\n  // 開いた直後\n  ${url}`,
      `await a.click(); // 前は page.goto( だった\n  ${url}`,
      `await page.goto("http://arrive.test/a"); // 開く\n  ${url}`,
      `await expect(box).toHaveText("page.goto(");\n  ${url}`,
      `await a.click();\n  ${url}\n  ${url}`,
      `await page.goto("/a");\n  ${url}\n  ${url}`,
    ];
    const want = [...red.map(() => 1), ...green.map(() => 0), 1, 1, 0, 1, 0, 1, 2, 1];
    same.forEach((s, i) => {
      expect(rawUrl(wrap(s)).length, `rawUrl：${s}`).toBe(want[i]);
      expect(n(wrap(s)), `rx：${s}`).toBe(want[i]);
    });
  });
});
