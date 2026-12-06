// K-1519 Claude の中のカードを 1 枚ずつ 1 枚の HTML に束ね、生成物 apps/mcp-ui/build/cards.generated.ts（CARD_HTML）に書く作り手。
//   node apps/mcp-ui/build/build.mjs [--check] [--root <根>]
//   根（既定はこの台本から 3 つ上）の apps/mcp-ui/cards/<名前>/main.tsx を esbuild で JS と CSS にし、<style> と <script> を中に入れた
//   1 枚の HTML にする（外から何も読まない＝Claude の既定の CSP のまま動く）。止め（知らないカード・main.tsx が無い・束ねられない・
//   外の資源・Kaname の印・大きすぎる）に当たれば何も書かずに 1 で終わる。--check は書かずに比べ、違えば 1。
//   整えはこの台本の在るリポジトリの prettier と .prettierrc（filepath は生成物の道）
/* global Buffer, console, process */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

/** K-1516 の CARD_NAMES（apps/api/src/mcp/cards/uris.ts）と同じ 5 つ・同じ並び */
const CARDS = ["list", "ticket", "confirm", "run", "log"];

const HEAD = "// 生成物・手で直さない（node apps/mcp-ui/build/build.mjs）";
const OUT = "apps/mcp-ui/build/cards.generated.ts";
/** 1 枚の上限（1.5MB） */
const LIMIT = 1_572_864;

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");

function parseArgs(argv) {
  const o = { check: false, root: REPO };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--check") o.check = true;
    else if (a === "--root") {
      const v = argv[i + 1];
      if (!v) throw new Stop([["(引数)", "--root の後に根の道が要る"]]);
      o.root = resolve(v);
      i += 1;
    } else throw new Stop([["(引数)", `知らない引数 ${a}`]]);
  }
  return o;
}

class Stop extends Error {
  /** @param {[string, string][]} problems 道と訳の組 */
  constructor(problems) {
    super("stop");
    this.problems = problems;
  }
}

const rel = (root, p) => relative(root, p).split(sep).join("/");

/** cards/ の下の置き場を確かめ、束ねるカードの名前を CARDS の並びで返す */
function cardNames(root) {
  const dir = join(root, "apps/mcp-ui/cards");
  if (!existsSync(dir)) return [];
  const problems = [];
  const present = new Set();
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const at = rel(root, join(dir, e.name));
    if (!CARDS.includes(e.name)) problems.push([at, "知らないカード"]);
    else if (!existsSync(join(dir, e.name, "main.tsx"))) problems.push([at, "main.tsx が無い"]);
    else present.add(e.name);
  }
  if (problems.length > 0) throw new Stop(problems);
  return CARDS.filter((n) => present.has(n));
}

/** 「@/〜」を根の apps/web の中に向ける（vitest.config.ts と tsconfig の paths と同じ） */
const webAlias = (root) => ({
  name: "kaname-web-alias",
  setup(build) {
    build.onResolve({ filter: /^@\// }, async (args) => {
      const r = await build.resolve(`./${args.path.slice(2)}`, {
        kind: args.kind,
        resolveDir: join(root, "apps/web"),
      });
      return { path: r.path, errors: r.errors, warnings: r.warnings, external: r.external };
    });
  },
});

/** CSS の中の Kaname の印の変数（--k-brand-* と、それを読む宣言）を落とす。印の色はカードに持ち込まない（D-191.10） */
const dropBrandVars = (css) => css.replace(/--[\w-]+\s*:[^;{}]*;?/g, (d) => (d.includes("k-brand") ? "" : d));

async function bundle(root, name) {
  const at = rel(root, join(root, "apps/mcp-ui/cards", name));
  let r;
  try {
    r = await esbuild.build({
      absWorkingDir: root,
      entryPoints: [join(root, "apps/mcp-ui/cards", name, "main.tsx")],
      bundle: true,
      write: false,
      minify: true,
      format: "iife",
      platform: "browser",
      target: "es2022",
      jsx: "automatic",
      charset: "utf8",
      legalComments: "none",
      define: { "process.env.NODE_ENV": '"production"' },
      loader: { ".css": "css" },
      outdir: join(root, "apps/mcp-ui/.cards-out"),
      plugins: [webAlias(root)],
      logLevel: "silent",
    });
  } catch (e) {
    const first = e?.errors?.[0];
    const line = first
      ? `${first.location ? `${first.location.file}:${first.location.line}: ` : ""}${first.text}`
      : String(e?.message ?? e).split("\n")[0];
    throw new Stop([[at, `束ねられない（${name}）：${line}`]]);
  }
  const js = r.outputFiles
    .filter((f) => f.path.endsWith(".js"))
    .map((f) => f.text)
    .join("");
  const css = dropBrandVars(
    r.outputFiles
      .filter((f) => f.path.endsWith(".css"))
      .map((f) => f.text)
      .join(""),
  );
  const html =
    '<!doctype html><html lang="ja"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Kaname</title>' +
    `<style>${css.replace(/<\/style/gi, "<\\/style")}</style></head>` +
    `<body><div id="root"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
  const problems = [];
  const styleText = html.slice(html.indexOf("<style>") + 7, html.indexOf("</style>"));
  if (/<link\b/i.test(html) || /<script\b[^>]*\bsrc\s*=/i.test(html))
    problems.push([at, "外の資源（<link か src を持つ <script）"]);
  for (const bad of ["@import", "url(http", "url(//"])
    if (styleText.includes(bad)) problems.push([at, `外の資源（CSS の ${bad}）`]);
  if (html.includes("k-brand")) problems.push([at, "Kaname の印（k-brand）"]);
  const bytes = Buffer.byteLength(html, "utf8");
  if (bytes > LIMIT) problems.push([at, `大きすぎる（${bytes}）`]);
  if (problems.length > 0) throw new Stop(problems);
  return { name, html, bytes };
}

async function render(built) {
  const body = built.map((b) => `${b.name}: ${JSON.stringify(b.html)},`).join("\n");
  const text = [
    HEAD,
    `export type CardName = ${CARDS.map((n) => JSON.stringify(n)).join(" | ")};`,
    `export const CARD_HTML: Readonly<Partial<Record<CardName, string>>> = {${body ? `\n${body}\n` : ""}};`,
    "",
  ].join("\n");
  const prettier = createRequire(join(REPO, "package.json"))("prettier");
  const config = (await prettier.resolveConfig(join(REPO, OUT))) ?? {};
  return { text, prettier, config };
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const names = cardNames(o.root);
  const built = [];
  for (const n of names) built.push(await bundle(o.root, n));
  const out = join(o.root, OUT);
  const { text, prettier, config } = await render(built);
  const next = await prettier.format(text, { ...config, filepath: out });
  if (o.check) {
    const now = existsSync(out) ? readFileSync(out, "utf8") : null;
    if (now !== next)
      throw new Stop([[OUT, `古い（node ${OUT.replace("cards.generated.ts", "build.mjs")} で作り直す）`]]);
  } else {
    mkdirSync(dirname(out), { recursive: true });
    if (!existsSync(out) || readFileSync(out, "utf8") !== next) writeFileSync(out, next);
  }
  const list = built.map((b) => `${b.name} ${b.bytes}`).join("・");
  console.log(`[mcp-ui] PASS — カード ${built.length} 枚${list ? `（${list}）` : ""}`);
}

main().catch((e) => {
  if (e instanceof Stop) {
    for (const [at, why] of e.problems) console.error(`[mcp-ui] NG ${at}: ${why}`);
  } else {
    console.error(`[mcp-ui] NG (作り手): ${e instanceof Error ? e.message : String(e)}`);
  }
  process.exit(1);
});
