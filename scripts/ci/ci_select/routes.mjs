// K-1590 CI の 1 段目に流す試験を選ぶ：画面（apps/web）の道の表と import の閉包（字を読むだけ）。
//   道の表：apps/web/app の page.tsx の置き場から道の形を作る（(組) は道に入れない・[x] は 1 段・[...x] は 1 段以上・[[...x]] は 0 段以上）。
//   頁の閉包：page.tsx と、その上の段の layout・template・loading・error・not-found と、middleware.ts から import をたどった物の全部
//     （相対・@/〜（apps/web の中）・@kaname/〜（packages/<名>/package.json の exports）・CSS の @import・import("…")）。
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";

const WEB = "apps/web";
const CONVENTION = ["layout", "template", "loading", "error", "not-found", "global-error"];
const EXTS = [".tsx", ".ts", ".mts", ".mjs", ".js", ".jsx", ".css"];
const IMPORT_RES = [
  /(?:^|[\s;])import\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?["']([^"']+)["']/g,
  /(?:^|[\s;}])export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s*(?:as\s+\w+\s+)?from\s+["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
];
const CSS_IMPORT_RE = /@import\s+(?:url\()?["']([^"']+)["']/g;

const isFile = (abs) => existsSync(abs) && statSync(abs).isFile();

/** files（repo からの道）から、道の表：[{ page: "apps/web/app/…/page.tsx", segs: [{ kind, name }] , pattern }] */
export function routeTable(files) {
  const out = [];
  for (const f of files) {
    const m = /^apps\/web\/app\/(?:(.*)\/)?page\.(tsx|ts|jsx|js)$/.exec(f);
    if (!m) continue;
    const segs = (m[1] ?? "")
      .split("/")
      .filter((s) => s !== "" && !/^\(.*\)$/.test(s) && !s.startsWith("@"))
      .map((s) => {
        if (/^\[\[\.\.\..+\]\]$/.test(s)) return { kind: "optcatch", name: s };
        if (/^\[\.\.\..+\]$/.test(s)) return { kind: "catch", name: s };
        if (/^\[.+\]$/.test(s)) return { kind: "dyn", name: s };
        return { kind: "static", name: s };
      });
    out.push({ page: f, segs, pattern: `/${segs.map((s) => s.name).join("/")}` });
  }
  // 静的な段の多い物を先に（Next と同じく、決まった道を動く道より先に当てる）
  return out.sort((a, b) => score(b) - score(a));
}
function score(r) {
  return r.segs.reduce((n, s) => n + (s.kind === "static" ? 100 : s.kind === "dyn" ? 10 : 1), 0) + r.segs.length;
}

/** 道（"/tickets/§"・§ は分からない 1 段）に当たる頁。分からない段は動く段にもどの静的な段にも当てる（広い側）。返す形：頁の道の配列 */
export function matchRoutes(table, urlPath) {
  const parts = urlPath.split("/").filter((s) => s !== "");
  const hit = (segs, i, j) => {
    if (i === segs.length) return j === parts.length;
    const s = segs[i];
    if (s.kind === "optcatch") return true;
    if (s.kind === "catch") return j < parts.length;
    if (j >= parts.length) return false;
    const p = parts[j];
    if (s.kind === "static" && p !== "§" && p !== s.name) return false;
    return hit(segs, i + 1, j + 1);
  };
  const exact = table.filter((r) => hit(r.segs, 0, 0));
  if (exact.length === 0) return [];
  if (parts.includes("§")) return exact.map((r) => r.page); // 分からない段があれば当たる頁の全部
  return [exact[0].page]; // Next が選ぶ 1 つ（静的な段の多い物）
}

/** @kaname/<名>[/<下>] を packages/<名> の中の道にする（package.json の exports・main・src/index.ts の順）。無ければ null */
function resolvePackage(root, spec) {
  const m = /^@kaname\/([^/]+)(?:\/(.+))?$/.exec(spec);
  if (!m) return null;
  for (const top of ["packages", "apps"]) {
    const dir = `${top}/${m[1]}`;
    const pj = join(root, dir, "package.json");
    if (!isFile(pj)) continue;
    let pkg = {};
    try {
      pkg = JSON.parse(readFileSync(pj, "utf8"));
    } catch {
      pkg = {};
    }
    const key = m[2] ? `./${m[2]}` : ".";
    let target = null;
    const ex = pkg.exports;
    if (typeof ex === "string" && key === ".") target = ex;
    else if (ex && typeof ex === "object") {
      const v = ex[key];
      target = typeof v === "string" ? v : (v?.import ?? v?.default ?? v?.types ?? null);
    }
    if (!target && key === ".") target = pkg.main ?? "./src/index.ts";
    if (!target && m[2]) target = `./src/${m[2]}`;
    const r = withExt(root, posix.normalize(posix.join(dir, target)));
    if (r) return r;
  }
  return null;
}

function withExt(root, p) {
  if (isFile(join(root, p))) return p;
  const stem = p.replace(/\.(m?js|jsx)$/, "");
  for (const e of EXTS) if (isFile(join(root, `${stem}${e}`))) return `${stem}${e}`;
  for (const e of EXTS) if (isFile(join(root, `${p}/index${e}`))) return `${p}/index${e}`;
  return null;
}

/** from（repo からの道）の中の spec を repo からの道にする。外の部品（node_modules）は null */
export function resolveWebImport(root, from, spec) {
  if (spec.startsWith(".")) return withExt(root, posix.normalize(posix.join(posix.dirname(from), spec)));
  if (spec.startsWith("@/")) return withExt(root, posix.normalize(posix.join(WEB, spec.slice(2))));
  if (spec.startsWith("@kaname/")) return resolvePackage(root, spec);
  if (from.endsWith(".css") && !spec.includes(":") && !spec.startsWith("@")) {
    return withExt(root, posix.normalize(posix.join(posix.dirname(from), spec)));
  }
  return null;
}

/** ファイルの import の先（repo からの道）。cache は道 → 先の配列 */
export function importsOf(root, rel, cache) {
  if (cache.has(rel)) return cache.get(rel);
  let src = "";
  try {
    src = readFileSync(join(root, rel), "utf8");
  } catch {
    cache.set(rel, []);
    return [];
  }
  const specs = new Set();
  const res = rel.endsWith(".css") ? [CSS_IMPORT_RE] : IMPORT_RES;
  for (const re of res) for (const m of src.matchAll(re)) specs.add(m[1]);
  const out = [...specs].map((s) => resolveWebImport(root, rel, s)).filter((p) => p !== null);
  cache.set(rel, out);
  return out;
}

/** starts から import をたどった閉包（自分を含む・Set） */
export function closure(root, starts, cache = new Map()) {
  const seen = new Set();
  const stack = [...starts];
  while (stack.length > 0) {
    const cur = stack.pop();
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const to of importsOf(root, cur, cache)) if (!seen.has(to)) stack.push(to);
  }
  return seen;
}

/** 頁の入口：page と、その上の段の決まりのファイル（layout など）と middleware */
export function pageEntries(files, page) {
  const set = new Set(files);
  const out = [page];
  let dir = posix.dirname(page);
  while (dir.startsWith("apps/web/app")) {
    for (const c of CONVENTION) {
      for (const e of [".tsx", ".ts", ".jsx", ".js"]) if (set.has(`${dir}/${c}${e}`)) out.push(`${dir}/${c}${e}`);
    }
    if (dir === "apps/web/app") break;
    dir = posix.dirname(dir);
  }
  for (const m of ["apps/web/middleware.ts", "apps/web/middleware.tsx"]) if (set.has(m)) out.push(m);
  return out;
}
