#!/usr/bin/env node
// K-1577：統合の試験のファイル（標準入力・1 行 1 ファイル）を、実測の秒数の表で均した組に割り、--shard 番目の組のファイルを出す。
// 使い方：node scripts/ci/int_split.mjs --times <表.tsv> --total <組の数> --shard <1〜組の数> < ファイルの並び
// 割り方：重い順（同じ重さは名前順）に、その時点で合計が一番軽い組へ入れる。同じ入力なら必ず同じ割り方になる。
//   表に無いファイル（新しく足した試験）は、表の中央の値を重さにして落とさずに割る。表にあって今は無いファイルは使わない。
// 表（.github/ci/new-ci/integration-times.tsv）は CI の回のログから引いた「ファイル<TAB>秒」。引き直し方はチケット K-1577 に書く。
import { readFileSync } from "node:fs";

function fail(msg) {
  process.stderr.write(`int_split: ${msg}\n`);
  process.exit(2);
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function positiveInt(name) {
  const raw = arg(name);
  if (raw === undefined || !/^[0-9]+$/.test(raw) || Number(raw) < 1) fail(`${name} は 1 以上の整数で渡す（今：${raw ?? "無し"}）`);
  return Number(raw);
}

function readTimes(path) {
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    fail(`表を読めない：${path}（${e.message}）`);
  }
  const map = new Map();
  for (const [n, line] of text.split("\n").entries()) {
    if (line.length === 0) continue;
    const [file, sec, ...rest] = line.split("\t");
    if (!file || rest.length > 0 || !/^[0-9]+$/.test(sec ?? "") || Number(sec) < 1) fail(`表の ${n + 1} 行目がおかしい：${line}`);
    map.set(file, Number(sec));
  }
  return map;
}

function median(values) {
  if (values.length === 0) return 1;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function split(files, times, total) {
  const fallback = median([...times.values()]);
  const weighted = [...new Set(files)]
    .map((file) => ({ file, sec: times.get(file) ?? fallback }))
    .sort((a, b) => b.sec - a.sec || (a.file < b.file ? -1 : 1));
  const groups = Array.from({ length: total }, () => ({ sum: 0, files: [] }));
  for (const { file, sec } of weighted) {
    const target = groups.reduce((best, g) => (g.sum < best.sum ? g : best), groups[0]);
    target.files.push(file);
    target.sum += sec;
  }
  return groups.map((g) => [...g.files].sort());
}

function main() {
  const timesPath = arg("--times");
  if (!timesPath) fail("--times <表.tsv> が要る");
  const total = positiveInt("--total");
  const shard = positiveInt("--shard");
  if (shard > total) fail(`--shard は 1〜${total}（今：${shard}）`);
  const files = readFileSync(0, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (files.length === 0) fail("試験のファイルが 1 つも渡されていない");
  const mine = split(files, readTimes(timesPath), total)[shard - 1];
  process.stdout.write(mine.map((f) => `${f}\n`).join(""));
}

if (import.meta.url === `file://${process.argv[1]}`) main();
