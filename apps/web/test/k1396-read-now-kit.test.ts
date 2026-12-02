// K-1396「readNow（K-1379 の類 ① の 1 つの決まり）が、import の先の閉じた記録（f10-kit の mockApi）と、読む関数を返す関数の返り（k221 の calls2）を拾う」の試験
// （版の段 v1.0.3 の改善・字を読むだけ・ブラウザなし）。テストの名前の頭の行 ID（K1396-RK-…）は 11_tickets/K-1396.md の表のマスに 1 対 1 で結ぶ。
// 字を読む道具は ./_lib/wait-class.ts（K-1379 の道具に K-1396 が 2 つを足した物）。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, TESTS, allSpecs, groupCheck, readNow, recordNames, sourcesOf } from "./_lib/wait-class";

/** 受け持ち：K-1396 が広げた決まりで新しく当たり、poll に替えた 4 本（c/v1.0.2 の先頭 0bb0409edd で数えた・本線に v1.0.2 が入った後の木で数え直す）。
 *  k221 の calls2 の 1 か所は v1.0.2 の K-1386 が替えた（eb4b22c901）ので受け持ちに入れない（広げた決まりで K1379-WT-001 が書き戻しを止める） */
const OWN = [
  "k/k734-stop.spec.ts",
  "k/k735-withdraw.spec.ts",
  "k/k743-self-edit.spec.ts",
  "k/k751-history.spec.ts",
] as const;

/** import の先の口の作り物（f10-kit の mockApi・f5-more-kit の layer・f12-mock-kit の guard と同じ作り）。閉じた記録 calls・all を route の手当てで足す */
const KIT = [
  'import type { Page } from "@playwright/test";',
  "export interface Call { op: string; body: unknown }",
  "let seq = 0;",
  "export const row = () => {",
  "  seq += 1;",
  "  return { position: seq };",
  "};",
  "export async function mockApi(page: Page) {",
  "  const calls: Call[] = [];",
  "  let loggedIn = false;",
  "  const api = {",
  "    calls,",
  "    loggedIn,",
  "    count: (op: string) => calls.filter((c) => c.op === op).length,",
  "    of: (op: string) => calls.filter((c) => c.op === op),",
  "    last: (op: string) => calls.filter((c) => c.op === op).at(-1),",
  "  };",
  '  await page.route("**/api/**", async (route) => {',
  '    calls.push({ op: "x", body: route.request().postDataJSON() });',
  "    loggedIn = true;",
  "    await route.fulfill({ json: row() });",
  "  });",
  "  return api;",
  "}",
  "export async function layer(page: Page) {",
  "  const all: { path: string }[] = [];",
  '  await page.route("**/api/**", async (route) => {',
  "    all.push({ path: new URL(route.request().url()).pathname });",
  "    await route.fallback();",
  "  });",
  "  return { log: all, reads: (p: string) => all.filter((x) => x.path.startsWith(p)).length };",
  "}",
  "export async function guard(page: Page): Promise<string[]> {",
  "  const calls: string[] = [];",
  '  await page.route("**/api/**", (route) => {',
  "    calls.push(route.request().url());",
  "    return route.fulfill({ status: 599 });",
  "  });",
  "  return calls;",
  "}",
].join("\n");

/** 試験のファイルの前置き：kit を import し、1 つの試験の中で api・w・seen を作る */
const SPEC_HEAD = [
  'import { expect, test } from "@playwright/test";',
  'import { guard, layer, mockApi, row } from "./kit";',
  'test("x", async ({ page }) => {',
  "  const api = await mockApi(page);",
  "  const w = await layer(page);",
  "  const seen = await guard(page);",
  '  const rows = page.locator("li");',
].join("\n");
const KIT_FIRST = SPEC_HEAD.split("\n").length + 1;

/** 画面の中で口を呼んだ回数を数える読む関数を返す関数（k221 の callWatch と同じ作り）と、route の記録を読む関数を返す関数 */
const WATCH_HEAD = [
  'import { expect, test, type Page } from "@playwright/test";',
  "async function callWatch(page: Page) {",
  "  await page.addInitScript(() => {",
  "    const w = window as unknown as { __kx: { signIn: number; verify: number } };",
  "    w.__kx = { signIn: 0, verify: 0 };",
  "    const orig = window.fetch.bind(window);",
  "    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {",
  '      if (String(input).includes("/verify")) w.__kx.verify += 1;',
  "      return orig(input, init);",
  "    };",
  "  });",
  '  return (key: "signIn" | "verify") =>',
  "    page.evaluate((k) => (window as unknown as { __kx: Record<string, number> }).__kx[k], key);",
  "}",
  "async function clickWatch(page: Page) {",
  "  await page.addInitScript(() => {",
  "    const w = window as unknown as { __clicks: number };",
  "    w.__clicks = 0;",
  '    document.addEventListener("click", () => (w.__clicks += 1));',
  "  });",
  "  return () => page.evaluate(() => (window as unknown as { __clicks: number }).__clicks);",
  "}",
  "async function clickWatch2(page: Page) {",
  "  await page.addInitScript(() => {",
  "    const w = window as unknown as { __clicks: number };",
  "    w.__clicks = 0;",
  '    document.addEventListener("click", () => (w.__clicks += 1));',
  "  });",
  "  return () =>",
  "    page.evaluate(() => {",
  "      const w = window as unknown as { __clicks: number };",
  "      return w.__clicks;",
  "    });",
  "}",
  "const widthOf = (page: Page) =>",
  "  page.evaluate(() => {",
  "    const w = window;",
  "    return w.innerWidth;",
  "  });",
  "const mk = { calls: [] as string[] };",
  "const makeReader = (m: typeof mk) => {",
  "  return () => m.calls.length;",
  "};",
  'test("x", async ({ page }) => {',
  '  await page.route("**/api/**", async (route) => {',
  "    mk.calls.push(route.request().url());",
  "    await route.fulfill({ json: {} });",
  "  });",
].join("\n");
const WATCH_FIRST = WATCH_HEAD.split("\n").length + 1;

/** 一時の木（apps/web の下の . で始まる置き場・allSpecs は見ない）に kit と spec を置き、readNow を import をたどって当てる */
function withKit(body: string, run: (hit: number[]) => void): void {
  const dir = mkdtempSync(join(ROOT, "apps", "web", ".k1396-"));
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "kit.ts"), KIT);
    const spec = join(dir, "x.spec.ts");
    const text = `${SPEC_HEAD}\n  ${body}\n});\n`;
    writeFileSync(spec, text);
    run(readNow(text, spec));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const inWatch = (body: string) => `${WATCH_HEAD}\n  ${body}\n});\n`;

describe("K-1396 readNow が import の先の閉じた記録と、読む関数を返す関数の返りを拾う", () => {
  it("K1396-RK-001 本物の木：import の先の閉じた記録（返す物の鍵・読む関数）を拾えた spec が 25 本以上・画面の中の記録（addInitScript で fetch を差し替えて数える）と読む関数を返す関数を拾えた spec が 1 本以上（何も拾わずに緑にしない）", () => {
    const specs = allSpecs();
    let closed = 0;
    let watch = 0;
    for (const p of specs) {
      const n = recordNames(sourcesOf(p));
      if (n.closed.size) closed += 1;
      if (n.pages.size && n.factories.size) watch += 1;
    }
    expect(specs.length, "読んだ spec の数").toBeGreaterThanOrEqual(300);
    expect(closed, "import の先の閉じた記録を拾えた spec の数").toBeGreaterThanOrEqual(25);
    expect(watch, "画面の中の記録と読む関数を返す関数を拾えた spec の数").toBeGreaterThanOrEqual(1);
  });

  it("K1396-RK-002 本物の木の受け持ちの 4 本（k734・k735・k743・k751）：ファイルが在り、広げた readNow が 0（赤なら <道>:<行>）・poll で待つ文を持つ", () => {
    const r = groupCheck(OWN);
    expect(r.missing, "無いファイル").toEqual([]);
    expect(r.bad, "poll せずに作り物の口の記録を読んで 1 件以上・中身を期待する所").toEqual([]);
    for (const f of OWN) expect(readFileSync(join(TESTS, f), "utf8"), f).toMatch(/expect\.poll\(/);
  });

  it("K1396-RK-003 作りもの（① import の先の閉じた記録）：返す物の鍵（calls・{ log: all }）・閉じた記録を読む関数（count・of・last・reads）・閉じた記録をそのまま返す関数の返り（guard）の読みの赤 10 形は 1 件ずつ当て、緑 10 形（poll・0 と空・画面の要素の数え・名前に入れた locator の引数の無い count()・= で入れ替える印 loggedIn・返す物の外の物 row().position・not）は当てない", () => {
    const red = [
      'expect(api.count("x")).toBe(1);',
      'expect(api.of("x")).toHaveLength(1);',
      'expect(api.last("x")?.body).toEqual({ a: 1 });',
      "expect(api.calls).toHaveLength(2);",
      'expect(api.calls[0]!.op).toBe("x");',
      'expect(w.log.at(-1)?.path).toBe("/api/v1/x");',
      'expect(w.reads("/api/v1/")).toBeGreaterThan(0);',
      'expect(seen).toContain("http://x/api/v1/y");',
      "expect(seen.length).toBe(1);",
      'expect(api.of("x").map((c) => c.op)).toEqual(["x"]);',
    ];
    const green = [
      'await expect.poll(() => api.count("x")).toBe(1);',
      'await expect.poll(() => api.last("x")?.body).toEqual({ a: 1 });',
      'expect(api.count("x")).toBe(0);',
      "expect(api.calls).toEqual([]);",
      "expect(seen).toEqual([]);",
      'expect(await page.locator("li").count()).toBe(3);',
      "expect(await rows.count()).toBe(2);",
      "expect(api.loggedIn).toBe(true);",
      "expect(row().position).toBe(1);",
      'expect(api.of("x")).not.toHaveLength(2);',
    ];
    for (const s of red) withKit(s, (hit) => expect(hit, s).toEqual([KIT_FIRST]));
    for (const s of green) withKit(s, (hit) => expect(hit, s).toEqual([]));
  });

  it("K1396-RK-004 作りもの（② 読む関数を返す関数の返り）：callWatch（画面の中で fetch を数える）・makeReader（route の記録を読む）の返りを入れた名前（数字の付いた calls2・watch9 と付かない calls・reads）の、poll の外の 1 件以上の読みの赤 5 形は 1 件ずつ当て、緑 7 形（poll 2・0・fetch を数えない addInitScript の数え 2（返す関数が const w を読む形も）・fetch を差し替えるファイルの中で const w = window の幅を読む関数・page.evaluate で localStorage を読む）は当てない", () => {
    const red = [
      'const calls2 = await callWatch(page);\n  expect(await calls2("verify")).toBe(1);',
      'const watch9 = await callWatch(page);\n  expect(await watch9("verify")).toBeGreaterThan(0);',
      'const calls = await callWatch(page);\n  expect(await calls("signIn")).toBe(1);',
      "const reads = makeReader(mk);\n  expect(reads()).toBe(1);",
      "const reads2 = makeReader(mk);\n  expect(reads2()).toBeGreaterThanOrEqual(1);",
    ];
    const green = [
      'const calls2 = await callWatch(page);\n  await expect.poll(() => calls2("verify")).toBe(1);',
      'const calls3 = await callWatch(page);\n  expect(await calls3("verify")).toBe(0);',
      "const reads = makeReader(mk);\n  await expect.poll(() => reads()).toBe(1);",
      "const clicks = await clickWatch(page);\n  expect(await clicks()).toBe(1);",
      "const clicks2 = await clickWatch2(page);\n  expect(await clicks2()).toBe(1);",
      "expect(await widthOf(page)).toBe(375);",
      'expect(await page.evaluate(() => window.localStorage.getItem("k"))).toBe("v");',
    ];
    for (const s of red) expect(readNow(inWatch(s)), s).toEqual([WATCH_FIRST + 1]);
    for (const s of green) expect(readNow(inWatch(s)), s).toEqual([]);
  });
});
