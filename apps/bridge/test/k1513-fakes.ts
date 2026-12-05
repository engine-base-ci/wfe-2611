// K-1513 の試験（k1513-release-sign.test.ts・k1513-release-manifest.test.ts）が使う偽の deps と決まった値。
//   配る台本 scripts/release-lib.mjs は作る段で足すので、試験の中で読む（無い間は試験の本体で落ちる・準備で落ちない）
import { join } from "node:path";

export type Env = Record<string, string | undefined>;
export type RunResult = { status: number | null; stdout: string; stderr: string };
export type Run = (cmd: string, args: string[], env?: Env) => RunResult;
export type Entry = {
  platform: "mac" | "win";
  arch: "arm64" | "x64";
  kind: "app" | "installer";
  name: string;
  signed: boolean;
  sha256?: string;
  size?: number;
};
export type Lib = {
  MANIFEST: string;
  APP_DIR: string;
  stampVersion: (d?: Date) => string;
  parseArgs: (argv: string[], d: { out: string }) => { out: string; version: string | null; unsigned: boolean };
  preflight: (o: { platform: string; env: Env; unsigned: boolean; run: Run }) => string[];
  macBuildArgs: (version: string, unsigned: boolean) => string[];
  winBuildArgs: (version: string) => string[];
  macBuildEnv: (env: Env, unsigned: boolean) => Env;
  winBuildEnv: (env: Env) => Env;
  verifyMacApp: (appPath: string, run: Run) => string[];
  notarizeDmgArgs: (dmgPath: string, env: Env) => string[];
  notaryAccepted: (stdout: string) => boolean;
  verifyMacDmg: (dmgPath: string, run: Run) => string[];
  collectFiles: (names: string[], version: string, o: { unsigned: boolean }) => Entry[];
  missingParts: (entries: Entry[]) => string[];
  placeFiles: (o: { buildDir: string; outDir: string; entries: Entry[]; fsx: Fsx }) => Promise<Entry[]>;
  writeManifest: (o: { outDir: string; manifest: unknown; fsx: Fsx }) => void;
  runRelease: (opts: { out: string; version: string; unsigned: boolean }, deps: Deps) => Promise<number>;
};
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
export const ok = (stdout = "", stderr = ""): RunResult => ({ status: 0, stdout, stderr });
export const ng = (stderr = "失敗", stdout = ""): RunResult => ({ status: 1, stdout, stderr });

// 署名と公証が全部そろった Mac の答え（codesign -d は stderr に書く）
export const CODESIGN_D = [
  "Executable=/x/Kaname Bridge.app/Contents/MacOS/Kaname Bridge",
  "Identifier=com.enginebase.kaname.bridge",
  "Format=app bundle with Mach-O universal (x86_64 arm64)",
  "CodeDirectory v=20500 size=1234 flags=0x10000(runtime) hashes=28+7 location=embedded",
  "Authority=Developer ID Application: ENGINE BASE (TEAM123456)",
  "Authority=Developer ID Certification Authority",
  "Authority=Apple Root CA",
  "TeamIdentifier=TEAM123456",
].join("\n");
export const SPCTL_OK =
  "/x/Kaname Bridge.app: accepted\nsource=Notarized Developer ID\norigin=Developer ID Application: ENGINE BASE (TEAM123456)";
export const SPCTL_DMG_OK = `/x/${DMG}: accepted\nsource=Notarized Developer ID\norigin=Developer ID Application: ENGINE BASE (TEAM123456)`;
export const NOTARY_OK = JSON.stringify({
  id: "11111111-2222-3333-4444-555555555555",
  status: "Accepted",
  message: "Processing complete",
});
export const IDENTITIES =
  '  1) ABCDEF0123456789 "Developer ID Application: ENGINE BASE (TEAM123456)"\n     1 valid identities found';

/** 偽の子のプロセス。呼んだ順を残し、決まった答えを返す（over で差し替え） */
export function fakeRun(over: Record<string, RunResult> = {}) {
  const calls: { cmd: string; args: string[]; env?: Env }[] = [];
  const key = (cmd: string, args: string[]) => {
    if (cmd === "codesign") return args[0] === "--verify" ? "codesign --verify" : "codesign -dv";
    if (cmd === "xcrun")
      return `xcrun ${args[0]} ${args[1]}${args[1] === "validate" ? (String(args[2]).endsWith(".dmg") ? " dmg" : " app") : ""}`;
    if (cmd === "spctl") return args.includes("execute") ? "spctl app" : "spctl dmg";
    if (cmd === "security") return "security";
    if (cmd === "pnpm") return args.includes("--mac") ? "pnpm mac" : "pnpm win";
    return cmd;
  };
  const base: Record<string, RunResult> = {
    "codesign --verify": ok(),
    "codesign -dv": ok("", CODESIGN_D),
    "xcrun stapler validate app": ok("The validate action worked!"),
    "xcrun stapler validate dmg": ok("The validate action worked!"),
    "xcrun stapler staple": ok("The staple and validate action worked!"),
    "xcrun notarytool submit": ok(NOTARY_OK),
    "spctl app": ok("", SPCTL_OK),
    "spctl dmg": ok("", SPCTL_DMG_OK),
    security: ok(IDENTITIES),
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

export const SIGNED_ENV: Env = {
  CSC_LINK: "/鍵/developer-id.p12",
  CSC_KEY_PASSWORD: "SECRET-p12-pass",
  APPLE_API_KEY: "/鍵/AuthKey_ABC123.p8",
  APPLE_API_KEY_ID: "ABC123",
  APPLE_API_ISSUER: "SECRET-issuer-uuid",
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
    env: { ...SIGNED_ENV },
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

/** electron-builder.yml の頭の段の中身（注釈を外す） */
