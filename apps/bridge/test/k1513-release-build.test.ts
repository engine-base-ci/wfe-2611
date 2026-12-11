// K-1513 Bridge を配る道：Mac は Universal 1 本・Mac も Windows も署名と公証なし（D-191.22：Apple Developer Program に今は入らない。
//   D-191.4 の「Mac だけ署名と公証」を改めた）・Windows（x64）の配る道を直す・目録と置き場。
//   配る台本の中身は scripts/release-lib.mjs（ファイル・子のプロセスを触らない純な関数。触る物は release.mjs が deps で渡す）。
//   ここでは組み立ての設定・指定の読み・作る前の確かめ・組み立ての命令と環境を見る（目録と流れは k1513-release-manifest.test.ts）。
//   開くときの OS の警告は出る。越え方は画面の部品 OsWarning が案内する（K-369 の部品・K-374／K-375 がつなぐ。この葉は触らない）
import { describe, expect, it } from "vitest";
import builderYml from "../electron-builder.yml?raw";
import pkg from "../package.json";
import { type Env, lib, V, LEFT_SIGN_ENV, API, WEB, TARGET } from "./k1513-fakes";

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

/** yml の注釈を外した中身（設定の字だけを見る） */
const ymlBody = () =>
  (builderYml as string)
    .split("\n")
    .map((l) => l.replace(/\s+#.*$/, ""))
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n");

describe("K-1513 組み立ての設定（electron-builder.yml）", () => {
  it("K1513-REL-001 Mac は Universal 1 本（dmg と zip の arch が universal だけ・名前の形はそのまま）", () => {
    const mac = block("mac");
    const arch = mac.filter((l) => /^\s*arch:/.test(l)).map((l) => l.trim());
    expect(arch).toEqual(["arch: [universal]", "arch: [universal]"]);
    expect(mac.join("\n")).not.toMatch(/arm64|x64/);
    expect(mac.join("\n")).toMatch(/target: dmg/);
    expect(mac.join("\n")).toMatch(/target: zip/);
    expect(mac.join("\n")).toContain('artifactName: "Kaname-Bridge-${version}-${arch}.${ext}"');
  });

  it('K1513-REL-002 Mac は Apple の証明書で署名せず公証しない（その場の署名 identity "-" だけ・hardened runtime なし・入れる権限のファイルなし）', () => {
    const mac = block("mac").map((l) => l.trim());
    expect(mac).toContain('identity: "-"');
    expect(mac).toContain("hardenedRuntime: false");
    expect(mac).toContain("notarize: false");
    expect(ymlBody()).not.toMatch(/notarize:\s*true|entitlements|gatekeeperAssess/);
    expect(block("dmg").map((l) => l.trim())).not.toContain("sign: true");
  });

  it("K1513-REL-003 配る台本は署名・公証の命令と鍵の名前を持たない・入れる権限のファイルを置かない", async () => {
    const libText = ((await import("../scripts/release-lib.mjs?raw")) as { default: string }).default;
    const mainText = ((await import("../scripts/release.mjs?raw")) as { default: string }).default;
    for (const t of [libText, mainText]) {
      expect(t).not.toMatch(/codesign|spctl|xcrun|notarytool|stapler|find-identity/);
      expect(t).not.toMatch(/APPLE_API_KEY|APPLE_API_ISSUER|APPLE_KEYCHAIN/);
    }
    expect(Object.keys(import.meta.glob("../scripts/*.plist"))).toEqual([]);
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

  it("K1513-REL-040 package.json：release は今の字のまま（node scripts/release.mjs）", () => {
    const s = (pkg as { scripts: Record<string, string> }).scripts;
    expect(s["release"]).toBe("node scripts/release.mjs");
  });
});

describe("K-1513 指定の読み（parseArgs）", () => {
  it("K1513-REL-005 版は空（日時で付ける）・--win と --unsigned は前の使い方として受けて何もしない・--out と --version と置き場ごとのつなぎ先を読む", async () => {
    const L = await lib();
    const none = { out: "/既定", version: null, apiBase: null, webBase: null };
    expect(L.parseArgs([], { out: "/既定" })).toEqual(none);
    expect(L.parseArgs(["--win"], { out: "/既定" })).toEqual(none);
    expect(L.parseArgs(["--unsigned"], { out: "/既定" })).toEqual(none);
    expect(L.parseArgs(["--out", "/置き場 写し", "--version", V], { out: "/既定" })).toEqual({
      out: "/置き場 写し",
      version: V,
      apiBase: null,
      webBase: null,
    });
    expect(L.parseArgs(["--api-base", ` ${API} `, "--web-base", WEB], { out: "/既定" })).toEqual({
      out: "/既定",
      version: null,
      apiBase: API,
      webBase: WEB,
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
    expect(() => L.parseArgs(["--api-base"], { out: "/既定" })).toThrow(/--api-base の後につなぎ先を書きます/);
    expect(() => L.parseArgs(["--web-base", "--out", "/x"], { out: "/既定" })).toThrow(
      /--web-base の後につなぎ先を書きます/,
    );
    expect(() => L.parseArgs(["--web-origins", WEB], { out: "/既定" })).toThrow(/知らない指定です: --web-origins/);
  });
});

describe("K-1513 作る前の確かめ（preflight）", () => {
  it("K1513-REL-007 Mac でない台（CI の Linux・Windows）では作らない", async () => {
    const L = await lib();
    for (const platform of ["linux", "win32"]) {
      expect(L.preflight({ platform, ...TARGET })).toEqual([
        expect.stringContaining("Mac の配る物は Mac（darwin）で作ります"),
      ]);
    }
  });

  it("K1513-REL-012 Mac（darwin）でつなぎ先がそろえば通す（証明書・公証の鍵を見ない）", async () => {
    const L = await lib();
    expect(L.preflight({ platform: "darwin", ...TARGET })).toEqual([]);
    expect(
      L.preflight({ platform: "darwin", apiBase: `${API}/v1/`, webBase: "https://app.kaname.example:8443" }),
    ).toEqual([]);
  });

  it("K1513-REL-044 つなぎ先（--api-base・--web-base）は K-1511 の targetOf と同じ順（無い→URL でない→この PC の中→https でない）で止める・文に値を書かない", async () => {
    const L = await lib();
    const pf = (apiBase: string | null, webBase: string | null) =>
      L.preflight({ platform: "darwin", apiBase, webBase });
    expect(pf(null, null)).toEqual([
      "--api-base（Bridge がつなぐ Kaname の API）を渡します。置き場ごとに渡します（値はリポジトリに書かない）",
      "--web-base（Bridge が開く Kaname の画面）を渡します。置き場ごとに渡します（値はリポジトリに書かない）",
    ]);
    expect(pf(API, "")).toEqual([expect.stringContaining("--web-base（Bridge が開く Kaname の画面）を渡します")]);
    expect(pf("   ", WEB)).toEqual([
      "--api-base（Bridge がつなぐ Kaname の API）を渡します。置き場ごとに渡します（値はリポジトリに書かない）",
    ]);
    expect(pf("api.kaname.example", WEB)).toEqual(["--api-base が URL の形ではありません"]);
    for (const loop of [
      "https://127.0.0.1",
      "https://127.0.0.5:3011",
      "https://localhost",
      "https://[::1]",
      "https://app.localhost",
    ])
      expect(pf(loop, WEB)).toEqual(["--api-base に この PC の中（127.0.0.1・localhost）は使えません"]);
    expect(pf("http://localhost:3011", WEB)).toEqual([
      "--api-base に この PC の中（127.0.0.1・localhost）は使えません",
    ]);
    expect(pf(API, "http://app.kaname.example")).toEqual(["--web-base は https で始まる必要があります"]);
    const all = L.preflight({ platform: "linux", apiBase: "http://127.0.0.1:3011", webBase: "ftp://x" });
    expect(all).toEqual([
      expect.stringContaining("Mac の配る物は Mac（darwin）で作ります"),
      "--api-base に この PC の中（127.0.0.1・localhost）は使えません",
      "--web-base は https で始まる必要があります",
    ]);
    expect(all.join("\n")).not.toMatch(/127\.0\.0\.1:3011|ftp:/);
  });
});

describe("K-1513 組み立ての命令と環境", () => {
  it("K1513-REL-023 Mac は Universal の zip と dmg・Windows は nsis の x64・どちらも置き場のつなぎ先を組み込む（K-1511 が package.json の kaname で読む）", async () => {
    const L = await lib();
    const meta = [
      `-c.extraMetadata.version=${V}`,
      `-c.extraMetadata.kaname.api_base=${API}`,
      `-c.extraMetadata.kaname.web_base=${WEB}`,
      "--publish",
      "never",
    ];
    expect(L.macBuildArgs(V, TARGET)).toEqual([
      "exec",
      "electron-builder",
      "--mac",
      "zip",
      "dmg",
      "--universal",
      ...meta,
    ]);
    expect(L.winBuildArgs(V, TARGET)).toEqual(["exec", "electron-builder", "--win", "nsis", "--x64", ...meta]);
  });

  it("K1513-REL-024 組み立てに証明書を渡さない（残っていても外す）・元の環境を変えない", async () => {
    const L = await lib();
    const env: Env = { ...LEFT_SIGN_ENV };
    const before = { ...env };
    const b = L.buildEnv(env);
    for (const k of ["CSC_LINK", "CSC_KEY_PASSWORD", "CSC_NAME", "WIN_CSC_LINK", "WIN_CSC_KEY_PASSWORD"])
      expect(b[k]).toBeUndefined();
    expect(b["CSC_IDENTITY_AUTO_DISCOVERY"]).toBe("false");
    expect(b["PATH"]).toBe("/usr/bin");
    expect(b).not.toBe(env);
    expect(env).toEqual(before);
  });
});
