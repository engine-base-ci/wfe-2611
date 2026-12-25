// K-1910「いまの場所の親（自分の設定・ワークスペースの管理）は押せて、まとまりの最初の画面へ移る」
//   2026-12-26 決める人：押せるようにして、それぞれの最初の画面（プロフィール・メンバー）へ飛ばす。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { ME_CRUMB, WS_CRUMB } from "../components/k/crumb-parents";
import { BUILT_ROUTES } from "../lib/built-routes";

describe("K-1910 いまの場所の親", () => {
  it("K1910-UT-001 自分の設定の親：字は「自分の設定」・行き先は /account（プロフィール）", () => {
    expect(ME_CRUMB).toEqual({ label: "自分の設定", href: "/account" });
  });
  it("K1910-UT-002 ワークスペースの管理の親：字は「ワークスペースの管理」・行き先は /members（メンバー）", () => {
    expect(WS_CRUMB).toEqual({ label: "ワークスペースの管理", href: "/members" });
  });
  it("K1910-UT-003 どちらの行き先も、もう作ってある画面（まだ無い画面へは連れて行かない）", () => {
    for (const c of [ME_CRUMB, WS_CRUMB]) expect(BUILT_ROUTES as readonly string[], c.label).toContain(c.href);
  });
});
