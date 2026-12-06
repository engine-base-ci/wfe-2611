// K-1513 目録と置き場・配る台本の流れ（runRelease）。偽の deps で順番と止め方を見る（設定・指定・組み立ての命令は k1513-release-build.test.ts）。Mac も Windows も署名と公証なし（D-191.22）
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { parseManifest, pickInstaller, pickUpdate } from "../../api/src/auth/bridge-release";
import {
  type Entry,
  lib,
  V,
  ZIP,
  DMG,
  EXE,
  BUILD,
  OUT,
  ng,
  fakeFs,
  deps,
  LEFT_SIGN_ENV,
  API,
  WEB,
  TARGET,
} from "./k1513-fakes";

describe("K-1513 目録と置き場", () => {
  it("K1513-REL-025 Universal の 1 本を Apple シリコンと Intel の両方の行に載せる・Windows は exe を 2 行・ほかの物は載せない", async () => {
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
    expect(L.collectFiles(names, V)).toEqual([
      { platform: "mac", arch: "arm64", kind: "app", name: ZIP },
      { platform: "mac", arch: "x64", kind: "app", name: ZIP },
      { platform: "mac", arch: "arm64", kind: "installer", name: DMG },
      { platform: "mac", arch: "x64", kind: "installer", name: DMG },
      { platform: "win", arch: "x64", kind: "app", name: EXE },
      { platform: "win", arch: "x64", kind: "installer", name: EXE },
    ]);
  });

  it("K1513-REL-026 欠けた物を 1 つずつ言う（何も無ければ 3 つとも）", async () => {
    const L = await lib();
    const all = L.collectFiles([ZIP, DMG, EXE], V);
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
    const entries = L.collectFiles([ZIP, DMG, EXE], V);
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
      entries: L.collectFiles([ZIP, DMG, EXE], V),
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
  const OPTS = { out: OUT, version: V, ...TARGET };

  it("K1513-REL-030 そろえば：確かめ→組み立て→Mac→Windows→置き場→目録（最後）。署名・公証の命令は呼ばない", async () => {
    const L = await lib();
    const x = deps();
    expect(await L.runRelease(OPTS, x.d)).toBe(0);
    expect(x.r.keys()).toEqual(["pnpm mac", "pnpm win"]);
    for (const c of x.r.calls) {
      expect(c.args).toContain(`-c.extraMetadata.kaname.api_base=${API}`);
      expect(c.args).toContain(`-c.extraMetadata.kaname.web_base=${WEB}`);
    }
    expect(x.order.indexOf("build")).toBe(0);
    expect(x.f.ops.at(-1)).toBe(`rename ${join(OUT, "kaname-bridge.json.tmp")} -> ${join(OUT, "kaname-bridge.json")}`);
    expect(x.f.ops.filter((o) => o.startsWith("write") || o.startsWith("rename"))).toHaveLength(2);
    const m = JSON.parse(x.f.files.get(join(OUT, "kaname-bridge.json"))!);
    expect(m.version).toBe(V);
    expect(m.released_at).toBe("2026-12-06T00:30:00.000Z");
    expect(m.files.map((e: Entry) => `${e.platform}/${e.arch}/${e.kind}/${e.name}`)).toEqual([
      `mac/arm64/app/${ZIP}`,
      `mac/x64/app/${ZIP}`,
      `mac/arm64/installer/${DMG}`,
      `mac/x64/installer/${DMG}`,
      `win/x64/app/${EXE}`,
      `win/x64/installer/${EXE}`,
    ]);
    expect(x.logs.join("\n")).toContain(`版 ${V} を置きました（${OUT}）`);
  });

  it("K1513-REL-031 作る前の確かめが赤（Mac でない台）なら 2 で終わり、何も組み立てず何も書かない", async () => {
    const L = await lib();
    const x = deps({ platform: "linux" });
    expect(await L.runRelease(OPTS, x.d)).toBe(2);
    expect(x.built()).toBe(0);
    expect(x.r.calls).toEqual([]);
    expect(x.f.ops).toEqual([]);
    expect(x.errs.join("\n")).toContain("Mac の配る物は Mac（darwin）で作ります");
    expect(x.errs.join("\n")).toContain("配る物を作りませんでした");
  });

  it("K1513-REL-045 つなぎ先が無い・この PC の中なら 2 で終わり、何も組み立てず何も書かない（つながらない Bridge を配らない）", async () => {
    const L = await lib();
    for (const t of [
      { apiBase: null, webBase: null },
      { apiBase: API, webBase: "http://127.0.0.1:3124" },
    ]) {
      const x = deps();
      expect(await L.runRelease({ out: OUT, version: V, ...t }, x.d)).toBe(2);
      expect(x.built()).toBe(0);
      expect(x.r.calls).toEqual([]);
      expect(x.f.ops).toEqual([]);
      expect(x.errs.join("\n")).toMatch(/--(api|web)-base/);
      expect(x.errs.join("\n")).toContain("配る物を作りませんでした");
    }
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
    expect(win.errs.join("\n")).toContain("Windows の配る物（x64）の組み立てが失敗しました");
    for (const x of [b, mac, win]) expect(x.f.ops).toEqual([]);
  });

  it("K1513-REL-033 できた物が欠けたら 1 で終わり、目録を書かない", async () => {
    const L = await lib();
    const x = deps({ list: () => [ZIP, DMG] });
    expect(await L.runRelease(OPTS, x.d)).toBe(1);
    expect(x.errs.join("\n")).toContain("Windows のインストーラ（Setup の exe）ができていません");
    expect(x.r.keys()).toEqual(["pnpm mac", "pnpm win"]);
    expect(x.f.ops).toEqual([]);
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

  it("K1513-REL-038 手元に前の署名の環境変数が残っていても、Mac と Windows の組み立てに渡さず、出す文に値を書かない", async () => {
    const L = await lib();
    const x = deps({ env: { ...LEFT_SIGN_ENV } });
    expect(await L.runRelease(OPTS, x.d)).toBe(0);
    for (const c of x.r.calls) {
      for (const k of ["CSC_LINK", "CSC_KEY_PASSWORD", "CSC_NAME", "WIN_CSC_LINK", "WIN_CSC_KEY_PASSWORD"])
        expect(c.env?.[k]).toBeUndefined();
      expect(c.env?.["CSC_IDENTITY_AUTO_DISCOVERY"]).toBe("false");
      expect(c.env?.["PATH"]).toBe("/usr/bin");
    }
    expect([...x.logs, ...x.errs].join("\n")).not.toMatch(/SECRET-/);
  });
});
