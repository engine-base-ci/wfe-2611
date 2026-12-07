// K-1434「色の札と人の丸の部品」の選ぶ物の顔 Face の単体の試験（ブラウザなし）。行 ID（K1434-FC-…）は 11_tickets/K-1434.md の表と 1 対 1。
//   Face は状態の鍵（key）と種別の色の値（color）を tone.ts の stageTone・kindTone に渡し、一覧の札（K-1439）と同じ段で塗る（D-128.190）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Face, type Look } from "@/components/k/chip";

const toneOf = (look: Look): string | undefined =>
  /data-f7-tone="([^"]+)"/.exec(renderToString(createElement(Face, { look })))?.[1];

describe("K-1434 Face の段", () => {
  it("K1434-FC-001 状態：鍵 doing を渡すと名前を替えても indigo・鍵が無ければ名前（完了 success）・どちらも知らなければ neutral", () => {
    expect(toneOf({ kind: "stage", name: "進めている", key: "doing" })).toBe("indigo");
    expect(toneOf({ kind: "stage", name: "完了" })).toBe("success");
    expect(toneOf({ kind: "stage", name: "自作の段", key: null })).toBe("neutral");
  });
  it("K1434-FC-002 種別：既定の名前が勝つ（QA は色の値 #6B5B99 でも danger）・マスタで作った種別は色の値の段（#537E7B は teal-light）・色の値が無ければ neutral", () => {
    expect(toneOf({ kind: "kind", name: "QA", color: "#6B5B99" })).toBe("danger");
    expect(toneOf({ kind: "kind", name: "自作の種別", color: "#537E7B" })).toBe("teal-light");
    expect(toneOf({ kind: "kind", name: "自作の種別" })).toBe("neutral");
  });
});
