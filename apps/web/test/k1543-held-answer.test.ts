// K-1543「口の答えを放す関数を、問い合わせが届いたときに route の手当ての中で作る（届く前に放すと空振りして時間切れ）」の直しを止める試験（字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K1543-WT-…）は 11_tickets/K-1543.md の表のマスに 1 対 1 で結ぶ。字を読む道具は ./_lib/wait-class.ts（注釈を落とす・木を歩く）。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 揺れの形（段 v1.0.5-ci-stage の全部の CI 47709150525・K1341-UI-009）:
//   試験は役の口 /api/auth-ext/me を route で止め、放す関数 answer を「問い合わせが route に届いたとき」に手当ての中で作っていた。
//   本文は 開く → メニューが見える → 印 → answer() の順。メニューは最初の HTML に在るので、遅い台では /me が届く前に answer() を呼び、
//   空の関数が空振りする。後から届いた問い合わせは誰にも放されず、waitForResponse が 15 秒で切れた
// 止める決まり:
//   WT-001 K1341-UI-009：放す約束（list-mock の gate()）を口を止める前に作り、手当ては約束を待つ。印 → 届いた数を poll → 放す → 答えを待つ の順
//   WT-002 K1338 の openApp（shell: "hold"）：放す約束を口を止める前に作り、手当ては約束を待つ。answer は約束を放す
//   WT-003 apps/web/tests の .ts の全部：route( の手当ての中で、外の let に放す関数を入れる所が 0
// 限り：字（' " `）の中の「.route(」も手当てと読む（木には無い）。手当てから呼ぶ別の関数の本体の中は見ない（K336-UI-014 は届いた数を poll してから放す形）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, TESTS, rel, stripComments, walk } from "./_lib/wait-class";

const read = (p: string): string => readFileSync(join(ROOT, p), "utf8");
const NAME = "[A-Za-z_$][\\w$]*";

/** test("<ID> …") の本体（次の test( の前まで）。見つからなければ空 */
export function bodyOf(text: string, id: string): string {
  const start = text.indexOf(`test("${id} `);
  if (start < 0) return "";
  const next = text.indexOf("\ntest(", start + 1);
  return text.slice(start, next < 0 ? text.length : next);
}

/** 関数 name の宣言から次の test( の前まで。見つからなければ空 */
export function fnOf(text: string, name: string): string {
  const start = text.search(new RegExp(`(?:async )?function ${name}\\(`));
  if (start < 0) return "";
  const next = text.indexOf("\ntest(", start + 1);
  return text.slice(start, next < 0 ? text.length : next);
}

/** code の open にある ( に対する ) の位置。字（' " `）の中と \ の次の 1 字は数えない。閉じが無ければ -1 */
export function closeParen(code: string, open: number): number {
  let depth = 0;
  let q = "";
  for (let i = open; i < code.length; i++) {
    const c = code[i]!;
    if (q) {
      if (c === "\\") i++;
      else if (c === q) q = "";
      continue;
    }
    if (c === "\\") {
      i++;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") q = c;
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return i;
  }
  return -1;
}

/** route( の引数の字（page.route・context.route・注釈は落とした物）と、その始まりの行（1 から） */
export function routeArgs(text: string): { text: string; line: number }[] {
  const code = stripComments(text);
  const out: { text: string; line: number }[] = [];
  for (const m of code.matchAll(/\.route\(/g)) {
    const open = m.index! + m[0].length - 1;
    const close = closeParen(code, open);
    const line = code.slice(0, open).split("\n").length;
    out.push({ text: code.slice(open + 1, close < 0 ? code.length : close), line });
  }
  return out;
}

/** route( の手当ての中で、手当ての外の let の名前に放す関数を入れる所の行（並べて重ねない）：
 *  ① X = () => …  ② new Promise((r) => (X = r …・new Promise((r) => { X = r …（r は約束を解く関数）。
 *  手当ての中で let・const で置いた名前と、関数でない値（数・答えの中身）を入れる所は数えない */
export function heldInRoute(text: string): number[] {
  const code = stripComments(text);
  const lets = new Set([...code.matchAll(new RegExp(`\\blet\\s+(${NAME})`, "g"))].map((m) => m[1]!));
  const lines = new Set<number>();
  for (const a of routeArgs(text)) {
    const inner = new Set([...a.text.matchAll(new RegExp(`\\b(?:let|const|var)\\s+(${NAME})`, "g"))].map((m) => m[1]!));
    const outer = (n: string) => lets.has(n) && !inner.has(n);
    const at = (i: number) => a.line + a.text.slice(0, i).split("\n").length - 1;
    for (const m of a.text.matchAll(new RegExp(`(?<![\\w$.])(${NAME})\\s*=\\s*(?:async\\s*)?\\(\\s*\\)\\s*=>`, "g")))
      if (outer(m[1]!)) lines.add(at(m.index!));
    for (const m of a.text.matchAll(
      new RegExp(
        `new Promise(?:<[^>]*>)?\\(\\s*\\(?\\s*(${NAME})\\s*\\)?\\s*=>\\s*[({]?\\s*(${NAME})\\s*=\\s*(${NAME})(?![\\w$])`,
        "g",
      ),
    ))
      if (m[3] === m[1] && outer(m[2]!)) lines.add(at(m.index!));
  }
  return [...lines].sort((x, y) => x - y);
}

/** 放す約束の名前（const X = gate();）と、口 route の手当ての字（最初の引数が re に当たる route(）。無ければ空 */
function gateAndRoute(body: string, re: RegExp): { gate: string; ig: number; ir: number; handler: string } {
  const g = body.match(new RegExp(`const (${NAME}) = gate\\(\\);`));
  const ir = body.search(re);
  const handler = routeArgs(body).find((a) => re.test(`.route(${a.text}`))?.text ?? "";
  return { gate: g?.[1] ?? "", ig: g?.index ?? -1, ir, handler };
}

/** 約束と手当ての共通の決まり：約束が在る・口を止める route が在る・約束は route より前・手当ては約束を待つ・手当ての中で放す関数を作らない */
function gateRules(body: string, re: RegExp, what: string): { bad: string[]; gate: string; handler: string } {
  const bad: string[] = [];
  const { gate, ig, ir, handler } = gateAndRoute(body, re);
  if (!gate) bad.push("放す約束（const … = gate();）が無い");
  if (ir < 0) bad.push(`${what}を止める route が無い`);
  if (gate && ir >= 0 && ig > ir) bad.push("放す約束を口を止めた後に作っている");
  if (gate && handler && !new RegExp(`await ${gate.replace(/\$/g, "\\$")}\\.wait\\b`).test(handler))
    bad.push("手当ての中で放す約束を待っていない");
  if (heldInRoute(body).length > 0) bad.push("手当ての中で放す関数を外の名前に入れている");
  return { bad, gate, handler };
}

const ME_ROUTE = /\.route\(\s*\/\\\/api\\\/auth-ext\\\/me\$\//;
const SHELL_ROUTE = /\.route\(\s*\/\\\/api\\\/v1\\\/shell\(\\\?\|\$\)\//;

/** WT-001 の決まり：約束 → 役の口を止める（届いた数を数え・約束を待つ）→ 開く → 印 → 届いた数を poll → 放す → 答えを待つ */
export function checkRole(body: string): string[] {
  const { bad, gate, handler } = gateRules(body, ME_ROUTE, "役の口（/api/auth-ext/me）");
  if (bad.length > 0) return bad;
  const im = body.indexOf("await mark(page);");
  const poll = body.match(new RegExp(`await expect\\.poll\\(\\(\\) => (${NAME})[^;]*\\)\\.toBeGreaterThan\\(0\\);`));
  const ip = poll?.index ?? -1;
  const io = body.indexOf(`${gate}.open();`);
  const ia = body.indexOf("await me;");
  if (im < 0) bad.push("印（mark）を付けていない");
  if (ip < 0) bad.push("役の口の問い合わせが届いたことを poll で待っていない");
  else if (!new RegExp(`(?<![\\w$.])${poll![1]}\\s*(?:\\+=\\s*1|\\+\\+)`).test(handler))
    bad.push("poll で読む名前を手当ての中で数えていない");
  if (io < 0) bad.push("放す約束を放していない");
  if (ia < 0) bad.push("役の口の答えを待っていない");
  if (bad.length > 0) return bad;
  if (!(im < ip && ip < io && io < ia)) return ["印 → 届いた数を poll → 放す → 答えを待つ の順でない"];
  return [];
}

/** WT-002 の決まり：約束 → 外枠の口を止める（約束を待つ）→ answer は約束を放す */
export function checkOpenApp(body: string): string[] {
  const { bad, gate } = gateRules(body, SHELL_ROUTE, "外枠の口（/api/v1/shell）");
  if (bad.length > 0) return bad;
  if (!body.includes(`answer: () => ${gate}.open()`)) bad.push("answer が放す約束を放さない");
  return bad;
}

/** 作りものの本体（WT-001 の緑の形） */
const ROLE_OK = [
  'test("K1341-UI-009 x", async ({ page }) => {',
  "  const held = gate();",
  "  let asked = 0;",
  "  await page.route(/\\/api\\/auth-ext\\/me$/, async (r) => {",
  "    asked += 1;",
  "    await held.wait;",
  '    await r.fulfill({ status: 200, body: "{}" });',
  "  });",
  "  const me = page.waitForResponse(/\\/api\\/auth-ext\\/me$/);",
  '  await open(page, "/tickets");',
  "  await mark(page);",
  '  await expect.poll(() => asked, "届いた").toBeGreaterThan(0);',
  "  held.open();",
  "  await me;",
  "});",
].join("\n");
/** 前の作り（揺れた形）：放す関数を手当ての中で作る */
const ROLE_OLD = [
  'test("K1341-UI-009 x", async ({ page }) => {',
  "  let answer: () => void = () => {};",
  "  await page.route(",
  "    /\\/api\\/auth-ext\\/me$/,",
  "    (r) =>",
  "      new Promise<void>((res) => {",
  "        answer = () =>",
  '          res(r.fulfill({ status: 200, body: "{}" }));',
  "      }),",
  "  );",
  "  const me = page.waitForResponse(/\\/api\\/auth-ext\\/me$/);",
  "  await mark(page);",
  "  answer();",
  "  await me;",
  "});",
].join("\n");
const OPEN_OK = [
  "async function openApp(page: Page, o: { shell?: string } = {}) {",
  "  const held = gate();",
  '  if (o.shell === "hold")',
  "    await page.route(/\\/api\\/v1\\/shell(\\?|$)/, async (route: Route) => {",
  "      await held.wait;",
  "      await route.fallback();",
  "    });",
  "  return { answer: () => held.open() };",
  "}",
].join("\n");
const OPEN_OLD = [
  "async function openApp(page: Page, o: { shell?: string } = {}) {",
  "  let answer: () => void = () => {};",
  '  if (o.shell === "hold")',
  "    await page.route(",
  "      /\\/api\\/v1\\/shell(\\?|$)/,",
  "      (route: Route) => new Promise<void>((res) => (answer = () => res(route.fallback()))),",
  "    );",
  "  return { answer: () => answer() };",
  "}",
].join("\n");

describe("K-1543 口の答えを放す約束は口を止める前に作る（字を読む）", () => {
  it("K1543-WT-001 K1341-UI-009：放す約束を役の口を止める前に作り、手当ては届いた数を数えて約束を待つ。印 → 届いた数を poll → 放す → 答えを待つ の順。答えの後の期待（メニュー 1・帯 1・同じ要素で無かった回 0）は前のまま", () => {
    const body = bodyOf(read("apps/web/tests/k/k1341-shell-host.spec.ts"), "K1341-UI-009");
    expect(body, "K1341-UI-009 の本体が読めた").not.toBe("");
    expect(checkRole(body)).toEqual([]);
    expect(body).toContain("await expect(page.locator(MENU)).toHaveCount(1);");
    expect(body).toContain("await expect(page.locator(BAR)).toHaveCount(1);");
    expect(body).toContain("expect(await kept(page)).toEqual({ menu: true, bar: true, miss: 0 });");
  });

  it("K1543-WT-002 K1338 の openApp：放す約束を外枠の口を止める前に作り、手当ては約束を待ち、answer は約束を放す。K1338-UI-004 は answer の後に外枠の口の答えを待つ（前のまま）", () => {
    const text = read("apps/web/tests/k/k1338-welcome.spec.ts");
    const fn = fnOf(text, "openApp");
    expect(fn, "openApp の本体が読めた").not.toBe("");
    expect(checkOpenApp(fn)).toEqual([]);
    const ui4 = bodyOf(text, "K1338-UI-004");
    expect(ui4, "K1338-UI-004 の本体が読めた").not.toBe("");
    expect(ui4.indexOf("h.answer();")).toBeGreaterThan(-1);
    expect(ui4.indexOf("await h.ready;")).toBeGreaterThan(ui4.indexOf("h.answer();"));
  });

  it("K1543-WT-003 本物の木：apps/web/tests の .ts の全部（300 本以上）で、route( の手当ての中で外の let に放す関数を入れる所が 0", () => {
    const files = walk(TESTS, /\.ts$/);
    expect(files.length, "読んだ .ts の数").toBeGreaterThanOrEqual(300);
    const bad = files.flatMap((p) => heldInRoute(readFileSync(p, "utf8")).map((l) => `${rel(p)}:${l}`));
    expect(bad, "route の手当ての中で放す関数を外の名前に入れる所").toEqual([]);
  });

  it("K1543-WT-004 作りもの：揺れた形（手当ての中の X = () =>・new Promise((r) => (X = r))・new Promise((r) => { X = r })）は 1 か所ずつ数え、緑の形（約束を先に作る・手当ての中で置いた名前・関数でない値・数え）は数えない。WT-001・002 の決まりの赤の形はそれぞれの文を出す", () => {
    // heldInRoute：赤の形
    expect(heldInRoute(ROLE_OLD)).toEqual([7]);
    expect(heldInRoute(OPEN_OLD)).toEqual([6]);
    const brace = [
      "let release: () => void = () => undefined;",
      "await page.route(/x/, async (r) => {",
      "  await new Promise<void>((done) => { release = done; });",
      "  await r.fulfill({});",
      "});",
    ].join("\n");
    expect(heldInRoute(brace)).toEqual([3]);
    const paren = brace.replace("{ release = done; }", "(release = done)");
    expect(heldInRoute(paren)).toEqual([3]);
    // heldInRoute：緑の形
    expect(heldInRoute(ROLE_OK)).toEqual([]);
    expect(heldInRoute(OPEN_OK)).toEqual([]);
    const green = [
      "let last: unknown = null;",
      "let n = 0;",
      "let open!: () => void;",
      "const gate = new Promise<void>((r) => (open = r));",
      "await context.route(/x/, async (r) => {",
      "  n += 1;",
      "  last = r.request().postDataJSON();",
      "  let inner = () => {};",
      "  inner = () => undefined;",
      "  await gate;",
      "  await r.fulfill({});",
      "});",
      "// await page.route(/y/, (r) => new Promise((res) => (open = res)));",
    ].join("\n");
    expect(heldInRoute(green)).toEqual([]);
    // checkRole：緑と赤
    expect(checkRole(ROLE_OK)).toEqual([]);
    expect(checkRole(ROLE_OLD)).toEqual([
      "放す約束（const … = gate();）が無い",
      "手当ての中で放す関数を外の名前に入れている",
    ]);
    expect(checkRole(ROLE_OK.replace(/ {2}await expect\.poll[^\n]*\n/, ""))).toEqual([
      "役の口の問い合わせが届いたことを poll で待っていない",
    ]);
    expect(checkRole(ROLE_OK.replace("    asked += 1;\n", ""))).toEqual(["poll で読む名前を手当ての中で数えていない"]);
    expect(checkRole(ROLE_OK.replace("    await held.wait;\n", ""))).toEqual(["手当ての中で放す約束を待っていない"]);
    const lateGate = ROLE_OK.replace("  const held = gate();\n", "").replace(
      "  const me =",
      "  const held = gate();\n  const me =",
    );
    expect(checkRole(lateGate)).toEqual(["放す約束を口を止めた後に作っている"]);
    const earlyOpen = ROLE_OK.replace("  held.open();\n", "").replace(
      "  await mark(page);\n",
      "  held.open();\n  await mark(page);\n",
    );
    expect(checkRole(earlyOpen)).toEqual(["印 → 届いた数を poll → 放す → 答えを待つ の順でない"]);
    expect(checkRole(ROLE_OK.replace("  await me;\n", ""))).toEqual(["役の口の答えを待っていない"]);
    // checkOpenApp：緑と赤
    expect(checkOpenApp(OPEN_OK)).toEqual([]);
    expect(checkOpenApp(OPEN_OLD)).toEqual([
      "放す約束（const … = gate();）が無い",
      "手当ての中で放す関数を外の名前に入れている",
    ]);
    expect(checkOpenApp(OPEN_OK.replace("      await held.wait;\n", ""))).toEqual([
      "手当ての中で放す約束を待っていない",
    ]);
    expect(checkOpenApp(OPEN_OK.replace("answer: () => held.open()", "answer: () => undefined"))).toEqual([
      "answer が放す約束を放さない",
    ]);
    // 本体が無い ID は空
    expect(bodyOf(ROLE_OK, "K1341-UI-999")).toBe("");
    expect(fnOf(OPEN_OK, "nothing")).toBe("");
  });
});
