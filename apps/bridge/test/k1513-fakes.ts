// K-1513 の試験（k1513-release-build.test.ts・k1513-release-manifest.test.ts）が使う偽の deps と決まった値。
//   配る台本 scripts/release-lib.mjs は作る段で足すので、試験の中で読む（無い間は試験の本体で落ちる・準備で落ちない）
//   Mac も Windows も署名と公証なしで配る（D-191.22：Apple Developer Program に今は入らない）。署名・公証の命令の偽は持たない
import { join } from "node:path";

export type Env = Record<string, string | undefined>;
export type RunResult = { status: number | null; stdout: string; stderr: string };
export type Run = (cmd: string, args: string[], env?: Env) => RunResult;
export type Entry = {
  platform: "mac" | "win";
  arch: "arm64" | "x64";
  kind: "app" | "installer";
  name: string;
  sha256?: string;
  size?: number;
};
export type Lib = {
  MANIFEST: string;
  stampVersion: (d?: Date) => string;
  parseArgs: (argv: string[], d: { out: string }) => Opts & { version: string | null };
  preflight: (o: { platform: string } & Target) => string[];
  macBuildArgs: (version: string, t: Target) => string[];
  winBuildArgs: (version: string, t: Target) => string[];
  buildEnv: (env: Env) => Env;
  collectFiles: (names: string[], version: string) => Entry[];
  missingParts: (entries: Entry[]) => string[];
  placeFiles: (o: { buildDir: string; outDir: string; entries: Entry[]; fsx: Fsx }) => Promise<Entry[]>;
  writeManifest: (o: { outDir: string; manifest: unknown; fsx: Fsx }) => void;
  runRelease: (opts: Opts & { version: string }, deps: Deps) => Promise<number>;
};
/** 配る物に組み込む Kaname のつなぎ先（置き場ごとに台本を流す人が渡す・リポジトリに書かない・P7）。K-1511 が package.json の kaname の欄で読む */
export type Target = { apiBase: string | null; webBase: string | null };
export type Opts = { out: string } & Target;
export type Fsx = {
  mkdir: (dir: string) => void;
  copy: (from: string, to: string) => void;
  size: (path: string) => number;
  sha256: (path: string) => Promise<string>;
  write: (path: string, text: string) => void;
  rename: (from: string, to: string) => void;
};
export type Deps = {
  platform: string;
  env: Env;
  run: Run;
  build: () => number;
  list: (dir: string) => string[];
  fsx: Fsx;
  now: () => Date;
  log: (s: string) => void;
  err: (s: string) => void;
  buildDir: string;
};

export const lib = async (): Promise<Lib> => (await import("../scripts/release-lib.mjs")) as unknown as Lib;

export const V = "0.261206.930";
export const ZIP = `Kaname-Bridge-${V}-universal.zip`;
export const DMG = `Kaname-Bridge-${V}-universal.dmg`;
export const EXE = `Kaname-Bridge-Setup-${V}.exe`;
export const BUILD = join("/仮の木", "apps", "bridge", "release");
export const OUT = join("/置き場-テスト", "配る物");
/** 置き場（staging など）ごとのつなぎ先の見本。本物の値はリポジトリに書かない（P7） */
export const API = "https://api.kaname.example";
export const WEB = "https://app.kaname.example";
export const TARGET: Target = { apiBase: API, webBase: WEB };
export const ok = (stdout = "", stderr = ""): RunResult => ({ status: 0, stdout, stderr });
export const ng = (stderr = "失敗", stdout = ""): RunResult => ({ status: 1, stdout, stderr });

/** 偽の子のプロセス。呼んだ順を残し、決まった答えを返す（over で差し替え）。呼べるのは組み立ての pnpm だけ */
export function fakeRun(over: Record<string, RunResult> = {}) {
  const calls: { cmd: string; args: string[]; env?: Env }[] = [];
  const key = (cmd: string, args: string[]) => {
    if (cmd === "pnpm") return args.includes("--mac") ? "pnpm mac" : "pnpm win";
    return cmd;
  };
  const base: Record<string, RunResult> = {
    "pnpm mac": ok(),
    "pnpm win": ok(),
  };
  const run: Run = (cmd, args, env) => {
    calls.push({ cmd, args, env });
    const k = key(cmd, args);
    return over[k] ?? base[k] ?? ng(`知らない命令 ${cmd} ${args.join(" ")}`);
  };
  return { run, calls, keys: () => calls.map((c) => key(c.cmd, c.args)) };
}

/** 偽のファイル。写した・書いた・名前を替えた順を残す */
export function fakeFs(over: Partial<Fsx> = {}) {
  const ops: string[] = [];
  const files = new Map<string, string>();
  const fsx: Fsx = {
    mkdir: (d) => void ops.push(`mkdir ${d}`),
    copy: (a, b) => {
      ops.push(`copy ${a} -> ${b}`);
      files.set(b, `中身:${a}`);
    },
    size: (p) => (files.get(p) ?? `元:${p}`).length,
    sha256: async (p) => `${"0".repeat(56)}${String((files.get(p) ?? p).length).padStart(8, "0")}`,
    write: (p, t) => {
      ops.push(`write ${p}`);
      files.set(p, t);
    },
    rename: (a, b) => {
      ops.push(`rename ${a} -> ${b}`);
      files.set(b, files.get(a) ?? "");
      files.delete(a);
    },
    ...over,
  };
  return { fsx, ops, files };
}

/** 手元に前の署名の環境変数が残っている形（D-191.22 の後は組み立てに渡さない） */
export const LEFT_SIGN_ENV: Env = {
  CSC_LINK: "/鍵/developer-id.p12",
  CSC_KEY_PASSWORD: "SECRET-p12-pass",
  CSC_NAME: "ENGINE BASE",
  WIN_CSC_LINK: "/鍵/w.pfx",
  WIN_CSC_KEY_PASSWORD: "SECRET-w",
  PATH: "/usr/bin",
};

export function deps(over: Partial<Deps> = {}, runOver: Record<string, RunResult> = {}, fsOver: Partial<Fsx> = {}) {
  const r = fakeRun(runOver);
  const f = fakeFs(fsOver);
  const logs: string[] = [];
  const errs: string[] = [];
  const order: string[] = [];
  let built = 0;
  const d: Deps = {
    platform: "darwin",
    env: { PATH: "/usr/bin" },
    run: (cmd, args, env) => {
      order.push(`run ${cmd} ${args.slice(0, 2).join(" ")}`);
      return r.run(cmd, args, env);
    },
    build: () => {
      built += 1;
      order.push("build");
      return 0;
    },
    list: () => [ZIP, DMG, EXE, `${ZIP}.blockmap`, "builder-debug.yml", "latest-mac.yml"],
    fsx: f.fsx,
    now: () => new Date("2026-12-06T00:30:00.000Z"),
    log: (s) => void logs.push(s),
    err: (s) => void errs.push(s),
    buildDir: BUILD,
    ...over,
  };
  return { d, r, f, logs, errs, order, built: () => built };
}
