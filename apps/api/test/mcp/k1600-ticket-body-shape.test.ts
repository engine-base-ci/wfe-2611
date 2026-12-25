// K-1600「MCP のチケットを作る・本文を書く道具の本文の形と見本・普通の文章も決まった形に直して保存する」の試験（行 K1600-API-001〜006）。
// 行 ID は 11_tickets/K-1600.md の行の表に 1 対 1。道具を走らせる土台は ./k1526.kit.ts（本物の口と DB）。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { validateDoc } from "@kaname/contracts";
import { BODY_HELP, BODY_SAMPLE, bodyDocOf } from "../../src/mcp/ticket-body.js";
import { mkTicket, world } from "../features/F4/change-log.harness.js";
import {
  countTitle,
  createInput,
  draftOf,
  errOf,
  fx,
  ready,
  run,
  sc,
  setupKit,
  tokenOf,
  tool,
  type Json,
} from "./k1526.kit.js";

setupKit();

const para = (text: string): Json => ({ type: "paragraph", content: [{ type: "text", text }] });
const TREE: Json = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "目的" }] },
    para("請求書を月末までに送る"),
  ],
};
/** 「1 行目\r\n\n3 行目」を 1 行＝1 段落に直した木（空の行は中身の無い段落・\r\n は \n にそろえる） */
const LINES_TREE: Json = { type: "doc", content: [para("1 行目"), { type: "paragraph" }, para("3 行目")] };

const bodyOf = async (w: Awaited<ReturnType<typeof world>>, id: string): Promise<Json> =>
  ((sc(await run(tool("get_ticket"), w.boss, { ticket_id: id }))["data"] as Json)["body"] ?? {}) as Json;

describe("K-1600 本文を直す関数と説明（1 か所）", () => {
  it("K1600-API-001 bodyDocOf：木はそのまま・{ doc: 木 }・{ text }・{ doc: 字 }・{ doc, text } は木に直す／分からない形は null", () => {
    expect(bodyDocOf(TREE)).toEqual(TREE);
    expect(bodyDocOf({ doc: TREE })).toEqual(TREE);
    expect(bodyDocOf({ text: "1 行目\r\n\n3 行目" })).toEqual(LINES_TREE);
    expect(bodyDocOf({ doc: "1 行目\r\n\n3 行目" })).toEqual(LINES_TREE);
    // 素の文字 text は口が木から作る物なので、木と一緒に来たら木だけを使う
    expect(bodyDocOf({ doc: TREE, text: "目的 請求書を月末までに送る" })).toEqual(TREE);
    // 分からない形は直さない（呼ぶ側は元のまま口に渡し、口の 422 に任せる）
    for (const v of [
      { foo: 1 },
      { text: 1 },
      { doc: TREE, foo: 1 },
      { doc: { doc: TREE } },
      3,
      null,
      undefined,
      [TREE],
    ])
      expect(bodyDocOf(v)).toBeNull();
    // 渡した物を書き換えない
    const input = { text: "a" };
    bodyDocOf(input);
    expect(input).toEqual({ text: "a" });
  });

  it("K1600-API-002 見本は文書の木の決まりを通る・作る body と書く doc の説明は同じ BODY_HELP を持つ・欄の型は object のまま", async () => {
    await ready();
    expect(validateDoc(BODY_SAMPLE).ok).toBe(true);
    expect(BODY_HELP).toContain(JSON.stringify(BODY_SAMPLE));
    const create = tool("create_ticket");
    const write = tool("update_ticket_body");
    expect(create.inputSchema.properties["body"]?.type).toBe("object");
    expect(write.inputSchema.properties["doc"]?.type).toBe("object");
    expect(create.inputSchema.properties["body"]?.description).toContain(BODY_HELP);
    expect(write.inputSchema.properties["doc"]?.description).toContain(BODY_HELP);
    expect(create.description).toContain(BODY_HELP);
    expect(write.description).toContain(BODY_HELP);
  });
});

describe("K-1600 create_ticket の本文", () => {
  it("K1600-API-003 { text } の本文：下書きの input.body は { doc: 段落の木 }・押すと本文の木と素の文字が保存される", async () => {
    await ready();
    const w = await world(fx(), "K1600-003");
    const input = { ...createInput(w, "普通の文章のチケット"), body: { text: "1 行目\r\n\n3 行目" } };
    const d = await run(tool("create_ticket"), w.boss, input);
    expect(draftOf(d)["input"]).toEqual({ ...input, body: { doc: LINES_TREE } });
    const r = await run(tool("create_ticket"), w.boss, {
      ...(draftOf(d)["input"] as Json),
      direct: true,
      draft_token: tokenOf(d),
    });
    expect(r.isError ?? false).toBe(false);
    const body = await bodyOf(w, String((sc(r)["data"] as Json)["id"]));
    expect(body["doc"]).toEqual(LINES_TREE);
    expect(body["text"]).toBe("1 行目\n3 行目");
  });

  it("K1600-API-004 包まない木（body: 木）：押すと 1 本でき、本文は送った木", async () => {
    await ready();
    const w = await world(fx(), "K1600-004");
    const input = { ...createInput(w, "包まない木のチケット"), body: TREE, direct: true };
    const r = await run(tool("create_ticket"), w.boss, input);
    expect(r.isError ?? false).toBe(false);
    expect(await countTitle(w.tenantId, "包まない木のチケット")).toBe(1);
    const body = await bodyOf(w, String((sc(r)["data"] as Json)["id"]));
    expect(body["doc"]).toEqual(TREE);
    expect(body["text"]).toBe("目的\n請求書を月末までに送る");
  });

  it("K1600-API-006 分からない形（body: { foo }）は直さずに口へ渡し、押すと 422 で作らない", async () => {
    await ready();
    const w = await world(fx(), "K1600-006");
    const input = { ...createInput(w, "分からない形のチケット"), body: { foo: "x" } };
    const d = await run(tool("create_ticket"), w.boss, input);
    expect(draftOf(d)["input"]).toEqual(input);
    const r = await run(tool("create_ticket"), w.boss, { ...input, direct: true, draft_token: tokenOf(d) });
    expect(r.isError).toBe(true);
    expect(errOf(r)["status"]).toBe(422);
    expect(await countTitle(w.tenantId, "分からない形のチケット")).toBe(0);
  });
});

describe("K-1600 update_ticket_body の本文", () => {
  it("K1600-API-005 doc: { text } と doc: { doc: 木 }：下書きの input.doc は木・どちらも書け、版が 1 つずつ進む", async () => {
    await ready();
    const w = await world(fx(), "K1600-005");
    const t = await mkTicket(fx(), w, { title: "本文の形をそろえるチケット" });
    const v0 = Number((await bodyOf(w, t.id))["version"]);

    const plain = { ticket_id: t.id, version: v0, doc: { text: "1 行目\r\n\n3 行目" } };
    const d = await run(tool("update_ticket_body"), w.boss, plain);
    expect(draftOf(d)["input"]).toEqual({ ...plain, doc: LINES_TREE });
    const r1 = await run(tool("update_ticket_body"), w.boss, {
      ...(draftOf(d)["input"] as Json),
      direct: true,
      draft_token: tokenOf(d),
    });
    expect(r1.isError ?? false).toBe(false);
    const mid = await bodyOf(w, t.id);
    expect(mid["version"]).toBe(v0 + 1);
    expect(mid["doc"]).toEqual(LINES_TREE);
    expect(mid["text"]).toBe("1 行目\n3 行目");

    const r2 = await run(tool("update_ticket_body"), w.boss, {
      ticket_id: t.id,
      version: v0 + 1,
      doc: { doc: TREE },
      direct: true,
    });
    expect(r2.isError ?? false).toBe(false);
    const after = await bodyOf(w, t.id);
    expect(after["version"]).toBe(v0 + 2);
    expect(after["doc"]).toEqual(TREE);
  });
});
