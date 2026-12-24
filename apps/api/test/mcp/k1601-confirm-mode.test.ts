// K-1601「つなぐ時の全部許可」の MCP の口の試験（本物の DB・本物の入口・本物のチケットの道具）。
//   行 ID（K1601-API-002・003・005・006・007・009・012）は 11_tickets/K-1601.md の表に 1 対 1。
//   決め（決める人 2026-12-24）：つなぎ（oauth_grants）ごとの confirm_mode（ask 既定／all）を McpPrincipal.confirmMode で運び、
//     apps/api/src/mcp/server.ts の 1 か所で効かせる。all のつなぎでは、確かめの道具（card confirm で入力に direct を持つ物）を direct 真で通す。
//     ask のつなぎは今と同じ（direct が無ければ下書き）。道具の葉（tools/tickets.ts）は変えない。
//   土台：道具と口の hooks は k1526.kit.ts（ready・fx・tools）、MCP の口は mcp.harness.ts の mcpWorld（鍵の形 keys.confirmMode）。
//   道具・hooks は試験の本体（it の中）の ready() で読む（answer=8f745003d023）。
// テストはチケットと一緒に先に書き、実装中は変えない。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { mkTicket, world, type World as Co } from "../features/F4/change-log.harness.js";
import { UUID, countTitle, createInput, fx, nextDay, ready, rowOf, setDue, setupKit, tools } from "./k1526.kit.js";
import { mcpWorld, resultOf, type Json, type World as Mcp } from "./mcp.harness.js";

setupKit();

const ASK_TEXT =
  "Kaname のチケットを読む・作る・直すための道具です。作る・渡すなどの操作は、まず確かめのカードを出してから進めます。";

/** その会社の高本の鍵で MCP の口を立てる（mode を省くと ask＝鍵の形に confirmMode を書かない） */
async function mcpOf(w: Co, mode?: "ask" | "all"): Promise<Mcp> {
  await ready();
  return mcpWorld(fx(), w.tenantId, [w.boss], {
    tools: () => [...tools()],
    hooks: fx().hooks,
    ...(mode ? { keys: { [w.boss.id]: { confirmMode: mode } } } : {}),
  });
}
/** 確かめのカードで進める前提の字（全部許可のつなぎの道具の一覧に出てはいけない） */
const CARD_WORDS = /確かめのカード|下書きのカード|既定は下書き|言われた時だけ|言った時だけ|direct を真/;
const ALL_WORD = "このつなぎは全部許可です";
const listOf = async (x: Mcp): Promise<Json[]> => (resultOf(await x.rpc("tools/list", {}))["tools"] ?? []) as Json[];
const propsOf = (t: Json): Record<string, Json> => (t["inputSchema"] as Json)["properties"] as Record<string, Json>;
/** direct の他の欄 */
const restOf = (props: Record<string, Json>): [string, Json][] => Object.entries(props).filter(([k]) => k !== "direct");
const sc = (r: Json): Json => (r["structuredContent"] ?? {}) as Json;
const writes = (x: Mcp, tool: string) => x.calls.filter((c) => c.tool === tool).map((c) => c.op);
const dueOf = async (id: string): Promise<string | null> =>
  (await fx().admin.query<{ d: string | null }>("select due_on::text as d from tickets where id = $1", [id])).rows[0]!
    .d;

describe("K-1601 全部許可のつなぎ（confirm_mode all）は確かめのカードで止まらない", () => {
  it("K1601-API-002 all の人で create_ticket（direct 無し）：口 createTicket を 1 回だけ呼び 1 本できる・draft を返さない・記録 mcp.tool_call が 1 つ", async () => {
    await ready();
    const w = await world(fx(), "K1601-002");
    const x = await mcpOf(w, "all");
    const title = "全部許可で作るチケット";
    const r = resultOf(await x.call("create_ticket", createInput(w, title)));
    expect(r["isError"], JSON.stringify(r["content"])).toBe(false);
    expect(sc(r)["draft"]).toBeUndefined();
    expect((sc(r)["data"] as Json)["title"]).toBe(title);
    expect(writes(x, "create_ticket")).toEqual(["createTicket"]);
    expect(await countTitle(w.tenantId, title)).toBe(1);
    expect((await rowOf(String((sc(r)["data"] as Json)["id"])))?.["created_by"]).toBe(w.boss.id);
    const audits = await x.audits();
    expect(audits).toHaveLength(1);
    expect(audits[0]!["target_id"]).toBe("create_ticket");
  });

  it("K1601-API-003 all の人で delete_ticket（direct 無し）：下書きの口（previewTicketDelete）を呼ばず deleteTicket だけを呼び、消える（戻せる期限を返す）", async () => {
    await ready();
    const w = await world(fx(), "K1601-003");
    const t = await mkTicket(fx(), w, { title: "全部許可で消すチケット" });
    const x = await mcpOf(w, "all");
    const r = resultOf(await x.call("delete_ticket", { ticket_id: t.id }));
    expect(r["isError"], JSON.stringify(r["content"])).toBe(false);
    expect(sc(r)["draft"]).toBeUndefined();
    expect(typeof (sc(r)["data"] as Json)["restorable_until"]).toBe("string");
    expect(writes(x, "delete_ticket")).toEqual(["deleteTicket"]);
    expect((await rowOf(t.id))?.["deleted_at"]).not.toBeNull();
    expect(await x.audits()).toHaveLength(1);
  });

  it("K1601-API-005 ask の人（confirmMode が ask・書いていない鍵の両方）は今のまま：create_ticket（direct 無し）は書く口を呼ばず draft を返す・記録 0／direct 真を自分で付ければ作る", async () => {
    await ready();
    for (const mode of ["ask", undefined] as const) {
      const w = await world(fx(), `K1601-005-${mode ?? "none"}`);
      const x = await mcpOf(w, mode);
      const title = "毎回確かめるで作るチケット";
      const input = createInput(w, title);
      const r = resultOf(await x.call("create_ticket", input));
      expect(r["isError"], String(mode)).toBe(false);
      const draft = sc(r)["draft"] as Json;
      expect(draft["tool"], String(mode)).toBe("create_ticket");
      expect(draft["can_apply"], String(mode)).toBe(true);
      expect(String(draft["draft_token"]), String(mode)).toMatch(UUID);
      // K-1608：下書きは担当者の名前（draft.labels）のために人の一覧も読む（どちらも読む口）
      expect(writes(x, "create_ticket"), String(mode)).toEqual(["listScopes", "listMembers"]);
      expect(await countTitle(w.tenantId, title), String(mode)).toBe(0);
      expect(await x.audits(), String(mode)).toEqual([]);
      // 「そのまま作って」（Claude が direct 真で呼ぶ・D-191.11）は ask のつなぎでも今のまま通る
      const direct = resultOf(await x.call("create_ticket", { ...input, direct: true }));
      expect(direct["isError"], String(mode)).toBe(false);
      expect(await countTitle(w.tenantId, title), String(mode)).toBe(1);
    }
  });

  it("K1601-API-006 initialize の instructions：ask は今の字のまま・all は確かめのカードを出さずに進めると書く（2 つは違う字）", async () => {
    await ready();
    const w = await world(fx(), "K1601-006");
    const init = async (x: Mcp) =>
      String(
        resultOf(
          await x.rpc("initialize", {
            protocolVersion: "2025-11-25",
            capabilities: {},
            clientInfo: { name: "claude-ai", version: "1" },
          }),
        )["instructions"],
      );
    const ask = await init(await mcpOf(w));
    const all = await init(await mcpOf(w, "all"));
    expect(ask).toBe(ASK_TEXT);
    expect(all).not.toBe(ask);
    expect(all).toContain("確かめのカードを出さずに");
    expect(all).not.toContain("まず確かめのカードを出してから");
  });

  it("K1601-API-007 all の人で update_ticket に期限（読んだ印 expected_due_on 無し）：K-1606 の決まりのまま 422 で書かない／get_ticket で読んだ期限を expected_due_on に添えると updateTicket だけを呼んで書く", async () => {
    await ready();
    const w = await world(fx(), "K1601-007");
    const t = await mkTicket(fx(), w, { title: "全部許可で期限を直すチケット" });
    await setDue(t.id, nextDay(3));
    const x = await mcpOf(w, "all");
    const input = { ticket_id: t.id, due_on: nextDay(7), due_reason: "先方の都合" };
    const stopped = resultOf(await x.call("update_ticket", input));
    expect(stopped["isError"]).toBe(true);
    expect(sc(stopped)).toMatchObject({ status: 422, code: "VALIDATION_ERROR" });
    expect(writes(x, "update_ticket")).toEqual([]);
    expect(await dueOf(t.id)).toBe(nextDay(3));
    const r = resultOf(await x.call("update_ticket", { ...input, expected_due_on: nextDay(3) }));
    expect(r["isError"], JSON.stringify(r["content"])).toBe(false);
    expect(sc(r)["draft"]).toBeUndefined();
    expect(writes(x, "update_ticket")).toEqual(["updateTicket"]);
    expect(await dueOf(t.id)).toBe(nextDay(7));
    // 期限・開始日に触れない直し（題名）は、読んだ印が無くても止まらない
    const titled = resultOf(await x.call("update_ticket", { ticket_id: t.id, title: "題名だけ直す" }));
    expect(titled["isError"], JSON.stringify(titled["content"])).toBe(false);
    expect((await rowOf(t.id))?.["title"]).toBe("題名だけ直す");
  });

  it("K1601-API-009 tools/list の道具の説明：all のつなぎはカード前提の字（確かめのカードで押す・既定は下書き・言われた時だけ direct）が出ず全部許可の字が出る（印 annotations は同じ）／ask のつなぎは道具の定義の字・入力の形のまま", async () => {
    await ready();
    const w = await world(fx(), "K1601-009");
    const defs = tools() as unknown as readonly Json[];
    const confirm = defs.filter((t) => t["card"] === "confirm" && propsOf(t)["direct"] !== undefined);
    // 試験が空を見ていないこと（定義の側にカード前提の字が在る）
    expect(confirm.length).toBeGreaterThanOrEqual(5);
    for (const t of confirm) expect(String(t["description"]), String(t["name"])).toMatch(CARD_WORDS);

    for (const mode of ["ask", undefined] as const) {
      const listed = await listOf(await mcpOf(w, mode));
      // 確かめの道具は全部一覧に出ている（空を見ていない）
      for (const t of confirm) expect(listed.map((x) => x["name"])).toContain(t["name"]);
      for (const t of listed) {
        const def = defs.find((x) => x["name"] === t["name"])!;
        expect(t["description"], String(t["name"])).toBe(def["description"]);
        expect(t["inputSchema"], String(t["name"])).toEqual(def["inputSchema"]);
      }
    }

    const ask = await listOf(await mcpOf(w));
    const all = await listOf(await mcpOf(w, "all"));
    expect(all.map((t) => t["name"])).toEqual(ask.map((t) => t["name"]));
    for (const t of all) {
      const name = String(t["name"]);
      const def = defs.find((x) => x["name"] === name)!;
      const before = ask.find((x) => x["name"] === name)!;
      expect(String(t["description"]), name).not.toMatch(CARD_WORDS);
      expect(t["annotations"], name).toEqual(before["annotations"]);
      expect(t["title"], name).toBe(before["title"]);
      if (!confirm.includes(def)) {
        // 確かめの道具でない物（読む・探す）は ask と同じ字・同じ形
        expect(t["description"], name).toBe(def["description"]);
        expect(t["inputSchema"], name).toEqual(def["inputSchema"]);
        continue;
      }
      expect(String(t["description"]), name).toContain(ALL_WORD);
      expect(String(t["description"]), name).toContain("すぐ書きます");
      // 道具が何をするかの 1 文目は残る
      const first = String(def["description"]).split("。")[0]!;
      expect(String(t["description"]).startsWith(first), name).toBe(true);
      // 入力の形：欄は同じ・direct の説明だけ全部許可の字
      expect(Object.keys(propsOf(t)), name).toEqual(Object.keys(propsOf(def)));
      expect(String(propsOf(t)["direct"]!["description"]), name).not.toMatch(CARD_WORDS);
      expect(String(propsOf(t)["direct"]!["description"]), name).toContain("全部許可");
      expect(restOf(propsOf(t)), name).toEqual(restOf(propsOf(def)));
    }
    // 期限・開始日の読んだ印（K-1606）の案内は全部許可でも残る
    const update = all.find((t) => t["name"] === "update_ticket")!;
    expect(String(update["description"])).toContain("expected_due_on");
  });

  it("K1601-API-012 読んだ印の無い期限の直しの断りの字：all のつなぎは「先に get_ticket で今の値を読む」と言い、下書き・カード・direct へ案内しない（422 のまま・書かない）／ask のつなぎ（direct 真を自分で付けた時）は前の字のまま", async () => {
    await ready();
    const w = await world(fx(), "K1601-012");
    const t = await mkTicket(fx(), w, { title: "断りの字を見るチケット" });
    await setDue(t.id, nextDay(3));
    const input = { ticket_id: t.id, due_on: nextDay(7), due_reason: "先方の都合" };
    const textOf = (r: Json): string => ((r["content"] ?? []) as Json[]).map((c) => String(c["text"])).join("");
    const ASK_STOP =
      "入力を直してください：expected_due_on（期限・開始日を直す時は、先に get_ticket か下書き（direct なし）で今の値を読み、その値を上の欄に入れてください。今の値が無い時は null）";
    const ALL_STOP =
      "入力を直してください：expected_due_on（期限・開始日を直す時は、先に get_ticket で今の値を読み、その値を上の欄に入れてください。今の値が無い時は null）";

    const all = await mcpOf(w, "all");
    const stopped = resultOf(await all.call("update_ticket", input));
    expect(stopped["isError"]).toBe(true);
    expect(sc(stopped)).toMatchObject({ status: 422, code: "VALIDATION_ERROR" });
    expect(textOf(stopped)).toBe(ALL_STOP);
    expect(textOf(stopped)).not.toMatch(/下書き|カード|direct|押して/);
    expect(writes(all, "update_ticket")).toEqual([]);
    expect(await dueOf(t.id)).toBe(nextDay(3));

    for (const mode of ["ask", undefined] as const) {
      const ask = await mcpOf(w, mode);
      const r = resultOf(await ask.call("update_ticket", { ...input, direct: true }));
      expect(r["isError"], String(mode)).toBe(true);
      expect(sc(r), String(mode)).toMatchObject({ status: 422, code: "VALIDATION_ERROR" });
      expect(textOf(r), String(mode)).toBe(ASK_STOP);
      // ask のつなぎの下書き（direct 無し）の答えの字も前のまま
      const draft = resultOf(await ask.call("update_ticket", input));
      expect(draft["isError"], String(mode)).toBe(false);
      expect(textOf(draft), String(mode)).toBe("下書きを作りました。カードで確かめて押してください");
    }
    expect(await dueOf(t.id)).toBe(nextDay(3));
  });
});
