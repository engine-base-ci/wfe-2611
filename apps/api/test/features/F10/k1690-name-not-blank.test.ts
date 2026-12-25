// K-1690「ワークスペースの名前は、どの道から書いても空にならない」の試験（本物の DB。土台 me.harness.ts）。
//   口が空を断る事は K827-API-011、画面が送らない事は K831 の試験が見る。ここは DB の決まり（2 層目）。行 ID は 11_tickets/K-1690.md の表と 1 対 1
import { describe, expect, it } from "vitest";
import { setupMe } from "./me.harness.js";

const h = setupMe("workspace-settings.ts");
const nameOf = async (tenantId: string) =>
  (await h.one<{ name: string }>("select name from tenants where id = $1", [tenantId])).name;

describe("K-1690 ワークスペースの名前を空にできない", () => {
  it("K1690-DB-001 空・半角の空白・全角の空白・改行だけの名前は、表を直に書いても断られ、前の名前のまま。字が 1 つでもあれば通る", async () => {
    await h.ready();
    const w = await h.world();
    const before = await nameOf(w.tenantId);
    expect(before.trim()).not.toBe("");
    for (const blank of ["", " ", "　", " 　\n\t"]) {
      await expect(
        h.rows("update tenants set name = $2 where id = $1", [w.tenantId, blank]),
        JSON.stringify(blank),
      ).rejects.toMatchObject({ code: "23514", constraint: "tenants_name_not_blank_ck" });
    }
    expect(await nameOf(w.tenantId)).toBe(before);
    await h.rows("update tenants set name = $2 where id = $1", [w.tenantId, "　株"]);
    expect(await nameOf(w.tenantId)).toBe("　株");
  });
});
