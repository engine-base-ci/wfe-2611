// K-1385「押した直後の生の toHaveURL を、着いて落ち着くのを待つ道具 expectArrived に替え、書き戻しを字で止める」の字の検査（親 K-1378・ブラウザなし）。
//   行 ID（K1385-SH-…）は 11_tickets/K-1385.md の表のマスに 1 対 1 で結ぶ。字を読む道具は ./_lib/arrive-shape.ts。
//   SH-001 は木の全部を見るので、書き替えの葉（K-1380〜K-1384・K-1386〜K-1389）が段の枝にそろって緑になる。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { arrivedCount, clickThenUrl } from "./_lib/arrive-shape";
import { allSpecs, rel } from "./_lib/wait-class";

describe("K-1385 押した直後の URL の確かめ", () => {
  it("K1385-SH-001 本物の木：apps/web/tests の spec に、押した直後の生の toHaveURL が 0（expectArrived が 230 以上・読んだ spec 300 本以上）", () => {
    const specs = allSpecs();
    const bad = specs.flatMap((p) => clickThenUrl(readFileSync(p, "utf8")).map((l) => `${rel(p)}:${l}`));
    const arrived = specs.reduce((n, p) => n + arrivedCount(readFileSync(p, "utf8")), 0);
    expect(specs.length, "読んだ spec の数").toBeGreaterThanOrEqual(300);
    expect(arrived, "expectArrived で確かめる所").toBeGreaterThanOrEqual(230);
    expect(bad, "押した直後の生の toHaveURL").toEqual([]);
  });

  it("K1385-SH-002 作りもの：押した直後（click・press・release()・間に注釈の行・文つき・b.page）の生の toHaveURL は赤、expectArrived・not.toHaveURL・間に別の文・注釈の中は数えない", () => {
    const red = [
      "await a.click();\n  await expect(page).toHaveURL(/\\/b$/);",
      'await page.getByRole("link", { name: "x" }).click();\n  await expect(tab).toHaveURL(/x/);',
      'await box.press("Enter");\n  await expect(page).toHaveURL(/\\/b$/);',
      "release();\n  await expect(page).toHaveURL(/\\/b$/);",
      'await a.click();\n  await expect(page, "移った先").toHaveURL(/\\/b$/);',
      "await a.click();\n  await expect(b.page).toHaveURL(/\\/b$/);",
      "await a.click(); // 押す\n  await expect(page).toHaveURL(/\\/b$/);",
    ];
    const redNote = "await a.click();\n  // 移る\n  await expect(page).toHaveURL(/\\/b$/);";
    const green = [
      "await a.click();\n  await expectArrived(page, /\\/b$/);",
      "await a.click();\n  await expect(page).not.toHaveURL(/\\/b$/);",
      "await a.click();\n  await expect(box).toBeVisible();\n  await expect(page).toHaveURL(/\\/b$/);",
      "/* await a.click();\n  await expect(page).toHaveURL(/\\/b$/); */",
    ];
    for (const s of red) expect(clickThenUrl(`test("x", async () => {\n  ${s}\n});`), s).toEqual([3]);
    expect(clickThenUrl(`test("x", async () => {\n  ${redNote}\n});`), "間に注釈の行").toEqual([4]);
    for (const s of green) expect(clickThenUrl(`test("x", async () => {\n  ${s}\n});`), s).toEqual([]);
    expect(arrivedCount(green.join("\n"))).toBe(1);
  });
});
