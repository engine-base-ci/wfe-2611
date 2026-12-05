// K-1513 Bridge を配る道：Mac は Universal 1 本で署名と公証（D-191.4）・Windows（x64）は署名なしで配る道を直す・目録と置き場。
//   配る台本の中身は scripts/release-lib.mjs（ファイル・子のプロセスを触らない純な関数。触る物は release.mjs が deps で渡す）。
//   ここでは偽の deps で順番と止め方を見る。本物の署名・公証は Mac と Apple の口座が要るので人が確かめる（K1513-HC-001〜004）
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import builderYml from "../electron-builder.yml?raw";
import entitlementsPlist from "../scripts/entitlements.mac.plist?raw";
import pkg from "../package.json";
import { type Env, lib, V, DMG, BUILD, ok, ng, CODESIGN_D, NOTARY_OK, SIGNED_ENV, fakeRun } from "./k1513-fakes";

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
