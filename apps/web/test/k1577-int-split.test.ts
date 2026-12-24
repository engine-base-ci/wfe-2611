// K-1577：統合の試験のファイルを、実測の秒数で均した組に割る台本（scripts/ci/int_split.mjs）の試験。
// 見ること：どのファイルも必ずちょうど 1 つの組に入る（試験を減らさない）・同じ入力なら同じ割り方・重い物が 1 つの組に固まらない・
//   表に無い新しいファイルも落とさない・入力がおかしい時は 0 で終わらない。
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const SCRIPT = join(ROOT, "scripts/ci/int_split.mjs");
const TIMES = join(ROOT, ".github/ci/new-ci/integration-times.tsv");
const dir = mkdtempSync(join(tmpdir(), "k1577-"));

function split(files: readonly string[], times: string, total: number, shard: number): string[] {
  const out = execFileSync("node", [SCRIPT, "--times", times, "--total", String(total), "--shard", String(shard)], {
    input: files.join("\n") + "\n",
    encoding: "utf8",
  });
  return out.split("\n").filter((l) => l.length > 0);
}

function timesFile(rows: Readonly<Record<string, number>>): string {
  const p = join(dir, `t-${Object.keys(rows).length}-${Math.random().toString(36).slice(2)}.tsv`);
  writeFileSync(
    p,
    Object.entries(rows)
      .map(([f, s]) => `${f}\t${s}\n`)
      .join(""),
  );
  return p;
}

describe("K-1577 統合の試験の組の割り方", () => {
  const rows = {
    "a.spec.ts": 300,
    "b.spec.ts": 200,
    "c.spec.ts": 100,
    "d.spec.ts": 100,
    "e.spec.ts": 100,
    "f.spec.ts": 100,
  };
  const files = Object.keys(rows);

  it("K1577-SP-001 どのファイルもちょうど 1 つの組に入る", () => {
    const t = timesFile(rows);
    const all = [1, 2, 3].flatMap((k) => split(files, t, 3, k));
    expect([...all].sort()).toEqual([...files].sort());
  });

  it("K1577-SP-002 実測の秒数で均す（重い物を別の組に分け、組の合計の差を小さくする）", () => {
    const t = timesFile(rows);
    const sums = [1, 2, 3].map((k) => split(files, t, 3, k).reduce((n, f) => n + rows[f as keyof typeof rows], 0));
    expect(Math.max(...sums)).toBe(300);
    expect(Math.min(...sums)).toBe(300);
    const withA = [1, 2, 3].find((k) => split(files, t, 3, k).includes("a.spec.ts"));
    const withB = [1, 2, 3].find((k) => split(files, t, 3, k).includes("b.spec.ts"));
    expect(withA).not.toBe(withB);
  });

  it("K1577-SP-003 入力の並びが違っても同じ割り方になる", () => {
    const t = timesFile(rows);
    const rev = [...files].reverse();
    for (const k of [1, 2, 3]) expect(split(rev, t, 3, k)).toEqual(split(files, t, 3, k));
  });

  it("K1577-SP-004 表に無い新しいファイルも落とさず、どれかの組に入れる", () => {
    const t = timesFile(rows);
    const more = [...files, "new1.spec.ts", "new2.spec.ts"];
    const all = [1, 2, 3].flatMap((k) => split(more, t, 3, k));
    expect([...all].sort()).toEqual([...more].sort());
  });

  it("K1577-SP-005 表にあって今は無いファイルは流す物に入れない", () => {
    const t = timesFile({ ...rows, "gone.spec.ts": 999 });
    const all = [1, 2, 3].flatMap((k) => split(files, t, 3, k));
    expect(all).not.toContain("gone.spec.ts");
    expect(all.length).toBe(files.length);
  });

  it.each([
    ["組の番号が範囲の外", ["--total", "3", "--shard", "4"]],
    ["組の番号が 0", ["--total", "3", "--shard", "0"]],
    ["組の数が数でない", ["--total", "x", "--shard", "1"]],
    ["引数が足りない", ["--total", "3"]],
  ])("K1577-SP-006 %s は 0 で終わらない", (_name, args) => {
    const t = timesFile(rows);
    const r = spawnSync("node", [SCRIPT, "--times", t, ...args], { input: files.join("\n") + "\n", encoding: "utf8" });
    expect(r.status).not.toBe(0);
    expect(r.stderr.length).toBeGreaterThan(0);
  });

  it("K1577-SP-007 ファイルが 1 つも渡されない時・表が読めない時・表の行がおかしい時は 0 で終わらない", () => {
    const t = timesFile(rows);
    const empty = spawnSync("node", [SCRIPT, "--times", t, "--total", "3", "--shard", "1"], {
      input: "\n",
      encoding: "utf8",
    });
    expect(empty.status).not.toBe(0);
    const noTable = spawnSync("node", [SCRIPT, "--times", join(dir, "none.tsv"), "--total", "3", "--shard", "1"], {
      input: "a.spec.ts\n",
      encoding: "utf8",
    });
    expect(noTable.status).not.toBe(0);
    const bad = join(dir, "bad.tsv");
    writeFileSync(bad, "a.spec.ts\tabc\n");
    const badRow = spawnSync("node", [SCRIPT, "--times", bad, "--total", "3", "--shard", "1"], {
      input: "a.spec.ts\n",
      encoding: "utf8",
    });
    expect(badRow.status).not.toBe(0);
  });

  it("K1577-SP-008 本物の表：20 組に割ると、一番重い組と一番軽い組の差が、一番重いファイル 1 本ぶんより小さい", () => {
    const table = readFileSync(TIMES, "utf8")
      .split("\n")
      .filter((l) => l.length > 0)
      .map((l) => l.split("\t"));
    const sec = new Map(table.map(([f, s]) => [f as string, Number(s)]));
    const real = [...sec.keys()];
    expect(real.length).toBeGreaterThan(300);
    const groups = Array.from({ length: 20 }, (_, i) => split(real, TIMES, 20, i + 1));
    expect(groups.flat().sort()).toEqual([...real].sort());
    const sums = groups.map((g) => g.reduce((n, f) => n + (sec.get(f) ?? 0), 0));
    const heaviest = Math.max(...sec.values());
    expect(Math.max(...sums) - Math.min(...sums)).toBeLessThan(heaviest);
  });

  it("K1577-SP-009 ci.yml の統合の組の数と integration.sh に渡す組の数が同じ", () => {
    const yml = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
    const block = yml.slice(yml.indexOf("\n  integration:"), yml.indexOf("\n  security:"));
    const matrix = /shard: \[([0-9, ]+)\]/.exec(block);
    const total = /SHARDS: ['"]?(\d+)['"]?/.exec(block);
    expect(matrix).not.toBeNull();
    expect(total).not.toBeNull();
    const nums = (matrix?.[1] ?? "").split(",").map((s) => Number(s.trim()));
    expect(nums).toEqual(Array.from({ length: Number(total?.[1]) }, (_, i) => i + 1));
  });
});
