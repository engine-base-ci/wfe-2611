// K-1364「日付だけの道具（jst・day・jstDay）が試験の途中で日本の 0 時をまたぐと、文をまたいだ比べが 1 日ずれる」の試験。
//   時計 apps/api/test/jst-clock.ts（試験ごとに今の時刻を 1 回だけ読む）と、試験の中に Date.now() から日本の日を作る形が残っていないことを見る。
//   DB は使わない。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it, vi } from "vitest";
import { clockNow, jstDay } from "./jst-clock.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const CLOCK = "apps/api/test/jst-clock.ts";
const SELF = "apps/api/test/k1364_jst_clock.test.ts";
// Date.now() から日本の日を作る形（9 時間を足す・Intl の Asia/Tokyo で Date.now() を整える）
const RAW_JST = [
  /Date\.now\(\)\s*\+\s*9\s*\*\s*(3600_?000|3_600_000|60\s*\*\s*60\s*\*\s*1000|3600\s*\*\s*1000)/,
  /timeZone:\s*["']Asia\/Tokyo["'][^)]*\)\s*\.format\(\s*new Date\(\s*Date\.now\(\)/,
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

/** Date.now() から日本の日を作る行（注釈の行は数えない）を「<道>:<行>」で */
const rawJstLines = (rel: string, text: string): string[] =>
  text
    .split("\n")
    .flatMap((line, i) =>
      !line.trimStart().startsWith("//") && RAW_JST.some((r) => r.test(line)) ? [`${rel}:${i + 1}`] : [],
    );

describe("K-1364 試験の時計（試験ごとに 1 回だけ今を読む）", () => {
  afterAll(() => {
    vi.useRealTimers();
  });

  it("K1364-CLK-001 日本の 23:59:59 に始まった試験は、途中で 0 時をまたいでも jstDay の日が変わらない（同じ試験の中の前の文と後の文が同じ日）", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-01T14:59:59Z")); // 日本の 2030-01-01 23:59:59（次の試験の始まりの時刻になる）
    expect(new Date(Date.now()).toISOString()).toBe("2030-01-01T14:59:59.000Z");
  });

  it("K1364-CLK-002 （続き）試験の始まりに読んだ時刻が基になり、0 時をまたいで Date.now() が進んでも jstDay(0)・jstDay(30)・clockNow は始まりのまま", () => {
    const startedAt = clockNow();
    expect(startedAt).toBe(Date.parse("2030-01-01T14:59:59Z"));
    const before = [jstDay(), jstDay(30), jstDay(-1)];
    expect(before).toEqual(["2030-01-01", "2030-01-31", "2029-12-31"]);
    vi.setSystemTime(new Date("2030-01-01T15:00:01Z")); // 日本の 2030-01-02 00:00:01（前の作りなら day(30) が 2030-02-01 にずれた）
    expect([jstDay(), jstDay(30), jstDay(-1)]).toEqual(before);
    expect(clockNow()).toBe(startedAt);
  });

  it("K1364-CLK-003 （続き）次の試験は始まりに今を読み直す：0 時をまたいだ後の試験では日本の今日が 2030-01-02", () => {
    expect(clockNow()).toBe(Date.parse("2030-01-01T15:00:01Z"));
    expect(jstDay()).toBe("2030-01-02");
    vi.setSystemTime(new Date("2030-01-31T15:00:00Z")); // 日本の 2030-02-01 00:00:00（次の試験の始まり）
  });

  it("K1364-CLK-004 （続き）月と年の境目：日本の 2030-02-01 00:00:00 に始まった試験の jstDay(0)・(-1)・(29)・(-32)", () => {
    expect([jstDay(0), jstDay(-1), jstDay(29), jstDay(-32)]).toEqual([
      "2030-02-01",
      "2030-01-31",
      "2030-03-02",
      "2029-12-31",
    ]);
  });
});

describe("K-1364 試験の中に Date.now() から日本の日を作る形が無い", () => {
  it("K1364-CLK-005 字の検査が、9 時間を足す 4 つの書き方と Intl の Asia/Tokyo の形を拾い、時計の形・注釈・別の時刻は拾わない", () => {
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
    ].join("\n");
    expect(rawJstLines("x.ts", text)).toEqual(["x.ts:1", "x.ts:2", "x.ts:3", "x.ts:4", "x.ts:5"]);
  });

  it("K1364-CLK-006 本物の木（apps/api/test と packages/*/test の .ts・時計とこの試験を除く 100 本以上）に、Date.now() から日本の日を作る行が 0", () => {
    const files = testFiles().filter((f) => f !== CLOCK && f !== SELF);
    expect(files.length, "何も読まずに緑にしない").toBeGreaterThanOrEqual(100);
    const bad = files.flatMap((f) => rawJstLines(f, readFileSync(join(ROOT, f), "utf8")));
    expect(bad, "日付は apps/api/test/jst-clock.ts の jstDay（試験ごとに今を 1 回だけ読む）から作る").toEqual([]);
  });
});
