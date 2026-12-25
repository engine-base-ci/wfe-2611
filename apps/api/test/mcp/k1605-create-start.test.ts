// K-1605「チケットを作る時、開始日が空なら登録日（日本の暦の今日）を入れる」の MCP の道具の行（005・006）。
// 行 ID（K1605-API-…）は 11_tickets/K-1605.md の表に 1 対 1。口の行（001〜004）は apps/api/test/features/F4/create-ticket-start.test.ts。土台は ./k1526.kit.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { todayJst } from "../../src/features/F4/create-ticket/input.js";
import { world } from "../features/F4/change-log.harness.js";
import { createInput, fx, ready, run, sc, setupKit, tool, type Json } from "./k1526.kit.js";

setupKit();

const startOf = async (id: unknown) =>
  (await fx().admin.query<{ s: string | null }>("select start_on::text as s from tickets where id = $1", [id])).rows[0]
    ?.s;

describe("K-1605 create_ticket の開始日の既定", () => {
  it("K1605-API-005 開始日なしで direct に作ると DB の start_on が日本の暦の今日（口の共通の所が入れる）", async () => {
    await ready();
    const w = await world(fx(), "K1605-005");
    const before = todayJst();
    const r = await run(tool("create_ticket"), w.boss, {
      ...createInput(w, "開始日なしの MCP のチケット"),
      direct: true,
    });
    const after = todayJst();
    expect(r.isError ?? false).toBe(false);
    const made = sc(r)["data"] as Json;
    expect([before, after]).toContain(await startOf(made["id"]));
  });

  it("K1605-API-006 入力の形の必須は scope_id・kind_id・title・assignee_member_id・due_on のまま（start_on は必須でない）", async () => {
    await ready();
    const t = tool("create_ticket");
    expect(t.inputSchema.required).toEqual(["scope_id", "kind_id", "title", "assignee_member_id", "due_on"]);
    expect(Object.keys(t.inputSchema.properties)).toContain("start_on");
  });
});
