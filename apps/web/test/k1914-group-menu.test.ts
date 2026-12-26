// K-1914「グループの行ごとの「…」：概要を開く・このグループにチケットを作る・リンクを写す」
//   2026-12-26 決める人：見出しの ★ をやめ、行ごとの「…」にする。お気に入りは DB と口の承認が出てから別のチケット。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { createHrefOf, groupMenuItems, seedScopeOf } from "../components/k/group-menu-items";

describe("K-1914 グループの行のメニュー", () => {
  it("K1914-UT-001 行き先が効く・書けるグループ：3 つがこの順", () => {
    const items = groupMenuItems({ href: "/groups/g1", createHref: "/tickets?new=1&scope=g1" });
    expect(items.map((i) => i.label)).toEqual(["概要を開く", "このグループにチケットを作る", "リンクを写す"]);
    expect(items.map((i) => i.key)).toEqual(["open", "create", "copy"]);
    expect(items[0]).toMatchObject({ href: "/groups/g1" });
    expect(items[1]).toMatchObject({ href: "/tickets?new=1&scope=g1" });
    expect(items[2]).toMatchObject({ href: "/groups/g1" });
  });
  it("K1914-UT-002 行き先がまだ効かないグループ：概要を開く が無い", () => {
    const items = groupMenuItems({ href: "/tickets?scope=g1", pending: true, createHref: "/tickets?new=1&scope=g1" });
    expect(items.map((i) => i.key)).toEqual(["create", "copy"]);
  });
  it("K1914-UT-003 書けないグループ：このグループにチケットを作る が無い", () => {
    expect(groupMenuItems({ href: "/groups/g1" }).map((i) => i.key)).toEqual(["open", "copy"]);
  });
  it("K1914-UT-004 作る道は /tickets?new=1&scope=<id>", () => {
    expect(createHrefOf("g1")).toBe("/tickets?new=1&scope=g1");
    expect(createHrefOf("a b/c")).toBe("/tickets?new=1&scope=a%20b%2Fc");
  });
  it("K1914-UT-006 お気に入りでないグループ：先頭が「お気に入りに入れる」（K-1918）", () => {
    const items = groupMenuItems({ href: "/groups/g1", favorite: false });
    expect(items.map((i) => i.key)).toEqual(["favorite", "open", "copy"]);
    expect(items[0]?.label).toBe("お気に入りに入れる");
  });
  it("K1914-UT-007 お気に入りのグループ：先頭が「お気に入りから外す」（K-1918）", () => {
    const items = groupMenuItems({ href: "/groups/g1", favorite: true, createHref: "/tickets?new=1&scope=g1" });
    expect(items.map((i) => i.key)).toEqual(["favorite", "open", "create", "copy"]);
    expect(items[0]?.label).toBe("お気に入りから外す");
  });
  it("K1914-UT-005 作る面の最初のグループ：道の scope が書けるグループにあればそれ、無ければ最初", () => {
    const scopes = [{ id: "g1" }, { id: "g2" }];
    expect(seedScopeOf(scopes, "g2")).toBe("g2");
    expect(seedScopeOf(scopes, "gx")).toBe("g1");
    expect(seedScopeOf(scopes, undefined)).toBe("g1");
    expect(seedScopeOf([], "g2")).toBeNull();
  });
});
