// K-1353「試験が作り物の口の答えを、前の頼みが口に着いたことを確かめずに替える」を止める試験（字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K1353-SWAP-…）は 11_tickets/K-1353.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 揺れの形（段 v1.0.1 の全部の CI 46242619113 の K317-UI-014・K-450 の f5f776b8a7 と同じ類）:
//   操作（押す）→ 前の操作の後と同じ確かめ（同じ字の箱）→ 口の答えを替える
//   同じ確かめは、今の操作の答えを待たずにすぐ通る。前の頼みが替えた後に口へ着くと、新しい答えを受けて数と字がずれる。
// 止める決まり：操作の後に、口の答え（作り物の on.* ・答えの列・route/unroute・queue/script/hold・route の中で読む let）を替えるなら、
//   その間に「頼みが着いた」確かめ（expect.poll・waitForRequest/Response/Event・記録の同期の expect）か、
//   1 つ前の操作の後に無かった確かめ（await expect）が要る。
// 限り：操作が口を呼ぶかは字では分からない。操作の後にまったく確かめが無いまま替える形（小窓を開くだけの押し など）は止めない
//   （数えるだけで unconfirmed に返す。切る段で全部を 1 つずつ読み、どれも替える口を呼ばない操作だった・チケットの「CI が拾わなかった訳」）。
//   1 つ前の操作の後に無い確かめを 1 行足せば通る（もともと通る確かめを足す抜け道は、字では見分けられない。精査が読む）。
//   同じ行が for の中で回る形の回り込みも数えない（行の字が同じでも、回ごとに違う字を確かめるため）。
//   locator の fill（打つ）そのものは操作に数えない（打つだけでは口を呼ばない。その後の替え方は 1 つ前の操作に結んで読む）。
//   ただし await nameBox(page).fill(…) のように自分の関数で始まる文は、関数で包んだ操作として数える。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const TESTS = join(ROOT, "apps", "web", "tests");

type Finding = { file: string; line: number; action: number; swap: string };
type Scan = { findings: Finding[]; unconfirmed: Finding[]; tests: number };

// 操作：画面を押す・選ぶ・開く（関数で包んだ操作 await openX(page) も操作に数える。locator の fill は数えない）
const ACTION =
  /\.(click|dblclick|press|check|uncheck|setChecked|selectOption|setInputFiles|tap|dispatchEvent|submit)\(|\b\w+\.(goto|reload|goBack|goForward)\(|^await (?!expect\b)[a-z]\w*\(/;
// 頼みが着いた確かめ：記録を待つ・頼みと答えを待つ・記録の同期の expect
const CONFIRM = /expect\.poll\(|\.waitForRequest\(|\.waitForResponse\(|\.waitForEvent\(|^expect\(/;
const UI = /^await expect\(/;
const NOT_MOCK = /^(page|pg|p\.page|document|window|globalThis|process|const|let|var|return)\b/;
// 答えを替える：作り物の持ち物への代入・route と unroute・答えの列や Map を替える呼び出し
const SWAP_PROP = /^([a-z]\w*(?:\.\w+)+)\s*(?:=(?!=)|\+\+|--)/;
const SWAP_CALL =
  /^(?:(?:const|let)\s+)?(?:\w+\s*=\s*)?(?:await\s+)?[a-z]\w*(?:\.\w+)*\.(?:route|unroute|queue|script|hold|push|unshift|splice)\(/;
const SWAP_MAP =
  /^(?!(?:page|pg|context|url|u|params|searchParams|headers|document|window)\b)[a-z]\w*(?:\.\w+)*\.(?:set|delete|clear)\(/;
const TEST_START = /^(\s*)test(?:\.(?!describe\b)\w+)?\(/;
const NESTED = /=>\s*\{$|^(for|while)\s*\(/;

// route の中で読む let（答えを決める旗）を拾う：let の名前のうち、.route( の後 1,500 字に出る物
function routeFlags(text: string): string[] {
  const lets = [...text.matchAll(/\blet\s+(\w+)\b/g)].map((m) => m[1]!);
  const out = new Set<string>();
  for (const m of text.matchAll(/\.route\(/g)) {
    const seg = text.slice(m.index!, m.index! + 1500);
    for (const n of lets) if (new RegExp(`\\b${n}\\b`).test(seg)) out.add(n);
  }
  return [...out];
}

// 字（' " `）の外の // から後を注記として落とす（字の中の http:// は残す）
function stripComment(line: string): string {
  let q = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (q) {
      if (c === "\\") i++;
      else if (c === q) q = "";
    } else if (c === "'" || c === '"' || c === "`") q = c;
    else if (c === "/" && line[i + 1] === "/") return line.slice(0, i);
  }
  return line;
}

// 行を文にまとめる（; { } で終わるまで）。文の字は空白を詰め、始まりの行の番号を持つ
function statements(lines: string[], from: number, to: number): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  let buf: string[] = [];
  let at = from;
  for (let i = from; i < to; i++) {
    const t = stripComment(lines[i]!).trim();
    if (!t) continue;
    if (!buf.length) at = i + 1;
    buf.push(t);
    if (/[;{}]$/.test(t)) {
      out.push({ text: buf.join(" ").replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")"), line: at });
      buf = [];
    }
  }
  if (buf.length) out.push({ text: buf.join(" "), line: at });
  return out;
}

function isSwapText(t: string, swapFlag: RegExp | null): boolean {
  if (UI.test(t) || CONFIRM.test(t)) return false;
  return (
    (SWAP_PROP.test(t) && !NOT_MOCK.test(t)) || SWAP_CALL.test(t) || SWAP_MAP.test(t) || (swapFlag?.test(t) ?? false)
  );
}

// 1 本の test を順に読む。赤：操作の後の確かめが全部「1 つ前の操作の後の確かめ」と同じまま答えを替える
//   （今の答えが届いたことを示さない）。数えるだけ：操作の後に確かめがまったく無いまま替える（unconfirmed）
function scanBody(file: string, body: { text: string; line: number }[], swapFlag: RegExp | null, out: Scan): void {
  let pending: number | null = null;
  let prevAfter: string[] = [];
  let after: string[] = [];
  let lastUi = "";
  for (const s of body) {
    const t = s.text;
    if (isSwapText(t, swapFlag)) {
      if (pending !== null && after.length && after.every((u) => prevAfter.includes(u)))
        out.findings.push({ file, line: s.line, action: pending, swap: t });
      else if (pending !== null && !after.length)
        out.unconfirmed.push({ file, line: s.line, action: pending, swap: t });
      pending = null;
      continue;
    }
    if (NESTED.test(t)) {
      pending = null;
      prevAfter = [];
      after = [];
      continue;
    }
    if (ACTION.test(t) && !UI.test(t)) {
      const target = /^await (.+)\.click\(\{ force: true \}\);$/.exec(t)?.[1];
      if (target && lastUi === `await expect(${target}).toBeDisabled();`) continue; // 押せない的を押す：口を呼ばない
      pending = s.line;
      prevAfter = after;
      after = [];
      continue;
    }
    if (CONFIRM.test(t)) {
      pending = null;
      continue;
    }
    if (UI.test(t)) {
      after.push(t);
      lastUi = t;
    }
  }
}

export function scanSource(file: string, src: string): Scan {
  const lines = src.split("\n");
  const flags = routeFlags(src);
  const swapFlag = flags.length ? new RegExp(`^(${flags.join("|")})\\s*(?:=(?![=>])|\\+\\+|--)`) : null;
  const out: Scan = { findings: [], unconfirmed: [], tests: 0 };
  for (let i = 0; i < lines.length; i++) {
    const m = TEST_START.exec(lines[i]!);
    if (!m) continue;
    if (/\);\s*$/.test(lines[i]!)) continue; // 1 行で終わる test.use(…) など：本体が無い
    const indent = m[1]!;
    let end = i + 1;
    while (end < lines.length && !new RegExp(`^${indent}\\}\\);\\s*$`).test(lines[end]!)) end++;
    out.tests++;
    scanBody(file, statements(lines, i + 1, end), swapFlag, out);
    i = end;
  }
  return out;
}

function specFiles(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...specFiles(p));
    else if (n.endsWith(".spec.ts")) out.push(p);
  }
  return out.sort();
}

const wrap = (body: string) => `test("X-1 t", async ({ page }) => {\n${body}\n});\n`;

// 揺れた形そのまま（K317-UI-014 の 455〜467 行を縮めた物）
const K317_SHAPE = wrap(`  const m = await mockAuth(page);
  m.on.recover = () => ({ status: 201, body: { data: { result: "failed" } } });
  await ask.click();
  await expect(box(page)).toHaveText(new RegExp(MSG.failed));
  m.on.recover = () => fail(500, "E-PAGE-003", "落ちています");
  await ask.click();
  await expect(box(page)).toHaveText(new RegExp(MSG.failed));
  m.on.recover = () => ({ status: 201, body: { data: { result: "sent" } } });
  await ask.click();
  await expect(ok(page)).toHaveText(new RegExp(MSG.sent));
  expect(m.recovers).toHaveLength(3);`);

describe("K-1353 口の答えを替える前に、前の頼みが着いたかを確かめる", () => {
  it("K1353-SWAP-001 揺れた形（同じ字の箱を確かめた直後に on.* を替える）を、替えた行と操作の行つきで赤にする", () => {
    const r = scanSource("x.spec.ts", K317_SHAPE);
    expect(r.tests).toBe(1);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]).toMatchObject({ line: 9, action: 7 });
    expect(r.findings[0]!.swap).toMatch(/^m\.on\.recover = /);
  });

  it("K1353-SWAP-002 言い回しの違う替え方も同じに赤：unroute・route（本体が { … } の形も）・queue・script・hold・答えの列の push・Map の set／delete／clear・route の中で読む let・入れ子の on・本体が { … } の on。字の中の http:// を注記と読まない", () => {
    const head = `  await go.click();\n  await expect(dlg(page)).toContainText("調子が悪い");\n  await go.click();\n  await expect(dlg(page)).toContainText("調子が悪い");\n`;
    const forms = [
      "  await page.unroute(/\\/api\\/x$/);",
      "  await page.route(/\\/api\\/x$/, (r) => r.abort());",
      '  ss.queue("revoke", err(503, "E-PAGE-003"));',
      '  mk.script("plan", err(409, "E-PLAN-002"));',
      "  open = p.hold();",
      '  e.w.next.push(refuse(409, "E-CONF-003"));',
      "  t.base.on.ticket = () => ({ status: 404 });",
      '  saved.next = () => fail(500, "INTERNAL");',
      "  m.on.save = () => {\n    return bad();\n  };",
      "  await page.route(/\\/api\\/x$/, (r) => {\n    return r.abort();\n  });",
      '  mk.set("getMember", err(403, "FORBIDDEN"));',
      '  mk.pages.delete("p1");',
      "  m.drafts.clear();",
    ];
    for (const f of forms) {
      const r = scanSource("x.spec.ts", wrap(head + f + "\n  await go.click();"));
      expect(r.findings, f).toHaveLength(1);
    }
    const flag = `let mode = "fail";\nawait page.route(/\\/api\\/x$/, (r) => r.fulfill({ status: mode === "fail" ? 503 : 200 }));\n`;
    const r = scanSource("x.spec.ts", flag + wrap(head + '  mode = "ok";\n  await go.click();'));
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]!.swap).toBe('mode = "ok";');
    const url = `  await page.goto("http://127.0.0.1:3000/a"); // 開く\n  await expect(x).toHaveText("a");\n  await go.click();\n  await expect(x).toHaveText("a");\n  m.on.y = () => z();`;
    const u = scanSource("x.spec.ts", wrap(url));
    expect(u.findings.map((f) => [f.line, f.action])).toEqual([[6, 4]]);
  });

  it("K1353-SWAP-003 着いたことを確かめてから替える形は通す：expect.poll・waitForRequest・waitForResponse・記録の同期の expect・1 つ前の操作の後に無い確かめ（別の字から元の字に戻る形も）・押せない的を押す・確かめの無い押しの後（数えるだけ）", () => {
    const confirms = [
      "  await expect.poll(() => m.recovers.length).toBe(2);",
      "  await page.waitForRequest(/recover/);",
      "  await page.waitForResponse(/recover/);",
      "  expect(m.recovers).toHaveLength(2);",
      '  await expect(dlg(page)).toContainText("頼みました");',
    ];
    for (const c of confirms) {
      const body = `  await ask.click();\n  await expect(box(page)).toHaveText("送れませんでした");\n  await ask.click();\n  await expect(box(page)).toHaveText("送れませんでした");\n${c}\n  m.on.recover = () => sent();\n  await ask.click();`;
      expect(scanSource("x.spec.ts", wrap(body)).findings, c).toEqual([]);
    }
    const disabled = `  await bar.click();\n  await expect(bar).toContainText("50 件");\n  await expect(last).toBeDisabled();\n  await last.click({ force: true });\n  await expect(bar).toContainText("50 件");\n  b.on.preview = () => bad();\n  await go.click();`;
    expect(scanSource("x.spec.ts", wrap(disabled)).findings).toEqual([]);
    const noWait = `  await openMenu.click();\n  m.on.save = () => bad();\n  await save.click();`;
    const nw = scanSource("x.spec.ts", wrap(noWait));
    expect(nw.findings).toEqual([]);
    expect(nw.unconfirmed.map((f) => f.line)).toEqual([3]);
    const back = `  await a.click();\n  await expect(x).toHaveText("A");\n  await b.click();\n  await expect(x).toHaveText("B");\n  await a.click();\n  await expect(x).toHaveText("A");\n  m.on.y = () => z();\n  await a.click();`;
    expect(scanSource("x.spec.ts", wrap(back)).findings).toEqual([]);
  });

  it("K1353-SWAP-004 test.describe の中の字下げした test も 1 本ずつ数え、入れ子の関数（=> {）と for の中は数え直す。1 行で終わる test.use の後の関数を test と読まない", () => {
    const pre = `test.use({ locale: "ja-JP" });\nasync function helper() {\n  await go.click();\n  await expect(x).toHaveText("a");\n  await go.click();\n  await expect(x).toHaveText("a");\n  m.on.y = () => z();\n}\n`;
    const src =
      pre +
      `test.describe("d", () => {\n  test("X-2 a", async ({ page }) => {\n    await go.click();\n    await expect(x).toHaveText("a");\n    await go.click();\n    await expect(x).toHaveText("a");\n    m.on.y = () => z();\n  });\n  test("X-3 b", async ({ page }) => {\n    await go.click();\n    await expect(x).toHaveText("a");\n    for (const c of ["1", "2"]) {\n      m.on.y = () => z(c);\n      await go.click();\n      await expect(x).toHaveText(msg(c));\n    }\n  });\n});\n`;
    const r = scanSource("x.spec.ts", src);
    expect(r.tests).toBe(2);
    expect(r.findings.map((f) => f.line)).toEqual([15]);
  });

  it("K1353-SWAP-005 apps/web/tests の全部の *.spec.ts で、この形が 0 か所（読んだファイル 250 本以上・test 3,000 本以上。何も読まない回を止める下限で、本線の版の 297 本でも通る）", () => {
    const files = specFiles(TESTS);
    let tests = 0;
    const all: string[] = [];
    for (const f of files) {
      const r = scanSource(relative(ROOT, f), readFileSync(f, "utf8"));
      tests += r.tests;
      for (const x of r.findings) all.push(`${x.file}:${x.line}（操作 ${x.action} 行の後）${x.swap}`);
    }
    expect(files.length).toBeGreaterThanOrEqual(250);
    expect(tests).toBeGreaterThanOrEqual(3000);
    expect(all, "前の頼みが着いたかを確かめずに口の答えを替えている").toEqual([]);
  });

  it("K1353-SWAP-006 直した 5 か所：答えを替える直前に、前の頼みが着いた数を待ち、期待（口の数・字）は前のまま", () => {
    const read = (p: string) => readFileSync(join(TESTS, p), "utf8");
    const k317 = read("k/k317-login-passkey.spec.ts");
    expect(k317).toMatch(
      /await expect\.poll\(\(\) => m\.recovers\.length\)\.toBe\(2\);\n\s+m\.on\.recover = \(\) => \(\{ status: 201, body: \{ data: \{ result: "sent" \} \} \}\);/,
    );
    expect(k317).toMatch(
      /new RegExp\(MSG\.sent\)\);\n\s+await expect\.poll\(\(\) => m\.recovers\)\.toHaveLength\(3\);\n\}\);/,
    );
    const k452 = read("k/k452-links.spec.ts");
    expect(k452).toMatch(
      /await expect\.poll\(\(\) => l\.adds\.length\)\.toBe\(5\);\n\s+l\.on\.add = \(\) => forbidden\(\);/,
    );
    expect(k452).toMatch(/await expect\.poll\(\(\) => l\.adds\.length\)\.toBe\(7\);/);
    const k842 = read("k/k842-sessions.spec.ts");
    expect(k842).toMatch(/await expect\.poll\(\(\) => aborted\)\.toBe\(1\);\n\s+await page\.unroute\(/);
    expect(k842).toMatch(/aborted \+= 1;/);
    expect(k842).toMatch(/K842-UI-013[\s\S]*?await expect\.poll\(\(\) => ss\.count\("revoke"\)\)\.toBe\(2\);/);
    const k449 = read("k/k449-versions.spec.ts");
    expect(k449).toMatch(
      /const reads = m\.ticketReads;\n\s+await openVersions\(page, "\?from=99"\);[\s\S]{0,400}?await expect\.poll\(\(\) => m\.ticketReads\)\.toBeGreaterThan\(reads\);\n\s+m\.api\.on\.ticket = /,
    );
    const k874 = read("k/k874-guest-invite.spec.ts");
    expect(k874).toMatch(
      /await expect\.poll\(\(\) => mk\.reads\.guests\)\.toBe\(2\);\n\s+mk\.on\.guests = \(\) => err\(403, "FORBIDDEN"\);/,
    );
  });
});
