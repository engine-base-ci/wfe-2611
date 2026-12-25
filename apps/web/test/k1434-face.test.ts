// K-1434「色の札と人の丸の部品」の選ぶ物の顔 Face の単体の試験（ブラウザなし）。行 ID（K1434-FC-…）は 11_tickets/K-1434.md の表と 1 対 1。
//   Face は状態・種別を色のタグ（ColorTag）で描き、色は渡した色の鍵 color のまま出す（K-1623・D-192.13）。鍵・名前・16 進の色の値からは色を決めない（決めるのは colorOf だけ）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Face, type Look } from "@/components/k/chip";
import { colorOf } from "@/components/k/color-of";

const htmlOf = (look: Look): string => renderToString(createElement(Face, { look }));
const keyOf = (look: Look): string | undefined => /data-color="([^"]+)"/.exec(htmlOf(look))?.[1];

describe("K-1434 Face の色", () => {
  it("K1434-FC-001 状態：マスタの色の鍵のまま（名前「完了」でも渡した pink）・色の鍵が無い状態は灰。前の色の段（data-f7-tone）を持たない", () => {
    expect(keyOf({ kind: "stage", name: "進めている", color: colorOf({ color_key: "indigo" }) })).toBe("indigo");
    expect(keyOf({ kind: "stage", name: "完了", color: colorOf({ color_key: "pink" }) })).toBe("pink");
    expect(keyOf({ kind: "stage", name: "自作の段", color: colorOf(null) })).toBe("gray");
    expect(htmlOf({ kind: "stage", name: "完了", color: "green" })).not.toContain("data-f7-tone");
  });
  it("K1434-FC-002 種別：マスタの色の鍵のまま（名前「QA」でも渡した teal）・自作の種別も同じ・色の鍵が無ければ灰", () => {
    expect(keyOf({ kind: "kind", name: "QA", color: colorOf({ color_key: "teal" }) })).toBe("teal");
    expect(keyOf({ kind: "kind", name: "自作の種別", color: colorOf({ color_key: "teal-light" }) })).toBe("teal-light");
    expect(keyOf({ kind: "kind", name: "自作の種別", color: colorOf({}) })).toBe("gray");
  });
});
