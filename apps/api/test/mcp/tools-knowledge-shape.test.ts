// K-1534「MCP の道具（M9・21 個）：ナレッジ」の道具の形の試験（DB を使わない）。行 ID は K1534-API-001〜006（11_tickets/K-1534.md の表と 1 対 1）。
//   道具の型は土台 K-1516（apps/api/src/mcp/types.ts）。道具の表の正本は .ticket-flow/out/v1.0.5/mcp-tools.md の M9・D-191.5。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ENDPOINTS } from "@kaname/contracts";
import { loadTools, TOOL_OPS, type Json } from "./tools-knowledge.kit.js";

const HOOKS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "hooks");
const READS = [
  "get_knowledge_tree",
  "get_knowledge_page",
  "list_knowledge_versions",
  "get_knowledge_page_version",
  "find_similar_knowledge",
  "get_knowledge_review",
  "get_knowledge_shares",
];
const DESTRUCTIVE = [
  "discard_knowledge_draft",
  "delete_knowledge_page",
  "delete_knowledge_folder",
  "set_knowledge_shares",
];
/** 道具ごとの入力の欄（必須・任意）。表の 21 行 */
const INPUTS: Record<string, { req: string[]; opt: string[] }> = {
  get_knowledge_tree: { req: [], opt: [] },
  get_knowledge_page: { req: ["page_id"], opt: [] },
  list_knowledge_versions: { req: ["page_id"], opt: ["cursor", "limit"] },
  get_knowledge_page_version: { req: ["page_id", "version"], opt: [] },
  find_similar_knowledge: { req: ["title"], opt: ["desc", "text", "exclude_page_id"] },
  get_knowledge_review: { req: [], opt: [] },
  create_knowledge_page: { req: ["shelf", "title"], opt: ["group_id", "folder_id", "desc"] },
  save_knowledge_draft: { req: ["page_id"], opt: ["title", "desc", "doc"] },
  discard_knowledge_draft: { req: ["page_id"], opt: [] },
  publish_knowledge_page: { req: ["page_id"], opt: [] },
  move_knowledge_page: { req: ["page_id"], opt: ["folder_id", "position"] },
  copy_knowledge_page: { req: ["page_id"], opt: ["folder_id"] },
  delete_knowledge_page: { req: ["page_id"], opt: [] },
  set_knowledge_must: { req: ["page_id", "must"], opt: [] },
  create_knowledge_folder: { req: ["shelf", "name"], opt: ["group_id", "parent_folder_id"] },
  update_knowledge_folder: { req: ["folder_id"], opt: ["name", "parent_folder_id", "position"] },
  delete_knowledge_folder: { req: ["folder_id"], opt: [] },
  get_knowledge_shares: { req: [], opt: ["page_id", "folder_id"] },
  set_knowledge_shares: { req: ["group_ids"], opt: ["page_id", "folder_id", "message"] },
  request_knowledge_raise: { req: ["page_id"], opt: ["group_id", "folder_id", "message"] },
  withdraw_knowledge_request: { req: ["request_id"], opt: [] },
};
const UUID_KEYS = ["page_id", "folder_id", "group_id", "parent_folder_id", "exclude_page_id", "request_id"];

describe("K-1534 ナレッジの道具の形", () => {
  it("K1534-API-001 道具の数と名前：ちょうど 21 個・名前と並びは表のまま・重ならない・名前は英小文字と _ で 64 字まで", async () => {
    const tools = await loadTools();
    expect(tools.map((t) => t.name)).toEqual(TOOL_OPS.map(([n]) => n));
    expect(new Set(tools.map((t) => t.name)).size).toBe(21);
    for (const t of tools) expect(t.name).toMatch(/^[a-z_]{1,64}$/);
  });

  it("K1534-API-002 まとまりとカード：21 個とも運営のトグルのまとまり knowledge（知識）・カードは無し（null）・Claude から呼べる（visibility は model だけ。画面だけの道具は無い）", async () => {
    for (const t of await loadTools()) {
      expect(t.group, t.name).toBe("knowledge");
      expect(t.card, t.name).toBeNull();
      expect(t.visibility, t.name).toEqual(["model"]);
    }
  });

  it("K1534-API-003 読むだけ・戻せない：読む 7 個は readOnly true・destructive false。書く 14 個は readOnly false。destructive true はちょうど 4 個（下書きを捨てる・ページを消す・フォルダを消す・共有を置き換える）", async () => {
    const tools = await loadTools();
    for (const t of tools) {
      expect(t.readOnly, t.name).toBe(READS.includes(t.name));
      expect(t.destructive, t.name).toBe(DESTRUCTIVE.includes(t.name));
    }
    expect(tools.filter((t) => t.readOnly).length).toBe(7);
    expect(tools.filter((t) => t.destructive).length).toBe(4);
  });

  it("K1534-API-004 呼ぶ口：各道具の operations は表の 1 口ちょうど・21 口は重ならない・全部が契約に在り hooks の振る舞いを持つ（501 でない）。ナレッジの承認 3 口と帯を消す口（listKnowledgeApprovals・approveKnowledgeRequest・declineKnowledgeRequest・dismissKnowledgeRequest）はどの道具にも無い", async () => {
    const tools = await loadTools();
    const hookText = readdirSync(HOOKS)
      .filter((n) => n.endsWith(".ts"))
      .map((n) => readFileSync(join(HOOKS, n), "utf8"))
      .join("\n");
    for (const [name, op] of TOOL_OPS) {
      const t = tools.find((x) => x.name === name)!;
      expect(t.operations, name).toEqual([op]);
      expect(
        ENDPOINTS.some((e) => e.operationId === op),
        op,
      ).toBe(true);
      expect(hookText.includes(`${op}:`), op).toBe(true);
    }
    const all = tools.flatMap((t) => [...t.operations]);
    expect(new Set(all).size).toBe(21);
    for (const no of [
      "listKnowledgeApprovals",
      "approveKnowledgeRequest",
      "declineKnowledgeRequest",
      "dismissKnowledgeRequest",
    ])
      expect(all).not.toContain(no);
  });

  it("K1534-API-005 入力の形：inputSchema は type object・知らない欄を断る（additionalProperties false）・必須と任意の欄は表のとおり。id の欄は format uuid・字の上限は契約と同じ（題名 200・説明 200・本文 10,000・フォルダの名前 100・ひとこと 1,000）・版は 1 以上の整数・limit は 1〜200・group_ids は uuid の配列で 50 まで・shelf は company／group／me", async () => {
    for (const t of await loadTools()) {
      const s = t.inputSchema as Json;
      const props = (s["properties"] ?? {}) as Record<string, Json>;
      expect(s["type"], t.name).toBe("object");
      expect(s["additionalProperties"], t.name).toBe(false);
      const want = INPUTS[t.name]!;
      expect(Object.keys(props).sort(), t.name).toEqual([...want.req, ...want.opt].sort());
      expect([...((s["required"] as string[] | undefined) ?? [])].sort(), t.name).toEqual([...want.req].sort());
      for (const k of UUID_KEYS) if (props[k]) expect(props[k]!["format"], `${t.name}.${k}`).toBe("uuid");
      if (props["title"]) expect(props["title"]["maxLength"], t.name).toBe(200);
      if (props["desc"]) expect(props["desc"]["maxLength"], t.name).toBe(200);
      if (props["text"]) expect(props["text"]["maxLength"], t.name).toBe(10000);
      if (props["name"]) expect(props["name"]["maxLength"], t.name).toBe(100);
      if (props["message"]) expect(props["message"]["maxLength"], t.name).toBe(1000);
      if (props["shelf"]) expect(props["shelf"]["enum"], t.name).toEqual(["company", "group", "me"]);
      if (props["version"]) expect(props["version"]).toMatchObject({ type: "integer", minimum: 1 });
      if (props["limit"]) expect(props["limit"]).toMatchObject({ type: "integer", minimum: 1, maximum: 200 });
      if (props["must"]) expect(props["must"]["type"]).toBe("boolean");
      if (props["group_ids"])
        expect(props["group_ids"]).toMatchObject({
          type: "array",
          maxItems: 50,
          items: { type: "string", format: "uuid" },
        });
    }
  });

  it("K1534-API-006 名前の見せ方：title と description は空でない日本語（ひらがな・かたかな・漢字を含む）・title は 40 字まで・description は 400 字まで。戻せない 4 個の description には「戻せません」が入る", async () => {
    const jp = /[぀-ヿ一-鿿]/;
    for (const t of await loadTools()) {
      expect(t.title.length, t.name).toBeGreaterThan(0);
      expect(t.title.length, t.name).toBeLessThanOrEqual(40);
      expect(t.title, t.name).toMatch(jp);
      expect(t.description.length, t.name).toBeGreaterThan(0);
      expect(t.description.length, t.name).toBeLessThanOrEqual(400);
      expect(t.description, t.name).toMatch(jp);
      expect(t.description.includes("戻せません"), t.name).toBe(DESTRUCTIVE.includes(t.name));
    }
  });
});
