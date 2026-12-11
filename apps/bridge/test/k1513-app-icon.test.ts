// K-1513 配る物のアイコン（2026-12-06 代表の指摘「アイコンを渡して使えるように・入れ替える物も」・D-191.10 の続き）。
// Bridge のアプリと dmg・exe のアイコンは Kaname の印（印の正本 apps/web/app/icon.svg・KanameSymbol と同じ絵）。Electron の既定の絵を出さない。
// 試験が決める形：apps/bridge/build/icon.icns（Mac）・icon.ico（Windows）・icon.png（1024×1024・作り手の元）。electron-builder.yml の
//   directories.buildResources: build と mac.icon・win.icon がそれを指す。作り方は apps/bridge/scripts/make-icons.mjs（icon.svg から作る・手で描かない）
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const BRIDGE = join(HERE, "..");
const yml = () => readFileSync(join(BRIDGE, "electron-builder.yml"), "utf8");

describe("K-1513 配る物のアイコン", () => {
  it("K1513-REL-041 electron-builder の設定が build の Kaname の印を指す（Mac・Windows とも）", () => {
    const y = yml();
    expect(y).toMatch(/^\s*buildResources:\s*build\s*$/m);
    expect(y).toMatch(/^mac:[\s\S]*?^\s+icon:\s*build\/icon\.icns\s*$/m);
    expect(y).toMatch(/^win:[\s\S]*?^\s+icon:\s*build\/icon\.ico\s*$/m);
  });

  it("K1513-REL-042 アイコンのファイルが在り、形が合う（icns・ico の頭・png は 1024×1024）", () => {
    for (const f of ["icon.icns", "icon.ico", "icon.png"]) expect(existsSync(join(BRIDGE, "build", f)), f).toBe(true);
    expect(
      readFileSync(join(BRIDGE, "build", "icon.icns"))
        .subarray(0, 4)
        .toString("latin1"),
    ).toBe("icns");
    const ico = readFileSync(join(BRIDGE, "build", "icon.ico"));
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1]);
    const png = readFileSync(join(BRIDGE, "build", "icon.png"));
    expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1024, 1024]);
  });

  it("K1513-REL-043 アイコンは印の正本から作る（作り手が icon.svg を読む・手で描いた絵を置かない）", () => {
    const mk = readFileSync(join(BRIDGE, "scripts", "make-icons.mjs"), "utf8");
    expect(mk).toContain("apps/web/app/icon.svg");
    expect(mk).toMatch(/icon\.icns/);
    expect(mk).toMatch(/icon\.ico/);
  });
});
