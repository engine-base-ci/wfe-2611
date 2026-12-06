// K-1357「操作の直後に、作り物の口の記録の数を poll せずに 1 回だけ読む」を字で止める試験（ブラウザなし・揺れの類 ① の残り）。
// テストの名前の頭の行 ID（K1357-CNT-…）は 11_tickets/K-1357.md の表のマスに 1 対 1 で結ぶ。字を読む道具は ./_lib/count-wait.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { inK1357, scanCounts, scanTree } from "./_lib/count-wait";

const TESTS = join(dirname(fileURLToPath(import.meta.url)), "..", "tests");
const lines = (src: string) => scanCounts("x.spec.ts", src).map((h) => h.line);

describe("K-1357 記録の数を待って読む", () => {
  it("K1357-CNT-001 揺れた形：押す・打つ・開く・関数で包んだ操作の直後に、記録の数を 1 回だけ読む（count(…)・.length・toHaveLength・toBeGreaterThan・入れ子の丸かっこ・非 null の印 !・中身を配列の字と比べる toEqual([…])・同じ test で前に出たのと同じ字の await expect の後・hover の後）は赤", () => {
    const src = [
      'test("a", async ({ page }) => {',
      "  const mk = await mockHelp(page);",
      '  await page.getByRole("button").click();',
      '  expect(mk.count("save")).toBe(1);',
      '  await page.getByRole("textbox").fill("x");',
      "  expect(mk.posts.length).toBe(2);",
      "  await openAt(page);",
      "  expect(mk.reads).toHaveLength(1);",
      '  await page.keyboard.press("Enter");',
      "  await sendBtn(page).click();",
      '  expect(mk.calls.length, "1 回").toBeGreaterThan(0);',
      '  await page.getByRole("button").click();',
      "  expect(m.calls.filter((c) => /x/.test(c)).length).toBe(1);",
      '  await page.getByRole("button").click();',
      "  expect(m.bodies.x!.length).toBe(1);",
      '  await page.getByRole("button").click();',
      '  expect(m.bodies.update).toEqual([{ state: "done" }]);',
      '  await page.getByRole("tab").click();',
      '  await expect(page.getByText("一覧")).toBeVisible();',
      '  expect(mk.count("list")).toBe(1);',
      '  await page.getByRole("tab").click();',
      '  await expect(page.getByText("一覧")).toBeVisible();',
      '  expect(mk.count("list")).toBe(2);',
      '  await page.getByRole("row").hover();',
      "  expect(mk.reads.length).toBe(1);",
      "});",
    ].join("\n");
    expect(lines(src)).toEqual([4, 6, 8, 11, 13, 15, 17, 23, 25]);
  });

  it("K1357-CNT-002 守り：間に待つ確かめ（await expect・expect.poll・waitForRequest・toPass）か、答えを待って取る const X = await … があれば赤にしない。0 と・空の配列と比べる文・画面の値・test の中で組んだ値（const order = []）・初めて出る字の await expect（複数行も閉じるまでを 1 つの文として比べる）の後は拾わない", () => {
    const src = [
      'test("b", async ({ page }) => {',
      "  const mk = await mockHelp(page);",
      '  await page.getByRole("button").click();',
      '  await expect(page.getByText("保存しました")).toBeVisible();',
      '  expect(mk.count("save")).toBe(1);',
      '  await page.getByRole("button").click();',
      '  await expect.poll(() => mk.count("save")).toBe(2);',
      '  expect(mk.count("save")).toBe(2);',
      '  await page.getByRole("button").click();',
      '  expect(mk.count("delete")).toBe(0);',
      '  await page.getByRole("button").click();',
      "  const res = await answered;",
      "  expect(mk.posts).toHaveLength(1);",
      '  await page.getByRole("button").click();',
      "  const { rows } = await matchMock(browser, id, w, async (p) => {",
      "    await p.goto(u);",
      "  });",
      '  expect(rows.length, "比べた役").toBeGreaterThan(1);',
      '  await page.getByRole("button").click();',
      "  expect(await page.locator('li').count()).toBe(3);",
      '  await page.getByRole("button").click();',
      "  expect(mk.posts).toEqual([]);",
      "  const order: string[] = [];",
      '  await page.getByRole("button").click();',
      '  expect(order).toEqual(["a"]);',
      '  await page.getByRole("button").click();',
      "  await expect(",
      '    page.getByText("A"),',
      "  ).toBeVisible();",
      '  expect(mk.count("a")).toBe(1);',
      '  await page.getByRole("button").click();',
      "  await expect(",
      '    page.getByText("B"),',
      "  ).toBeVisible();",
      '  expect(mk.count("a")).toBe(2);',
      "});",
    ].join("\n");
    expect(lines(src)).toEqual([]);
  });

  it("K1357-CNT-003 入口：test・関数の始まりで数え直す（前の test の最後の操作を次の test の頭の読みに結ばない）。注釈の中の操作は数えない。字の中の正規表現を含む複数行の確かめでも、次の test まで読み飛ばさない", () => {
    const src = [
      'test("c", async ({ page }) => {',
      '  await page.getByRole("button").click();',
      "});",
      'test("d", async ({ page }) => {',
      "  const mk = mockLocal();",
      "  // await page.click('x');",
      '  expect(mk.count("save")).toBe(1);',
      "});",
      "function helper(mk: M) {",
      '  expect(mk.count("save")).toBe(1);',
      "}",
    ].join("\n");
    expect(lines(src)).toEqual([]);
    // 字の中の正規表現（/\//g）を含む複数行の確かめの後でも、次の test の読みを読み飛ばさない
    const re = [
      'test("e", async ({ page }) => {',
      "  await expect(",
      '    page.getByText("x").filter({ hasText: /\\//g }),',
      "  ).toBeVisible();",
      "});",
      'test("f", async ({ page }) => {',
      "  const mk = await mockHelp(page);",
      '  await page.getByRole("button").click();',
      '  expect(mk.count("save")).toBe(1);',
      "});",
    ].join("\n");
    expect(lines(re)).toEqual([9]);
  });

  it("K1357-CNT-004 受け持ち（tests/k の k1〜k5 で始まる番号のファイル・tests/features）：読んだファイル 100 本以上で、赤 0（直す前の木では 22 ファイル・52 か所、同じ字の await expect を待ちに数えない形に広げた後はさらに 12 ファイル・14 か所）", () => {
    const { files, hits } = scanTree(TESTS, inK1357);
    expect(files, "読んだファイル（何も読まない回を止める）").toBeGreaterThanOrEqual(100);
    expect(hits.map((h) => `${h.file}:${h.line} ${h.text}`)).toEqual([]);
  });

  it("K1357-CNT-005 直した形：直した 55 か所は await expect.poll(() => <数>).toBe(<N>)（期待の数は前のまま）。揺れた K708-UI-017 の形に当たる k317 の頼みの数も poll で読む", () => {
    const k317 = readFileSync(join(TESTS, "k/k317-login-passkey.spec.ts"), "utf8");
    expect(k317).toMatch(/await expect\.poll\(\(\) => m\.recovers\.length\)\.toBe\(1\)/);
    const k446 = readFileSync(join(TESTS, "k/k446-duplicate.spec.ts"), "utf8");
    expect(
      k446.match(/await expect\.poll\(\(\) => a\.d\.post\.posts\.length\)\.toBe\(\d\)/g)?.length ?? 0,
    ).toBeGreaterThanOrEqual(12);
    expect(k446).not.toMatch(/^\s*expect\(a\.d\.post\.posts\)\.toHaveLength\([1-9]\)/m);
  });
});
