// Bridge を配る台本の中身（K-1513・D-109・D-191.4・D-191.22）。ファイル・子のプロセス・環境変数に自分で触らない純な関数だけ。
//   触る物は入口の release.mjs が deps で渡す（試験は偽の deps で全部の分かれ道を見る）。
//   Mac は Universal 1 本（中に arm64 と x64）。Mac も Windows（x64）も Apple・Windows の証明書で署名せず公証しない（D-191.22）。
//   開くときの OS の警告の越え方は画面の部品 OsWarning が案内する。
import { join } from "node:path";
import { URL } from "node:url";

/**
 * @typedef {Record<string, string | undefined>} Env
 * @typedef {{ status: number | null, stdout: string, stderr: string }} RunResult
 * @typedef {(cmd: string, args: string[], env?: Env) => RunResult} Run
 * @typedef {{ platform: "mac" | "win", arch: "arm64" | "x64", kind: "app" | "installer", name: string, sha256?: string, size?: number }} Entry
 * @typedef {{ mkdir(dir: string): void, copy(from: string, to: string): void, size(path: string): number, sha256(path: string): Promise<string>, write(path: string, text: string): void, rename(from: string, to: string): void }} Fsx
 * @typedef {{ apiBase: string | null, webBase: string | null }} Target
 * @typedef {{ out: string, version: string | null } & Target} Opts
 * @typedef {{ platform: string, env: Env, run: Run, build: () => number, list: (dir: string) => string[], fsx: Fsx, now: () => Date, log: (s: string) => void, err: (s: string) => void, buildDir: string }} Deps
 */

/** 置き場に書く目録の名前（API の bridge-release.ts と Bridge の update.ts が読む） */
export const MANIFEST = "kaname-bridge.json";

/** 組み立てに渡さない署名の環境変数（手元に残っていても使わない・D-191.22） */
const SIGN_ENV = ["CSC_LINK", "CSC_KEY_PASSWORD", "CSC_NAME", "WIN_CSC_LINK", "WIN_CSC_KEY_PASSWORD"];
const VERSION_RE = /^\d{1,9}\.\d{1,9}\.\d{1,9}$/;

/** 日時の版（0.YYMMDD.HHMM）。数として比べるので 09:05 は 905 */
export function stampVersion(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `0.${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}.${d.getHours() * 100 + d.getMinutes()}`;
}

const valueOf = (argv, i) => {
  const v = argv[i + 1];
  return v === undefined || v.startsWith("--") ? null : v;
};

/**
 * 指定を読む。誤りは Error（文は日本語・値を書かない）。
 * @param {string[]} argv
 * @param {{ out: string }} defaults
 * @returns {Opts}
 */
export function parseArgs(argv, { out }) {
  let res = { out, version: null, apiBase: null, webBase: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--win" || a === "--unsigned") continue; // 前の使い方。Windows はいつも作る・署名はいつもしない
    if (a === "--arch") throw new Error("--arch はもう使えません（Mac は Universal 1 本・D-191.4）");
    if (a === "--out") {
      const v = valueOf(argv, i);
      if (v === null) throw new Error("--out の後に置き場を書きます");
      res = { ...res, out: v };
      i += 1;
    } else if (a === "--version") {
      const v = argv[i + 1];
      if (v === undefined || !VERSION_RE.test(v)) throw new Error("版は 数.数.数 で書きます（例 0.261206.930）");
      res = { ...res, version: v };
      i += 1;
    } else if (a === "--api-base" || a === "--web-base") {
      const v = valueOf(argv, i);
      if (v === null) throw new Error(`${a} の後につなぎ先を書きます`);
      res = a === "--api-base" ? { ...res, apiBase: v.trim() } : { ...res, webBase: v.trim() };
      i += 1;
    } else {
      throw new Error(`知らない指定です: ${a}`);
    }
  }
  return res;
}

/** この PC の中を指す名前（127.0.0.0/8・localhost・[::1]・*.localhost） */
function isLoopback(host) {
  const h = host.toLowerCase();
  return h === "localhost" || h.endsWith(".localhost") || h === "[::1]" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h);
}

/** つなぎ先の問題（K-1511 の targetOf と同じ順：無い→URL でない→この PC の中→https でない）。無ければ null。文に値を書かない */
function targetProblem(flag, what, value) {
  if (value === null || value.trim() === "")
    return `${flag}（${what}）を渡します。置き場ごとに渡します（値はリポジトリに書かない）`;
  let u;
  try {
    u = new URL(value.trim());
  } catch {
    return `${flag} が URL の形ではありません`;
  }
  if (isLoopback(u.hostname)) return `${flag} に この PC の中（127.0.0.1・localhost）は使えません`;
  if (u.protocol !== "https:") return `${flag} は https で始まる必要があります`;
  return null;
}

/**
 * 作る前の確かめ。問題の文の並び（空＝通す）。証明書・公証の鍵を見ない。
 * @param {{ platform: string } & Target} o
 * @returns {string[]}
 */
export function preflight({ platform, apiBase, webBase }) {
  const out = [];
  if (platform !== "darwin") out.push("Mac の配る物は Mac（darwin）で作ります（dmg は Mac の道具で作る）");
  const api = targetProblem("--api-base", "Bridge がつなぐ Kaname の API", apiBase);
  if (api) out.push(api);
  const web = targetProblem("--web-base", "Bridge が開く Kaname の画面", webBase);
  if (web) out.push(web);
  return out;
}

/** 組み立てに組み込む版と置き場のつなぎ先（K-1511 が package.json の kaname の欄で読む） */
const metaArgs = (version, { apiBase, webBase }) => [
  `-c.extraMetadata.version=${version}`,
  `-c.extraMetadata.kaname.api_base=${apiBase}`,
  `-c.extraMetadata.kaname.web_base=${webBase}`,
  "--publish",
  "never",
];

/** Mac の組み立て（Universal の zip と dmg） */
export function macBuildArgs(version, target) {
  return ["exec", "electron-builder", "--mac", "zip", "dmg", "--universal", ...metaArgs(version, target)];
}

/** Windows の組み立て（nsis の x64） */
export function winBuildArgs(version, target) {
  return ["exec", "electron-builder", "--win", "nsis", "--x64", ...metaArgs(version, target)];
}

/**
 * 組み立てに渡す環境（新しい物。元の env を変えない）。署名の環境変数を外し、証明書を自分で探させない。
 * @param {Env} env
 * @returns {Env}
 */
export function buildEnv(env) {
  const kept = Object.fromEntries(Object.entries(env).filter(([k]) => !SIGN_ENV.includes(k)));
  return { ...kept, CSC_IDENTITY_AUTO_DISCOVERY: "false" };
}

/**
 * 組み立ての置き場の名前から、この版の配る物だけを目録の行にする（名前が字で全く同じ物だけ）。
 * @param {string[]} names
 * @param {string} version
 * @returns {Entry[]}
 */
export function collectFiles(names, version) {
  const has = new Set(names);
  const zip = `Kaname-Bridge-${version}-universal.zip`;
  const dmg = `Kaname-Bridge-${version}-universal.dmg`;
  const exe = `Kaname-Bridge-Setup-${version}.exe`;
  const rows = (name, platform, kind, archs) =>
    has.has(name) ? archs.map((arch) => ({ platform, arch, kind, name })) : [];
  return [
    ...rows(zip, "mac", "app", ["arm64", "x64"]),
    ...rows(dmg, "mac", "installer", ["arm64", "x64"]),
    ...rows(exe, "win", "app", ["x64"]),
    ...rows(exe, "win", "installer", ["x64"]),
  ];
}

/**
 * 欠けた物ごとの文。
 * @param {Entry[]} entries
 * @returns {string[]}
 */
export function missingParts(entries) {
  const some = (platform, kind) => entries.some((e) => e.platform === platform && e.kind === kind);
  const out = [];
  if (!some("mac", "app")) out.push("Mac の入れ替え用の中身（universal の zip）ができていません");
  if (!some("mac", "installer")) out.push("Mac のインストーラ（universal の dmg）ができていません");
  if (!some("win", "app") || !some("win", "installer")) out.push("Windows のインストーラ（Setup の exe）ができていません");
  return out;
}

/**
 * 置き場へ写し（同じ名前は上書き・名前ごとに 1 回）、置き場の物で大きさと指紋を数えた新しい並びを返す（entries を変えない）。
 * @param {{ buildDir: string, outDir: string, entries: Entry[], fsx: Fsx }} o
 * @returns {Promise<Entry[]>}
 */
export async function placeFiles({ buildDir, outDir, entries, fsx }) {
  fsx.mkdir(outDir);
  const names = [...new Set(entries.map((e) => e.name))];
  const facts = new Map();
  for (const name of names) {
    const dest = join(outDir, name);
    if (outDir !== buildDir) fsx.copy(join(buildDir, name), dest);
    facts.set(name, { size: fsx.size(dest), sha256: await fsx.sha256(dest) });
  }
  return entries.map((e) => ({ ...e, ...facts.get(e.name) }));
}

/**
 * 目録を .tmp に書いてから名前を替える（Bridge が途中の目録を読まない）。
 * @param {{ outDir: string, manifest: unknown, fsx: Fsx }} o
 */
export function writeManifest({ outDir, manifest, fsx }) {
  const tmp = join(outDir, `${MANIFEST}.tmp`);
  fsx.write(tmp, JSON.stringify(manifest, null, 2) + "\n");
  fsx.rename(tmp, join(outDir, MANIFEST));
}

/**
 * 配る物を作り、置き場に写し、目録を最後に書く。終わりの数：0 そろった・1 途中で落ちた・2 作る前の確かめが赤。
 * 出す文には命令の引数と環境変数の値を書かない（つなぎ先の値も書かない）。
 * @param {Opts & { version: string }} opts
 * @param {Deps} deps
 * @returns {Promise<number>}
 */
export async function runRelease({ out, version, apiBase, webBase }, deps) {
  const { err, log } = deps;
  const problems = preflight({ platform: deps.platform, apiBase, webBase });
  if (problems.length > 0) {
    problems.forEach((p) => err(p));
    err("配る物を作りませんでした（上を直してからもう一度）");
    return 2;
  }
  if (deps.build() !== 0) {
    err("組み立て（pnpm -s build）が失敗しました");
    return 1;
  }
  const target = { apiBase, webBase };
  const env = buildEnv(deps.env);
  if (deps.run("pnpm", macBuildArgs(version, target), env).status !== 0) {
    err("Mac の配る物（Universal）の組み立てが失敗しました");
    return 1;
  }
  if (deps.run("pnpm", winBuildArgs(version, target), env).status !== 0) {
    err("Windows の配る物（x64）の組み立てが失敗しました");
    return 1;
  }
  const entries = collectFiles(deps.list(deps.buildDir), version);
  const missing = missingParts(entries);
  if (missing.length > 0) {
    missing.forEach((m) => err(m));
    err("目録は書きません");
    return 1;
  }
  let files;
  try {
    files = await placeFiles({ buildDir: deps.buildDir, outDir: out, entries, fsx: deps.fsx });
  } catch (e) {
    err(`置き場へ写せませんでした：${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
  writeManifest({ outDir: out, manifest: { version, released_at: deps.now().toISOString(), files }, fsx: deps.fsx });
  log(`版 ${version} を置きました（${out}）`);
  for (const f of files)
    log(`  ${f.platform}/${f.arch} ${f.kind}: ${f.name}  ${f.size} bytes  sha256 ${String(f.sha256).slice(0, 12)}…`);
  return 0;
}
