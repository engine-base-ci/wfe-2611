// K-1590 CI の 1 段目に流す試験を選ぶ：木を見る単体の試験・関わりそうな統合の spec・変えたファイルの道を字で持つ試験の見つけ方（字を読むだけ）。
// spec が呼ぶ台本の拾い方は ./specs.mjs（ここから出し直す）。
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, normalize, posix } from "node:path";

import { importsOf } from "./routes.mjs";

export { extractSpecCommands } from "./specs.mjs";

/** vitest.config.ts の test.include と同じ形（packages/<名>/(src|test)・apps/<名>/(src|test) の下の *.test.ts） */
const UNIT_RE = /^(packages|apps)\/[^/]+\/(src|test)\/(.+\/)?[^/]+\.test\.ts$/;
export function isUnitTestFile(p) {
  return UNIT_RE.test(p) && !p.split("/").includes("node_modules");
}

/**
 * 木を読む印：一覧を作る（readdirSync・opendirSync・readdir(・globSync・glob の import）か、子の命令を流す（child_process）。
 * 製品の動きを見る試験はこれらを使わない（使えば木か外の命令の様子で赤になりうる）。
 */
export const TREE_MARKS = [
  { name: "readdirSync", re: /\breaddirSync\s*\(/ },
  { name: "readdir", re: /\breaddir\s*\(/ },
  { name: "opendirSync", re: /\bopendirSync\s*\(/ },
  { name: "globSync", re: /\bglobSync\s*\(/ },
  { name: "glob", re: /from\s+["'](fast-glob|glob|tinyglobby)["']/ },
  { name: "child_process", re: /["'](node:)?child_process["']/ },
];

/** 相対の import（import … from "./x"・export … from "../y"・import("./z")）の道 */
const IMPORT_RE = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)["'](\.{1,2}\/[^"']+)["']/g;
const EXTS = ["", ".ts", ".tsx", ".mts", ".mjs", ".js", "/index.ts", "/index.tsx", "/index.mjs", "/index.js"];

/** 相対の import の先を repo からの道にする（.js と書いて .ts を指す形も読む）。無ければ null */
export function resolveImport(root, fromRel, spec) {
  const base = posix.normalize(posix.join(posix.dirname(fromRel), spec));
  const stems = [base];
  const m = /\.(m?js)$/.exec(base);
  if (m) stems.push(base.slice(0, -m[0].length));
  for (const stem of stems) {
    for (const ext of EXTS) {
      const p = `${stem}${ext}`;
      const abs = join(root, p);
      if (existsSync(abs) && statSync(abs).isFile()) return p;
    }
  }
  return null;
}

function readRel(root, rel) {
  return readFileSync(join(root, rel), "utf8");
}

/** 試験の道具の置き場か（test・tests・__tests__ の下）。製品のソース（src など）はたどらない：製品が子の命令を使うのは製品の動き */
export function isTestSupport(p) {
  return p.split("/").some((seg) => seg === "test" || seg === "tests" || seg === "__tests__");
}

/** rel から相対の import でたどれる試験の道具（node_modules の外・isTestSupport の物だけ・自分を含む）。cache は道 → 字 */
export function localClosure(root, rel, cache = new Map()) {
  const seen = new Set();
  const stack = [rel];
  while (stack.length > 0) {
    const cur = stack.pop();
    if (seen.has(cur)) continue;
    seen.add(cur);
    if (!cache.has(cur)) cache.set(cur, readRel(root, cur));
    for (const m of cache.get(cur).matchAll(IMPORT_RE)) {
      const to = resolveImport(root, cur, m[1]);
      if (to && !to.includes("node_modules/") && isTestSupport(to) && !seen.has(to)) stack.push(to);
    }
  }
  return [...seen];
}

/**
 * 木を見る単体の試験：試験のファイルか、相対の import でたどった道具が TREE_MARKS のどれかを使う物。
 * 返す形：[{ file, reasons: ["<道>: <印>", …] }]（files の順）
 */
export function findTreeTests(root, files) {
  const cache = new Map();
  const out = [];
  for (const file of files) {
    const reasons = [];
    for (const p of localClosure(root, file, cache)) {
      for (const mark of TREE_MARKS) if (mark.re.test(cache.get(p))) reasons.push(`${p}: ${mark.name}`);
    }
    if (reasons.length > 0) out.push({ file, reasons });
  }
  return out;
}

/** 差分の本文（unified）から、足した・消した行の id（id: "…"・data-testid="…"・data-mock="…"・testid: "…"）を拾う。両方に在る id は変わっていないので除く */
export function changedIds(diff) {
  const ID_RE = /\b(?:id|testid|testId|data-testid|data-mock|mockId)\s*[:=]\s*\{?\s*["'`]([\w][\w.:-]{2,})["'`]/g;
  const added = new Set();
  const removed = new Set();
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++") || line.startsWith("---")) continue;
    const into = line.startsWith("+") ? added : line.startsWith("-") ? removed : null;
    if (!into) continue;
    for (const m of line.matchAll(ID_RE)) into.add(m[1]);
  }
  const both = new Set([...added].filter((x) => removed.has(x)));
  return [...new Set([...added, ...removed])].filter((x) => !both.has(x)).sort();
}

/** 道の名前だけでは何も絞れない、よくある名前（これらは親の名前と組にした時だけ探す） */
const COMMON = new Set([
  "index",
  "page",
  "layout",
  "views",
  "view",
  "mocks",
  "route",
  "types",
  "utils",
  "util",
  "api",
  "client",
  "server",
  "schema",
  "README",
  "package",
  "tsconfig",
]);

/** 変えたファイルの道を、試験の字の中で探す形にする：repo からの道・package からの道・拡張子なし・（よくある名前でなければ）拡張子つきの名前・親/名前 */
export function pathNeedles(path) {
  const rootStem = path.includes("/") ? null : path.replace(/\.[^.]+$/, "");
  if (rootStem !== null && COMMON.has(rootStem)) return []; // 根の package.json などは名前だけで何にでも当たる
  const needles = new Set([path]);
  const pkg = /^(apps|packages)\/[^/]+\/(.+)$/.exec(path);
  const inPkg = pkg ? pkg[2] : null;
  if (inPkg && inPkg.includes("/")) needles.add(inPkg);
  for (const p of [path, inPkg]) {
    if (!p) continue;
    const noExt = p.replace(/\.(tsx?|mts|mjs|js|json|css|md|ya?ml|py)$/, "");
    if (noExt !== p && noExt.includes("/")) needles.add(noExt);
  }
  const name = basename(path);
  const stem = name.replace(/\.[^.]+$/, "");
  const parent = basename(dirname(path));
  if (!COMMON.has(stem) && stem.length >= 6) needles.add(name);
  if (parent && parent !== ".") needles.add(`${parent}/${name}`);
  return [...needles];
}

/**
 * 関わりそうな統合の spec（流さない）：spec の字に、変えたファイルの道（pathNeedles）か、足した・消した id が引用で在る物と、変えた spec そのもの。
 * changes：[{ path, status }]・specFiles：repo からの道・ids：changedIds の結果。返す形：[{ spec, why: [...] }]
 */
export function relatedSpecs(root, changes, specFiles, ids) {
  const specSet = new Set(specFiles);
  const out = [];
  for (const spec of specFiles) {
    const abs = join(root, spec);
    if (!existsSync(abs)) continue;
    const text = readFileSync(abs, "utf8");
    const why = [];
    for (const c of changes) {
      if (c.path === spec) {
        why.push(c.status === "?" || c.status === "A" ? "足した spec" : "変えた spec");
        continue;
      }
      const hit = pathNeedles(c.path).find((n) => text.includes(n));
      if (hit) why.push(`${c.path}（字「${hit}」）`);
    }
    for (const id of ids) {
      if (
        text.includes(`"${id}"`) ||
        text.includes(`'${id}'`) ||
        text.includes(`/${id}\``) ||
        text.includes(`/${id}"`)
      ) {
        why.push(`id「${id}」`);
      }
    }
    if (why.length > 0 && specSet.has(spec)) out.push({ spec, why });
  }
  return out;
}

/** 変えたファイルの道を字で持つ単体の試験（読むファイルを決め打ちにした試験は import では見つからない） */
export function mentionTests(root, changes, testFiles) {
  const out = [];
  for (const t of testFiles) {
    const text = readFileSync(join(root, t), "utf8");
    const hits = changes.filter(
      (c) => c.path !== t && pathNeedles(c.path).some((n) => n.includes("/") && text.includes(n)),
    );
    if (hits.length > 0) out.push({ file: t, why: hits.map((h) => h.path) });
  }
  return out;
}

/**
 * 変えたソース（sources）のどれかを import でたどって読む単体の試験（`vitest related <sources>` が流す物の見込み・流さない）。
 * たどり方は統合の頁の閉包と同じ（相対・@/〜・@kaname/〜・import("…")）。型だけの import もたどるので、vitest より多めに出る（省く側＝2 段目に任せる側に倒れる）。
 * 返す形：試験の道の配列（testFiles の順）
 */
export function relatedUnitTests(root, testFiles, sources) {
  if (sources.length === 0) return [];
  const cache = new Map();
  const importers = new Map(); // 道 → それを import するファイル
  const seen = new Set();
  const stack = [...testFiles];
  while (stack.length > 0) {
    const cur = stack.pop();
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const to of importsOf(root, cur, cache)) {
      importers.set(to, [...(importers.get(to) ?? []), cur]);
      if (!seen.has(to)) stack.push(to);
    }
  }
  const reached = new Set();
  const back = [...sources];
  while (back.length > 0) {
    const cur = back.pop();
    if (reached.has(cur)) continue;
    reached.add(cur);
    for (const from of importers.get(cur) ?? []) if (!reached.has(from)) back.push(from);
  }
  return testFiles.filter((t) => reached.has(t));
}

/** 道を repo からの道（/ 区切り）にする */
export function toRel(root, abs) {
  const r = normalize(abs)
    .slice(normalize(root).length)
    .replace(/^[\\/]+/, "");
  return r.split("\\").join("/");
}
