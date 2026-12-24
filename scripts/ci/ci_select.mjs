#!/usr/bin/env node
// K-1590：CI の 1 段目（変えた所に関わる試験だけ）に流す単体の試験と統合の spec を、差分から機械で選ぶ（字を読むだけ・何も流さない）。
// 使い方：node scripts/ci/ci_select.mjs --base <本線の sha か参照> [--out <json>] [--github-output <file>]
//   --base が無い（手で起こした回など）時は「選ばない」：1 段目の選んだ試験は流さず、2 段目の全部だけが流れる。
// 選び方は ./ci_select/select.mjs（統合）と ./ci_select/discover.mjs（単体）。決められない時は多く流す側に倒す。
// 選び漏れがあっても、2 段目（全部）が必ず流れるので止まる。1 段目は「赤を早く見つける」ための物。
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  changedIds,
  findTreeTests,
  isUnitTestFile,
  mentionTests,
  relatedSpecs,
  relatedUnitTests,
} from "./ci_select/discover.mjs";
import { changedFiles, diffText, git, treeFiles } from "./ci_select/git.mjs";
import { selectSpecs } from "./ci_select/select.mjs";
import { integrationSpecs } from "./ci_select/specs.mjs";

const TIMES = ".github/ci/new-ci/integration-times.tsv";
const UNIT_TIMES = ".github/ci/new-ci/unit-times.tsv"; // 単体の 1 ファイルの秒数（2 段目の単体の記録から）。無ければ全部を同じ重さ（本数の割合）で見る
const SHARD_SEC = 300; // 1 段目の統合の 1 組に入れる目安（秒）
const MAX_SHARDS = 8; // 1 段目の統合の組の上限
// 選んだ物が全体のこの割合（秒）以上なら、1 段目では省いて 2 段目（全部）に任せる。
//   統合：選んだ spec ÷ 統合の全部。単体：変えたソースに関わる試験（vitest related が流す物の見込み）÷ 単体の全部（K-1597）
const FULL_RATIO = 0.5;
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

function readTimes(root, table = TIMES) {
  const map = new Map();
  if (!existsSync(join(root, table))) return map;
  for (const line of readFileSync(join(root, table), "utf8").split("\n")) {
    if (line === "") continue;
    const [file, sec] = line.split("\t");
    map.set(file, Number(sec));
  }
  return map;
}

/** 選んだ物の秒数が全部の秒数の FULL_RATIO 以上か（全部が 0 なら省かない） */
function tooWideOf(pickedSec, allSec) {
  return allSec > 0 && pickedSec / allSec >= FULL_RATIO;
}

/** 秒数の表（無いファイルは中央の値・表が空なら 1）で並びの秒数を足す関数を作る */
function secBy(times) {
  const fallback = median([...times.values()]);
  return (list) => list.reduce((n, f) => n + (times.get(f) ?? fallback), 0);
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? 1 : sorted[Math.floor(sorted.length / 2)];
}

/** 選んだ結果を作る。base が無ければ { selected: false }。 */
export function select(root, base) {
  const empty = { unit: [], related: [], integration: [], wide: [], shards: [], why: {} };
  if (!base) {
    const note = "本線の参照が渡されていない（選ばない・2 段目の全部だけ）";
    return { ...empty, selected: false, quickIntegration: false, quickRelated: false, note, relatedNote: note };
  }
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
  // 変えたソースに関わる単体（vitest related が流す物の見込み）の秒数が単体の全部の半分以上なら、1 段目では流さない（K-1597）：
  //   広く読まれるソース（エラーの表・契約・migration の生成物など）を変えると重い単体のほぼ全部が 1 組に入り、30 分の上限で切れて 2 段目が流れなかった。
  //   省いた分は 2 段目の単体の全部（12 組）で必ず流れる。変えたソースの並び（related）は残す。
  const relatedTests = relatedUnitTests(root, unitFiles, related);
  const unitSecOf = secBy(readTimes(root, UNIT_TIMES));
  const relatedSec = unitSecOf(relatedTests);
  const unitAllSec = unitSecOf(unitFiles);
  const relatedTooWide = tooWideOf(relatedSec, unitAllSec);
  const quickRelated = related.length > 0 && !relatedTooWide;
  const relatedNote = relatedTooWide
    ? `変えたソースに関わる単体が全体の ${Math.round((relatedSec / unitAllSec) * 100)}%（${relatedTests.length}/${unitFiles.length} 本）：1 段目の「変えたソースに関わる単体の試験」は省き、2 段目の単体の全部に任せる`
    : related.length === 0
      ? "変えたソースが無い：1 段目の「変えたソースに関わる単体の試験」は流す物が無い（2 段目の単体の全部は流れる）"
      : `変えたソースに関わる単体 ${relatedTests.length}/${unitFiles.length} 本（見込み ${Math.round(relatedSec)} 秒）：1 段目で流す`;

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

  const secOf = secBy(readTimes(root));
  const all = specs.map(rel);
  const pickedSec = secOf(integration);
  const allSec = secOf(all);
  const tooWide = tooWideOf(pickedSec, allSec);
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
    quickRelated,
    relatedTests,
    relatedSec,
    unitAllSec,
    relatedNote,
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
        `quick_unit=${result.selected && (result.unit.length > 0 || result.quickRelated)}`,
        `quick_related=${result.quickRelated}`,
        `related_note=${result.relatedNote}`,
        `quick_integration=${result.quickIntegration}`,
        `shards=${JSON.stringify(result.shards)}`,
        `shard_count=${result.shards.length}`,
        "",
      ].join("\n"),
    );
  }
  console.log(result.note);
  if (result.relatedNote !== result.note) console.log(result.relatedNote);
  console.log(`変えたファイル ${result.changed ?? 0}・単体 ${result.unit.length} 本（＋関わるソース ${result.related.length}）・統合 ${result.integration.length} 本`);
  for (const f of result.integration) console.log(`  統合 ${f} ← ${(result.why[`apps/web/tests/${f}`] ?? []).slice(0, 2).join("・")}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
