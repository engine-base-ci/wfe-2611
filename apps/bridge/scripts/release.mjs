/* global process, console */
// Bridge の配布物を作り、置き場に目録（kaname-bridge.json）を書く（D-109・T-B-06・K-1513）。
//   版の番号は日時から機械で付ける（人が手で上げない）。目録には OS と CPU ごとのファイル・指紋（sha256）・大きさを書く
//   Mac は Universal 1 本（D-191.4）。Mac も Windows（x64）もいつも作る。署名と公証はしない（D-191.22）
//   使い方: pnpm --filter @kaname/bridge release --api-base <Kaname の API の URL> --web-base <Kaname の画面の URL> [--out <置き場>] [--version <数.数.数>]
//     つなぎ先は置き場（staging・本番）ごとに渡す（値をここに書かない）
//   置き場の既定は apps/bridge/release（開発の API は BRIDGE_RELEASE_DIR でここから配る）
//   中身（分かれ道）は release-lib.mjs。ここは本物の deps を組んで runRelease を呼ぶだけ
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createReadStream, readdirSync, statSync, writeFileSync, copyFileSync, mkdirSync, renameSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, runRelease, stampVersion } from "./release-lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(ROOT, "release"); // electron-builder の出力先（electron-builder.yml の directories.output）

let opts;
try {
  opts = parseArgs(process.argv.slice(2), { out: BUILD });
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(2);
}
const version = opts.version ?? stampVersion();

const run = (cmd, args, env = process.env) => {
  const r = spawnSync(cmd, args, {
    cwd: ROOT,
    env,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    stdio: cmd === "pnpm" ? "inherit" : "pipe",
  });
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
};

const sha256 = (f) =>
  new Promise((res, rej) => {
    const h = createHash("sha256");
    createReadStream(f)
      .on("data", (c) => h.update(c))
      .on("end", () => res(h.digest("hex")))
      .on("error", rej);
  });

const deps = {
  platform: process.platform,
  env: process.env,
  run,
  build: () => run("pnpm", ["-s", "build"]).status,
  list: (d) => readdirSync(d),
  fsx: {
    mkdir: (d) => mkdirSync(d, { recursive: true }),
    copy: (from, to) => copyFileSync(from, to),
    size: (p) => statSync(p).size,
    sha256,
    write: (p, t) => writeFileSync(p, t),
    rename: (from, to) => renameSync(from, to),
  },
  now: () => new Date(),
  log: console.log,
  err: console.error,
  buildDir: BUILD,
};

// 置き場は今の場所からの道でも受ける（組み立ての置き場と同じかを道で比べるので、ここで絶対の道にする）
process.exit(await runRelease({ ...opts, out: resolve(opts.out), version }, deps));
