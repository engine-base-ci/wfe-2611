// K-1364「日付だけの道具（jst・day・jstDay）が試験の途中で日本の 0 時をまたぐと、文をまたいだ比べが 1 日ずれる」の試験。
//   時計 apps/api/test/jst-clock.ts（試験ごとに今の時刻を 1 回だけ読む）と、試験の中に Date.now() から日本の日を作る形が残っていないことを見る。
//   DB は使わない。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { clockNow, jstDay } from "./jst-clock.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const CLOCK = "apps/api/test/jst-clock.ts";
const SELF = "apps/api/test/k1364_jst_clock.test.ts";
// ほかの字の検査の試験で、材料として同じ形を字のまま持つ物（K-1358 の試験の守りの行 K1358-CLK-002 の「日付だけの道具」の字・本線の取り込みで来た）。
//   どれも試験の中の文字の列で、時計を読む行ではない
const FIXTURES = ["apps/api/test/k1358-clock-once.test.ts"];
// Date.now() から日本の日を作る形（9 時間を足す・Intl の Asia/Tokyo で Date.now() を整える）
const NINE_H = String.raw`9\s*\*\s*(3_?600_?000|60\s*\*\s*60\s*\*\s*1000|3600\s*\*\s*1000)`;
const RAW_JST = [
  new RegExp(String.raw`Date\.now\(\)[^;\n]*\+\s*` + NINE_H), // 今に 9 時間を足す（間にほかの足し算があっても）
  new RegExp(NINE_H + String.raw`\s*\+\s*Date\.now\(\)`), // 足す順が逆
  /timeZone:\s*["']Asia\/Tokyo["'][^)]*\)\s*\.format\(\s*new Date\(\s*(Date\.now\(\)|\))/, // Intl で今を整える（行を折った形も・new Date() も）
  /=\s*(Date\.now\(\)|new Date\(\))\s*[,)][^;]*?\+\s*9\s*\*\s*3_?600_?000/, // 既定の引数に今を置き、9 時間を足す
];

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === "node_modules" || n === "generated") return [];
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : [];
  });

const testFiles = (): string[] => {
  const pkgs = readdirSync(join(ROOT, "packages")).map((n) => join(ROOT, "packages", n, "test"));
  const roots = [
    join(ROOT, "apps/api/test"),
    ...pkgs.filter((p) => {
      try {
        return statSync(p).isDirectory();
      } catch {
        return false;
      }
    }),
  ];
  return roots.flatMap(walk).map((p) => relative(ROOT, p));
};

/** Date.now() から日本の日を作る行（注釈の行は数えない）を「<道>:<行>」で。折った形も拾うため、各行から 3 行までをつないだ字に当て、
 *  当たりが始まる行（当たりの頭がその行の中に在る行）だけを拾う */
const rawJstLines = (rel: string, text: string): string[] => {
  const lines = text.split("\n");
  return lines.flatMap((line, i) => {
    if (line.trimStart().startsWith("//")) return [];
    const near = lines.slice(i, i + 3).join(" ");
    const starts = RAW_JST.some((r) => {
      const m = r.exec(near);
      return m !== null && m.index < line.length;
    });
    return starts ? [`${rel}:${i + 1}`] : [];
  });
};

/** その describe の試験を、どれも時刻 at に始める（beforeAll で置き、試験の後に戻す。時計の beforeEach は試験の始まりにこの時刻を読む） */
const startAt = (at: string): void => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(at));
  });
  afterEach(() => {
    vi.setSystemTime(new Date(at));
  });
  afterAll(() => {
    vi.useRealTimers();
  });
};

describe("K-1364 試験の時計：日本の 2030-01-01 23:59:59 に始まる試験", () => {
  startAt("2030-01-01T14:59:59Z");

  it("K1364-CLK-001 途中で日本の 0 時をまたいで Date.now() が進んでも、jstDay()・jstDay(30)・jstDay(-1) は始まりの日のまま（前の文と後の文が同じ日）", () => {
    const before = [jstDay(), jstDay(30), jstDay(-1)];
    expect(before).toEqual(["2030-01-01", "2030-01-31", "2029-12-31"]);
    vi.setSystemTime(new Date("2030-01-01T15:00:01Z")); // 日本の 2030-01-02 00:00:01（前の作りなら day(30) が 2030-02-01 にずれた）
    expect([jstDay(), jstDay(30), jstDay(-1)]).toEqual(before);
  });

  it("K1364-CLK-002 基の時刻は試験の始まりの時刻（部品を読んだ時刻ではない）で、試験の中で Date.now() が進んでも clockNow は替わらない", () => {
    expect(clockNow()).toBe(Date.parse("2030-01-01T14:59:59Z"));
    vi.setSystemTime(new Date("2030-01-01T15:00:01Z"));
    expect(clockNow()).toBe(Date.parse("2030-01-01T14:59:59Z"));
  });
});

describe("K-1364 試験の時計：日本の 2030-01-02 00:00:01 に始まる試験", () => {
  startAt("2030-01-01T15:00:01Z");

  it("K1364-CLK-003 0 時をまたいだ後に始まる試験は、始まりに今を読み直す：clockNow がその時刻・jstDay() が 2030-01-02", () => {
    expect(clockNow()).toBe(Date.parse("2030-01-01T15:00:01Z"));
    expect(jstDay()).toBe("2030-01-02");
  });
});

describe("K-1364 試験の時計：日本の 2030-02-01 00:00:00 に始まる試験（月と年の境目）", () => {
  startAt("2030-01-31T15:00:00Z");

  it("K1364-CLK-004 jstDay(0)・(-1)・(29)・(-32) が 2030-02-01・2030-01-31・2030-03-02・2029-12-31", () => {
    expect([jstDay(0), jstDay(-1), jstDay(29), jstDay(-32)]).toEqual([
      "2030-02-01",
      "2030-01-31",
      "2030-03-02",
      "2029-12-31",
    ]);
  });
});

describe("K-1364 試験の中に Date.now() から日本の日を作る形が無い", () => {
  it("K1364-CLK-005 字の検査が、9 時間を足す書き方（4 つの書き方・間にほかの足し算・逆の順・既定の引数）と Intl の Asia/Tokyo の形（折った形・new Date()）を拾い、時計の形・注釈・別の時刻は拾わない", () => {
    const text = [
      "const a = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);",
      "const b = new Date(Date.now() + 9 * 3600000 + 3 * 86400_000);",
      "const c = Date.now() + 9 * 60 * 60 * 1000;",
      "const d = Date.now() + 9 * 3600 * 1000;",
      'const e = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date(Date.now() + 1 * 86_400_000));',
      "const g = jstDay(3);",
      "// new Date(Date.now() + 9 * 3600_000) は使わない",
      "const h = new Date(clockNow() + 9 * 3600_000);",
      "const i = Date.now() + 9 * 86_400_000;",
      "const j = new Date(Date.now() + 3 * 86400_000 + 9 * 3600_000);",
      "const k = 9 * 3600_000 + Date.now();",
      'const l = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(',
      "  new Date(Date.now() - 86_400_000),",
      ");",
      "const m = (days = 0, base = Date.now()) =>",
      "  new Date(base + 9 * 3600_000 + days * 86400_000);",
      'const n = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());',
    ].join("\n");
    expect(rawJstLines("x.ts", text)).toEqual([
      "x.ts:1",
      "x.ts:2",
      "x.ts:3",
      "x.ts:4",
      "x.ts:5",
      "x.ts:10",
      "x.ts:11",
      "x.ts:12",
      "x.ts:15",
      "x.ts:17",
    ]);
  });

  it("K1364-CLK-006 本物の木（apps/api/test と packages/*/test の .ts・時計とこの試験と材料の字を持つ字の検査の試験を除く 100 本以上）に、Date.now() から日本の日を作る行が 0", () => {
    const files = testFiles().filter((f) => f !== CLOCK && f !== SELF && !FIXTURES.includes(f));
    expect(files.length, "何も読まずに緑にしない").toBeGreaterThanOrEqual(100);
    const bad = files.flatMap((f) => rawJstLines(f, readFileSync(join(ROOT, f), "utf8")));
    expect(bad, "日付は apps/api/test/jst-clock.ts の jstDay（試験ごとに今を 1 回だけ読む）から作る").toEqual([]);
  });
});
