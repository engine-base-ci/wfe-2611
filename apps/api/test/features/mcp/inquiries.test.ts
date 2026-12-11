// K-1537 MCP の道具（M12・5 個）：運営への問い合わせ（apps/api/src/mcp/tools/inquiries.ts）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   道具は今の口（K-949〜K-952 の listMyInquiries・getMyInquiry・createInquiry・uploadInquiryAttachment・postInquiryMessage・
//   resolveMyInquiry と、上げ終わりの受け口 /api/uploads/inquiry/:token/done）を中で呼ぶだけ。判定を別に持たない（mcp-tools.md の前提・D-191.5）。
//   つなぎ・tools/list・tools/call・プランのまとまりの開け閉め・記録 mcp.tool_call は K-1516 の土台 apps/api/test/mcp/mcp.harness.ts の
//   mcpWorld（PM の決め P1：道具の葉の土台は 1 つ）。会社ごとに 1 つ作り、口の振る舞いは K-949 の土台の本物の hooks と上限の表を差す。
//   mcpWorld に足す物（hooks・roles・mounts と ToolContext の send）は .ticket-flow/out/v1.0.5/fix/harness-needs.md（K-1516 が足す）。
//   問い合わせの会社・人・添付・運営の返事の置き方は K-949 の土台（inquiry.harness.ts）
//   src の mcp のモジュールは試験の中で動的 import で読む（準備で読まない：まだ無いファイルで準備ごと落とさない・answer=8f745003d023）。
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import {
  startInquiries,
  API_BASE,
  MY_INQUIRY,
  MY_MESSAGE,
  type Inquiries,
  type World,
} from "../F12/inquiry.harness.js";
import { mcpWorld, resultOf, textOf, WEB, type Json, type World as Mcp } from "../../mcp/mcp.harness.js";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "src", "mcp");

let t: Inquiries;
let w: World;
let far: World;

beforeAll(async () => {
  t = await startInquiries("k1537", ["inquiry-create", "inquiry-read", "inquiry-reply", "inquiry-upload"]);
  w = await t.world("山口商事");
  far = await t.world("遠くの会社");
  // 土台の hooks は最初の要求で 1 回だけ読まれる（inquiry.harness.ts）。MCP の中の呼び出しより先に 1 回読ませる
  await t.call(w.asker, "GET", "/inquiries");
});
afterAll(async () => {
  await t.close();
});

interface McpReply {
  isError: boolean;
  structured: Json | undefined;
  text: string;
}
interface ToolInfo {
  name: string;
  title?: string;
  description?: string;
  annotations?: Json;
  _meta?: Json;
  inputSchema?: Json;
}
interface Client {
  call: (name: string, args: Json) => Promise<McpReply>;
  list: () => Promise<ToolInfo[]>;
}

const worlds = new Map<string, Mcp>();
/** その会社の MCP の口（mcpWorld）。道具は作る物 tools/inquiries.ts・口は K-949 の本物の hooks と上限の表 t.f.limits・
 *  先方の権限の人は役 client・道具の送り（ToolContext の send）は口の住所 API_BASE の下の /api/uploads を K-950 の受け口へ */
const on = async (v: World, mounts?: Record<string, Hono>): Promise<Mcp> => {
  const had = worlds.get(v.tenantId);
  if (had) return had;
  const inq = (await import(join(SRC, "tools", "inquiries.ts"))) as { tools: readonly unknown[] };
  const x = await mcpWorld(t.f, v.tenantId, [v.asker, v.admin, v.guest], {
    tools: () => [...inq.tools],
    hooks: t.f.hooks,
    limits: t.f.limits,
    keys: { [v.guest.id]: { role: "client" } },
    apiBaseUrl: API_BASE,
    mounts: mounts ?? { "/api/uploads": await t.upload() },
  });
  worlds.set(v.tenantId, x);
  return x;
};
/** その人の鍵で道具を呼ぶ口 */
const client = async (
  v: World,
  who: "asker" | "admin" | "guest" = "asker",
  mounts?: Record<string, Hono>,
): Promise<Client> => {
  const x = await on(v, mounts);
  return {
    call: async (name, args) => {
      const j = await x.call(name, args, v[who]);
      const r = resultOf(j);
      return {
        isError: r["isError"] === true,
        structured: r["structuredContent"] as Json | undefined,
        text: textOf(j),
      };
    },
    list: async () => (resultOf(await x.rpc("tools/list", {}, v[who]))["tools"] as ToolInfo[]) ?? [],
  };
};
/** その会社の記録 mcp.tool_call のうち道具 name の行（古い順） */
const toolCalls = async (v: World, name: string) =>
  (await (await on(v)).audits()).filter((a) => a["target_id"] === name);

const NAMES = ["list_my_inquiries", "get_my_inquiry", "create_inquiry", "post_inquiry_message", "resolve_my_inquiry"];
const MB = 1024 * 1024;
const HEAD: Record<string, number[]> = {
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  "application/pdf": [...Buffer.from("%PDF-1.7")],
};
/** 名乗った種類の頭で始まる size バイトの中身を base64 で */
const b64 = (type: string, size: number): string => {
  const b = Buffer.alloc(size, 0x20);
  Buffer.from(HEAD[type] ?? []).copy(b);
  return b.toString("base64");
};
const png = (name = "画面の写し.png", size = 2048) => ({
  name,
  content_type: "image/png",
  content_base64: b64("image/png", size),
});

type Row = Record<string, unknown>;
const data = (r: McpReply): Row => ((r.structured ?? {}) as Row)["data"] as Row;
const list = (r: McpReply): Row[] => ((r.structured ?? {}) as Row)["data"] as Row[];
const nextOf = (r: McpReply): unknown => (((r.structured ?? {}) as Row)["meta"] as Row | undefined)?.["next_cursor"];
const failed = (r: McpReply, status: number, code?: string) => {
  expect(r.isError).toBe(true);
  expect((r.structured ?? {})["status"]).toBe(status);
  if (code) expect((r.structured ?? {})["code"]).toBe(code);
};
const create = async (args: Row = {}, c?: Client) =>
  (c ?? (await client(w))).call("create_inquiry", {
    topic: "trouble",
    title: "PC をつけているのに実行待ちのまま",
    body: "朝から実行待ちのままです",
    ...args,
  });
const asked = (tenantId: string) => t.n("select count(*) as n from inquiries where tenant_id = $1", [tenantId]);
const files = (who: { id: string }) => t.n("select count(*) as n from attachments where uploaded_by = $1", [who.id]);
const msgs = (id: string) =>
  t.n(
    "select count(*) as n from messages m join inquiries i on i.conversation_id = m.conversation_id where i.id = $1",
    [id],
  );
const stateOf = async (id: string) =>
  (await t.row<{ s: string }>("select state as s from inquiries where id = $1", [id]))?.s;
/** 記録 mcp.tool_call の 1 行が「本人（Claude から）」で、口 op を状態 status で呼んだ形か（PM の決め P4・K-1516 の payload） */
const byClaude = (a: Json | undefined, who: { id: string }, op: string, status: number) => {
  expect(a?.["actor_member_id"]).toBe(who.id);
  const p = (a?.["payload"] ?? {}) as Row;
  expect(p["via"]).toBe("claude");
  expect(p["operations"]).toContainEqual({ operation_id: op, status });
};

describe("K-1537 道具の一覧", () => {
  it("K1537-API-001 tools/list に 5 つが名前・題つきで出る。読むだけ 2 つ・外に届く 2 つ・済みは戻せる。カードは持たない。inquiry_id の description に「uuid」", async () => {
    const me = await client(w);
    const all = await me.list();
    const mine = all.filter((x) => NAMES.includes(x.name));
    expect(mine.map((x) => x.name).sort()).toEqual([...NAMES].sort());
    for (const x of mine) {
      expect(typeof x.title === "string" && x.title.trim().length > 0).toBe(true);
      expect(typeof x.description === "string" && (x.description ?? "").trim().length > 0).toBe(true);
      expect((x._meta ?? {})["ui"]).toBeUndefined();
    }
    const hint = (n: string) => mine.find((x) => x.name === n)!.annotations ?? {};
    for (const n of ["list_my_inquiries", "get_my_inquiry"])
      expect(hint(n)).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    for (const n of ["create_inquiry", "post_inquiry_message"])
      expect(hint(n)).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(hint("resolve_my_inquiry")).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    // 識別子 inquiry_id は checkInput に任せる印として description に「uuid」（PM の決め P13 の足し）
    for (const n of ["get_my_inquiry", "post_inquiry_message", "resolve_my_inquiry"]) {
      const props = ((mine.find((x) => x.name === n)!.inputSchema ?? {})["properties"] ?? {}) as Record<string, Json>;
      expect(String(props["inquiry_id"]?.["description"] ?? ""), n).toMatch(/uuid/i);
    }
  });
});

describe("K-1537 読む", () => {
  it("K1537-API-002 list_my_inquiries は本人の問い合わせだけを 7 欄で新しい順に返す。同じ会社の管理者の一覧には出ない", async () => {
    const v = await t.world("一覧の会社");
    const c = await client(v);
    const a = String((await t.ask(v.asker, { title: "前の問い合わせ" }))["id"]);
    const b = String((await t.ask(v.asker, { title: "後の問い合わせ" }))["id"]);
    await t.ask(v.admin, { title: "管理者の問い合わせ" });
    const r = await c.call("list_my_inquiries", {});
    expect(r.isError).toBe(false);
    const rows = list(r);
    expect(rows.map((x) => x["id"])).toEqual([b, a]);
    for (const x of rows) expect(Object.keys(x).sort()).toEqual(MY_INQUIRY);
    const adm = list(await (await client(v, "admin")).call("list_my_inquiries", {}));
    expect(adm.map((x) => x["title"])).toEqual(["管理者の問い合わせ"]);
  });

  it("K1537-API-003 limit 1 で 1 件と続きの鍵（meta.next_cursor）・続きの鍵で残り 1 件（最後は null）。limit 0 と 201 は道具の失敗（口の契約 1〜200）", async () => {
    const v = await t.world("続きの会社");
    const c = await client(v);
    await t.ask(v.asker, { title: "1 つ目" });
    await t.ask(v.asker, { title: "2 つ目" });
    const p1 = await c.call("list_my_inquiries", { limit: 1 });
    expect(list(p1)).toHaveLength(1);
    const cursor = nextOf(p1);
    expect(typeof cursor).toBe("string");
    const p2 = await c.call("list_my_inquiries", { limit: 1, cursor: cursor as string });
    expect(list(p2)).toHaveLength(1);
    expect(list(p2)[0]!["id"]).not.toBe(list(p1)[0]!["id"]);
    expect(nextOf(p2)).toBeNull();
    for (const limit of [0, 201]) expect((await c.call("list_my_inquiries", { limit })).isError).toBe(true);
    expect((await c.call("list_my_inquiries", { limit: 200 })).isError).toBe(false);
  });

  it("K1537-API-004 get_my_inquiry は 7 欄と messages と context。運営の返事は ops・社内メモは出ない。読むと返事の印が消える（Claude で読んだ＝本人が読んだ・answer=6b28874e9a7d）。id の前後の空白は外して読む（P5）", async () => {
    const me = await client(w);
    const id = String((await t.ask(w.asker))["id"]);
    // 返事は本人の書き込みの後・読む前（afterSec 0＝置いた時の今）。先に置くと順が逆、後の時刻だと読んでも未読のまま
    await t.opsReply(id, "PC を再起動してください", { afterSec: 0 });
    await t.opsReply(id, "社内だけのメモ", { note: true, afterSec: 0 });
    const before = list(await me.call("list_my_inquiries", {})).find((x) => x["id"] === id)!;
    expect(before["has_unread_reply"]).toBe(true);
    const r = await me.call("get_my_inquiry", { inquiry_id: id });
    expect(r.isError).toBe(false);
    const d = data(r);
    expect(Object.keys(d).sort()).toEqual([...MY_INQUIRY, "context", "messages"].sort());
    const ms = d["messages"] as Row[];
    expect(ms.map((x) => x["from"])).toEqual(["me", "ops"]);
    expect(ms.map((x) => x["body"])).not.toContain("社内だけのメモ");
    for (const x of ms) expect(Object.keys(x).sort()).toEqual(MY_MESSAGE);
    const after = list(await me.call("list_my_inquiries", {})).find((x) => x["id"] === id)!;
    expect(after["has_unread_reply"]).toBe(false);
    // 識別子の前後の空白は外してから形を確かめる（PM の決め P5・K-1516 の checkInput）
    const spaced = await me.call("get_my_inquiry", { inquiry_id: `  ${id} ` });
    expect(spaced.isError).toBe(false);
    expect(data(spaced)["id"]).toBe(id);
  });

  it("K1537-API-005 他人の・別の会社の・無い・消した問い合わせは get が 404 E-PAGE-001 で、どれも同じ文。他人の問い合わせに読んだ印は入らない", async () => {
    const me = await client(w);
    const others = String((await t.ask(w.admin))["id"]);
    await t.opsReply(others, "管理者への返事", { afterSec: -5 });
    const farId = String((await t.ask(far.asker))["id"]);
    const gone = String((await t.ask(w.asker))["id"]);
    await t.f.admin.query("update inquiries set deleted_at = now() where id = $1", [gone]);
    const texts: string[] = [];
    for (const id of [others, farId, randomUUID(), gone]) {
      const r = await me.call("get_my_inquiry", { inquiry_id: id });
      failed(r, 404, "E-PAGE-001");
      texts.push(r.text);
    }
    expect(new Set(texts).size).toBe(1);
    expect(
      (await t.row<{ r: Date | null }>("select asker_read_at as r from inquiries where id = $1", [others]))?.r,
    ).toBeNull();
    expect((await me.call("get_my_inquiry", { inquiry_id: "not-a-uuid" })).isError).toBe(true);
  });
});

describe("K-1537 問い合わせる", () => {
  it("K1537-API-006 create_inquiry（添付なし）：返事を待っている・題は前後の空白を落とす。DB の行は本人の物で、記録は本人（Claude から）。運営への知らせは作らない", async () => {
    const n0 = await asked(w.tenantId);
    const notes = await t.n("select count(*) as n from notifications where tenant_id = $1", [w.tenantId]);
    const k0 = (await toolCalls(w, "create_inquiry")).length;
    const r = await create({ title: "  使い方を知りたい  ", topic: "usage" });
    expect(r.isError).toBe(false);
    const d = data(r);
    expect(Object.keys(d).sort()).toEqual(MY_INQUIRY);
    expect(d).toMatchObject({ title: "使い方を知りたい", topic: "usage", state: "waiting", has_unread_reply: false });
    expect(await asked(w.tenantId)).toBe(n0 + 1);
    const row = await t.row<{ by: string }>("select opened_by_member_id::text as by from inquiries where id = $1", [
      d["id"],
    ]);
    expect(row?.by).toBe(w.asker.id);
    // 「Claude から」は記録 mcp.tool_call の 1 行で見る（PM の決め P4・口の証跡 inquiry.create に印は付けない）
    const calls = await toolCalls(w, "create_inquiry");
    expect(calls).toHaveLength(k0 + 1);
    byClaude(calls.at(-1), w.asker, "createInquiry", 201);
    expect(await t.n("select count(*) as n from notifications where tenant_id = $1", [w.tenantId])).toBe(notes);
  });

  it("K1537-API-007 添付 2 つ（PNG・PDF）を base64 で渡すと、検査の済んだ添付が最初の書き込みに付いて読める", async () => {
    const me = await client(w);
    const r = await create({
      attachments: [
        png("写し.png", 4096),
        { name: "見積.pdf", content_type: "application/pdf", content_base64: b64("application/pdf", 3000) },
      ],
    });
    expect(r.isError).toBe(false);
    const id = String(data(r)["id"]);
    const g = data(await me.call("get_my_inquiry", { inquiry_id: id }));
    const att = ((g["messages"] as Row[])[0]!["attachments"] ?? []) as Row[];
    expect(att.map((x) => [x["name"], x["size"]])).toEqual([
      ["写し.png", 4096],
      ["見積.pdf", 3000],
    ]);
    expect(
      await t.n(
        "select count(*) as n from attachments a join messages ms on ms.id = a.owner_id join inquiries i on i.conversation_id = ms.conversation_id where i.id = $1 and a.scanned_at is not null",
        [id],
      ),
    ).toBe(2);
  });

  it("K1537-API-008 名乗った種類と中身の頭が違う添付は 415 E-INQ-003 で、問い合わせを作らない", async () => {
    const n0 = await asked(w.tenantId);
    const r = await create({
      attachments: [{ name: "写し.png", content_type: "image/png", content_base64: b64("application/pdf", 2048) }],
    });
    // 上げ終わりの受け口の答え（send の答え）も K-1516 の toResult に通す。文は toResult の「ほか」なので状態と code だけを見る
    failed(r, 415, "E-INQ-003");
    expect(await asked(w.tenantId)).toBe(n0);
  });

  it("K1537-API-009 付けられない種類（text/plain）は上げる前に 422 で、添付の行も問い合わせも作らない", async () => {
    const [n0, f0] = [await asked(w.tenantId), await files(w.asker)];
    const r = await create({
      attachments: [
        { name: "メモ.txt", content_type: "text/plain", content_base64: Buffer.from("hello").toString("base64") },
      ],
    });
    failed(r, 422);
    expect([await asked(w.tenantId), await files(w.asker)]).toEqual([n0, f0]);
  });

  it("K1537-API-010 base64 でない中身・空の中身は「添付 1 つ目」を名指す失敗で、口を呼ばない（添付の行も問い合わせも増えない）", async () => {
    const [n0, f0] = [await asked(w.tenantId), await files(w.asker)];
    for (const content_base64 of ["これは base64 ではない!!", ""]) {
      const r = await create({ attachments: [{ name: "写し.png", content_type: "image/png", content_base64 }] });
      expect(r.isError).toBe(true);
      expect(r.text).toContain("添付 1 つ目");
    }
    expect([await asked(w.tenantId), await files(w.asker)]).toEqual([n0, f0]);
  });

  it("K1537-API-011 添付は合わせて 3MB まで・5 つまで。超えると口を呼ばずに失敗し、文に「3MB」と問い合わせの画面の住所・「5 つ」が出る", async () => {
    const [n0, f0] = [await asked(w.tenantId), await files(w.asker)];
    const big = await create({ attachments: [png("a.png", 2 * MB), png("b.png", MB + 1)] });
    expect(big.isError).toBe(true);
    expect(big.text).toContain("3MB");
    // Kaname の問い合わせの画面の住所は ToolContext の openLink で作る（PM の決め P3）
    expect(big.text).toContain(`${WEB}/inquiry`);
    const six = await create({ attachments: Array.from({ length: 6 }, (_, i) => png(`p${i}.png`, 100)) });
    expect(six.isError).toBe(true);
    expect(six.text).toContain("5 つ");
    expect([await asked(w.tenantId), await files(w.asker)]).toEqual([n0, f0]);
  });

  it("K1537-API-012 入力の誤り（知らない topic・空白だけの題・題 101 字・内容 4001 字・内容なし・attachment_ids や context を直に渡す）はどれも失敗で、何も作らない", async () => {
    const me = await client(w);
    const n0 = await asked(w.tenantId);
    const other = await t.attachment(w.admin);
    const bad: Row[] = [
      { topic: "money" },
      { title: "   " },
      { title: "あ".repeat(101) },
      { body: "い".repeat(4001) },
      { body: undefined },
      { attachment_ids: [other] },
      { context: { path: "/x" } },
    ];
    for (const x of bad) {
      const args: Row = { topic: "trouble", title: "題", body: "内容", ...x };
      if (x["body"] === undefined && "body" in x) delete args["body"];
      expect((await me.call("create_inquiry", args)).isError).toBe(true);
    }
    expect(await asked(w.tenantId)).toBe(n0);
    expect(
      (await t.row<{ o: string | null }>("select owner_id as o from attachments where id = $1", [other]))?.o,
    ).toBeNull();
  });
});

describe("K-1537 続きを書く・済みにする", () => {
  it("K1537-API-013 post_inquiry_message は済みの問い合わせにも書け、6 欄（from me）で答え、問い合わせは開き直る。記録 mcp.tool_call は本人（Claude から）", async () => {
    const me = await client(w);
    const id = String(data(await create())["id"]);
    const k0 = (await toolCalls(w, "post_inquiry_message")).length;
    await t.setState(id, "done");
    const r = await me.call("post_inquiry_message", { inquiry_id: id, body: "  まだ直りません  " });
    expect(r.isError).toBe(false);
    const d = data(r);
    expect(Object.keys(d).sort()).toEqual(MY_MESSAGE);
    expect(d).toMatchObject({ from: "me", body: "まだ直りません" });
    expect(await stateOf(id)).toBe("open");
    const calls = await toolCalls(w, "post_inquiry_message");
    expect(calls).toHaveLength(k0 + 1);
    byClaude(calls.at(-1), w.asker, "postInquiryMessage", 201);
  });

  it("K1537-API-014 post_inquiry_message に添付を 1 つ付けると、その書き込みの attachments に 1 つ出る", async () => {
    const me = await client(w);
    const id = String(data(await create())["id"]);
    const r = await me.call("post_inquiry_message", {
      inquiry_id: id,
      body: "画面の写しです",
      attachments: [png("続き.png", 1500)],
    });
    expect(r.isError).toBe(false);
    expect(((data(r)["attachments"] ?? []) as Row[]).map((x) => x["name"])).toEqual(["続き.png"]);
  });

  it("K1537-API-015 他人の・別の会社の・無い問い合わせに書くと 404 E-PAGE-001 で、書き込みは増えない", async () => {
    const me = await client(w);
    const others = String((await t.ask(w.admin))["id"]);
    const farId = String((await t.ask(far.asker))["id"]);
    const [m1, m2] = [await msgs(others), await msgs(farId)];
    for (const id of [others, farId, randomUUID()])
      failed(await me.call("post_inquiry_message", { inquiry_id: id, body: "横から書く" }), 404, "E-PAGE-001");
    expect([await msgs(others), await msgs(farId)]).toEqual([m1, m2]);
  });

  it("K1537-API-016 resolve_my_inquiry は済み（done）にし、2 回目も done で口の証跡 inquiry.resolve は増えない。記録 mcp.tool_call は 2 回とも 2xx なので 2 行・本人（Claude から）", async () => {
    const me = await client(w);
    const id = String(data(await create())["id"]);
    const k0 = (await toolCalls(w, "resolve_my_inquiry")).length;
    const r1 = await me.call("resolve_my_inquiry", { inquiry_id: id });
    expect(r1.isError).toBe(false);
    expect(Object.keys(data(r1)).sort()).toEqual(MY_INQUIRY);
    expect(data(r1)["state"]).toBe("done");
    const r2 = await me.call("resolve_my_inquiry", { inquiry_id: id });
    expect(data(r2)["state"]).toBe("done");
    expect(
      await t.n("select count(*) as n from audit_events where target_id = $1 and action = 'inquiry.resolve'", [id]),
    ).toBe(1);
    const calls = await toolCalls(w, "resolve_my_inquiry");
    expect(calls).toHaveLength(k0 + 2);
    for (const a of calls.slice(-2)) byClaude(a, w.asker, "resolveMyInquiry", 200);
  });

  it("K1537-API-017 他人の問い合わせを済みにすると 404 E-PAGE-001 で、状態は変わらない", async () => {
    const me = await client(w);
    const others = String((await t.ask(w.admin))["id"]);
    failed(await me.call("resolve_my_inquiry", { inquiry_id: others }), 404, "E-PAGE-001");
    expect(await stateOf(others)).toBe("open");
  });

  it("K1537-API-018 運営が返すと一覧の返事の印が立ち、済みにした後に書くと「返事を待っている」に戻る", async () => {
    const me = await client(w);
    const id = String(data(await create())["id"]);
    await t.opsReply(id, "確認しました", { afterSec: -5 });
    const row = list(await me.call("list_my_inquiries", {})).find((x) => x["id"] === id)!;
    expect(row).toMatchObject({ state: "replied", has_unread_reply: true });
    await me.call("resolve_my_inquiry", { inquiry_id: id });
    await me.call("post_inquiry_message", { inquiry_id: id, body: "また起きました" });
    const again = list(await me.call("list_my_inquiries", {})).find((x) => x["id"] === id)!;
    expect(again["state"]).toBe("waiting");
  });
});

describe("K-1537 プラン・役割で断る", () => {
  it("K1537-API-019 プランのまとまり「自分」を閉じると 5 つとも「いまのプランでは使えません」で、口を呼ばない（何も変わらない）。開けると戻る", async () => {
    const v = await t.world("閉じた会社");
    const c = await client(v);
    const id = String((await t.ask(v.asker))["id"]);
    const x = await on(v);
    x.plan.closed.add("self");
    try {
      const [n0, k0] = [await asked(v.tenantId), await msgs(id)];
      const calls: [string, Row][] = [
        ["list_my_inquiries", {}],
        ["get_my_inquiry", { inquiry_id: id }],
        ["create_inquiry", { topic: "other", title: "題", body: "内容" }],
        ["post_inquiry_message", { inquiry_id: id, body: "続き" }],
        ["resolve_my_inquiry", { inquiry_id: id }],
      ];
      for (const [name, args] of calls) {
        const r = await c.call(name, args);
        expect(r.isError).toBe(true);
        expect(r.text).toContain("いまのプランでは使えません");
      }
      expect([await asked(v.tenantId), await msgs(id), await stateOf(id)]).toEqual([n0, k0, "open"]);
    } finally {
      x.plan.closed.delete("self");
    }
    expect((await c.call("list_my_inquiries", {})).isError).toBe(false);
  });

  it("K1537-API-020 先方の権限の人の鍵で呼ぶと 403（入口）で、問い合わせを作らない", async () => {
    const n0 = await asked(w.tenantId);
    const g = await client(w, "guest");
    failed(await create({}, g), 403);
    failed(await g.call("list_my_inquiries", {}), 403);
    expect(await asked(w.tenantId)).toBe(n0);
  });
});

describe("K-1537 失敗・揺れ・守り", () => {
  it("K1537-API-021 問い合わせを書く所が落ちると 503 E-PAGE-003 で問い合わせは残らない。先に上げた添付は付かないまま残る（[残る]）", async () => {
    const v = await t.world("落ちる会社");
    const c = await client(v);
    const fix = await t.breakWrites("inquiries", { tenant_id: v.tenantId });
    try {
      const r = await create({ attachments: [png("落ちる.png", 1024)] }, c);
      failed(r, 503, "E-PAGE-003");
      expect(r.text).toContain("Kaname で問題が起きました");
    } finally {
      await fix();
    }
    expect(await asked(v.tenantId)).toBe(0);
    expect(
      await t.n(
        "select count(*) as n from attachments where uploaded_by = $1 and owner_id is null and scanned_at is not null",
        [v.asker.id],
      ),
    ).toBe(1);
  });

  it("K1537-API-022 上げ終わりの記録が落ちると 503 E-PAGE-003 で、問い合わせを作らない", async () => {
    const v = await t.world("上げ終わりで落ちる会社");
    const c = await client(v);
    const fix = await t.breakWrites(
      "attachments",
      `new.uploaded_by::text = '${v.asker.id}' and new.scanned_at is not null`,
    );
    try {
      failed(await create({ attachments: [png()] }, c), 503, "E-PAGE-003");
    } finally {
      await fix();
    }
    expect(await asked(v.tenantId)).toBe(0);
  });

  it("K1537-API-026 上げ先への PUT が 2xx でないと、その答えを toResult に通して失敗にし、上げ終わりも 2 つ目の添付も呼ばない", async () => {
    const v = await t.world("PUT で落ちる会社");
    // 上げ先の PUT（試験では外の置き場が無いのでローカルの上げ先 PUT /api/uploads/local）だけを 503 E-PAGE-003 で断る。
    // 上げ終わりの POST は本物の K-950 の受け口へ。この会社の mcpWorld だけに差す
    const real = await t.upload();
    const puts: string[] = [];
    const broken = new Hono()
      .put("*", (c) => {
        puts.push(c.req.path);
        return c.json({ error: "上げ先が答えません", code: "E-PAGE-003", message: "上げ先が答えません" }, 503);
      })
      .route("/", real);
    const c = await client(v, "asker", { "/api/uploads": broken });
    const r = await create({ attachments: [png("1 つ目.png", 1024), png("2 つ目.png", 1024)] }, c);
    failed(r, 503, "E-PAGE-003");
    expect(puts).toHaveLength(1);
    expect(await files(v.asker)).toBe(1);
    expect(
      await t.n("select count(*) as n from attachments where uploaded_by = $1 and scanned_at is not null", [
        v.asker.id,
      ]),
    ).toBe(0);
    expect(await asked(v.tenantId)).toBe(0);
  });

  it("K1537-API-023 同じ create_inquiry を 2 回呼ぶと 2 件になる（まとめない）。同じ問い合わせへ同時に 2 つ書くと 2 つとも残る", async () => {
    const v = await t.world("揺れの会社");
    const c = await client(v);
    const args = { topic: "other", title: "同じ題", body: "同じ内容" };
    expect((await c.call("create_inquiry", args)).isError).toBe(false);
    expect((await c.call("create_inquiry", args)).isError).toBe(false);
    expect(await asked(v.tenantId)).toBe(2);
    const id = String(list(await c.call("list_my_inquiries", {}))[0]!["id"]);
    const k0 = await msgs(id);
    const both = await Promise.all([
      c.call("post_inquiry_message", { inquiry_id: id, body: "1 つ目" }),
      c.call("post_inquiry_message", { inquiry_id: id, body: "2 つ目" }),
    ]);
    expect(both.map((x) => x.isError)).toEqual([false, false]);
    expect(await msgs(id)).toBe(k0 + 2);
  });

  it("K1537-API-024 口の上限（1 人 1 分）を超えると 429 の失敗で、2 件目は作らない", async () => {
    const v = await t.world("上限の会社");
    const c = await client(v);
    t.f.limits["createInquiry"] = 1;
    try {
      expect((await c.call("create_inquiry", { topic: "other", title: "1", body: "1" })).isError).toBe(false);
      failed(await c.call("create_inquiry", { topic: "other", title: "2", body: "2" }), 429);
    } finally {
      delete t.f.limits["createInquiry"];
    }
    expect(await asked(v.tenantId)).toBe(1);
  });

  it("K1537-API-025 失敗のときもログと道具の答えの文に題・内容・ファイルの名前・SQL を出さない", async () => {
    const v = await t.world("ログの会社");
    const c = await client(v);
    const spies = (["log", "info", "warn", "error"] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation(() => {}),
    );
    const fix = await t.breakWrites("inquiries", { tenant_id: v.tenantId });
    let r: McpReply;
    try {
      r = await create(
        { title: "ひみつの題XYZ", body: "ひみつの内容XYZ", attachments: [png("ひみつのファイルXYZ.png", 512)] },
        c,
      );
    } finally {
      await fix();
    }
    const logged = spies.flatMap((s) => s.mock.calls.map((a) => a.map(String).join(" "))).join("\n");
    spies.forEach((s) => s.mockRestore());
    expect(r!.isError).toBe(true);
    for (const s of [logged, r!.text, JSON.stringify(r!.structured ?? {})]) {
      expect(s).not.toContain("XYZ");
      expect(s).not.toMatch(/insert into|select .* from|試験で壊した/i);
    }
  });
});
