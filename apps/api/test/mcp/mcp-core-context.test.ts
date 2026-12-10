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
// 2026-12-08 PM14：700 行の決まりで切る段のうちに 2 つに分けた（mcp-core.test.ts と対）。試験の中身は動かしただけ・頭の準備は両方に写した。
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { makeFixture, type Fixture, type Person } from "../features/fixture.js";
import {
  API,
  defaultTools,
  mcpWorld,
  mods,
  resultOf,
  SRC,
  textOf,
  WEB,
  type Any,
  type Json,
  type WorldOptions,
} from "./mcp.harness.js";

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
    for (const [t, re] of bad)
      expect(() => m.gate.buildRegistry([[t]]), JSON.stringify(t.name ?? "") + String(re)).toThrow(re);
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
    expect(m.types.TOGGLE_GROUPS.map((g: Any) => g.label)).toEqual(
      billing.MCP_GROUPS.map((k: string) => billing.MCP_GROUP_INFO[k].label),
    );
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
    expect(list.map((r) => r["uri"])).toEqual(
      ["list", "ticket", "confirm", "run", "log"].map((n) => `ui://kaname/card/${n}`),
    );
    for (const r of list) expect(r["mimeType"]).toBe("text/html;profile=mcp-app");
    const read = resultOf(await w.rpc("resources/read", { uri: "ui://kaname/card/list" }));
    // カードの資源は Claude が枠を描く印 _meta.ui.prefersBorder を持つ（P32）
    expect(read["contents"]).toMatchObject([
      {
        uri: "ui://kaname/card/list",
        mimeType: "text/html;profile=mcp-app",
        text: "<!doctype html><p>一覧のカード</p>",
        _meta: { ui: { prefersBorder: true } },
      },
    ]);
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
        expect(textOf({ result: b }), path).toBe(
          "Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）",
        );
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
    expect(w.sent).toEqual([
      {
        tenantId: boss.tenantId,
        url: "https://bucket.s3.example/up?sig=1",
        method: "PUT",
        contentType: "application/octet-stream",
        size: 3,
      },
    ]);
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
        expect(textOf({ result: r })).toBe(
          "Kaname で問題が起きました。少し待ってからもう一度お試しください（E-PAGE-003）",
        );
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
    const many = resultOf(
      await w.call("echo_ticket_id", { ticket_id: id, ticket_ids: [` ${id.toUpperCase()}`, `${id}\t`] }),
    );
    expect(many["structuredContent"]).toEqual({ ticket_id: id, ticket_ids: [id, id] });
    const badMany = resultOf(await w.call("echo_ticket_id", { ticket_id: id, ticket_ids: [id, "x-1"] }));
    expect(badMany["structuredContent"]).toEqual({ status: 422, code: "VALIDATION_ERROR" });
    expect(textOf({ result: badMany })).toContain("ticket_ids");
    // 印が items.description にだけ在る並び（並びの description に「uuid」が無い）も要素ごとに外して小文字・形違いは 422（P13 の足し）
    const items = resultOf(
      await w.call("echo_ticket_id", { ticket_id: id, stage_ids: [`\n${id.toUpperCase()} `, id] }),
    );
    expect(items["structuredContent"]).toEqual({ ticket_id: id, stage_ids: [id, id] });
    const badItems = resultOf(await w.call("echo_ticket_id", { ticket_id: id, stage_ids: ["not-a-uuid"] }));
    expect(badItems["isError"]).toBe(true);
    expect(badItems["structuredContent"]).toEqual({ status: 422, code: "VALIDATION_ERROR" });
    expect(textOf({ result: badItems })).toContain("stage_ids");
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
    expect(w.calls).toEqual([
      { tool: "list_my_notifications", op: "listNotifications", call: { query: { limit: "2" } }, status: 200 },
    ]);
    expect((await w.audits()).length).toBe(before);
    await expect(w.run("sneaky_tool")).rejects.toThrow();
    expect(w.seen).toHaveLength(1);
    expect(((await w.run("link_tool"))["structuredContent"] as Json)["links"]).toEqual([
      `${WEB}/`,
      `${WEB}/`,
      `${WEB}/tickets?new=1&draft=d1`,
    ]);
    w.plan.closed.add(`${boss.tenantId}|self`);
    expect(textOf({ result: resultOf(await w.call("update_my_call_name", { call_name: "x" })) })).toBe(
      "いまのプランでは使えません（自分）",
    );
    w.plan.closed.add("00000000-0000-4000-8000-000000000000|view");
    expect(
      resultOf(await w.call("echo_ticket_id", { ticket_id: "0193c5a0-1234-4abc-8def-0123456789ab" }))["isError"],
    ).toBe(false);
    expect((await w.postAnon({ jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(401);
    // 試験の誤りの直し（cutfix-b1）：上で閉じた同じ会社の self を開け直す（後から来た人は同じ会社なので、閉じたままだと list_my_notifications も断られる）
    w.plan.closed.delete(`${boss.tenantId}|self`);
    // 後から足した人の鍵（addPeople）・鍵ごとの役（keys）・上限は同じ物を後から書き替える（limits）・本物の口の hooks を重ねる（hooks）
    const late = await f.person(company.tenantId, company.rootScope, { name: "後から来た人" });
    w.addPeople([late]);
    expect(resultOf(await w.call("list_my_notifications", {}, late))["isError"]).toBe(false);
    w.limits["listNotifications"] = 1; // 上限の数ごとに数え直す（memoryLimiters）：書き替えた後の 1 回目は通り、2 回目が 429
    expect(resultOf(await w.call("list_my_notifications", {}, late))["isError"]).toBe(false);
    expect(resultOf(await w.call("list_my_notifications", {}, late))["structuredContent"]).toEqual({
      status: 429,
      code: "RATE_LIMITED",
    });
    const g = await world({
      keys: { [staff.id]: { role: "client" } },
      hooks: { listNotifications: { before: async () => ({ status: 200, body: { data: [], next_cursor: "real" } }) } },
    });
    expect((resultOf(await g.call("list_my_notifications"))["structuredContent"] as Json)["next_cursor"]).toBe("real");
    expect(resultOf(await g.call("list_my_notifications", {}, staff))["structuredContent"]).toEqual({
      status: 403,
      code: "FORBIDDEN",
    });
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
