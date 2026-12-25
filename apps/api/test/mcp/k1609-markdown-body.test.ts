// K-1609「MCP に Markdown で来た本文を、画面に貼り付けた時と同じ変換で文書の木に直して保存する」の試験（行 K1609-API-001〜006）。
// 行 ID は 11_tickets/K-1609.md の行の表に 1 対 1。道具を走らせる土台は ./k1526.kit.ts（本物の口と DB）。
// 変換そのもの（見出しの段・表・字の飾り・危ない物・上限）は画面の試験 apps/web/test/k568-markdown.test.ts が同じ関数（@kaname/contracts/markdown）で見る。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { docToText, validateDoc, type Doc } from "@kaname/contracts";
import { BODY_HELP, bodyDocOf, textToDoc } from "../../src/mcp/ticket-body.js";
import { mkTicket, world } from "../features/F4/change-log.harness.js";
import { createInput, draftOf, fx, ready, run, sc, setupKit, tokenOf, tool, type Json } from "./k1526.kit.js";

setupKit();

const text = (t: string): Json => ({ type: "text", text: t });
const para = (t: string): Json => ({ type: "paragraph", content: [text(t)] });
const heading = (t: string): Json => ({ type: "heading", attrs: { level: 3 }, content: [text(t)] });
const task = (checked: boolean, t: string): Json => ({ type: "taskItem", attrs: { checked }, content: [para(t)] });
const item = (t: string): Json => ({ type: "listItem", content: [para(t)] });

/** Markdown の本文（見出し・普通の段落・チェック・箇条書き・行の折り返し・空行）。## は画面と同じく見出し 2（level 3） */
const MD = [
  "## 目的",
  "",
  "請求書を月末までに送る",
  "",
  "## 実施事項",
  "",
  "- [ ] 金額を確かめる",
  "- [x] 宛先を確かめた",
  "",
  "## 補足",
  "",
  "- 明細を付ける",
  "- 控えを残す",
  "",
  "1 行目",
  "2 行目",
].join("\n");
/** MD を画面の貼り付けと同じ変換で直した木（空行は節の区切りで段落にならない・段落の中の折り返しは改行） */
const MD_TREE: Json = {
  type: "doc",
  content: [
    heading("目的"),
    para("請求書を月末までに送る"),
    heading("実施事項"),
    { type: "taskList", content: [task(false, "金額を確かめる"), task(true, "宛先を確かめた")] },
    heading("補足"),
    { type: "bulletList", content: [item("明細を付ける"), item("控えを残す")] },
    { type: "paragraph", content: [text("1 行目"), { type: "hardBreak" }, text("2 行目")] },
  ],
};
/** 「1 行目\r\n\n3 行目」を 1 行＝1 段落に直した木（K-1600 と同じ） */
const LINES_TREE: Json = { type: "doc", content: [para("1 行目"), { type: "paragraph" }, para("3 行目")] };

const bodyOf = async (w: Awaited<ReturnType<typeof world>>, id: string): Promise<Json> =>
  ((sc(await run(tool("get_ticket"), w.boss, { ticket_id: id }))["data"] as Json)["body"] ?? {}) as Json;

describe("K-1609 字を木に直す関数（画面の貼り付けと同じ変換）", () => {
  it("K1609-API-001 Markdown：{ text }・{ doc: 字 }・textToDoc が同じ木（見出し・チェック・箇条書き・行の折り返し）になり、\\r\\n でも同じ・validateDoc を通る", () => {
    expect(bodyDocOf({ text: MD })).toEqual(MD_TREE);
    expect(bodyDocOf({ doc: MD })).toEqual(MD_TREE);
    expect(textToDoc(MD)).toEqual(MD_TREE);
    expect(textToDoc(MD.split("\n").join("\r\n"))).toEqual(MD_TREE);
    expect(validateDoc(bodyDocOf({ text: MD })).ok).toBe(true);
    // 記号 1 つだけの短い本文も同じ変換
    expect(textToDoc("- [ ] 金額")).toEqual({
      type: "doc",
      content: [{ type: "taskList", content: [task(false, "金額")] }],
    });
    expect(textToDoc("## 目的")).toEqual({ type: "doc", content: [heading("目的")] });
  });

  it("K1609-API-002 Markdown の記号が無い普通の文章：今までどおり 1 行＝1 段落（空の行は中身の無い段落）・validateDoc を通る・渡した物を変えない", () => {
    expect(bodyDocOf({ text: "1 行目\r\n\n3 行目" })).toEqual(LINES_TREE);
    expect(bodyDocOf({ doc: "1 行目\r\n\n3 行目" })).toEqual(LINES_TREE);
    expect(textToDoc("1 行目\r\n\n3 行目")).toEqual(LINES_TREE);
    // 画面の見分け（looksLikeMarkdown）と同じ：式・金額・メールの字は Markdown にしない
    for (const plain of ["a * b = c", "価格は 100 円 - 税込", "メールは a_b@example.com まで", "2026-12-24 の予定"])
      expect(textToDoc(plain)).toEqual({ type: "doc", content: [para(plain)] });
    expect(validateDoc(textToDoc("1 行目\r\n\n3 行目")).ok).toBe(true);
    const input = { text: "## 目的" };
    bodyDocOf(input);
    expect(input).toEqual({ text: "## 目的" });
  });

  it("K1609-API-003 上限を超える Markdown（深すぎる並び）：投げずに 1 行＝1 段落の木にする", () => {
    const lines = Array.from({ length: 30 }, (_, i) => `${"  ".repeat(i)}- 段 ${i}`);
    const doc = textToDoc(lines.join("\n"));
    expect(doc).toEqual({ type: "doc", content: lines.map(para) });
    expect(validateDoc(doc).ok).toBe(true);
  });

  it("K1609-API-004 説明：BODY_HELP に Markdown で渡してよいと書いてあり、作る body・書く doc・両方の道具の説明が同じ BODY_HELP を持つ・body_text の説明にも Markdown", async () => {
    await ready();
    expect(BODY_HELP).toContain("普通の文章や Markdown");
    const create = tool("create_ticket");
    const write = tool("update_ticket_body");
    expect(create.inputSchema.properties["body"]?.description).toContain(BODY_HELP);
    expect(write.inputSchema.properties["doc"]?.description).toContain(BODY_HELP);
    expect(create.description).toContain(BODY_HELP);
    expect(write.description).toContain(BODY_HELP);
    const find = (await import("../../src/mcp/tools/find.js")) as {
      tools: readonly { name: string; inputSchema: { properties: Record<string, { description?: string }> } }[];
    };
    const save = find.tools.find((t) => t.name === "save_ticket_draft")!;
    expect(save.inputSchema.properties["body_text"]?.description).toContain("Markdown");
  });
});

describe("K-1609 道具を通した Markdown の本文（作ると書くで同じ結果）", () => {
  it("K1609-API-005 create_ticket に Markdown の { text }：下書きの input.body は { doc: 木 }・押すと本文の木と素の文字が保存される", async () => {
    await ready();
    const w = await world(fx(), "K1609-005");
    const input = { ...createInput(w, "Markdown の本文のチケット"), body: { text: MD } };
    const d = await run(tool("create_ticket"), w.boss, input);
    expect(draftOf(d)["input"]).toEqual({ ...input, body: { doc: MD_TREE } });
    const r = await run(tool("create_ticket"), w.boss, {
      ...(draftOf(d)["input"] as Json),
      direct: true,
      draft_token: tokenOf(d),
    });
    expect(r.isError ?? false).toBe(false);
    const body = await bodyOf(w, String((sc(r)["data"] as Json)["id"]));
    expect(body["doc"]).toEqual(MD_TREE);
    expect(body["text"]).toBe(docToText(MD_TREE as unknown as Doc));
  });

  it("K1609-API-006 update_ticket_body に同じ Markdown の doc: { text }：下書きの input.doc と保存した木が、作る時と同じ木", async () => {
    await ready();
    const w = await world(fx(), "K1609-006");
    const t = await mkTicket(fx(), w, { title: "Markdown で本文を書くチケット" });
    const v0 = Number((await bodyOf(w, t.id))["version"]);
    const input = { ticket_id: t.id, version: v0, doc: { text: MD } };
    const d = await run(tool("update_ticket_body"), w.boss, input);
    expect(draftOf(d)["input"]).toEqual({ ...input, doc: MD_TREE });
    const r = await run(tool("update_ticket_body"), w.boss, {
      ...(draftOf(d)["input"] as Json),
      direct: true,
      draft_token: tokenOf(d),
    });
    expect(r.isError ?? false).toBe(false);
    const after = await bodyOf(w, t.id);
    expect(after["version"]).toBe(v0 + 1);
    expect(after["doc"]).toEqual(MD_TREE);
    expect(after["text"]).toBe(docToText(MD_TREE as unknown as Doc));
  });
});
