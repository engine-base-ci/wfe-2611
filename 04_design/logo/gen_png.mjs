// ロゴ一式（kit）の SVG から、画面の頭に付ける画像を作る作り手（K-1339）。手で描かない。出来上がりは生成物（scripts/ci/generated.json）で、
//   葉では作らず、段の枝の作り直し（regen_all.py）で 1 回だけ作る。
//   口：node 04_design/logo/gen_png.mjs [--kit <置き場>] [--out <置き場>] [--sources <ファイル>]
//     既定は 04_design/logo/kit・apps/web/app・04_design/logo/png-sources.json（根はこのファイルの場所から決める・どこから流しても同じ）
//   読む：favicon.svg・app-icon-square.svg（紺の地・角の無い正方形・answer=78bb3b61b298）・eyecatch-1200x630.svg
//   書く（apps/web/app の Next.js の決まりの名前）：icon.svg（favicon.svg をバイトのまま写す）・favicon.ico（32×32 の透明の地の PNG 1 枚を包む）・
//     apple-icon.png（180×180・地を透明にしない：iOS が自分で角を丸める）・opengraph-image.png と twitter-image.png（1200×630・1 回描いて 2 つに書く）・
//     opengraph-image.alt.txt と twitter-image.alt.txt（改行も空白も付けない：Next.js はそのまま og:image:alt に入れる）
//   控え（png-sources.json）：{gen: この作り手の sha256, outputs: {名前: {from: 元の SVG の名前か null, src: 元の sha256 か null, out: 出来上がりの sha256}}}
//     作り手・元・出来上がりが控えと全部合う回は、何も書かず Chromium も読まずに終わる（Chromium の描き方で PNG のバイトが台ごとに揺れるので作り直さない）
//   描く道具：@playwright/test の Chromium（SVG を file: で開いて写す・ネットを読まない・字は kit で線なので書体が要らない）。
//     読む所の順：環境変数 KANAME_PLAYWRIGHT_FROM（package.json の在る置き場）だけ → 根の apps/web → 主の作業場所の apps/web
//     同梱の Chromium が起こせなければ台の Google Chrome（channel chrome）で描く。作り直しが要るのにどちらも使えなければ、何も書かずに 1 で終わる。
//     書くのは全部を描き終えてから
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const HERE = dirname(SELF);
const ROOT = join(HERE, "..", "..");
const ALT = "Kaname ── 会社の要を、ひとつに";
const ICO_SIZE = 32;
const NO_CHROMIUM =
  "Chromium が見つからない：pnpm install と pnpm --filter @kaname/web exec playwright install chromium を流してください";

/** 出す物：名前 → 元の SVG と作り方（copy＝そのまま写す・png＝描く・ico＝描いて包む・alt＝決まった字） */
const OUTPUTS = [
  { name: "icon.svg", from: "favicon.svg", kind: "copy" },
  { name: "favicon.ico", from: "favicon.svg", kind: "ico", width: ICO_SIZE, height: ICO_SIZE, clear: true },
  { name: "apple-icon.png", from: "app-icon-square.svg", kind: "png", width: 180, height: 180, clear: false },
  { name: "opengraph-image.png", from: "eyecatch-1200x630.svg", kind: "png", width: 1200, height: 630, clear: false },
  { name: "twitter-image.png", from: "eyecatch-1200x630.svg", kind: "png", width: 1200, height: 630, clear: false },
  { name: "opengraph-image.alt.txt", from: null, kind: "alt" },
  { name: "twitter-image.alt.txt", from: null, kind: "alt" },
];

function argsOf(argv) {
  const want = { "--kit": "kit", "--out": "out", "--sources": "sources" };
  const got = { kit: join(HERE, "kit"), out: join(ROOT, "apps", "web", "app"), sources: join(HERE, "png-sources.json") };
  for (let i = 0; i < argv.length; i += 1) {
    const key = want[argv[i]];
    if (!key || argv[i + 1] === undefined) throw new Error(`gen_png: 知らない引数 ${argv[i]}`);
    got[key] = resolve(argv[i + 1]);
    i += 1;
  }
  return got;
}

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const shaOf = (path) => (existsSync(path) ? sha256(readFileSync(path)) : null);

/** 控えが作り手・元・出来上がりと全部合うか（ファイルが無い・控えが読めないは合わない） */
function upToDate(dirs, gen) {
  let src;
  try {
    src = JSON.parse(readFileSync(dirs.sources, "utf8"));
  } catch {
    return false;
  }
  if (src?.gen !== gen || typeof src.outputs !== "object" || src.outputs === null) return false;
  return OUTPUTS.every((o) => {
    const ent = src.outputs[o.name];
    if (!ent || ent.from !== o.from) return false;
    if (o.from !== null && ent.src !== shaOf(join(dirs.kit, o.from))) return false;
    return ent.out === shaOf(join(dirs.out, o.name));
  });
}

/** @playwright/test の chromium を読む所の順に探す。見つからなければ null */
function loadChromium() {
  const tryFrom = (dir) => {
    try {
      return createRequire(join(dir, "package.json"))("@playwright/test").chromium;
    } catch {
      return null;
    }
  };
  const pinned = process.env["KANAME_PLAYWRIGHT_FROM"];
  if (pinned) return tryFrom(resolve(pinned));
  const own = tryFrom(join(ROOT, "apps", "web"));
  if (own) return own;
  try {
    const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
    return tryFrom(join(dirname(common), "apps", "web"));
  } catch {
    return null;
  }
}

/** PNG 1 枚を包んだ ico（頭 6 バイト・項目 16 バイト・PNG） */
function toIco(png, size) {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(1, 4);
  head.writeUInt8(size, 6);
  head.writeUInt8(size, 7);
  head.writeUInt8(0, 8);
  head.writeUInt8(0, 9);
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12);
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}

/** SVG を開き、決めた大きさに広げて写す。clear なら地の無い所は透明のまま */
async function render(page, svgPath, width, height, clear) {
  await page.setViewportSize({ width, height });
  await page.goto(pathToFileURL(svgPath).href);
  await page.evaluate(
    ([w, h]) => {
      const svg = document.documentElement;
      svg.setAttribute("width", String(w));
      svg.setAttribute("height", String(h));
      svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    },
    [width, height],
  );
  return page.screenshot({ omitBackground: clear, clip: { x: 0, y: 0, width, height } });
}

/** 同梱の Chromium を起こす。起こせない（台の像の版が @playwright/test と合わない等）なら、台に入れた Google Chrome（channel chrome・
 *  scripts/ci/runner_tools.json）で起こす。どちらも起こせなければ両方の訳を持って落ちる */
async function launch(chromium) {
  try {
    return await chromium.launch();
  } catch (first) {
    try {
      return await chromium.launch({ channel: "chrome" });
    } catch (second) {
      const line = (e) => (e instanceof Error ? e.message.split("\n")[0] : String(e));
      throw new Error(`同梱の Chromium：${line(first)} ／ Google Chrome：${line(second)}`);
    }
  }
}

/** 7 つを全部メモリの上で作る（書くのは全部そろってから） */
async function build(chromium, dirs) {
  const files = new Map();
  const browser = await launch(chromium);
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    const drawn = new Map();
    for (const o of OUTPUTS) {
      if (o.kind === "alt") files.set(o.name, Buffer.from(ALT, "utf8"));
      else if (o.kind === "copy") files.set(o.name, readFileSync(join(dirs.kit, o.from)));
      else {
        const key = `${o.from}@${o.width}x${o.height}:${o.clear}`;
        if (!drawn.has(key)) drawn.set(key, await render(page, join(dirs.kit, o.from), o.width, o.height, o.clear));
        const png = drawn.get(key);
        files.set(o.name, o.kind === "ico" ? toIco(png, o.width) : png);
      }
    }
  } finally {
    await browser.close();
  }
  return files;
}

async function main() {
  const dirs = argsOf(process.argv.slice(2));
  const gen = sha256(readFileSync(SELF));
  if (upToDate(dirs, gen)) {
    console.log("gen_png: 変わっていない");
    return 0;
  }
  const chromium = loadChromium();
  if (!chromium) {
    console.error(NO_CHROMIUM);
    return 1;
  }
  let files;
  try {
    files = await build(chromium, dirs);
  } catch (e) {
    console.error(`${NO_CHROMIUM}（${e instanceof Error ? e.message.split("\n")[0] : String(e)}）`);
    return 1;
  }
  const outputs = {};
  for (const o of OUTPUTS) {
    const bytes = files.get(o.name);
    writeFileSync(join(dirs.out, o.name), bytes);
    outputs[o.name] = { from: o.from, src: o.from ? shaOf(join(dirs.kit, o.from)) : null, out: sha256(bytes) };
  }
  writeFileSync(dirs.sources, `${JSON.stringify({ gen, outputs }, null, 2)}\n`);
  console.log(`gen_png: ${OUTPUTS.length} つと控えを書いた`);
  return 0;
}

process.exitCode = await main();
