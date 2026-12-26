// K-1915「運営の上の帯の 探す・鈴・自分のメニュー を使えるようにする」の形の試験（vitest）
//   2026-12-26 決める人：運営の上の帯の 3 つは作る。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, test } from "vitest";
import { opsBellHref, opsSearchHref } from "@/features/F12/ops/ops-nav-shape";

describe("K-1915 運営の上の帯の行き先", () => {
  test("K1915-UT-001 探す：字があれば /ops?q=<字>（URL の形に直す）、空なら /ops", () => {
    expect(opsSearchHref("ミナト")).toBe(`/ops?q=${encodeURIComponent("ミナト")}`);
    expect(opsSearchHref("a b&c")).toBe("/ops?q=a%20b%26c");
    expect(opsSearchHref("")).toBe("/ops");
  });
  test("K1915-UT-002 鈴：問い合わせを見られる人は /ops/support、見られない・分からないなら無い", () => {
    expect(opsBellHref(["home", "support"])).toBe("/ops/support");
    expect(opsBellHref(["home", "notices"])).toBeUndefined();
    expect(opsBellHref(undefined)).toBeUndefined();
  });
});
