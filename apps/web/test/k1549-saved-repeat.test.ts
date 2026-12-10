// K-1549「保存の返りが速いと、2 回目の Enter が保存の後・描き直しの前に来て、同じ値をもう一度送る」の試験。
//   行 ID は 11_tickets/K-1549.md の行の表（K1549-UN-001〜007）。ブラウザ・口は使わない（純粋な決めと字の検査）。
//   決め（apps/web/lib/saved-repeat.ts の repeatsSaved・K-1549 が作る）：
//     保存に成功した値（value）と、そのとき画面が描いていた印（shown：読みの答えの物か、画面の値）を覚えておき、画面がまだ同じ印（Object.is）のまま
//     同じ値（value と同じ）を送ろうとしたら「繰り返し」と返す。画面が描き直された後・別の値・保存していない（null）は繰り返しでない。
//   送っている間の守り（…ing.current）は保存の間しか立たず、比べる先（画面の値）は描き直しまで古いので、間の 1 回をこれで止める。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repeatsSaved, type Saved } from "@/lib/saved-repeat";
import { ROOT, stripComments } from "./_lib/wait-class";

const read = (p: string): string => stripComments(readFileSync(join(ROOT, p), "utf8"));

describe("K-1549 repeatsSaved（保存した値が画面に映る前の繰り返し）", () => {
  const saved: Saved<string> = { shown: "前の名前", value: "連打の名前" };

  it("K1549-UN-001 保存の後・描き直しの前（画面は前の値のまま）に同じ値：繰り返し（送らない）", () => {
    expect(repeatsSaved(saved, "連打の名前", "前の名前")).toBe(true);
  });

  it("K1549-UN-002 描き直しの後（画面が保存した値）：繰り返しでない（同じ値かは呼ぶ側の画面の値との比べが受ける）", () => {
    expect(repeatsSaved(saved, "連打の名前", "連打の名前")).toBe(false);
  });

  it("K1549-UN-003 保存の後・描き直しの前に別の値：繰り返しでない（送る）", () => {
    expect(repeatsSaved(saved, "別の名前", "前の名前")).toBe(false);
    expect(repeatsSaved(saved, "前の名前", "前の名前")).toBe(false);
  });

  it("K1549-UN-004 まだ何も保存していない（null・保存が失敗した後も null のまま）：繰り返しでない（送り直せる）", () => {
    expect(repeatsSaved<string>(null, "連打の名前", "前の名前")).toBe(false);
  });

  it("K1549-UN-005 値の比べ方を渡す（値が配列・物）：中身が同じ別の物を同じと見る。渡さなければ Object.is。画面の印（shown）はいつも Object.is", () => {
    const same = (a: readonly string[] | null, b: readonly string[] | null): boolean =>
      JSON.stringify(a) === JSON.stringify(b);
    const answer = { id: "読みの答え" };
    const arr: Saved<readonly string[] | null> = { shown: answer, value: ["a", "b"] };
    expect(repeatsSaved(arr, ["a", "b"], answer, same)).toBe(true);
    expect(repeatsSaved(arr, ["a", "b"], answer)).toBe(false);
    // 読み直し・描き直しで答えが別の物になれば（中身が同じでも）繰り返しでない＝外から前の値に戻った後も送れる
    expect(repeatsSaved(arr, ["a", "b"], { id: "読みの答え" }, same)).toBe(false);
    expect(repeatsSaved<string | null>({ shown: "高本", value: null }, null, "高本")).toBe(true);
  });

  it("K1549-UN-006 覚えた値を書き換えない（不変）", () => {
    const frozen = Object.freeze({ shown: "前の名前", value: "連打の名前" });
    expect(() => repeatsSaved(frozen, "連打の名前", "前の名前")).not.toThrow();
    expect(frozen).toEqual({ shown: "前の名前", value: "連打の名前" });
  });
});

/** 同じ穴の 3 か所：送る手の守りに repeatsSaved を使い、成功の枝で覚える（変えた所が戻ったら赤） */
const SITES = [
  { file: "apps/web/features/F10/ws/settings-screen.tsx", fn: "const saveName = async" },
  { file: "apps/web/features/F10/account/profile-screen.tsx", fn: "const save = async" },
  { file: "apps/web/features/F4/items/panel-value.tsx", fn: "const commit = async" },
] as const;

/** 関数の本体（宣言から、行の頭の字下げが宣言と同じ「};」まで） */
function bodyOf(text: string, fn: string): string | null {
  const at = text.indexOf(fn);
  if (at < 0) return null;
  const lineStart = text.lastIndexOf("\n", at) + 1;
  const indent = text.slice(lineStart, at).match(/^\s*/)?.[0] ?? "";
  const end = text.indexOf(`\n${indent}};`, at);
  return end < 0 ? null : text.slice(at, end);
}

describe("K1549-UN-007 同じ穴の 3 か所が repeatsSaved で守り、成功の後に覚える", () => {
  it.each(SITES)("$file の $fn", ({ file, fn }) => {
    const body = bodyOf(read(file), fn);
    expect(body, `${file} に ${fn} の本体が読めない`).not.toBeNull();
    const b = body ?? "";
    const guard = b.indexOf("repeatsSaved(");
    const send = b.search(/await (call|patchMe|saver\.save)\(/);
    expect(guard, `${file}：送る前に repeatsSaved( で止めていない`).toBeGreaterThanOrEqual(0);
    expect(send, `${file}：送る呼び（call・patchMe・saver.save）が読めない`).toBeGreaterThan(0);
    expect(guard, `${file}：repeatsSaved( が送る呼びより後`).toBeLessThan(send);
    const remember = b.slice(send).search(/\.current\s*=\s*\{[^}]*shown\s*:/);
    expect(remember, `${file}：送った後（成功の枝）で { shown, value } を覚えていない`).toBeGreaterThan(0);
  });
});
