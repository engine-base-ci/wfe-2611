#!/usr/bin/env node
// K-1590：CI の 1 段目（変えた所に関わる試験だけ）に流す単体の試験と統合の spec を、差分から機械で選ぶ（字を読むだけ・何も流さない）。
// 使い方：node scripts/ci/ci_select.mjs --base <本線の sha か参照> [--out <json>] [--github-output <file>]
//   --base が無い（手で起こした回など）時は「選ばない」：1 段目の選んだ試験は流さず、2 段目の全部だけが流れる。
// 選び方は ./ci_select/select.mjs（統合）と ./ci_select/discover.mjs（単体）。決められない時は多く流す側に倒す。
// 選び漏れがあっても、2 段目（全部）が必ず流れるので止まる。1 段目は「赤を早く見つける」ための物。
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { changedIds, findTreeTests, isUnitTestFile, mentionTests, relatedSpecs } from "./ci_select/discover.mjs";
import { changedFiles, diffText, git, treeFiles } from "./ci_select/git.mjs";
import { selectSpecs } from "./ci_select/select.mjs";
import { integrationSpecs } from "./ci_select/specs.mjs";

const TIMES = ".github/ci/new-ci/integration-times.tsv";
const SHARD_SEC = 300; // 1 段目の統合の 1 組に入れる目安（秒）
const MAX_SHARDS = 8; // 1 段目の統合の組の上限
const FULL_RATIO = 0.5; // 選んだ統合が全体のこの割合（秒）以上なら、1 段目の統合は省いて 2 段目に任せる
const HUB_SPECS = 20; // これより多くの spec が開く頁（ログインなど）は「通り道」と見て、頁の閉包の当たりを 1 段目に入れない
const SHARED_PAGES = 10; // これより多くの頁の閉包に入るファイル（共有の部品・全体の CSS）は、頁の閉包の当たりを 1 段目に入れない
const SOURCE_RE = /^(apps|packages)\/[^/]+\/.+\.(ts|tsx|mts|mjs)$/;

function fail(msg) {
  process.stderr.write(`ci_select: ${msg}\n`);
  process.exit(2);
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function readTimes(root) {
  const map = new Map();
  for (const line of readFileSync(join(root, TIMES), "utf8").split("\n")) {
    if (line === "") continue;
    const [file, sec] = line.split("\t");
    map.set(file, Number(sec));
  }
  return map;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? 1 : sorted[Math.floor(sorted.length / 2)];
}

/** 選んだ結果を作る。base が無ければ { selected: false }。 */
export function select(root, base) {
  const empty = { unit: [], related: [], integration: [], wide: [], shards: [], why: {} };
  if (!base) return { ...empty, selected: false, quickIntegration: false, note: "本線の参照が渡されていない（選ばない・2 段目の全部だけ）" };
  const mergeBase = git(root, ["merge-base", "HEAD", base]).trim();
  const changes = changedFiles(root, mergeBase);
  const live = changes.filter((c) => c.status !== "D").map((c) => c.path);
  const files = treeFiles(root);
  const why = {};
  const add = (key, reason) => {
    why[key] = [...(why[key] ?? []), reason];
  };

  // 単体：木を読む試験の全部・変えた試験そのもの・変えたファイルの道を字で持つ試験（import でたどれる物は related で vitest が選ぶ）
  const unitFiles = files.filter(isUnitTestFile);
  for (const t of findTreeTests(root, unitFiles)) add(t.file, "木を読む試験");
  for (const p of live) if (isUnitTestFile(p)) add(p, "変えた試験");
  for (const t of mentionTests(root, changes, unitFiles)) add(t.file, `変えたファイルの道を字で持つ（${t.why[0]}）`);
  const unit = Object.keys(why).sort();
  const related = live.filter((p) => SOURCE_RE.test(p) && !isUnitTestFile(p) && !p.startsWith("apps/web/tests/")).sort();

  // 統合：頁の閉包・spec の閉包・道の字・id の字
  const { specs } = integrationSpecs(root, files);
  const untracked = changes.filter((c) => c.status === "?").map((c) => c.path);
  const ids = changedIds(diffText(root, mergeBase, untracked, (p) => readFileSync(join(root, p), "utf8")));
  // 広い側（wide）：関わりがありうる spec の全部。1 段目に流すのは強い関わり（integration）だけ：
  //   spec そのもの・spec の道具を変えた／変えたファイルの道や足し引きした id を spec が字で持つ／
  //   頁の閉包の当たりのうち、変えたファイルが少数の頁だけの物で、その頁を開く spec が少数の物。
  //   通り道の頁（ログインなど）と共有の部品だけで当たる spec は 1 段目に入れない（2 段目の全部で流れる）。
  const sel = selectSpecs({ root, files, changes, specs });
  const specsOfPage = new Map();
  for (const pages of sel.opened.values()) for (const page of pages) specsOfPage.set(page, (specsOfPage.get(page) ?? 0) + 1);
  const pagesOfFile = new Map();
  for (const c of sel.pageClosure.values()) for (const f of c) pagesOfFile.set(f, (pagesOfFile.get(f) ?? 0) + 1);
  const strong = (t) =>
    t.kind !== "page" || ((pagesOfFile.get(t.file) ?? 0) <= SHARED_PAGES && (specsOfPage.get(t.page) ?? 0) <= HUB_SPECS);
  const picked = new Map();
  const wideSet = new Set();
  for (const s of sel.selected) {
    wideSet.add(s.spec);
    if (s.tags.some(strong)) picked.set(s.spec, s.why);
  }
  for (const s of relatedSpecs(root, changes, specs, ids)) {
    wideSet.add(s.spec);
    picked.set(s.spec, [...(picked.get(s.spec) ?? []), ...s.why]);
  }
  const rel = (p) => p.replace(/^apps\/web\/tests\//, "");
  const integration = [...picked.keys()].sort().map(rel);
  const wide = [...wideSet].sort().map(rel);
  for (const [spec, w] of picked) why[spec] = w;

  const times = readTimes(root);
  const fallback = median([...times.values()]);
  const secOf = (list) => list.reduce((n, f) => n + (times.get(f) ?? fallback), 0);
  const all = specs.map(rel);
  const pickedSec = secOf(integration);
  const allSec = secOf(all);
  const tooWide = allSec > 0 && pickedSec / allSec >= FULL_RATIO;
  const quickIntegration = integration.length > 0 && !tooWide;
  const count = quickIntegration ? Math.min(MAX_SHARDS, Math.max(1, Math.ceil(pickedSec / SHARD_SEC))) : 0;
  const note = tooWide
    ? `選んだ統合が全体の ${Math.round((pickedSec / allSec) * 100)}%（${integration.length}/${all.length} 本）：1 段目の統合は省き、2 段目の全部に任せる`
    : `選んだ統合 ${integration.length}/${all.length} 本（見込み ${pickedSec} 秒・${count} 組）。関わりがありうる物は ${wide.length} 本（残りは 2 段目の全部で流れる）`;
  return {
    selected: true,
    changed: changes.length,
    unit,
    related,
    integration,
    wide,
    quickIntegration,
    shards: Array.from({ length: count }, (_, i) => i + 1),
    pickedSec,
    allSec,
    note,
    why,
  };
}

function main() {
  const root = resolve(git(process.cwd(), ["rev-parse", "--show-toplevel"]).trim());
  if (!existsSync(join(root, TIMES))) fail(`秒数の表が無い：${TIMES}`);
  let result;
  try {
    result = select(root, arg("--base"));
  } catch (e) {
    fail(`選べない：${e.message}`);
  }
  const out = arg("--out");
  if (out) writeFileSync(out, JSON.stringify(result, null, 2));
  const gh = arg("--github-output");
  if (gh) {
    appendFileSync(
      gh,
      [
        `quick_unit=${result.selected && (result.unit.length > 0 || result.related.length > 0)}`,
        `quick_integration=${result.quickIntegration}`,
        `shards=${JSON.stringify(result.shards)}`,
        `shard_count=${result.shards.length}`,
        "",
      ].join("\n"),
    );
  }
  console.log(result.note);
  console.log(`変えたファイル ${result.changed ?? 0}・単体 ${result.unit.length} 本（＋関わるソース ${result.related.length}）・統合 ${result.integration.length} 本`);
  for (const f of result.integration) console.log(`  統合 ${f} ← ${(result.why[`apps/web/tests/${f}`] ?? []).slice(0, 2).join("・")}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
