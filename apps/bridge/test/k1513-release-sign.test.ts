// K-1513 Bridge を配る道：Mac は Universal 1 本で署名と公証（D-191.4）・Windows（x64）は署名なしで配る道を直す・目録と置き場。
//   配る台本の中身は scripts/release-lib.mjs（ファイル・子のプロセスを触らない純な関数。触る物は release.mjs が deps で渡す）。
//   ここでは偽の deps で順番と止め方を見る。本物の署名・公証は Mac と Apple の口座が要るので人が確かめる（K1513-HC-001〜004）
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import builderYml from "../electron-builder.yml?raw";
import entitlementsPlist from "../scripts/entitlements.mac.plist?raw";
import pkg from "../package.json";
import { parseManifest, pickInstaller, pickUpdate } from "../../api/src/auth/bridge-release";

type Env = Record<string, string | undefined>;
type RunResult = { status: number | null; stdout: string; stderr: string };
type Run = (cmd: string, args: string[], env?: Env) => RunResult;
type Entry = {
  platform: "mac" | "win";
  arch: "arm64" | "x64";
  kind: "app" | "installer";
  name: string;
  signed: boolean;
  sha256?: string;
  size?: number;
};
type Lib = {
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
type Fsx = {
  mkdir: (dir: string) => void;
  copy: (from: string, to: string) => void;
  size: (path: string) => number;
  sha256: (path: string) => Promise<string>;
  write: (path: string, text: string) => void;
  rename: (from: string, to: string) => void;
};
type Deps = {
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

// 作る段で足す台本。まだ無い間は試験の本体で落ちる（準備で落ちない）ように、試験の中で読む
const lib = async (): Promise<Lib> => (await import("../scripts/release-lib.mjs")) as unknown as Lib;

const V = "0.261206.930";
const ZIP = `Kaname-Bridge-${V}-universal.zip`;
const DMG = `Kaname-Bridge-${V}-universal.dmg`;
const EXE = `Kaname-Bridge-Setup-${V}.exe`;
const BUILD = join("/仮の木", "apps", "bridge", "release");
const OUT = join("/置き場-テスト", "配る物");
const ok = (stdout = "", stderr = ""): RunResult => ({ status: 0, stdout, stderr });
const ng = (stderr = "失敗", stdout = ""): RunResult => ({ status: 1, stdout, stderr });

// 署名と公証が全部そろった Mac の答え（codesign -d は stderr に書く）
const CODESIGN_D = [
  "Executable=/x/Kaname Bridge.app/Contents/MacOS/Kaname Bridge",
  "Identifier=com.enginebase.kaname.bridge",
  "Format=app bundle with Mach-O universal (x86_64 arm64)",
  "CodeDirectory v=20500 size=1234 flags=0x10000(runtime) hashes=28+7 location=embedded",
  "Authority=Developer ID Application: ENGINE BASE (TEAM123456)",
  "Authority=Developer ID Certification Authority",
  "Authority=Apple Root CA",
  "TeamIdentifier=TEAM123456",
].join("\n");
const SPCTL_OK =
  "/x/Kaname Bridge.app: accepted\nsource=Notarized Developer ID\norigin=Developer ID Application: ENGINE BASE (TEAM123456)";
const SPCTL_DMG_OK = `/x/${DMG}: accepted\nsource=Notarized Developer ID\norigin=Developer ID Application: ENGINE BASE (TEAM123456)`;
const NOTARY_OK = JSON.stringify({
  id: "11111111-2222-3333-4444-555555555555",
  status: "Accepted",
  message: "Processing complete",
});
const IDENTITIES =
  '  1) ABCDEF0123456789 "Developer ID Application: ENGINE BASE (TEAM123456)"\n     1 valid identities found';

/** 偽の子のプロセス。呼んだ順を残し、決まった答えを返す（over で差し替え） */
function fakeRun(over: Record<string, RunResult> = {}) {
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
function fakeFs(over: Partial<Fsx> = {}) {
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

const SIGNED_ENV: Env = {
  CSC_LINK: "/鍵/developer-id.p12",
  CSC_KEY_PASSWORD: "SECRET-p12-pass",
  APPLE_API_KEY: "/鍵/AuthKey_ABC123.p8",
  APPLE_API_KEY_ID: "ABC123",
  APPLE_API_ISSUER: "SECRET-issuer-uuid",
};

function deps(over: Partial<Deps> = {}, runOver: Record<string, RunResult> = {}, fsOver: Partial<Fsx> = {}) {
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
function block(key: string): string[] {
  const lines = (builderYml as string).split("\n");
  const i = lines.findIndex((l) => l.replace(/\s+#.*$/, "") === `${key}:`);
  if (i < 0) return [];
  const out: string[] = [];
  for (const l of lines.slice(i + 1)) {
    if (/^\S/.test(l)) break;
    const s = l.replace(/\s+#.*$/, "");
    if (s.trim() && !s.trim().startsWith("#")) out.push(s);
  }
  return out;
}

describe("K-1513 組み立ての設定（electron-builder.yml・入れる権限）", () => {
  it("K1513-REL-001 Mac は Universal 1 本（dmg と zip の arch が universal だけ・名前の形はそのまま）", () => {
    const mac = block("mac");
    const arch = mac.filter((l) => /^\s*arch:/.test(l)).map((l) => l.trim());
    expect(arch).toEqual(["arch: [universal]", "arch: [universal]"]);
    expect(mac.join("\n")).not.toMatch(/arm64|x64/);
    expect(mac.join("\n")).toMatch(/target: dmg/);
    expect(mac.join("\n")).toMatch(/target: zip/);
    expect(mac.join("\n")).toContain('artifactName: "Kaname-Bridge-${version}-${arch}.${ext}"');
  });

  it("K1513-REL-002 Mac は hardened runtime・公証あり・入れる権限のファイル・dmg も署名する", () => {
    const mac = block("mac").map((l) => l.trim());
    expect(mac).toContain("hardenedRuntime: true");
    expect(mac).toContain("notarize: true");
    expect(mac).toContain("entitlements: scripts/entitlements.mac.plist");
    expect(mac).toContain("entitlementsInherit: scripts/entitlements.mac.plist");
    expect(block("dmg").map((l) => l.trim())).toContain("sign: true");
  });

  it("K1513-REL-003 入れる権限は JIT と署名なしの実行の 2 つだけ（デバッグを許す権限を持たない）", () => {
    const keys = [...(entitlementsPlist as string).matchAll(/<key>([^<]+)<\/key>\s*<true\/>/g)].map((m) => m[1]);
    expect(keys.sort()).toEqual([
      "com.apple.security.cs.allow-jit",
      "com.apple.security.cs.allow-unsigned-executable-memory",
    ]);
    expect(entitlementsPlist as string).not.toMatch(
      /get-task-allow|disable-executable-page-protection|disable-library-validation/,
    );
  });

  it("K1513-REL-004 Windows は nsis の x64 で署名の設定を持たない（証明書の字が設定に無い）", () => {
    const win = block("win").map((l) => l.trim());
    expect(win).toContain("- target: nsis");
    expect(win).toContain("arch: [x64]");
    expect(builderYml as string).not.toMatch(
      /certificateFile|certificatePassword|certificateSha1|certificateSubjectName|signtoolOptions|azureSignOptions/,
    );
    const nsis = block("nsis").map((l) => l.trim());
    expect(nsis).toContain("oneClick: true");
    expect(nsis).toContain("perMachine: false");
  });

  it("K1513-REL-040 package.json：release は署名と公証つき・release:unsigned は開発用", () => {
    const s = (pkg as { scripts: Record<string, string> }).scripts;
    expect(s["release"]).toBe("node scripts/release.mjs");
    expect(s["release:unsigned"]).toBe("node scripts/release.mjs --unsigned");
  });
});

describe("K-1513 指定の読み（parseArgs）", () => {
  it("K1513-REL-005 既定は署名あり・版は空（日時で付ける）・--win は前の使い方として受ける・--out と --version を読む", async () => {
    const L = await lib();
    expect(L.parseArgs([], { out: "/既定" })).toEqual({ out: "/既定", version: null, unsigned: false });
    expect(L.parseArgs(["--win"], { out: "/既定" })).toEqual({ out: "/既定", version: null, unsigned: false });
    expect(L.parseArgs(["--unsigned", "--out", "/置き場 写し", "--version", V], { out: "/既定" })).toEqual({
      out: "/置き場 写し",
      version: V,
      unsigned: true,
    });
    expect(L.stampVersion(new Date(2026, 11, 6, 9, 5))).toBe("0.261206.905");
  });

  it("K1513-REL-006 --arch・知らない指定・形の違う版・値の無い --out は止める", async () => {
    const L = await lib();
    expect(() => L.parseArgs(["--arch", "arm64"], { out: "/既定" })).toThrow(
      /--arch はもう使えません（Mac は Universal 1 本・D-191.4）/,
    );
    expect(() => L.parseArgs(["--mac-only"], { out: "/既定" })).toThrow(/知らない指定です: --mac-only/);
    expect(() => L.parseArgs(["--version", "1.2"], { out: "/既定" })).toThrow(/版は 数\.数\.数 で書きます/);
    expect(() => L.parseArgs(["--version", "０.261206.930"], { out: "/既定" })).toThrow(/版は 数\.数\.数 で書きます/);
    expect(() => L.parseArgs(["--out"], { out: "/既定" })).toThrow(/--out の後に置き場を書きます/);
  });
});

describe("K-1513 作る前の確かめ（preflight）", () => {
  it("K1513-REL-007 Mac でない台（CI の Linux・Windows）では作らない", async () => {
    const L = await lib();
    const r = fakeRun();
    for (const platform of ["linux", "win32"]) {
      const p = L.preflight({ platform, env: { ...SIGNED_ENV }, unsigned: false, run: r.run });
      expect(p).toEqual([expect.stringContaining("Mac の配る物は Mac（darwin）で作ります")]);
      expect(L.preflight({ platform, env: {}, unsigned: true, run: r.run })).toEqual([
        expect.stringContaining("Mac の配る物は Mac（darwin）で作ります"),
      ]);
    }
    expect(r.calls).toEqual([]);
  });

  it("K1513-REL-008 署名の証明書が無い（空白だけの値も無いと同じ）", async () => {
    const L = await lib();
    const r = fakeRun();
    const env = { APPLE_KEYCHAIN_PROFILE: "kaname-notary" };
    for (const e of [env, { ...env, CSC_LINK: "   ", CSC_NAME: "\t" }]) {
      expect(L.preflight({ platform: "darwin", env: e, unsigned: false, run: r.run })).toEqual([
        expect.stringContaining("署名の証明書がありません（CSC_LINK と CSC_KEY_PASSWORD、または CSC_NAME）"),
      ]);
    }
  });

  it("K1513-REL-009 CSC_LINK があって合言葉が無い", async () => {
    const L = await lib();
    const p = L.preflight({
      platform: "darwin",
      env: { CSC_LINK: "/鍵/a.p12", APPLE_KEYCHAIN_PROFILE: "kaname-notary" },
      unsigned: false,
      run: fakeRun().run,
    });
    expect(p).toEqual([expect.stringContaining("CSC_KEY_PASSWORD がありません（CSC_LINK の証明書の合言葉）")]);
  });

  it("K1513-REL-010 CSC_NAME は鍵束の Developer ID Application の証明書と照らす", async () => {
    const L = await lib();
    const env = { CSC_NAME: "ENGINE BASE (TEAM123456)", APPLE_KEYCHAIN_PROFILE: "kaname-notary" };
    const good = fakeRun();
    expect(L.preflight({ platform: "darwin", env, unsigned: false, run: good.run })).toEqual([]);
    expect(good.calls[0]).toMatchObject({ cmd: "security", args: ["find-identity", "-v", "-p", "codesigning"] });
    const none = fakeRun({ security: ok("     0 valid identities found") });
    expect(L.preflight({ platform: "darwin", env, unsigned: false, run: none.run })).toEqual([
      expect.stringContaining("鍵束に Developer ID Application の証明書「ENGINE BASE (TEAM123456)」がありません"),
    ]);
    const devOnly = fakeRun({
      security: ok('  1) AAAA "Apple Development: ENGINE BASE (TEAM123456)"\n     1 valid identities found'),
    });
    expect(L.preflight({ platform: "darwin", env, unsigned: false, run: devOnly.run })).toHaveLength(1);
  });

  it("K1513-REL-011 公証の鍵：無い・3 つの一部だけ・API キーの 3 つ・鍵束の名前", async () => {
    const L = await lib();
    const sign = { CSC_LINK: "/鍵/a.p12", CSC_KEY_PASSWORD: "x" };
    const pf = (e: Env) =>
      L.preflight({ platform: "darwin", env: { ...sign, ...e }, unsigned: false, run: fakeRun().run });
    expect(pf({})).toEqual([
      expect.stringContaining(
        "公証の鍵がありません（APPLE_API_KEY・APPLE_API_KEY_ID・APPLE_API_ISSUER の 3 つ、または APPLE_KEYCHAIN_PROFILE）",
      ),
    ]);
    expect(pf({ APPLE_API_KEY: "/鍵/k.p8", APPLE_API_ISSUER: " " })).toEqual([
      expect.stringContaining("公証の鍵が足りません：APPLE_API_KEY_ID・APPLE_API_ISSUER"),
    ]);
    expect(pf({ APPLE_API_KEY: "/鍵/k.p8", APPLE_API_KEY_ID: "K", APPLE_API_ISSUER: "I" })).toEqual([]);
    expect(pf({ APPLE_KEYCHAIN_PROFILE: "kaname-notary" })).toEqual([]);
    expect(pf({ APPLE_API_KEY: "/鍵/k.p8", APPLE_KEYCHAIN_PROFILE: "kaname-notary" })).toEqual([]);
  });

  it("K1513-REL-012 署名なし（開発用）は Mac なら鍵を見ずに通す", async () => {
    const L = await lib();
    const r = fakeRun();
    expect(L.preflight({ platform: "darwin", env: {}, unsigned: true, run: r.run })).toEqual([]);
    expect(r.calls).toEqual([]);
  });
});

describe("K-1513 署名と公証の確かめ（組み立てた後）", () => {
  const APP = join(BUILD, "mac-universal", "Kaname Bridge.app");

  it("K1513-REL-013 全部そろった .app は問題なし（決まった命令で見る）", async () => {
    const L = await lib();
    expect(L.APP_DIR).toBe(join("mac-universal", "Kaname Bridge.app"));
    const r = fakeRun();
    expect(L.verifyMacApp(APP, r.run)).toEqual([]);
    expect(r.calls.map((c) => [c.cmd, ...c.args])).toEqual(
      expect.arrayContaining([
        ["codesign", "--verify", "--deep", "--strict", "--verbose=2", APP],
        ["codesign", "-dv", "--verbose=4", APP],
        ["xcrun", "stapler", "validate", APP],
        ["spctl", "--assess", "--type", "execute", "-vv", APP],
      ]),
    );
  });

  it("K1513-REL-014 codesign --verify が落ちる（署名が壊れている）", async () => {
    const L = await lib();
    const p = L.verifyMacApp(APP, fakeRun({ "codesign --verify": ng("a sealed resource is missing or invalid") }).run);
    expect(p).toEqual([expect.stringContaining("署名が壊れています（codesign --verify）")]);
  });

  it("K1513-REL-015 Developer ID Application でない署名（その場の署名・期限切れで別の名）", async () => {
    const L = await lib();
    const adhoc = CODESIGN_D.replace(/Authority=.*\n/g, "").replace(
      "TeamIdentifier=TEAM123456",
      "Signature=adhoc\nTeamIdentifier=not set",
    );
    expect(L.verifyMacApp(APP, fakeRun({ "codesign -dv": ok("", adhoc) }).run)).toEqual([
      expect.stringContaining("Developer ID Application の署名ではありません"),
    ]);
    const dev = CODESIGN_D.replace("Developer ID Application:", "Apple Development:");
    expect(L.verifyMacApp(APP, fakeRun({ "codesign -dv": ok("", dev) }).run)).toEqual([
      expect.stringContaining("Developer ID Application の署名ではありません"),
    ]);
  });

  it("K1513-REL-016 hardened runtime が付いていない", async () => {
    const L = await lib();
    const noRt = CODESIGN_D.replace("flags=0x10000(runtime)", "flags=0x0(none)");
    expect(L.verifyMacApp(APP, fakeRun({ "codesign -dv": ok("", noRt) }).run)).toEqual([
      expect.stringContaining("hardened runtime が付いていません"),
    ]);
  });

  it("K1513-REL-017 Universal でない（片方の CPU だけ）", async () => {
    const L = await lib();
    const arm = CODESIGN_D.replace("Mach-O universal (x86_64 arm64)", "Mach-O thin (arm64)");
    expect(L.verifyMacApp(APP, fakeRun({ "codesign -dv": ok("", arm) }).run)).toEqual([
      expect.stringContaining("Universal（x86_64 と arm64）になっていません"),
    ]);
  });

  it("K1513-REL-018 公証の印（staple）が付いていない", async () => {
    const L = await lib();
    const p = L.verifyMacApp(
      APP,
      fakeRun({ "xcrun stapler validate app": ng("does not have a ticket stapled to it.") }).run,
    );
    expect(p).toEqual([expect.stringContaining("公証の印（staple）が付いていません")]);
  });

  it("K1513-REL-019 Gatekeeper が通さない・答えが思った形でない（accepted でも公証の出どころでない）", async () => {
    const L = await lib();
    const rej = fakeRun({
      "spctl app": { status: 3, stdout: "", stderr: "/x/Kaname Bridge.app: rejected\nsource=Unnotarized Developer ID" },
    });
    expect(L.verifyMacApp(APP, rej.run)).toEqual([expect.stringContaining("Gatekeeper が通しません（spctl）")]);
    const odd = fakeRun({ "spctl app": ok("", "/x/Kaname Bridge.app: accepted\nsource=Developer ID") });
    expect(L.verifyMacApp(APP, odd.run)).toEqual([expect.stringContaining("Gatekeeper が通しません（spctl）")]);
    const empty = fakeRun({ "spctl app": ok("", "") });
    expect(L.verifyMacApp(APP, empty.run)).toEqual([expect.stringContaining("Gatekeeper が通しません（spctl）")]);
  });

  it("K1513-REL-020 dmg を公証に出す命令（API キー・鍵束の名前・待つ上限 30 分）", async () => {
    const L = await lib();
    const dmg = join(BUILD, DMG);
    const tail = ["--wait", "--timeout", "30m", "--output-format", "json"];
    expect(
      L.notarizeDmgArgs(dmg, {
        APPLE_API_KEY: "/鍵/k.p8",
        APPLE_API_KEY_ID: "K1",
        APPLE_API_ISSUER: "I1",
        APPLE_KEYCHAIN_PROFILE: "p",
      }),
    ).toEqual(["notarytool", "submit", dmg, "--key", "/鍵/k.p8", "--key-id", "K1", "--issuer", "I1", ...tail]);
    expect(L.notarizeDmgArgs(dmg, { APPLE_KEYCHAIN_PROFILE: "kaname-notary" })).toEqual([
      "notarytool",
      "submit",
      dmg,
      "--keychain-profile",
      "kaname-notary",
      ...tail,
    ]);
    expect(
      L.notarizeDmgArgs(dmg, { APPLE_KEYCHAIN_PROFILE: "kaname-notary", APPLE_KEYCHAIN: "/鍵/build.keychain" }),
    ).toEqual([
      "notarytool",
      "submit",
      dmg,
      "--keychain-profile",
      "kaname-notary",
      "--keychain",
      "/鍵/build.keychain",
      ...tail,
    ]);
  });

  it("K1513-REL-021 公証の答えは status が Accepted のときだけ通る", async () => {
    const L = await lib();
    expect(L.notaryAccepted(NOTARY_OK)).toBe(true);
    expect(L.notaryAccepted(JSON.stringify({ status: "Invalid" }))).toBe(false);
    expect(L.notaryAccepted(JSON.stringify({ status: "In Progress" }))).toBe(false);
    expect(L.notaryAccepted("Conducting pre-submission checks...\nstatus: Accepted")).toBe(false);
    expect(L.notaryAccepted("")).toBe(false);
  });

  it("K1513-REL-022 dmg の確かめ：印と Gatekeeper（開く形）", async () => {
    const L = await lib();
    const dmg = join(BUILD, DMG);
    const good = fakeRun();
    expect(L.verifyMacDmg(dmg, good.run)).toEqual([]);
    expect(good.calls.map((c) => [c.cmd, ...c.args])).toEqual([
      ["xcrun", "stapler", "validate", dmg],
      ["spctl", "--assess", "--type", "open", "--context", "context:primary-signature", "-vv", dmg],
    ]);
    expect(L.verifyMacDmg(dmg, fakeRun({ "xcrun stapler validate dmg": ng() }).run)).toEqual([
      expect.stringContaining("dmg に公証の印（staple）が付いていません"),
    ]);
    expect(
      L.verifyMacDmg(dmg, fakeRun({ "spctl dmg": { status: 3, stdout: "", stderr: `${dmg}: rejected` } }).run),
    ).toEqual([expect.stringContaining("dmg を Gatekeeper が通しません（spctl）")]);
  });
});

describe("K-1513 組み立ての命令と環境", () => {
  it("K1513-REL-023 Mac は Universal の zip と dmg・Windows は nsis の x64（署名なしは Mac の署名と公証を切る）", async () => {
    const L = await lib();
    const meta = [`-c.extraMetadata.version=${V}`, "--publish", "never"];
    expect(L.macBuildArgs(V, false)).toEqual([
      "exec",
      "electron-builder",
      "--mac",
      "zip",
      "dmg",
      "--universal",
      ...meta,
    ]);
    expect(L.macBuildArgs(V, true)).toEqual([
      "exec",
      "electron-builder",
      "--mac",
      "zip",
      "dmg",
      "--universal",
      ...meta,
      "-c.mac.identity=null",
      "-c.mac.notarize=false",
      "-c.dmg.sign=false",
    ]);
    expect(L.winBuildArgs(V)).toEqual(["exec", "electron-builder", "--win", "nsis", "--x64", ...meta]);
  });

  it("K1513-REL-024 Windows の組み立てに Mac の証明書を渡さない・元の環境を変えない", async () => {
    const L = await lib();
    const env: Env = {
      ...SIGNED_ENV,
      CSC_NAME: "ENGINE BASE",
      WIN_CSC_LINK: "/鍵/w.pfx",
      WIN_CSC_KEY_PASSWORD: "w",
      PATH: "/usr/bin",
    };
    const before = { ...env };
    const w = L.winBuildEnv(env);
    for (const k of ["CSC_LINK", "CSC_KEY_PASSWORD", "CSC_NAME", "WIN_CSC_LINK", "WIN_CSC_KEY_PASSWORD"])
      expect(w[k]).toBeUndefined();
    expect(w["CSC_IDENTITY_AUTO_DISCOVERY"]).toBe("false");
    expect(w["PATH"]).toBe("/usr/bin");
    const mu = L.macBuildEnv(env, true);
    for (const k of ["CSC_LINK", "CSC_KEY_PASSWORD", "CSC_NAME"]) expect(mu[k]).toBeUndefined();
    expect(mu["CSC_IDENTITY_AUTO_DISCOVERY"]).toBe("false");
    const ms = L.macBuildEnv(env, false);
    expect(ms).toEqual(env);
    expect(ms).not.toBe(env);
    expect(env).toEqual(before);
  });
});

describe("K-1513 目録と置き場", () => {
  it("K1513-REL-025 Universal の 1 本を Apple シリコンと Intel の両方の行に載せる・Windows は署名なし・ほかの物は載せない", async () => {
    const L = await lib();
    const names = [
      ZIP,
      DMG,
      EXE,
      `${ZIP}.blockmap`,
      `${EXE}.blockmap`,
      "builder-debug.yml",
      "latest-mac.yml",
      `Kaname-Bridge-${V}-arm64.zip`,
      "Kaname-Bridge-0.261206.93-universal.zip",
      "Kaname-Bridge-0.261206.9300-universal.dmg",
      "Kaname-Bridge-Setup-0.261205.100.exe",
    ];
    expect(L.collectFiles(names, V, { unsigned: false })).toEqual([
      { platform: "mac", arch: "arm64", kind: "app", name: ZIP, signed: true },
      { platform: "mac", arch: "x64", kind: "app", name: ZIP, signed: true },
      { platform: "mac", arch: "arm64", kind: "installer", name: DMG, signed: true },
      { platform: "mac", arch: "x64", kind: "installer", name: DMG, signed: true },
      { platform: "win", arch: "x64", kind: "app", name: EXE, signed: false },
      { platform: "win", arch: "x64", kind: "installer", name: EXE, signed: false },
    ]);
    expect(L.collectFiles([ZIP, DMG, EXE], V, { unsigned: true }).every((e) => e.signed === false)).toBe(true);
  });

  it("K1513-REL-026 欠けた物を 1 つずつ言う（何も無ければ 3 つとも）", async () => {
    const L = await lib();
    const all = L.collectFiles([ZIP, DMG, EXE], V, { unsigned: false });
    expect(L.missingParts(all)).toEqual([]);
    expect(L.missingParts(all.filter((e) => e.name !== ZIP))).toEqual([
      expect.stringContaining("Mac の入れ替え用の中身（universal の zip）ができていません"),
    ]);
    expect(L.missingParts(all.filter((e) => e.name !== DMG))).toEqual([
      expect.stringContaining("Mac のインストーラ（universal の dmg）ができていません"),
    ]);
    expect(L.missingParts(all.filter((e) => e.name !== EXE))).toEqual([
      expect.stringContaining("Windows のインストーラ（Setup の exe）ができていません"),
    ]);
    expect(L.missingParts([])).toHaveLength(3);
  });

  it("K1513-REL-027 置き場へ写して、置き場の物から指紋と大きさを数える（同じ名前は上書き・1 回だけ写す・元の並びを変えない）", async () => {
    const L = await lib();
    const entries = L.collectFiles([ZIP, DMG, EXE], V, { unsigned: false });
    const before = JSON.parse(JSON.stringify(entries));
    const f = fakeFs();
    f.files.set(join(OUT, ZIP), "前に置いた古い中身");
    const placed = await L.placeFiles({ buildDir: BUILD, outDir: OUT, entries, fsx: f.fsx });
    expect(f.ops).toEqual([
      `mkdir ${OUT}`,
      `copy ${join(BUILD, ZIP)} -> ${join(OUT, ZIP)}`,
      `copy ${join(BUILD, DMG)} -> ${join(OUT, DMG)}`,
      `copy ${join(BUILD, EXE)} -> ${join(OUT, EXE)}`,
    ]);
    const z = placed.find((e) => e.name === ZIP)!;
    expect(z.size).toBe(`中身:${join(BUILD, ZIP)}`.length);
    expect(z.sha256).toBe(await f.fsx.sha256(join(OUT, ZIP)));
    expect(placed.filter((e) => e.name === ZIP).map((e) => e.sha256)).toEqual([z.sha256, z.sha256]);
    expect(entries).toEqual(before);
    const same = fakeFs();
    await L.placeFiles({ buildDir: BUILD, outDir: BUILD, entries, fsx: same.fsx });
    expect(same.ops.filter((o) => o.startsWith("copy"))).toEqual([]);
  });

  it("K1513-REL-028 目録は .tmp に書いてから名前を替える（2 字下げの JSON・最後に改行）", async () => {
    const L = await lib();
    expect(L.MANIFEST).toBe("kaname-bridge.json");
    const f = fakeFs();
    const manifest = { version: V, released_at: "2026-12-06T00:30:00.000Z", files: [] };
    L.writeManifest({ outDir: OUT, manifest, fsx: f.fsx });
    expect(f.ops).toEqual([
      `write ${join(OUT, "kaname-bridge.json.tmp")}`,
      `rename ${join(OUT, "kaname-bridge.json.tmp")} -> ${join(OUT, "kaname-bridge.json")}`,
    ]);
    expect(f.files.get(join(OUT, "kaname-bridge.json"))).toBe(JSON.stringify(manifest, null, 2) + "\n");
  });

  it("K1513-REL-029 作った目録を API の読み（parseManifest）が受け、Apple シリコン・Intel・Windows に正しい物を渡す", async () => {
    const L = await lib();
    const f = fakeFs();
    const files = await L.placeFiles({
      buildDir: BUILD,
      outDir: OUT,
      entries: L.collectFiles([ZIP, DMG, EXE], V, { unsigned: false }),
      fsx: f.fsx,
    });
    const shaOk = files.map((e) => ({ ...e, sha256: "a".repeat(64) }));
    const m = parseManifest({ version: V, released_at: "2026-12-06T00:30:00.000Z", files: shaOk });
    expect(m).not.toBeNull();
    expect(pickUpdate(m!, "mac", "arm64")?.name).toBe(ZIP);
    expect(pickUpdate(m!, "mac", "x64")?.name).toBe(ZIP);
    expect(pickInstaller(m!, "mac")?.name).toBe(DMG);
    expect(pickUpdate(m!, "win", "x64")?.name).toBe(EXE);
    expect(pickInstaller(m!, "win")?.name).toBe(EXE);
  });
});

describe("K-1513 配る台本の流れ（runRelease）", () => {
  const OPTS = { out: OUT, version: V, unsigned: false };

  it("K1513-REL-030 そろえば：確かめ→組み立て→Mac→Windows→.app の確かめ→dmg の公証→印→dmg の確かめ→置き場→目録（最後）", async () => {
    const L = await lib();
    const x = deps();
    expect(await L.runRelease(OPTS, x.d)).toBe(0);
    expect(x.r.keys()).toEqual([
      "pnpm mac",
      "pnpm win",
      "codesign --verify",
      "codesign -dv",
      "xcrun stapler validate app",
      "spctl app",
      "xcrun notarytool submit",
      "xcrun stapler staple",
      "xcrun stapler validate dmg",
      "spctl dmg",
    ]);
    expect(x.order.indexOf("build")).toBe(0);
    expect(x.f.ops.at(-1)).toBe(`rename ${join(OUT, "kaname-bridge.json.tmp")} -> ${join(OUT, "kaname-bridge.json")}`);
    expect(x.f.ops.filter((o) => o.startsWith("write") || o.startsWith("rename"))).toHaveLength(2);
    const m = JSON.parse(x.f.files.get(join(OUT, "kaname-bridge.json"))!);
    expect(m.version).toBe(V);
    expect(m.released_at).toBe("2026-12-06T00:30:00.000Z");
    expect(m.files.map((e: Entry) => `${e.platform}/${e.arch}/${e.kind}/${e.name}/${e.signed}`)).toEqual([
      `mac/arm64/app/${ZIP}/true`,
      `mac/x64/app/${ZIP}/true`,
      `mac/arm64/installer/${DMG}/true`,
      `mac/x64/installer/${DMG}/true`,
      `win/x64/app/${EXE}/false`,
      `win/x64/installer/${EXE}/false`,
    ]);
    const win = x.r.calls.find((c) => c.cmd === "pnpm" && c.args.includes("--win"))!;
    expect(win.env?.["CSC_LINK"]).toBeUndefined();
    expect(win.env?.["CSC_KEY_PASSWORD"]).toBeUndefined();
    expect(x.logs.join("\n")).toContain(`版 ${V} を置きました（${OUT}）`);
  });

  it("K1513-REL-031 作る前の確かめが赤なら 2 で終わり、何も組み立てず何も書かない", async () => {
    const L = await lib();
    const x = deps({ env: {} });
    expect(await L.runRelease(OPTS, x.d)).toBe(2);
    expect(x.built()).toBe(0);
    expect(x.r.calls).toEqual([]);
    expect(x.f.ops).toEqual([]);
    expect(x.errs.join("\n")).toContain("署名の証明書がありません");
    expect(x.errs.join("\n")).toContain("配る物を作りませんでした");
  });

  it("K1513-REL-032 組み立て（build・Mac・Windows）のどれかが落ちたら 1 で終わり、目録を書かない", async () => {
    const L = await lib();
    const b = deps({ build: () => 1 });
    expect(await L.runRelease(OPTS, b.d)).toBe(1);
    expect(b.r.calls).toEqual([]);
    expect(b.errs.join("\n")).toContain("組み立て（pnpm -s build）が失敗しました");
    const mac = deps({}, { "pnpm mac": ng() });
    expect(await L.runRelease(OPTS, mac.d)).toBe(1);
    expect(mac.r.keys()).toEqual(["pnpm mac"]);
    expect(mac.errs.join("\n")).toContain("Mac の配る物（Universal）の組み立てが失敗しました");
    const win = deps({}, { "pnpm win": ng() });
    expect(await L.runRelease(OPTS, win.d)).toBe(1);
    expect(win.errs.join("\n")).toContain("Windows の配る物（x64・署名なし）の組み立てが失敗しました");
    for (const x of [b, mac, win]) expect(x.f.ops).toEqual([]);
  });

  it("K1513-REL-033 できた物が欠けたら 1 で終わり、確かめにも進まず目録を書かない", async () => {
    const L = await lib();
    const x = deps({ list: () => [ZIP, DMG] });
    expect(await L.runRelease(OPTS, x.d)).toBe(1);
    expect(x.errs.join("\n")).toContain("Windows のインストーラ（Setup の exe）ができていません");
    expect(x.r.keys()).toEqual(["pnpm mac", "pnpm win"]);
    expect(x.f.ops).toEqual([]);
  });

  it("K1513-REL-034 .app の署名の確かめが赤なら 1 で終わり、公証に出さず目録を書かない", async () => {
    const L = await lib();
    const x = deps({}, { "xcrun stapler validate app": ng() });
    expect(await L.runRelease(OPTS, x.d)).toBe(1);
    expect(x.errs.join("\n")).toContain("公証の印（staple）が付いていません");
    expect(x.r.keys()).not.toContain("xcrun notarytool submit");
    expect(x.f.ops).toEqual([]);
  });

  it("K1513-REL-035 dmg の公証が通らない（Invalid・時間切れ）なら 1 で終わり、印を付けず目録を書かない", async () => {
    const L = await lib();
    for (const res of [ok(JSON.stringify({ status: "Invalid" })), ng("Error: timeout of 30m reached")]) {
      const x = deps({}, { "xcrun notarytool submit": res });
      expect(await L.runRelease(OPTS, x.d)).toBe(1);
      expect(x.errs.join("\n")).toContain("dmg の公証が通りませんでした");
      expect(x.r.keys()).not.toContain("xcrun stapler staple");
      expect(x.f.ops).toEqual([]);
    }
  });

  it("K1513-REL-036 dmg に印を付けられない・dmg の確かめが赤なら 1 で終わり、目録を書かない", async () => {
    const L = await lib();
    const st = deps({}, { "xcrun stapler staple": ng() });
    expect(await L.runRelease(OPTS, st.d)).toBe(1);
    expect(st.errs.join("\n")).toContain("dmg に公証の印を付けられませんでした");
    const sp = deps({}, { "spctl dmg": { status: 3, stdout: "", stderr: "rejected" } });
    expect(await L.runRelease(OPTS, sp.d)).toBe(1);
    expect(sp.errs.join("\n")).toContain("dmg を Gatekeeper が通しません（spctl）");
    for (const x of [st, sp]) expect(x.f.ops).toEqual([]);
  });

  it("K1513-REL-037 置き場へ写せない・指紋を数えられないなら 1 で終わり、目録を書かない（前の目録はそのまま）", async () => {
    const L = await lib();
    const cp = deps(
      {},
      {},
      {
        copy: () => {
          throw new Error("容量が足りません");
        },
      },
    );
    expect(await L.runRelease(OPTS, cp.d)).toBe(1);
    expect(cp.errs.join("\n")).toContain("置き場へ写せませんでした：容量が足りません");
    const sha = deps(
      {},
      {},
      {
        sha256: async () => {
          throw new Error("読めません");
        },
      },
    );
    expect(await L.runRelease(OPTS, sha.d)).toBe(1);
    expect(sha.errs.join("\n")).toContain("置き場へ写せませんでした：読めません");
    for (const x of [cp, sha])
      expect(x.f.ops.filter((o) => o.startsWith("write") || o.startsWith("rename"))).toEqual([]);
  });

  it("K1513-REL-038 署名なし（開発用）：鍵なしで作り、署名と公証の確かめを飛ばし、目録は signed false・上げない注意を出す", async () => {
    const L = await lib();
    const x = deps({ env: { PATH: "/usr/bin" } });
    expect(await L.runRelease({ ...OPTS, unsigned: true }, x.d)).toBe(0);
    expect(x.r.keys()).toEqual(["pnpm mac", "pnpm win"]);
    const mac = x.r.calls[0]!;
    expect(mac.args).toContain("-c.mac.identity=null");
    expect(mac.env?.["CSC_IDENTITY_AUTO_DISCOVERY"]).toBe("false");
    const m = JSON.parse(x.f.files.get(join(OUT, "kaname-bridge.json"))!);
    expect(m.files.every((e: Entry) => e.signed === false)).toBe(true);
    expect(x.logs.join("\n")).toContain("署名なしの版です（開発用）。staging・本番の置き場に上げないでください");
  });

  it("K1513-REL-039 秘密の値（証明書の合言葉・公証の鍵）を出す文に書かない（名前だけ）", async () => {
    const L = await lib();
    const half = { CSC_LINK: "/鍵/a.p12", CSC_KEY_PASSWORD: "SECRET-p12-pass", APPLE_API_ISSUER: "SECRET-issuer-uuid" };
    const p = L.preflight({ platform: "darwin", env: half, unsigned: false, run: fakeRun().run });
    expect(p.join("\n")).not.toMatch(/SECRET-/);
    for (const x of [
      deps(),
      deps({}, { "xcrun notarytool submit": ok(JSON.stringify({ status: "Invalid" })) }),
      deps({ env: half }),
    ]) {
      await L.runRelease(OPTS, x.d);
      expect([...x.logs, ...x.errs].join("\n")).not.toMatch(/SECRET-/);
    }
  });
});
