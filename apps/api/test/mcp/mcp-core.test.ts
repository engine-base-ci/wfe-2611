// K-1516「Kaname の MCP の口の土台（/mcp）」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1516-API-…）は 11_tickets/K-1516.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（ファイルは apps/api/src/mcp/ の下）:
//   route.ts   registerMcp(app, McpRouteOptions)・withMcpCall(resolver)・mcpCallStore
//   server.ts  PROTOCOL_VERSIONS（["2025-11-25", "2025-06-18", "2025-03-26"]）
//   gate.ts    buildRegistry(modules)・implementedBy(hooks, repo)・recordAudit(appPool)・toResult(reply, webBaseUrl)・MSG
//   types.ts   TOGGLE_GROUPS（12）・McpTool・McpPrincipal・TOOL_NAME_RE・ToolContext（openLink・send）
//   cards/uris.ts  CARD_NAMES・CARD_URIS・CARD_MIME
// 中の API は本物の入口（createApp と契約の op.ts）を通る。口の振る舞いは試験が hooks の before で差す（MCP の土台は口の中身に依らない）。
// OAuth の鍵の確かめ（K-1514）とプランの可否（K-1517）は、形（McpTokenVerifier・McpPlanCheck）だけを使い、試験は偽を差す。
// src のモジュールは試験の本体（it の中）で動的 import で読む（まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023）。
// 土台（mcpWorld・defaultTools）は mcp.harness.ts。
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { HookReply } from "../../src/contract/deps.js";
import { makeFixture, type Fixture, type Person } from "../features/fixture.js";
import { API, defaultTools, mcpWorld, mods, PRM, resultOf, SRC, textOf, tokenOf, WEB, type Any, type Json, type WorldOptions } from "./mcp.harness.js";

const HERE = dirname(fileURLToPath(import.meta.url));
let f: Fixture;
let company: { tenantId: string; rootScope: string };
let boss: Person;
let staff: Person;
beforeAll(async () => {
  f = await makeFixture([]);
  company = await f.company("MCP の会社");
  boss = await f.person(company.tenantId, company.rootScope, { name: "高本" });
  staff = await f.person(company.tenantId, company.rootScope, { name: "佐藤" });
}, 60_000);
afterAll(async () => {
  await f?.close();
});
const world = (o: WorldOptions = {}) => mcpWorld(f, company.tenantId, [boss, staff], o);

describe("K-1516 /mcp の入口（HTTP と鍵）", () => {
  it("K1516-API-001 鍵なし：401・WWW-Authenticate に resource_metadata・本文 invalid_token・鍵の確かめを呼ばない", async () => {
    const w = await world();
    const r = await w.raw({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) });
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${PRM}"`);
    expect(await r.json()).toEqual({ error: "invalid_token" });
    expect(w.verify).not.toHaveBeenCalled();
  });

  it("K1516-API-002 知らない鍵・短すぎる鍵・空の Bearer は 401 と error=\"invalid_token\" つきの頭・Basic は鍵なしと同じ頭。形の違う鍵では確かめを呼ばない", async () => {
    const w = await world();
    const bad = `Bearer error="invalid_token", resource_metadata="${PRM}"`;
    const cases: [string, string][] = [
      ["Bearer mcp-test-token-unknown-0000", bad],
      ["Bearer short", bad],
      ["Bearer ", bad],
      ["Basic dXNlcjpwYXNz", `Bearer resource_metadata="${PRM}"`],
    ];
    for (const [h, want] of cases) {
      const r = await w.post({ jsonrpc: "2.0", id: 1, method: "ping" }, { authorization: h });
      expect(r.status, h).toBe(401);
      expect(r.headers.get("www-authenticate"), h).toBe(want);
      expect(await r.json(), h).toEqual({ error: "invalid_token" });
    }
    expect(w.verify).toHaveBeenCalledTimes(1);
    expect((w.verify.mock.calls[0]![0] as Headers).get("authorization")).toBe("Bearer mcp-test-token-unknown-0000");
  });

  it("K1516-API-003 鍵の確かめが落ちる：503・本文 temporarily_unavailable・WWW-Authenticate なし・ログに鍵の字を出さない", async () => {
    const w = await world();
    w.verify.mockRejectedValueOnce(new Error("DB が落ちた"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = await w.post({ jsonrpc: "2.0", id: 1, method: "ping" });
      expect(r.status).toBe(503);
      expect(r.headers.get("www-authenticate")).toBeNull();
      expect(await r.json()).toEqual({ error: "temporarily_unavailable" });
      expect(JSON.stringify(spy.mock.calls)).not.toContain(tokenOf(boss));
    } finally {
      spy.mockRestore();
    }
  });

  it("K1516-API-004 initialize：求めた版が分かればその版・分からなければ 2025-11-25。能力と名乗り", async () => {
    const w = await world();
    expect(w.m.server.PROTOCOL_VERSIONS).toEqual(["2025-11-25", "2025-06-18", "2025-03-26"]);
    const init = (v: string) => w.rpc("initialize", { protocolVersion: v, capabilities: {}, clientInfo: { name: "claude-ai", version: "1" } });
    const a = resultOf(await init("2025-06-18"));
    expect(a["protocolVersion"]).toBe("2025-06-18");
    expect(a["capabilities"]).toEqual({ tools: { listChanged: false }, resources: { listChanged: false } });
    // つないだサービスのアイコン（Claude が出す・D-191.10）：Kaname の印の PNG（128×128・10KB 未満）を data URI で（SVG は消され URL は取りに行かれない）
    const png = readFileSync(join(SRC, "kaname-icon-128.png"));
    expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([128, 128]);
    expect(png.length).toBeLessThan(10 * 1024);
    expect(a["serverInfo"]).toEqual({
      name: "kaname",
      title: "Kaname",
      version: "test",
      icons: [{ src: `data:image/png;base64,${png.toString("base64")}`, mimeType: "image/png", sizes: ["128x128"] }],
    });
    expect(typeof a["instructions"]).toBe("string");
    expect(resultOf(await init("1999-01-01"))["protocolVersion"]).toBe("2025-11-25");
  });

  it("K1516-API-005 知らせ（id なし）は 202 で体なし・ping は空の result", async () => {
    const w = await world();
    const r = await w.post({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(r.status).toBe(202);
    expect(await r.text()).toBe("");
    const p = await w.rpc("ping");
    expect(p).toEqual({ jsonrpc: "2.0", id: expect.any(Number), result: {} });
  });

  it("K1516-API-006 GET・DELETE・PUT の /mcp：405・Allow: POST（流す口は持たない）", async () => {
    const w = await world();
    for (const method of ["GET", "DELETE", "PUT"]) {
      const r = await w.raw({ method, headers: { authorization: `Bearer ${tokenOf(boss)}` } });
      expect(r.status, method).toBe(405);
      expect(r.headers.get("allow"), method).toBe("POST");
    }
  });

  it("K1516-API-007 JSON-RPC の誤り：読めない JSON -32700・並び -32600・jsonrpc が 2.0 でない -32600・知らない method -32601（id を返す）", async () => {
    const w = await world();
    const bad = await w.post("{not json");
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ jsonrpc: "2.0", id: null, error: { code: -32700, message: expect.any(String) } });
    const batch = await w.post([{ jsonrpc: "2.0", id: 1, method: "ping" }]);
    expect(batch.status).toBe(400);
    expect(((await batch.json()) as Json)["error"]).toMatchObject({ code: -32600 });
    const v1 = await w.post({ jsonrpc: "1.0", id: 2, method: "ping" });
    expect(v1.status).toBe(400);
    expect(((await v1.json()) as Json)["error"]).toMatchObject({ code: -32600 });
    const unknown = await w.rpc("prompts/list");
    expect(unknown["error"]).toMatchObject({ code: -32601 });
    expect(typeof unknown["id"]).toBe("number");
  });

  it("K1516-API-008 MCP-Protocol-Version の頭：知らない版は 400・知っている版と頭なしは通る", async () => {
    const w = await world();
    const body = { jsonrpc: "2.0", id: 1, method: "ping" };
    expect((await w.post(body, { "mcp-protocol-version": "1999-01-01" })).status).toBe(400);
    expect((await w.post(body, { "mcp-protocol-version": "2025-06-18" })).status).toBe(200);
    expect((await w.post(body)).status).toBe(200);
  });

  it("K1516-API-009 Origin の頭：許した出どころ以外は 403（DNS rebinding の守り）・許した物と頭なしは通る", async () => {
    const w = await world();
    const body = { jsonrpc: "2.0", id: 1, method: "ping" };
    expect((await w.post(body, { origin: "https://evil.example" })).status).toBe(403);
    expect((await w.post(body, { origin: "https://claude.ai" })).status).toBe(200);
    expect((await w.post(body, { origin: WEB })).status).toBe(200);
    expect((await w.post(body)).status).toBe(200);
  });

  it("K1516-API-010 体が 4.5MB（4,718,592 バイト）を超える：413・道具は動かない（3MB の添付を base64 にした 4MB は通る大きさ）", async () => {
    const w = await world();
    const big = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "update_my_call_name", arguments: { call_name: "あ".repeat(1_700_000) } } });
    const r = await w.post(big);
    expect(r.status).toBe(413);
    expect(w.seen).toEqual([]);
  });
});

describe("K-1516 道具の一覧と呼び出し", () => {
  it("K1516-API-011 tools/list：鍵は name・title・description・inputSchema・annotations（＋カードの道具は _meta.ui）ちょうど", async () => {
    const w = await world();
    const tools = resultOf(await w.rpc("tools/list"))["tools"] as Json[];
    const byName = new Map(tools.map((t) => [t["name"] as string, t]));
    const list = byName.get("list_my_notifications")!;
    expect(Object.keys(list).sort()).toEqual(["_meta", "annotations", "description", "inputSchema", "name", "title"]);
    expect(list["annotations"]).toEqual({ title: "自分の知らせを読む", readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    expect(list["_meta"]).toEqual({ ui: { resourceUri: "ui://kaname/card/list", visibility: ["model", "app"] } });
    const stage = byName.get("create_stage_for_test")!;
    expect(Object.keys(stage).sort()).toEqual(["annotations", "description", "inputSchema", "name", "title"]);
    expect(stage["annotations"]).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(resultOf(await w.rpc("tools/list"))["nextCursor"]).toBeUndefined();
  });

  it("K1516-API-012 主の口がまだ 501（hooks なし・素の読み書きでない）の道具は一覧に出さず、呼べば -32602", async () => {
    const w = await world();
    const names = (resultOf(await w.rpc("tools/list"))["tools"] as Json[]).map((t) => t["name"]);
    expect(names).not.toContain("get_hidden_ticket");
    expect(names).toContain("list_my_notifications");
    const r = await w.call("get_hidden_ticket");
    expect(r["error"]).toMatchObject({ code: -32602 });
    expect(w.seen).toEqual([]);
  });

  it("K1516-API-013 知らない道具・name なし・arguments が物でない：-32602", async () => {
    const w = await world();
    expect((await w.call("no_such_tool"))["error"]).toMatchObject({ code: -32602 });
    expect((await w.rpc("tools/call", { arguments: {} }))["error"]).toMatchObject({ code: -32602 });
    expect((await w.rpc("tools/call", { name: "list_my_notifications", arguments: [1] }))["error"]).toMatchObject({ code: -32602 });
  });

  it("K1516-API-014 読む道具：中の口をその人の文脈で呼ぶ・structuredContent は口の体・本文はその JSON・記録は書かない", async () => {
    const w = await world();
    const before = (await w.audits()).length;
    const r = resultOf(await w.call("list_my_notifications", { limit: 5 }));
    expect(r["isError"]).toBe(false);
    expect(r["structuredContent"]).toEqual({ data: [{ id: "n1", title: "知らせ" }], next_cursor: null });
    expect(JSON.parse((r["content"] as Json[])[0]!["text"] as string)).toEqual(r["structuredContent"]);
    expect(w.seen).toHaveLength(1);
    expect(w.seen[0]!.op).toBe("listNotifications");
    expect(w.seen[0]!.ctx).toMatchObject({ tenantId: boss.tenantId, userId: boss.id, role: "member" });
    expect((await w.audits()).length).toBe(before);
  });

  it("K1516-API-015 書く道具：口が 2xx なら記録 mcp.tool_call を 1 つ（その人・Claude から・呼んだ口と状態）", async () => {
    const w = await world();
    const before = (await w.audits()).length;
    const r = resultOf(await w.call("update_my_call_name", { call_name: "たかもと" }));
    expect(r["isError"]).toBe(false);
    expect(w.seen.map((s) => s.op)).toEqual(["updateMe"]);
    const rows = await w.audits();
    expect(rows.length).toBe(before + 1);
    const a = rows.at(-1)!;
    expect(a["actor_member_id"]).toBe(boss.id);
    expect(a["actor_role"]).toBe("member");
    expect(a["target_type"]).toBe("mcp_tool");
    expect(a["target_id"]).toBe("update_my_call_name");
    expect(a["payload"]).toEqual({
      via: "claude",
      client_id: "https://claude.ai/oauth/claude-code-client-metadata",
      client_name: "Claude",
      operations: [{ operation_id: "updateMe", status: 200 }],
    });
    expect(JSON.stringify(a["payload"])).not.toContain("たかもと");
  });

  it("K1516-API-016 入力の誤り（必須が無い・型が違う・知らない欄・必須が null）：isError と欄の名前・口は呼ばない・記録なし", async () => {
    const w = await world();
    const before = (await w.audits()).length;
    const cases: [Json, string][] = [
      [{}, "call_name"],
      [{ call_name: 5 }, "call_name"],
      [{ call_name: "x", extra: 1 }, "extra"],
      [{ call_name: null }, "call_name"],
    ];
    for (const [args, field] of cases) {
      const r = resultOf(await w.call("update_my_call_name", args));
      expect(r["isError"], JSON.stringify(args)).toBe(true);
      expect(textOf({ result: r }), JSON.stringify(args)).toContain(field);
    }
    const li = resultOf(await w.call("list_my_notifications", { limit: "5" }));
    expect(li["isError"]).toBe(true);
    expect(w.seen).toEqual([]);
    expect((await w.audits()).length).toBe(before);
  });

  it("K1516-API-017 プランでまとまりが閉じている：isError「いまのプランでは使えません（自分）」・口を呼ばない・判定はその会社とまとまりで 1 回", async () => {
    const w = await world();
    w.plan.closed.add("self");
    const r = resultOf(await w.call("update_my_call_name", { call_name: "x" }));
    expect(r["isError"]).toBe(true);
    expect(textOf({ result: r })).toBe("いまのプランでは使えません（自分）");
    // カードは code で見分ける（P15）
    expect(r["structuredContent"]).toEqual({ status: 403, code: "MCP_PLAN_CLOSED", group: "self" });
    expect(w.plan.calls).toEqual([[boss.tenantId, "self"]]);
    expect(w.seen).toEqual([]);
    // 閉じたまとまりの道具も一覧には出す（使えない訳を道具を呼んだ時に返す）
    const names = (resultOf(await w.rpc("tools/list"))["tools"] as Json[]).map((t) => t["name"]);
    expect(names).toContain("update_my_call_name");
  });

  it("K1516-API-018 プランの判定が落ちる：止める側（isError・E-PAGE-003 の文）・口を呼ばない", async () => {
    const w = await world();
    w.plan.down = true;
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = resultOf(await w.call("update_my_call_name", { call_name: "x" }));
      expect(r["isError"]).toBe(true);
      expect(textOf({ result: r })).toBe("Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）");
      expect(w.seen).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it("K1516-API-019 役割で断る（管理者の口を一般の人が）：本物の入口の 403 → isError「この操作をする権限がありません」・structuredContent に状態と番号・記録なし", async () => {
    const w = await world();
    const before = (await w.audits()).length;
    const r = resultOf(await w.call("create_stage_for_test", { name: "確認中" }, staff));
    expect(r["isError"]).toBe(true);
    expect(textOf({ result: r })).toBe("この操作をする権限がありません");
    expect(r["structuredContent"]).toEqual({ status: 403, code: "FORBIDDEN" });
    expect(w.seen).toEqual([]);
    expect((await w.audits()).length).toBe(before);
  });

  it("K1516-API-020 口の答え → 道具の答え（toResult）：401・403 の 3 種・404・409・422（欄つき）・429・500・503", async () => {
    const w = await world();
    const cases: [HookReply, string][] = [
      [{ status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } }, "Kaname へのつなぎが切れました。Claude の設定から Kaname をつなぎ直してください"],
      [{ status: 403, body: { error: "step_up_required", code: "STEP_UP_REQUIRED" } }, `この操作は Kaname で本人確認を取り直してから行ってください：${WEB}/`],
      [{ status: 403, body: { error: "mfa_required", code: "MFA_REQUIRED" } }, `Kaname でパスキーか 2 段階の確認を付けてから、もう一度お試しください：${WEB}/`],
      [{ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } }, "この操作をする権限がありません"],
      [{ status: 404, body: { error: "not_found", code: "E-PAGE-001" } }, "見つかりません（消されたか、見る権限がありません）"],
      [{ status: 409, body: { error: "conflict", code: "E-TKT-001", message: "自分を親にはできません" } }, "自分を親にはできません"],
      [
        { status: 422, body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field: "title", message: "題名を入れてください" }] } },
        "入力を受け付けられませんでした（title：題名を入れてください）",
      ],
      [{ status: 429, body: { error: "rate_limited", code: "RATE_LIMITED" } }, "混み合っています。1 分ほど待ってからもう一度お試しください"],
      [{ status: 500, body: { error: "internal", code: null } }, "Kaname で問題が起きました。少し待ってからもう一度お試しください（500）"],
      [{ status: 503, body: { error: "unavailable", code: "E-PAGE-003" } }, "Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）"],
    ];
    for (const [rep, text] of cases) {
      w.reply.current = rep;
      const r = resultOf(await w.call("list_my_notifications"));
      expect(r["isError"], String(rep.status)).toBe(true);
      expect(textOf({ result: r }), String(rep.status)).toBe(text);
      expect(r["structuredContent"]).toEqual({ status: rep.status, code: (rep.body as Json)["code"] ?? null });
    }
  });

  it("K1516-API-021 同意し直しが要る人（本物の鍵の確かめ・principalOf）：本物の入口の 403 E-AUTH-010 → isError「新しい利用規約に同意してから」とリンク・get_me は通る", async () => {
    // 規約に同意していないログインの人（同意の行が無い）の鍵を K-1514 の表に置き、本物の createOAuthTokenCheck → principalOf で包む（本物のサーバーと同じ）
    const fresh = await f.person(company.tenantId, company.rootScope, { name: "同意していない人", authUserId: `au-k1516-021-${Date.now()}` } as Any);
    const w = await mcpWorld(f, company.tenantId, [fresh], { oauth: true });
    try {
      await w.oauthKey(fresh);
      const before = (await w.audits()).length;
      const r = resultOf(await w.call("update_my_call_name", { call_name: "x" }));
      expect(r["isError"]).toBe(true);
      expect(textOf({ result: r })).toBe(`Kaname で新しい利用規約に同意してから、もう一度お試しください：${WEB}/`);
      expect(r["structuredContent"]).toEqual({ status: 403, code: "E-AUTH-010" });
      expect(w.seen).toEqual([]);
      expect((await w.audits()).length).toBe(before);
      // 自分の取得（getMe だけの道具）はどの場合も通す（A6）
      expect(resultOf(await w.call("whoami_for_test"))["isError"]).toBe(false);
      expect(w.seen.map((x) => x.op)).toEqual(["getMe"]);
    } finally {
      await w.close();
    }
  });

  it("K1516-API-022 中の口の上限（1 分に 1 回）：2 回目は本物の入口の 429 → isError「混み合っています」", async () => {
    const w = await world({ limits: { listNotifications: 1 } });
    expect(resultOf(await w.call("list_my_notifications"))["isError"]).toBe(false);
    const r = resultOf(await w.call("list_my_notifications"));
    expect(r["isError"]).toBe(true);
    expect(r["structuredContent"]).toEqual({ status: 429, code: "RATE_LIMITED" });
  });

  it("K1516-API-023 道具が operationIds に無い口を呼ぶ：口を呼ばず isError（E-PAGE-003 の文）・ログに道具の名前と口", async () => {
    const w = await world();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = resultOf(await w.call("sneaky_tool"));
      expect(r["isError"]).toBe(true);
      expect(textOf({ result: r })).toBe("Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）");
      expect(w.seen).toEqual([]);
      const logged = JSON.stringify(spy.mock.calls);
      expect(logged).toContain("sneaky_tool");
      expect(logged).toContain("updateMe");
    } finally {
      spy.mockRestore();
    }
  });

  it("K1516-API-024 道具が例外を投げる：isError（E-PAGE-003 の文）・ログは道具の名前と例外の種類だけ（例外の文を出さない）", async () => {
    const w = await world();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = resultOf(await w.call("throwing_tool"));
      expect(r["isError"]).toBe(true);
      expect(textOf({ result: r })).toBe("Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）");
      const logged = JSON.stringify(spy.mock.calls);
      expect(logged).toContain("throwing_tool");
      expect(logged).not.toContain("mcp-test-token-secret");
    } finally {
      spy.mockRestore();
    }
  });

  it("K1516-API-025 記録が書けない [残る]：変更は残り、道具の答えは成功のまま _meta に kaname/audit failed・ログに道具の名前（入力の字は出さない）", async () => {
    const audit = vi.fn(async () => {
      throw new Error("証跡を書けない");
    });
    const w = await world({ audit });
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = resultOf(await w.call("update_my_call_name", { call_name: "ひみつの呼び名" }));
      expect(r["isError"]).toBe(false);
      expect(r["_meta"]).toEqual({ "kaname/audit": "failed" });
      expect(w.seen.map((s) => s.op)).toEqual(["updateMe"]);
      expect(audit).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(spy.mock.calls);
      expect(logged).toContain("update_my_call_name");
      expect(logged).not.toContain("ひみつの呼び名");
    } finally {
      spy.mockRestore();
    }
  });

  it("K1516-API-026 2 人が同時に呼ぶ：中の口はそれぞれの人の文脈（混ざらない）", async () => {
    const w = await world();
    await Promise.all([w.call("list_my_notifications", {}, boss), w.call("list_my_notifications", {}, staff), w.call("list_my_notifications", {}, boss)]);
    const users = w.seen.map((s) => s.ctx.userId).sort();
    expect(users).toEqual([boss.id, boss.id, staff.id].sort());
  });

  it("K1516-API-027 MCP の外から /api/v1 を OAuth の鍵で叩いても、withMcpCall は解かない（401）。MCP の中の呼び出しだけが本人の文脈になる", async () => {
    const w = await world();
    const r = await w.raw({ path: "/api/v1/notifications", method: "GET", headers: { authorization: `Bearer ${tokenOf(boss)}` } });
    expect(r.status).toBe(401);
    expect(w.seen).toEqual([]);
    // ふつうの画面のログインは今までどおり解ける（withMcpCall は中の resolver に渡す）
    const ok = await w.raw({ path: "/api/v1/notifications", method: "GET", headers: { authorization: `Bearer fake:member:${boss.tenantId}:${boss.id}` } });
    expect(ok.status).toBe(200);
  });

  it("K1516-API-028 本文が長い答え：content の字は 24000 字で切って印・structuredContent は全部", async () => {
    const w = await world();
    const rows = Array.from({ length: 2000 }, (_, i) => ({ id: `n${i}`, title: "長い知らせの題名".repeat(3) }));
    w.reply.current = { status: 200, body: { data: rows } };
    const r = resultOf(await w.call("list_my_notifications"));
    const text = (r["content"] as Json[])[0]!["text"] as string;
    expect(text.length).toBeLessThanOrEqual(24000 + 40);
    expect(text.endsWith("…（長いので省略。全部は structuredContent に）")).toBe(true);
    expect((r["structuredContent"] as Json)["data"]).toHaveLength(2000);
  });
});

describe("K-1516 道具の型と集め", () => {
  it("K1516-API-029 buildRegistry が止める：名前の形・名前の重なり・契約に無い口・社内の人の口でない・本人確認 always・まとまりとカードの値・読むだけで GET 以外・読むだけで戻せない", async () => {
    const m = await mods();
    const base = defaultTools(m)[0];
    const bad: [Any, RegExp][] = [
      [{ ...base, name: "Bad-Name" }, /名前の形/],
      [{ ...base, operationIds: ["noSuchOp"] }, /契約に無い口/],
      [{ ...base, operationIds: [] }, /口が無い/],
      [{ ...base, operationIds: ["listOpsWorkspaces"] }, /社内の人の口でない/],
      [{ ...base, operationIds: ["updateMemberRole"], readOnly: false }, /本人確認 always/],
      [{ ...base, group: "admin" }, /まとまり/],
      [{ ...base, card: "board" }, /カード/],
      [{ ...base, operationIds: ["updateMe"] }, /読むだけ/],
      [{ ...base, destructive: true }, /読むだけ/],
    ];
    for (const [t, re] of bad) expect(() => m.gate.buildRegistry([[t]]), JSON.stringify(t.name ?? "") + String(re)).toThrow(re);
    expect(() => m.gate.buildRegistry([[base], [{ ...base }]])).toThrow(/重なる/);
    const ok = m.gate.buildRegistry([[base], []]);
    expect([...ok.keys()]).toEqual(["list_my_notifications"]);
    // 書かない POST（findSimilarKnowledge・lintTestSpecs）は読むだけの道具で許す（P12）
    const readPost = defaultTools(m).find((t: Any) => t.name === "find_similar_for_test");
    expect(() => m.gate.buildRegistry([[readPost]])).not.toThrow();
    expect(() => m.gate.buildRegistry([[{ ...readPost, operationIds: ["lintTestSpecs"] }]])).not.toThrow();
    expect("abc".match(m.types.TOOL_NAME_RE)).not.toBeNull();
    expect("ab".match(m.types.TOOL_NAME_RE)).toBeNull();
  });

  it("K1516-API-030 トグルの 12 のまとまり（鍵と名前と並び）は K-1517 の MCP_GROUPS・MCP_GROUP_INFO から作る（2 か所に持たない）", async () => {
    const m = await mods();
    const billing = (await import("@kaname/billing")) as Any;
    expect(m.types.TOGGLE_GROUPS.map((g: Any) => g.key)).toEqual([...billing.MCP_GROUPS]);
    expect(m.types.TOGGLE_GROUPS.map((g: Any) => g.label)).toEqual(billing.MCP_GROUPS.map((k: string) => billing.MCP_GROUP_INFO[k].label));
    expect(m.types.TOGGLE_GROUPS).toEqual([
      { key: "view", label: "見る" },
      { key: "create", label: "作る" },
      { key: "update", label: "更新" },
      { key: "talk", label: "話す" },
      { key: "record", label: "記録" },
      { key: "handover", label: "渡す" },
      { key: "run", label: "実行" },
      { key: "knowledge", label: "知識" },
      { key: "conversation", label: "会話" },
      { key: "self", label: "自分" },
      { key: "settings_read", label: "設定の読み" },
      { key: "settings_write", label: "設定の変更" },
    ]);
  });

  it("K1516-API-031 カードの名前と ui:// の住所（5 枚）", async () => {
    const m = await mods();
    expect(m.uris.CARD_NAMES).toEqual(["list", "ticket", "confirm", "run", "log"]);
    expect(m.uris.CARD_URIS).toEqual({
      list: "ui://kaname/card/list",
      ticket: "ui://kaname/card/ticket",
      confirm: "ui://kaname/card/confirm",
      run: "ui://kaname/card/run",
      log: "ui://kaname/card/log",
    });
    expect(m.uris.CARD_MIME).toBe("text/html;profile=mcp-app");
  });

  it("K1516-API-032 resources/list は 5 枚・resources/read は作ったカードの HTML・無いカードと知らない住所は -32002", async () => {
    const w = await world();
    const list = resultOf(await w.rpc("resources/list"))["resources"] as Json[];
    expect(list.map((r) => r["uri"])).toEqual(["list", "ticket", "confirm", "run", "log"].map((n) => `ui://kaname/card/${n}`));
    for (const r of list) expect(r["mimeType"]).toBe("text/html;profile=mcp-app");
    const read = resultOf(await w.rpc("resources/read", { uri: "ui://kaname/card/list" }));
    expect(read["contents"]).toEqual([{ uri: "ui://kaname/card/list", mimeType: "text/html;profile=mcp-app", text: "<!doctype html><p>一覧のカード</p>" }]);
    expect((await w.rpc("resources/read", { uri: "ui://kaname/card/run" }))["error"]).toMatchObject({ code: -32002 });
    expect((await w.rpc("resources/read", { uri: "https://evil.example/x" }))["error"]).toMatchObject({ code: -32002 });
  });

  it("K1516-API-033 道具の集めは生成物：all.generated.ts の MCP_TOOL_MODULES を本物のサーバーが buildRegistry に渡す", async () => {
    const g = await import(join(SRC, "tools", "all.generated.ts"));
    expect(Array.isArray(g.MCP_TOOL_MODULES)).toBe(true);
    const m = await mods();
    expect(() => m.gate.buildRegistry(g.MCP_TOOL_MODULES)).not.toThrow();
    const { readFileSync } = await import("node:fs");
    const server = readFileSync(join(HERE, "..", "..", "src", "server.ts"), "utf8");
    expect(server).toMatch(/registerMcp\(/);
    expect(server).toMatch(/MCP_TOOL_MODULES/);
    expect(server).toMatch(/withMcpCall\(/);
  });
  it("K1516-API-034 中の呼び出しの頭：道具が渡した idempotency-key だけを口に渡す（ほかの頭は落とす）", async () => {
    const w = await world();
    const r = resultOf(await w.call("update_with_key"));
    expect(r["isError"]).toBe(false);
    expect(w.seen).toHaveLength(1);
    expect(w.seen[0]!.headers).toEqual({ "idempotency-key": "draft-0001", "x-evil": undefined });
  });
});

describe("K-1516 道具の文脈（記録の条件・住所・送り・識別子）", () => {
  it("K1516-API-035 記録は GET でない口が 2xx の時だけ：GET の口しか呼ばない書く道具（下書き）は 2xx でも記録しない", async () => {
    const w = await world();
    const before = (await w.audits()).length;
    const r = resultOf(await w.call("preview_only"));
    expect(r["isError"]).toBe(false);
    expect(w.seen.map((s) => s.op)).toEqual(["listNotifications"]);
    expect((await w.audits()).length).toBe(before);
    // 同じ人が GET でない口を 2xx で呼べば 1 つ
    expect(resultOf(await w.call("update_my_call_name", { call_name: "x" }))["isError"]).toBe(false);
    expect((await w.audits()).length).toBe(before + 1);
  });

  it("K1516-API-036 Kaname の住所は ctx.openLink(path)：画面の住所＋道（末尾の / は 1 つ）・外の URL や // は作らず isError（E-PAGE-003）", async () => {
    const w = await world();
    const r = resultOf(await w.call("link_tool"));
    expect(r["isError"]).toBe(false);
    expect((r["structuredContent"] as Json)["links"]).toEqual([`${WEB}/`, `${WEB}/`, `${WEB}/tickets?new=1&draft=d1`]);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      for (const path of ["https://evil.example/x", "//evil.example/x", "tickets"]) {
        const b = resultOf(await w.call("bad_link_tool", { path }));
        expect(b["isError"], path).toBe(true);
        expect(textOf({ result: b }), path).toBe("Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）");
      }
      expect(JSON.stringify(spy.mock.calls)).toContain("bad_link_tool");
    } finally {
      spy.mockRestore();
    }
  });

  it("K1516-API-037 関門を通す送り ctx.send：API の住所の下は同じプロセスの受け口（鍵と人を渡さない）・外は sendOut（その人で）・http(s) でない URL と PUT・POST 以外は送らず isError", async () => {
    const got: Json[] = [];
    const m = await mods();
    const up = new Hono();
    up.put("/local", async (c) => {
      const bytes = new Uint8Array(await c.req.arrayBuffer());
      got.push({
        authorization: c.req.header("authorization") ?? null,
        contentType: c.req.header("content-type") ?? null,
        size: bytes.byteLength,
        principal: m.route.mcpCallStore.getStore() !== undefined,
      });
      return c.json({ ok: true }, 200);
    });
    const w = await world({ mounts: { "/api/uploads": up } });
    const inside = resultOf(await w.call("send_tool", { url: `${API}/api/uploads/local`, method: "PUT" }));
    expect(inside["isError"]).toBe(false);
    expect(inside["structuredContent"]).toEqual({ status: 200, body: { ok: true } });
    expect(got).toEqual([{ authorization: null, contentType: "application/octet-stream", size: 3, principal: false }]);
    expect(w.sent).toEqual([]);
    const outside = resultOf(await w.call("send_tool", { url: "https://bucket.s3.example/up?sig=1", method: "PUT" }));
    expect(outside["isError"]).toBe(false);
    expect(w.sent).toEqual([{ tenantId: boss.tenantId, url: "https://bucket.s3.example/up?sig=1", method: "PUT", contentType: "application/octet-stream", size: 3 }]);
    expect(got).toHaveLength(1);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      for (const [url, method] of [
        ["file:///etc/passwd", "PUT"],
        [`${API}/api/uploads/local`, "GET"],
        ["https://bucket.s3.example/up", "DELETE"],
      ]) {
        const r = resultOf(await w.call("send_tool", { url, method }));
        expect(r["isError"], `${method} ${url}`).toBe(true);
        expect(textOf({ result: r })).toBe("Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）");
      }
    } finally {
      spy.mockRestore();
    }
    expect(got).toHaveLength(1);
    expect(w.sent).toHaveLength(1);
  });

  it("K1516-API-038 識別子（description に「uuid」の欄・並びの要素）：前後の空白を外し小文字にそろえる・形が違えば口と道具を呼ばず 422（VALIDATION_ERROR・欄の名前）・印の無い欄は整えない", async () => {
    const w = await world();
    const id = "0193c5a0-1234-4abc-8def-0123456789ab";
    const ok = resultOf(await w.call("echo_ticket_id", { ticket_id: `  ${id}\n` }));
    expect(ok["isError"]).toBe(false);
    expect(ok["structuredContent"]).toEqual({ ticket_id: id });
    const upper = resultOf(await w.call("echo_ticket_id", { ticket_id: ` ${id.toUpperCase()} ` }));
    expect(upper["structuredContent"]).toEqual({ ticket_id: id });
    for (const bad of ["not-a-uuid", "   ", `${id}x`]) {
      const r = resultOf(await w.call("echo_ticket_id", { ticket_id: bad }));
      expect(r["isError"], bad).toBe(true);
      expect(r["structuredContent"], bad).toEqual({ status: 422, code: "VALIDATION_ERROR" });
      expect(textOf({ result: r }), bad).toContain("ticket_id");
    }
    // 並びの要素も 1 つずつ（K-1539・K-1540 の kind_ids・stage_ids の形）
    const many = resultOf(await w.call("echo_ticket_id", { ticket_id: id, ticket_ids: [` ${id.toUpperCase()}`, `${id}\t`] }));
    expect(many["structuredContent"]).toEqual({ ticket_id: id, ticket_ids: [id, id] });
    const badMany = resultOf(await w.call("echo_ticket_id", { ticket_id: id, ticket_ids: [id, "x-1"] }));
    expect(badMany["structuredContent"]).toEqual({ status: 422, code: "VALIDATION_ERROR" });
    expect(textOf({ result: badMany })).toContain("ticket_ids");
    // 印の無い字の欄は整えない（中の口の入口に任せる）
    const note = resultOf(await w.call("echo_ticket_id", { ticket_id: id, note: "  メモ " }));
    expect((note["structuredContent"] as Json)["note"]).toBe("  メモ ");
    expect(w.seen).toEqual([]);
  });

  it("K1516-API-039 道具の葉の土台が使う形：createCallApi（その人の文脈で本物の入口・operationIds の外は投げる）と toolContext（openLink）で run を直に呼べる・会社ごとのプランの閉じ・鍵なしの 401", async () => {
    const w = await world();
    const before = (await w.audits()).length;
    const r = await w.run("list_my_notifications", { limit: 2 }, boss);
    expect(r["isError"]).toBe(false);
    expect(w.seen.map((s) => [s.op, s.ctx.userId])).toEqual([["listNotifications", boss.id]]);
    expect(w.calls).toEqual([{ tool: "list_my_notifications", op: "listNotifications", call: { query: { limit: "2" } }, status: 200 }]);
    expect((await w.audits()).length).toBe(before);
    await expect(w.run("sneaky_tool")).rejects.toThrow();
    expect(w.seen).toHaveLength(1);
    expect(((await w.run("link_tool"))["structuredContent"] as Json)["links"]).toEqual([`${WEB}/`, `${WEB}/`, `${WEB}/tickets?new=1&draft=d1`]);
    w.plan.closed.add(`${boss.tenantId}|self`);
    expect(textOf({ result: resultOf(await w.call("update_my_call_name", { call_name: "x" })) })).toBe("いまのプランでは使えません（自分）");
    w.plan.closed.add("00000000-0000-4000-8000-000000000000|view");
    expect(resultOf(await w.call("echo_ticket_id", { ticket_id: "0193c5a0-1234-4abc-8def-0123456789ab" }))["isError"]).toBe(false);
    expect((await w.postAnon({ jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(401);
    // 後から足した人の鍵（addPeople）・鍵ごとの役（keys）・上限は同じ物を後から書き替える（limits）・本物の口の hooks を重ねる（hooks）
    const late = await f.person(company.tenantId, company.rootScope, { name: "後から来た人" });
    w.addPeople([late]);
    expect(resultOf(await w.call("list_my_notifications", {}, late))["isError"]).toBe(false);
    w.limits["listNotifications"] = 1; // 上限の数ごとに数え直す（memoryLimiters）：書き替えた後の 1 回目は通り、2 回目が 429
    expect(resultOf(await w.call("list_my_notifications", {}, late))["isError"]).toBe(false);
    expect(resultOf(await w.call("list_my_notifications", {}, late))["structuredContent"]).toEqual({ status: 429, code: "RATE_LIMITED" });
    const g = await world({
      keys: { [staff.id]: { role: "client" } },
      hooks: { listNotifications: { before: async () => ({ status: 200, body: { data: [], next_cursor: "real" } }) } },
    });
    expect((resultOf(await g.call("list_my_notifications"))["structuredContent"] as Json)["next_cursor"]).toBe("real");
    expect(resultOf(await g.call("list_my_notifications", {}, staff))["structuredContent"]).toEqual({ status: 403, code: "FORBIDDEN" });
  });

  it("K1516-API-040 手順 S3 の失敗：外へ送る港（関門 C1）が断る → 道具の send は 503 E-PAGE-003 を受ける（土台は投げない）・記録は増えない", async () => {
    const sendOut = vi.fn(async () => ({ status: 503, body: { code: "E-PAGE-003" } }));
    const w = await world({ sendOut });
    const before = (await w.audits()).length;
    const r = resultOf(await w.call("send_tool", { url: "https://bucket.s3.example/up?sig=1", method: "PUT" }));
    expect(r["isError"]).toBe(false);
    expect(r["structuredContent"]).toEqual({ status: 503, body: { code: "E-PAGE-003" } });
    expect(sendOut).toHaveBeenCalledTimes(1);
    expect((await w.audits()).length).toBe(before);
  });
});

describe("K-1516 人の状態（A6）と書かない POST（P12）", () => {
  it("K1516-API-041 止められた人・運営が止めた会社・支払いで止まった会社：口もプランも記録も呼ばず isError（E-AUTH-011・E-OPS-007・E-AUTH-012 の文）・initialize・tools/list・get_me は通る", async () => {
    const cases: [string, string, string][] = [
      ["member_suspended", "E-AUTH-011", "このアカウントは、いま止められています。ワークスペースの管理者に聞いてください"],
      ["workspace_stopped", "E-OPS-007", "このワークスペースは止められています"],
      ["workspace_suspended", "E-AUTH-012", "このワークスペースは、いま止められています。データは残っています。管理者か運営に連絡してください"],
    ];
    for (const [state, code, text] of cases) {
      const w = await world({ keys: { [boss.id]: { state: state as Any } } });
      const before = (await w.audits()).length;
      for (const [name, args] of [
        ["update_my_call_name", { call_name: "x" }],
        ["list_my_notifications", {}],
      ] as [string, Json][]) {
        const r = resultOf(await w.call(name, args));
        expect(r["isError"], `${state} ${name}`).toBe(true);
        expect(textOf({ result: r }), state).toBe(text);
        expect(r["structuredContent"], state).toEqual({ status: 403, code });
      }
      expect(w.seen, state).toEqual([]);
      expect(w.plan.calls, state).toEqual([]);
      expect((await w.audits()).length, state).toBe(before);
      expect(resultOf(await w.rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "c", version: "1" } }))["protocolVersion"]).toBe("2025-11-25");
      expect((resultOf(await w.rpc("tools/list"))["tools"] as Json[]).length).toBeGreaterThan(0);
      expect(resultOf(await w.call("whoami_for_test"))["isError"], state).toBe(false);
      expect(w.seen.map((x) => x.op), state).toEqual(["getMe"]);
      // ほかの人（ふつう）は同じ道具を使える
      expect(resultOf(await w.call("list_my_notifications", {}, staff))["isError"], state).toBe(false);
    }
  });

  it("K1516-API-042 2 段階が未設定の人：本物の入口の 403 MFA_REQUIRED → isError「パスキーか 2 段階の確認を付けてから」・記録なし／get_me は通る", async () => {
    const w = await world({ keys: { [boss.id]: { mfa: true } } });
    const before = (await w.audits()).length;
    const r = resultOf(await w.call("update_my_call_name", { call_name: "x" }));
    expect(r["isError"]).toBe(true);
    expect(textOf({ result: r })).toBe(`Kaname でパスキーか 2 段階の確認を付けてから、もう一度お試しください：${WEB}/`);
    expect(r["structuredContent"]).toEqual({ status: 403, code: "MFA_REQUIRED" });
    expect(w.seen).toEqual([]);
    expect((await w.audits()).length).toBe(before);
    expect(resultOf(await w.call("whoami_for_test"))["isError"]).toBe(false);
  });

  it("K1516-API-043 本物の鍵の確かめ（principalOf）：同意し直した 2 段階なしの人は MFA_REQUIRED・止められた人は E-AUTH-011（口を呼ばない）・requester になった人は 401", async () => {
    const au = `au-k1516-043-${Date.now()}`;
    const p = await f.person(company.tenantId, company.rootScope, { name: "鍵の人", authUserId: au } as Any);
    const w = await mcpWorld(f, company.tenantId, [p], { oauth: true });
    try {
      await w.oauthKey(p);
      // 今の版の規約に同意する → 同意し直しは下りる。2 段階は無いので付けるまで進めない
      await f.admin.query(
        "insert into terms_consents (tenant_id, member_id, auth_user_id, terms_version_id) select $1, $2, $3, t.id from app.current_terms() t where t.kind in ('terms', 'privacy')",
        [p.tenantId, p.id, au],
      );
      const m1 = resultOf(await w.call("update_my_call_name", { call_name: "x" }));
      expect(m1["structuredContent"]).toEqual({ status: 403, code: "MFA_REQUIRED" });
      // 止められた人：route.ts が先に断る（口を呼ばない）
      await f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [p.id]);
      const s1 = resultOf(await w.call("update_my_call_name", { call_name: "x" }));
      expect(s1["structuredContent"]).toEqual({ status: 403, code: "E-AUTH-011" });
      expect(textOf({ result: s1 })).toBe("このアカウントは、いま止められています。ワークスペースの管理者に聞いてください");
      expect(w.seen).toEqual([]);
      await f.admin.query("update members set suspended_at = null, suspended_by = null where id = $1", [p.id]);
      // requester になった：K-1514 がつなぎを閉じ、確かめが null → 401
      await f.admin.query("update tenant_memberships set role = 'requester' where member_id = $1", [p.id]);
      const gone = await w.post({ jsonrpc: "2.0", id: 9, method: "tools/list" });
      expect(gone.status).toBe(401);
      expect(gone.headers.get("www-authenticate")).toBe(`Bearer error="invalid_token", resource_metadata="${PRM}"`);
    } finally {
      await w.close();
    }
  });

  it("K1516-API-044 読むだけの道具が書かない POST を 2xx で呼ぶ：答えは成功・記録は増えない（記録は readOnly false の道具だけ・P12）", async () => {
    const w = await world();
    const before = (await w.audits()).length;
    const r = resultOf(await w.call("find_similar_for_test"));
    expect(r["isError"]).toBe(false);
    expect(w.seen.map((x) => x.op)).toEqual(["findSimilarKnowledge"]);
    expect((await w.audits()).length).toBe(before);
  });
});
