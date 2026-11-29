// K-1354「試験が、測る物が画面に出たのを待たずに、ページの中で寸法・見た目を測る」を止める試験（字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K1354-MEAS-…）は 11_tickets/K-1354.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 揺れの形（段 v1.0.1 の全部の CI 46247659871 の K317-UI-025・k317-login-passkey.spec.ts:965「status 幅 1440：帯の幅 null」）:
//   開く（操作）→ すぐ page.evaluate の中で document.querySelector(".k-status-strip") の getBoundingClientRect を測る
//   帯は口の答えの後に出るので、答えが遅い回は「まだ無い」を測って null になる。
// 止める決まり：ページの中で 1 つの要素（querySelector・page.$eval・page.$）を選び、寸法か見た目
//   （getBoundingClientRect・getComputedStyle・offset/client/scroll の幅・高さ・位置・.style）を読むなら、
//   最後の操作の後に、その選び方の字を含む待ち（await expect(…)・waitForSelector・waitFor）が要る。
// 止めすぎない：querySelectorAll・$$eval で「あるもの全部」を見る形（無ければ 0 個として測る）・寸法を読まないページの中の操作
//   （打つ・知らせを送る）・locator の boundingBox／evaluate（Playwright が要素の付くのを待つ）は数えない。
//   無いことが決まりどおりの測り方（狭い幅では枠が無く window で測る など）は、直前の行に
//   「// 測る物が無くてよい：<訳>」を書くと数えない（訳の無い印・もう当たらない印は赤）。
// 限り：自分の関数で包んだ開く操作の中の待ちは字では見えない（関数の中で待っていても、測る前にもう一度待つ形にする）。
//   ページ全体の寸法（document.documentElement の scrollWidth など・選ぶ要素が無い）と、spec の test の外の関数の中の測りは数えない。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const TESTS = join(ROOT, "apps", "web", "tests");

type Hit = { file: string; line: number; selector: string };
type Measure = { hits: Hit[]; marks: { file: string; line: number; reason: string; used: boolean }[]; tests: number };

const PAGE_EVAL = /\b(?:page|pg|p|tab|popup)\.(?:evaluate|\$eval|\$)\(/;
const READS = /getBoundingClientRect|getComputedStyle|\.(?:offset|client|scroll)(?:Width|Height|Top|Left)\b|\.style\b/;
const ONE = [/querySelector\((["'`])(.+?)\1\)/g, /\.\$(?:eval)?\((["'`])(.+?)\1/g];
const WAIT = /\bawait expect\(|\.waitForSelector\(|\.waitFor\(/;
const ACT =
  /\.(?:click|dblclick|press|check|uncheck|setChecked|selectOption|setInputFiles|tap|fill|setViewportSize)\(|\b\w+\.(?:goto|reload|goBack|goForward)\(|^(?:const \w+ = )?await (?!expect\b)[a-z]\w*\(/;
const MARK = /\/\/\s*測る物が無くてよい：(.*)$/;
const OPEN = /^(\s*)test(?:\.(?!describe\b)\w+)?\(/;

// 1 行の字（' " ` の中は残す）から // の後を落とす
const code = (raw: string): string => {
  let inq: string | null = null;
  for (let k = 0; k < raw.length; k += 1) {
    const ch = raw.charAt(k);
    if (inq !== null) {
      if (ch === "\\") k += 1;
      else if (ch === inq) inq = null;
      continue;
    }
    if (ch === "/" && raw.charAt(k + 1) === "/") return raw.slice(0, k);
    if (ch === '"' || ch === "'" || ch === "`") inq = ch;
  }
  return raw;
};

// 括弧の深さを数えて 1 つの文にまとめる（文の始まりの行と、その上の行の印を持つ）
type Stmt = { text: string; line: number; mark: string | null };
function readStmts(rows: string[], first: number, last: number): Stmt[] {
  const got: Stmt[] = [];
  let parts: string[] = [];
  let begin = first;
  let level = 0;
  for (let r = first; r < last; r += 1) {
    const piece = code(rows[r]!).trim();
    if (piece === "") continue;
    if (parts.length === 0) begin = r;
    parts.push(piece);
    for (const ch of piece) level += "([".includes(ch) ? 1 : ")]".includes(ch) ? -1 : 0;
    if (level > 0 || !/[;{}]$/.test(piece)) continue;
    const above = MARK.exec(rows[begin - 1] ?? "");
    got.push({ text: parts.join(" ").replace(/\s+/g, " "), line: begin + 1, mark: above ? above[1]!.trim() : null });
    parts = [];
    level = 0;
  }
  return got;
}

export function scanMeasure(file: string, src: string): Measure {
  const rows = src.split("\n");
  const names = new Map<string, string>();
  for (const m of src.matchAll(/const ([A-Z_][A-Z0-9_]*) = (["'`])((?:(?!\2)[^$\n])+)\2;/g)) names.set(m[1]!, m[3]!);
  const fill = (t: string): string => t.replace(/\$\{([A-Z_][A-Z0-9_]*)\}/g, (all, k: string) => names.get(k) ?? all);
  const res: Measure = { hits: [], marks: [], tests: 0 };
  for (let r = 0; r < rows.length; r += 1) {
    const head = OPEN.exec(rows[r]!);
    if (!head || /\);\s*$/.test(rows[r]!)) continue;
    const close = new RegExp(`^${head[1]}\\}\\);\\s*$`);
    let stop = r + 1;
    while (stop < rows.length && !close.test(rows[stop]!)) stop += 1;
    res.tests += 1;
    let since: string[] = [];
    for (const st of readStmts(rows, r + 1, stop)) {
      const t = fill(st.text);
      const measures = PAGE_EVAL.test(t) && READS.test(t);
      if (measures) {
        const picked = ONE.flatMap((rx) => [...t.matchAll(rx)].map((m) => m[2]!));
        const open = picked.filter((sel) => !since.some((w) => w.includes(sel)));
        if (st.mark !== null) res.marks.push({ file, line: st.line - 1, reason: st.mark, used: open.length > 0 });
        else for (const selector of open) res.hits.push({ file, line: st.line, selector });
      } else if (st.mark !== null) res.marks.push({ file, line: st.line - 1, reason: st.mark, used: false });
      if (WAIT.test(t)) since = [...since, t];
      else if (ACT.test(t) && !measures) since = [];
    }
    r = stop;
  }
  return res;
}

function allSpecs(dir: string): string[] {
  return readdirSync(dir)
    .flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? allSpecs(p) : n.endsWith(".spec.ts") ? [p] : [];
    })
    .sort();
}

const one = (body: string): string => `test("X-1 t", async ({ page }) => {\n${body}\n});\n`;

// 揺れた形（K317-UI-025 の 942〜965 行を縮めた物）
const K317_SHAPE = one(`  await open(page, local(baseURL), w);
  const r = await page.evaluate(() => {
    const strip = document.querySelector(".k-status-strip");
    return { strip: strip ? Math.round(strip.getBoundingClientRect().width) : null };
  });
  if (st === "status" && r.strip !== w) bad.push("帯の幅");`);

describe("K-1354 ページの中で測る前に、測る物が出たのを待つ", () => {
  it("K1354-MEAS-001 揺れた形（開いてすぐ querySelector の getBoundingClientRect を測る）を、測った行と選び方つきで赤にする", () => {
    const r = scanMeasure("x.spec.ts", K317_SHAPE);
    expect(r.tests).toBe(1);
    expect(r.hits).toEqual([{ file: "x.spec.ts", line: 3, selector: ".k-status-strip" }]);
  });

  it("K1354-MEAS-002 言い回しの違う測り方も同じに赤：getComputedStyle・offsetWidth・scrollTop・.style・page.$eval・page.$・定数を埋めた選び方・操作の後に待ちが前にしか無い形", () => {
    const forms = [
      '  const v = await page.evaluate(() => getComputedStyle(document.querySelector(".k-band")!).color);',
      '  const v = await page.evaluate(() => (document.querySelector(".k-band") as HTMLElement).offsetWidth);',
      '  const v = await page.evaluate(() => document.querySelector(".k-band")!.scrollTop);',
      '  await page.evaluate(() => { (document.querySelector(".k-band") as HTMLElement).style.width = "1px"; });',
      '  const v = await page.$eval(".k-band", (e) => e.getBoundingClientRect().width);',
      '  const v = await (await page.$(".k-band"))!.evaluate((e) => (e as HTMLElement).offsetHeight);',
      "  const v = await page.evaluate(() => document.querySelector(`${BAND}`)!.getBoundingClientRect().width);",
    ];
    for (const f of forms) {
      const src = `const BAND = ".k-band";\n` + one(`  await open(page);\n${f}`);
      expect(
        scanMeasure("x.spec.ts", src).hits.map((h) => h.selector),
        f,
      ).toEqual([".k-band"]);
    }
    const stale = one(
      '  await expect(page.locator(".k-band")).toBeVisible();\n  await page.getByRole("button", { name: "次" }).click();\n  const v = await page.evaluate(() => document.querySelector(".k-band")!.getBoundingClientRect().width);',
    );
    expect(scanMeasure("x.spec.ts", stale).hits).toHaveLength(1);
  });

  it("K1354-MEAS-003 止めすぎない：待ってから測る・条件つきの待ち・querySelectorAll と $$eval・寸法を読まない evaluate・locator の boundingBox と evaluate・訳つきの印", () => {
    const ok = [
      '  await expect(page.locator(".k-band")).toBeVisible();\n  const v = await page.evaluate(() => document.querySelector(".k-band")!.getBoundingClientRect().width);',
      '  if (st === "status") await expect(page.locator(".k-band")).toBeVisible();\n  const v = await page.evaluate(() => { const b = document.querySelector(".k-band"); return b ? b.getBoundingClientRect().width : null; });',
      '  await page.waitForSelector(".k-band");\n  const v = await page.evaluate(() => document.querySelector(".k-band")!.getBoundingClientRect().width);',
      '  const v = await page.evaluate(() => [...document.querySelectorAll("button")].map((e) => e.getBoundingClientRect().height));',
      '  const v = await page.$$eval("button", (els) => els.map((e) => e.getBoundingClientRect().height));',
      '  await page.evaluate(() => document.querySelector("textarea")!.dispatchEvent(new Event("paste")));',
      '  const b = await page.locator(".k-band").boundingBox();',
      '  const v = await page.locator(".k-band").evaluate((e) => e.getBoundingClientRect().width);',
      '  // 測る物が無くてよい：狭い幅では枠が無く window で測る\n  const v = await page.evaluate(() => { const c = document.querySelector(".k-frame"); return c ? c.scrollTop : window.scrollY; });',
    ];
    for (const f of ok) {
      const r = scanMeasure("x.spec.ts", one(`  await open(page);\n${f}`));
      expect(r.hits, f).toEqual([]);
    }
    const marked = scanMeasure(
      "x.spec.ts",
      one(
        '  await open(page);\n  // 測る物が無くてよい：狭い幅では枠が無い\n  const v = await page.evaluate(() => { const c = document.querySelector(".k-frame"); return c ? c.scrollTop : window.scrollY; });',
      ),
    );
    expect(marked.marks).toEqual([{ file: "x.spec.ts", line: 3, reason: "狭い幅では枠が無い", used: true }]);
  });

  it("K1354-MEAS-004 印の誤り：訳の無い印・測りの無い所の印・待った後の印（もう当たらない）は used が偽か訳が空として返す", () => {
    const empty = scanMeasure(
      "x.spec.ts",
      one(
        '  await open(page);\n  // 測る物が無くてよい：\n  const v = await page.evaluate(() => document.querySelector(".k-frame")!.scrollTop);',
      ),
    );
    expect(empty.marks.map((m) => m.reason)).toEqual([""]);
    const nothing = scanMeasure(
      "x.spec.ts",
      one("  await open(page);\n  // 測る物が無くてよい：古い印\n  await go.click();"),
    );
    expect(nothing.marks.map((m) => m.used)).toEqual([false]);
    const waited = scanMeasure(
      "x.spec.ts",
      one(
        '  await expect(page.locator(".k-frame")).toBeVisible();\n  // 測る物が無くてよい：古い印\n  const v = await page.evaluate(() => document.querySelector(".k-frame")!.scrollTop);',
      ),
    );
    expect(waited.marks.map((m) => m.used)).toEqual([false]);
    expect(waited.hits).toEqual([]);
  });

  it("K1354-MEAS-005 test.describe の中の字下げした test を 1 本ずつ数え、1 行の test.use の後の関数を test と読まない", () => {
    const src = `test.use({ locale: "ja-JP" });\nconst m = async (page) => page.evaluate(() => document.querySelector(".a")!.scrollTop);\ntest.describe("d", () => {\n  test("X-2 a", async ({ page }) => {\n    await open(page);\n    const v = await page.evaluate(() => document.querySelector(".a")!.scrollTop);\n  });\n  test("X-3 b", async ({ page }) => {\n    await open(page);\n    await expect(page.locator(".a")).toBeAttached();\n    const v = await page.evaluate(() => document.querySelector(".a")!.scrollTop);\n  });\n});\n`;
    const r = scanMeasure("x.spec.ts", src);
    expect(r.tests).toBe(2);
    expect(r.hits.map((h) => h.line)).toEqual([6]);
  });

  it("K1354-MEAS-006 apps/web/tests の全部の *.spec.ts で、待たずに測る所が 0 か所・印は全部訳つきで今も当たる（読んだファイル 250 本以上・test 3,000 本以上）", () => {
    const files = allSpecs(TESTS);
    let tests = 0;
    const bad: string[] = [];
    const marks: string[] = [];
    for (const f of files) {
      const r = scanMeasure(relative(ROOT, f), readFileSync(f, "utf8"));
      tests += r.tests;
      for (const h of r.hits) bad.push(`${h.file}:${h.line} ${h.selector}`);
      for (const m of r.marks) {
        marks.push(`${m.file}:${m.line}`);
        if (!m.reason) bad.push(`${m.file}:${m.line} 印に訳が無い`);
        if (!m.used) bad.push(`${m.file}:${m.line} 印がもう当たらない（消す）`);
      }
    }
    expect(files.length).toBeGreaterThanOrEqual(250);
    expect(tests).toBeGreaterThanOrEqual(3000);
    expect(bad, "測る物が出たのを待たずにページの中で測っている").toEqual([]);
    expect(marks).toEqual([
      "apps/web/tests/screens/clone-chat.spec.ts:609",
      "apps/web/tests/screens/clone-chat.spec.ts:615",
    ]);
  });
});
