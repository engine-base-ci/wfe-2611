// K-1358「時刻を読む道具を 1 つの文で 2 回以上呼び、2 つの時刻が別々の時計の読みになる」を字で止める試験（ブラウザなし・DB なし）。
// テストの名前の頭の行 ID（K1358-CLK-…）は 11_tickets/K-1358.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 揺れの形（K997-J-007・unit-6 の回 46230956842：expected 3600001 to be 3600000）：
//   make({ maintenance_from: at(3600), maintenance_to: at(7200) }) の at が呼ぶたびに Date.now() を読み、2 つが 1 ms ずれる。
// 止める決まり：時刻を返す道具（矢印の式の本体が Date.now()・new Date(…)・new Intl.DateTimeFormat… で始まる・3 項の枝のどれかが new Date(…)）を、
//   1 つの文で 2 回以上、時計の元（道具の最後の引数）を渡さずに呼ぶ形を赤にする。直しは道具に時計の元の引数（既定 Date.now()）を足し、
//   文の前に時計を 1 回読んで（const t0 = Date.now() など）、その文の呼びに全部渡す（期待は変えない）。
// 限り：(1) 文を ; で分けて読む（文の中の矢印の本体も同じ文に数える）(2) 時刻でなく物（行・頭の欄）を返す道具は数えない
//   (3) 2 つの文に分けて読む形（const a = at(1); const b = at(2);）は数えない（精査が読む）
//   (4) 日付だけを返す道具（….slice(0, 10)・Intl.DateTimeFormat）は数えない：日本の 0 時をまたぐずれは、文をまたいで比べる形が多く
//       （期限の行の day(30) を別の文の row の due_on: day(30) と比べる 等）、1 つの文で読み直しても消えない。別の直し（時計を決める）が要る
//   (5) function で宣言した道具・本体が { } の矢印の道具は時刻の道具に数えない（今の木では totp（30 秒刻み）と日付の道具だけ）
//   (6) 道具を通さず、1 つの文で Date.now() を 2 回読む形は数えない（今の木の 24 の文は、どれも 2 つの読みの ms の一致を比べない）
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const DIRS = ["apps/api/test", "apps/web/tests", "apps/web/test", "apps/bridge/test", "packages"];
type Hit = { file: string; line: number; name: string; calls: number };

const HELPER =
  /(?:const|let)\s+(\w+)\s*(?::[^=]+)?=\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*(?::\s*[\w<>[\]| ]+)?\s*=>\s*/g;
const TIME_BODY = /^(?:Date\.now\(\)|new Date\(|new Intl\.DateTimeFormat|\(?[^;]*\?[^;]*:\s*new Date\()/;

function params(src: string): number {
  return src.trim() ? src.split(",").length : 0;
}

/** 時刻を返す道具の名前 → 時計の元の引数の位置（既定が Date.now() の引数。無ければ -1＝どの呼びも自分で時計を読む） */
export function timeHelpers(src: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of src.matchAll(HELPER)) {
    const body = src.slice(m.index! + m[0].length, m.index! + m[0].length + 300).trim();
    if (!TIME_BODY.test(body)) continue;
    const head = body.split(/;\s*\n/)[0]!;
    if (/\.slice\(0,\s*10\)|Intl\.DateTimeFormat/.test(head)) continue; // 日付だけの道具は数えない（限り (4)）
    const ps = m[2]!.trim() ? m[2]!.split(",") : [];
    const base = ps.findIndex((x) => /=\s*Date\.now\(\)/.test(x));
    if (base >= 0 || /Date\.now\(\)|new Date\(\)/.test(body.split(/;\s*\n/)[0]!)) out.set(m[1]!, base);
  }
  return out;
}

/** 文ごとに、時計の元を渡さない時刻の道具の呼びを数え、2 つ以上の文を返す */
export function scanClock(file: string, src: string): Hit[] {
  const hs = timeHelpers(src);
  if (!hs.size) return [];
  const hits: Hit[] = [];
  let pos = 0;
  for (const st of src.split(";")) {
    const at = pos;
    pos += st.length + 1;
    for (const [name, base] of hs) {
      const calls = [...st.matchAll(new RegExp(`(?<![\\w.])${name}\\(([^()]*(?:\\([^()]*\\)[^()]*)*)\\)`, "g"))].filter(
        (c) => base < 0 || params(c[1]!) <= base,
      );
      if (calls.length >= 2)
        hits.push({ file, line: src.slice(0, at + calls[0]!.index!).split("\n").length, name, calls: calls.length });
    }
  }
  return hits;
}

function files(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n === "dist") continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.ts$/.test(n)) out.push(p);
  }
  return out;
}
const testFiles = () =>
  DIRS.flatMap((d) => files(join(ROOT, d)))
    .filter((p) => /\/(test|tests)\//.test(p) && !p.endsWith("k1358-clock-once.test.ts"))
    .map((p) => relative(ROOT, p));

describe("K-1358 時刻は 1 つの文で 1 回だけ読む", () => {
  it("K1358-CLK-001 揺れた形：時刻の道具を 1 つの文で 2 回以上（元を渡さずに）呼ぶと赤。3 項で null を返す道具・Date.now() から引く数の道具・別の道具の本体の中で 2 回呼ぶ形も同じ", () => {
    const src = [
      "const at = (sec: number) => new Date(Date.now() + sec * 1000).toISOString();",
      "const fresh = () => Date.now() - 60_000;",
      "const ago = (sec: number | null) =>",
      "  sec === null ? null : new Date(Date.now() + sec * 1000).toISOString();",
      'it("a", async () => {',
      "  const id = await make({ from: at(3600), to: at(7200) });",
      "  expect(await list(fresh(), fresh())).toEqual([]);",
      "  await insert([ago(1), ago(2)]);",
      "});",
      "const win = (a: number) => ({ from: at(a), to: at(a + 1) });",
    ].join("\n");
    expect(scanClock("x.test.ts", src).map((h) => [h.line, h.name, h.calls])).toEqual([
      [6, "at", 2],
      [7, "fresh", 2],
      [8, "ago", 2],
      [10, "at", 2],
    ]);
  });

  it("K1358-CLK-002 守り：時計の元を渡した呼び・1 回だけの呼び・物を返す道具・時刻でない Date.now（id の字）・日付だけの道具（限り (4)）は赤にしない", () => {
    const src = [
      "const at = (sec: number, now = Date.now()) => new Date(now + sec * 1000).toISOString();",
      "const dev = (id: string) => ({ id, last_seen: new Date(Date.now()).toISOString() });",
      "const uniq = () => `k-${Date.now().toString(36)}`;",
      "const jst = (days = 0) => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);",
      'it("b", async () => {',
      "  const now = Date.now();",
      "  await make({ from: at(3600, now), to: at(7200, now) });",
      "  await make({ from: at(3600) });",
      "  await put([dev('a'), dev('b')], uniq(), uniq(), jst(), jst(1));",
      "});",
    ].join("\n");
    expect(scanClock("y.test.ts", src)).toEqual([]);
  });

  it("K1358-CLK-003 全部の試験のファイル（apps/api/test・apps/web/tests・apps/web/test・apps/bridge/test・packages の test）：読んだファイル 1,000 本以上で、赤 0（直す前の木は 9 ファイル・11 の文）", () => {
    const list = testFiles();
    expect(list.length, "読んだファイル（何も読まない回を止める）").toBeGreaterThanOrEqual(1000);
    const hits = list.flatMap((f) => scanClock(f, readFileSync(join(ROOT, f), "utf8")));
    expect(hits.map((h) => `${h.file}:${h.line} ${h.name}×${h.calls}`)).toEqual([]);
  });

  it("K1358-CLK-004 直した形：揺れた K997-J-007 の文は時計を 1 回だけ読み（const t0 = Date.now() を渡す・K-1324 が本線で入れた形）、道具の時計の元は既定 Date.now() の引数か、渡すだけの引数。期待（from と to の差が 3,600,000 ms）は前のまま", () => {
    const src = readFileSync(join(ROOT, "apps/api/test/features/F12/flow-notice-band.test.ts"), "utf8");
    const j7 = src.slice(src.indexOf('it("K997-J-007'), src.indexOf('it("K997-J-008'));
    expect(j7).toMatch(
      /const (\w+) = Date\.now\(\);[\s\S]*maintenance_from: at\(3600, \1\)[\s\S]*maintenance_to: at\(7200, \1\)/,
    );
    expect(j7).toContain(".toBe(3_600_000)");
    expect(scanClock("flow-notice-band.test.ts", src)).toEqual([]);
  });
});
