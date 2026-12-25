// K-1526「MCP の道具（M1・13 個）：チケット本体」の単体の試験（道具の中身と、中で呼ぶ契約の口・本物の Postgres）。
// テストの名前の頭の行 ID（K1526-API-…）は 11_tickets/K-1526.md の行の表に 1 対 1 で結ぶ。
// 決め：D-191.5（今の API の利用者の操作を 1 つずつ道具に・中身の無い口の道具は口ができた版で出す）・D-191.10（カード）・D-191.11（作る・直す・完了・消すは下書きを人が押す・
//   「そのまま作って」と言われた時だけ直接）・mcp-tools.md の M1 の表（answer=ce184b1a0f0d）。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める道具の形（apps/api/src/mcp/tools/tickets.ts が `export const tools: readonly McpTool[]` で 13 個を並べる・型は K-1516 の apps/api/src/mcp/types.ts）:
//   McpTool { name, title, description, operationIds（主の口が先頭・まとめた口が後）, readOnly, destructive, group（TOGGLE_GROUPS の鍵 view・create・update）,
//     card（CARD_NAMES の list・ticket・confirm か null）, inputSchema（JSON Schema・additionalProperties false）, run(input, api, ctx) → ToolResult }
//   api(operationId, { params?, query?, body?, headers? }) → { status, body } は K-1516 の callApi（headers は冪等の鍵だけ・この葉が K-1516 に足しを頼んだ欄）。
//   この試験は同じ形を本物の口（createApp と契約の op・fixture の req）で作って渡す（OAuth・入力の形の確かめ・プランの判定・記録は K-1516 の試験が受ける）
//   答えの形：読む・押した後は K-1516 の toResult のまま（2xx は口の体＝{ data, meta }・下書きの欄 draft は無い）
//     ／下書き structuredContent { draft: { tool, input, changes?, impact?, can_apply, reason?, draft_token } }（K-1531 の渡すの確かめと同じ形の上に足す）
//     ／押す＝同じ道具を draft.input と direct: true と draft_token（冪等の鍵）で呼ぶ／断り isError true・structuredContent { status, code }（toResult のまま）
//
// 道具のファイル・口の hooks は、試験の本体（it の中）の ready() で 1 回だけ読む（answer=8f745003d023）。
// 土台は ./k1526.kit.ts（800 行の上限で書く道具の行 040〜101 は k1526-tools-tickets-write.test.ts に分けた・行 ID と中身は同じ）。
import { describe, expect, it } from "vitest";
import { ENDPOINTS } from "@kaname/contracts";
import { HOOK_MODULES } from "../../src/hooks/all.generated.js";
import type { HookDeps } from "../../src/hooks/registry.js";
import { failInsert, mkTicket, world } from "../features/F4/change-log.harness.js";
import {
  TABLE,
  UUID,
  countTitle,
  createInput,
  draftOf,
  errOf,
  fx,
  hiddenScope,
  ready,
  rowOf,
  run,
  sc,
  setupKit,
  toWide,
  tokenOf,
  tool,
  tools,
  viewer,
  type Json,
  type Result,
} from "./k1526.kit.js";

setupKit();

describe("K-1526 道具の形と並び", () => {
  it("K1526-API-001 13 個の名前・並び・読むだけ・戻せない・まとまり・カード・呼ぶ口が M1 の表どおり", async () => {
    await ready();
    expect(tools().map((t) => t.name)).toEqual(TABLE.map((t) => t.name));
    for (const want of TABLE) {
      const t = tool(want.name);
      expect({
        name: t.name,
        readOnly: t.readOnly,
        destructive: t.destructive,
        group: t.group,
        card: t.card,
        operationIds: [...t.operationIds],
      }).toEqual({
        ...want,
        operationIds: [...want.operationIds],
      });
    }
  });

  it("K1526-API-002 名前は snake_case で重ならず、title・description は空でない・呼ぶ口は全部契約に在る", async () => {
    await ready();
    const names = tools().map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of tools()) {
      expect(t.name).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(t.title.trim().length).toBeGreaterThan(0);
      expect(t.description.trim().length).toBeGreaterThan(0);
      for (const op of t.operationIds) expect(ENDPOINTS.some((e) => e.operationId === op)).toBe(true);
    }
  });

  it("K1526-API-003 主の口に振る舞いが無いのは list_ticket_references と add_ticket_attachment の 2 つだけ（D-191.5：口ができた版で出す）", async () => {
    await ready();
    const d = {
      appPool: fx().pool,
      authPool: fx().pool,
      config: { env: "test", webBaseUrl: "https://app.kaname.test" },
    } as unknown as HookDeps;
    // 口の振る舞いの名前を全部の module から集める（材料が足りず作れない module は飛ばす：M1 の口の module は appPool と config だけで作れる）
    const have = new Set<string>();
    for (const m of HOOK_MODULES) {
      try {
        for (const k of Object.keys(m.make(d))) have.add(k);
      } catch {
        // M1 の口ではない module（材料が要る）
      }
    }
    const missing = tools()
      .filter((t) => !have.has(t.operationIds[0]!))
      .map((t) => t.name);
    expect(missing).toEqual(["list_ticket_references", "add_ticket_attachment"]);
  });
});

describe("K-1526 list_tickets", () => {
  it("K1526-API-010 担当＝自分・終わっていないで絞ると、自分の終わっていない 2 件だけ（口の答えのまま）", async () => {
    await ready();
    const w = await world(fx(), "K1526-010");
    const a = await mkTicket(fx(), w, { title: "自分のチケット A" });
    const b = await mkTicket(fx(), w, { title: "自分のチケット B" });
    await mkTicket(fx(), w, { title: "佐藤のチケット", assignee: w.sato.id });
    await mkTicket(fx(), w, { title: "自分の終わったチケット", stage: "done" });
    const r = await run(tool("list_tickets"), w.boss, { assignee_id: w.boss.id, done: "false" });
    expect(r.isError ?? false).toBe(false);
    const ids = ((sc(r)["data"] as Json[]) ?? []).map((t) => t["id"]).sort();
    expect(ids).toEqual([a.id, b.id].sort());
  });

  it("K1526-API-011 limit 1 で続きの鍵が出て、鍵で読むと次の 1 件（重ならない）", async () => {
    await ready();
    const w = await world(fx(), "K1526-011");
    await mkTicket(fx(), w, { title: "続き 1" });
    await mkTicket(fx(), w, { title: "続き 2" });
    const first = await run(tool("list_tickets"), w.boss, { assignee_id: w.boss.id, limit: 1 });
    const meta = sc(first)["meta"] as Json;
    expect(typeof meta["next_cursor"]).toBe("string");
    const second = await run(tool("list_tickets"), w.boss, {
      assignee_id: w.boss.id,
      limit: 1,
      cursor: meta["next_cursor"],
    });
    const one = (sc(first)["data"] as Json[]).map((t) => t["id"]);
    const two = (sc(second)["data"] as Json[]).map((t) => t["id"]);
    expect(one).toHaveLength(1);
    expect(two).toHaveLength(1);
    expect(two[0]).not.toBe(one[0]);
  });

  it("K1526-API-012 見えないグループのチケットは一覧に出ない", async () => {
    await ready();
    const w = await world(fx(), "K1526-012");
    const secret = await hiddenScope(w);
    const shown = await mkTicket(fx(), w, { title: "見えるチケット" });
    await mkTicket(fx(), w, { title: "見えないチケット", scope: secret, assignee: null });
    const r = await run(tool("list_tickets"), w.boss, { done: "false", view: "all" });
    const ids = (sc(r)["data"] as Json[]).map((t) => t["id"]);
    expect(ids).toContain(shown.id);
    expect((sc(r)["data"] as Json[]).some((t) => t["title"] === "見えないチケット")).toBe(false);
  });

  it("K1526-API-013 番号を全角で探しても半角の番号のチケットが見つかる（表記ゆらぎは口の側で正規化）", async () => {
    await ready();
    const w = await world(fx(), "K1526-013");
    const t = await mkTicket(fx(), w, { title: "全角で探すチケット" });
    const r = await run(tool("list_tickets"), w.boss, { q: toWide(t.number) });
    expect((sc(r)["data"] as Json[]).map((x) => x["id"])).toContain(t.id);
  });

  it("K1526-API-014 入力の形：知らない欄を受けない・view は mine と all・limit は整数・limit 0 は口の 422 をそのまま返す", async () => {
    await ready();
    const t = tool("list_tickets");
    expect(t.inputSchema.additionalProperties).toBe(false);
    expect(t.inputSchema.required ?? []).toEqual([]);
    expect(t.inputSchema.properties["view"]?.enum).toEqual(["mine", "all"]);
    expect(t.inputSchema.properties["limit"]?.type).toBe("integer");
    expect(t.inputSchema.properties["foo"]).toBeUndefined();
    const w = await world(fx(), "K1526-014");
    const r = await run(t, w.boss, { limit: 0 });
    expect(r.isError).toBe(true);
    expect(errOf(r)).toMatchObject({ status: 422, code: "VALIDATION_ERROR" });
  });

  it("K1526-API-015 0 件は断りでなく空の並び", async () => {
    await ready();
    const w = await world(fx(), "K1526-015");
    const r = await run(tool("list_tickets"), w.boss, { assignee_id: w.boss.id });
    expect(r.isError ?? false).toBe(false);
    expect(sc(r)["data"]).toEqual([]);
  });
});

describe("K-1526 get_ticket", () => {
  it("K1526-API-020 1 本の中身（題名・番号・段・本文の版）を口の答えのまま返す", async () => {
    await ready();
    const w = await world(fx(), "K1526-020");
    const t = await mkTicket(fx(), w, { title: "1 本を読むチケット" });
    const r = await run(tool("get_ticket"), w.boss, { ticket_id: t.id });
    expect(r.isError ?? false).toBe(false);
    const data = sc(r)["data"] as Json;
    expect((data["ticket"] as Json)["id"]).toBe(t.id);
    expect((data["ticket"] as Json)["number"]).toBe(t.number);
    expect((data["ticket"] as Json)["title"]).toBe("1 本を読むチケット");
    expect((data["stage"] as Json)["key"]).toBe("doing");
    expect(typeof (data["body"] as Json)["version"]).toBe("number");
  });

  it("K1526-API-021 見えない・消した・無いチケットは 3 つとも同じ断り（404・在るかを漏らさない）", async () => {
    await ready();
    const w = await world(fx(), "K1526-021");
    const secret = await hiddenScope(w);
    const hidden = await mkTicket(fx(), w, { title: "見えない", scope: secret, assignee: null });
    const gone = await mkTicket(fx(), w, { title: "消した" });
    await fx().admin.query("update tickets set deleted_at = now(), deleted_by = $2 where id = $1", [
      gone.id,
      w.boss.id,
    ]);
    const results = [];
    for (const id of [hidden.id, gone.id, "00000000-0000-4000-8000-000000000000"])
      results.push(await run(tool("get_ticket"), w.boss, { ticket_id: id }));
    for (const r of results) {
      expect(r.isError).toBe(true);
      expect(errOf(r)["status"]).toBe(404);
    }
    expect(errOf(results[1]!)).toEqual(errOf(results[0]!));
    expect(errOf(results[2]!)).toEqual(errOf(results[0]!));
    expect(JSON.stringify(results[0]!.content)).toBe(JSON.stringify(results[1]!.content));
  });

  it("K1526-API-022 id が要る・uuid でない id は口の断りの status と code をそのまま返す", async () => {
    await ready();
    const w = await world(fx(), "K1526-022");
    const g = tool("get_ticket");
    expect(g.inputSchema.required).toEqual(["ticket_id"]);
    expect(g.inputSchema.additionalProperties).toBe(false);
    // 識別子の欄（_id で終わる欄）は checkInput に任せる印として description に「uuid」（PM の決め P13 の足し）
    const ids = tools().flatMap((t) =>
      Object.entries(t.inputSchema.properties)
        .filter(([k]) => k.endsWith("_id"))
        .map(([k, v]) => ({ tool: t.name, key: k, uuid: /uuid/i.test(v.description ?? "") })),
    );
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.filter((x) => !x.uuid)).toEqual([]);
    const direct = await fx().req("GET", "/tickets/EG-119", { headers: w.boss.auth });
    const api = (await direct.json()) as Json;
    expect(direct.status).toBeGreaterThanOrEqual(400);
    const r = await run(g, w.boss, { ticket_id: "EG-119" });
    expect(r.isError).toBe(true);
    expect(errOf(r)).toMatchObject({ status: direct.status, code: api["code"] });
  });
});

describe("K-1526 create_ticket（下書き → 押して作る・D-191.11）", () => {
  it("K1526-API-030 既定は下書き：書けるグループを読む口（listScopes）だけを呼び何も作らない・下書きと合言葉（uuid）とカード", async () => {
    await ready();
    const w = await world(fx(), "K1526-030");
    const seen: string[] = [];
    const input = createInput(w, "下書きのチケット");
    const r = await run(tool("create_ticket"), w.boss, input, seen);
    expect(r.isError ?? false).toBe(false);
    // K-1608：担当者の名前（draft.labels）のために人の一覧も読む
    expect(seen).toEqual(["listScopes", "listMembers"]);
    expect(await countTitle(w.tenantId, "下書きのチケット")).toBe(0);
    expect(sc(r)["draft"]).toBeDefined();
    expect(draftOf(r)["tool"]).toBe("create_ticket");
    expect(draftOf(r)["input"]).toEqual(input);
    expect(draftOf(r)["can_apply"]).toBe(true);
    expect(tokenOf(r)).toMatch(UUID);
  });

  it("K1526-API-031 合言葉を添えて押すと 1 本できる（作ったのは押した人）", async () => {
    await ready();
    const w = await world(fx(), "K1526-031");
    const input = createInput(w, "押して作るチケット");
    const token = tokenOf(await run(tool("create_ticket"), w.boss, input));
    const r = await run(tool("create_ticket"), w.boss, { ...input, direct: true, draft_token: token });
    expect(r.isError ?? false).toBe(false);
    expect(sc(r)["draft"]).toBeUndefined();
    const made = sc(r)["data"] as Json;
    expect(made["title"]).toBe("押して作るチケット");
    const row = await rowOf(String(made["id"]));
    expect(row?.["created_by"]).toBe(w.boss.id);
    expect(await countTitle(w.tenantId, "押して作るチケット")).toBe(1);
  });

  it("K1526-API-032 同じ合言葉で 2 回押しても 1 本（同じ id が返る）", async () => {
    await ready();
    const w = await world(fx(), "K1526-032");
    const input = createInput(w, "二度押しのチケット");
    const token = tokenOf(await run(tool("create_ticket"), w.boss, input));
    const [a, b] = await Promise.all([
      run(tool("create_ticket"), w.boss, { ...input, direct: true, draft_token: token }),
      run(tool("create_ticket"), w.boss, { ...input, direct: true, draft_token: token }),
    ]);
    expect((sc(a)["data"] as Json)["id"]).toBe((sc(b)["data"] as Json)["id"]);
    expect(await countTitle(w.tenantId, "二度押しのチケット")).toBe(1);
  });

  it("K1526-API-033 同じ合言葉で中身を変えて押すと 409 で 2 本目は作らない", async () => {
    await ready();
    const w = await world(fx(), "K1526-033");
    const input = createInput(w, "中身を変えるチケット");
    const token = tokenOf(await run(tool("create_ticket"), w.boss, input));
    await run(tool("create_ticket"), w.boss, { ...input, direct: true, draft_token: token });
    const r = await run(tool("create_ticket"), w.boss, {
      ...input,
      title: "変えた題名",
      direct: true,
      draft_token: token,
    });
    expect(r.isError).toBe(true);
    expect(errOf(r)["status"]).toBe(409);
    expect(errOf(r)["code"]).toBe("CONFLICT");
    expect(await countTitle(w.tenantId, "変えた題名")).toBe(0);
  });

  it("K1526-API-034 direct 真（「そのまま作って」）は下書きを出さずすぐ 1 本作る", async () => {
    await ready();
    const w = await world(fx(), "K1526-034");
    const r = await run(tool("create_ticket"), w.boss, { ...createInput(w, "そのまま作るチケット"), direct: true });
    expect(sc(r)["draft"]).toBeUndefined();
    expect(sc(r)["draft"]).toBeUndefined();
    expect((sc(r)["data"] as Json)["title"]).toBe("そのまま作るチケット");
    expect(await countTitle(w.tenantId, "そのまま作るチケット")).toBe(1);
  });

  it("K1526-API-035 見るだけの人が押すと口の 403 をそのまま返し、何も作らない", async () => {
    await ready();
    const w = await world(fx(), "K1526-035");
    const v = await viewer(w);
    const input = { ...createInput(w, "見るだけの人のチケット"), assignee_member_id: v.id };
    const token = tokenOf(await run(tool("create_ticket"), v, input));
    const r = await run(tool("create_ticket"), v, { ...input, direct: true, draft_token: token });
    expect(r.isError).toBe(true);
    expect(errOf(r)["status"]).toBe(403);
    expect(await countTitle(w.tenantId, "見るだけの人のチケット")).toBe(0);
  });

  it("K1526-API-038 閲覧のみの人の下書きは押す前に押せない（理由は下絵 cf-off-role の文）・何も作らない", async () => {
    await ready();
    const w = await world(fx(), "K1526-038");
    const v = await viewer(w);
    const seen: string[] = [];
    const input = { ...createInput(w, "閲覧のみの人の下書き"), assignee_member_id: v.id };
    const r = await run(tool("create_ticket"), v, input, seen);
    expect(r.isError ?? false).toBe(false);
    // K-1608：担当者の名前（draft.labels）のために人の一覧も読む
    expect(seen).toEqual(["listScopes", "listMembers"]);
    expect(draftOf(r)["tool"]).toBe("create_ticket");
    expect(draftOf(r)["input"]).toEqual(input);
    expect(draftOf(r)["can_apply"]).toBe(false);
    expect(String(draftOf(r)["reason"] ?? "")).toBe(
      "閲覧のみの役割では作れません。作れるようにするには、ワークスペースの管理者に役割を頼んでください",
    );
    expect(tokenOf(r)).toMatch(UUID);
    expect(await countTitle(w.tenantId, "閲覧のみの人の下書き")).toBe(0);
  });

  it("K1526-API-039 書けるグループが在る人が作れない・見えない・無いグループを選んだ下書きは「このグループには作れません」（閲覧のみの文は出さない・answer=6f60569499fe）・何も作らない", async () => {
    await ready();
    const w = await world(fx(), "K1526-039");
    // ① 根では見るだけ・根の下の子のグループでは書ける人が、根を選ぶ（meta.writable は子だけで空でない）
    const v = await viewer(w);
    const child = (
      await fx().admin.query<{ id: string }>(
        "insert into scopes (tenant_id, name, ticket_prefix, parent_id) values ($1, '開発', 'DV', $2) returning id",
        [w.tenantId, w.root],
      )
    ).rows[0]!.id;
    await fx().admin.query(
      "insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id) values ($1, $2, 'tickets', $3, 'edit')",
      [w.tenantId, v.id, child],
    );
    // ② 書ける人（高本）が、見えないグループ（listScopes の data に無い）・無い id を選ぶ
    const secret = await hiddenScope(w);
    const cases: { who: typeof v; input: Json }[] = [
      { who: v, input: { ...createInput(w, "作れないグループの下書き"), assignee_member_id: v.id } },
      { who: w.boss, input: { ...createInput(w, "作れないグループの下書き"), scope_id: secret } },
      {
        who: w.boss,
        input: { ...createInput(w, "作れないグループの下書き"), scope_id: "00000000-0000-4000-8000-000000000039" },
      },
    ];
    for (const c of cases) {
      const seen: string[] = [];
      const r = await run(tool("create_ticket"), c.who, c.input, seen);
      expect(r.isError ?? false).toBe(false);
      // K-1608：担当者の名前（draft.labels）のために人の一覧も読む
      expect(seen).toEqual(["listScopes", "listMembers"]);
      expect(draftOf(r)["tool"]).toBe("create_ticket");
      expect(draftOf(r)["input"]).toEqual(c.input);
      expect(draftOf(r)["can_apply"]).toBe(false);
      expect(String(draftOf(r)["reason"] ?? "")).toBe("このグループには作れません。作れるグループを選んでください");
      expect(tokenOf(r)).toMatch(UUID);
    }
    expect(await countTitle(w.tenantId, "作れないグループの下書き")).toBe(0);
  });

  it("K1526-API-036 入力の形と中身：要る欄・知らない欄・空白だけの題名と期限の形は口の 422・direct の無い合言葉・uuid でない合言葉は道具の 422（どれも作らない）", async () => {
    await ready();
    const w = await world(fx(), "K1526-036");
    const t = tool("create_ticket");
    expect([...(t.inputSchema.required ?? [])].sort()).toEqual(
      ["assignee_member_id", "due_on", "kind_id", "scope_id", "title"].sort(),
    );
    expect(t.inputSchema.additionalProperties).toBe(false);
    expect(t.inputSchema.properties["assignee_name"]).toBeUndefined();
    expect(t.inputSchema.properties["direct"]?.type).toBe("boolean");
    expect(t.inputSchema.properties["draft_token"]?.type).toBe("string");
    const base = createInput(w, "形を見るチケット");
    for (const bad of [
      { ...base, title: "　 ", direct: true },
      { ...base, due_on: "2026/12/10", direct: true },
    ]) {
      const r = await run(t, w.boss, bad);
      expect(r.isError).toBe(true);
      expect(errOf(r)).toMatchObject({ status: 422, code: "VALIDATION_ERROR" });
    }
    for (const bad of [
      { ...base, draft_token: "11111111-1111-4111-8111-111111111111" },
      { ...base, direct: true, draft_token: "合言葉" },
    ]) {
      const seen: string[] = [];
      const r = await run(t, w.boss, bad, seen);
      expect(r.isError).toBe(true);
      expect(errOf(r)).toMatchObject({ status: 422, code: "VALIDATION_ERROR" });
      expect(seen).toEqual([]);
    }
    expect(await countTitle(w.tenantId, "形を見るチケット")).toBe(0);
    expect(await countTitle(w.tenantId, "　 ")).toBe(0);
  });

  it("K1526-API-037 押した所で DB が落ちると 503 で何も残らず、同じ合言葉で押し直すと 1 本できる", async () => {
    await ready();
    const w = await world(fx(), "K1526-037");
    const input = createInput(w, "落ちてから作るチケット");
    const token = tokenOf(await run(tool("create_ticket"), w.boss, input));
    let failed: Result | undefined;
    await failInsert(fx(), "tickets", w.tenantId, async () => {
      failed = await run(tool("create_ticket"), w.boss, { ...input, direct: true, draft_token: token });
    });
    expect(failed?.isError).toBe(true);
    expect(errOf(failed!)["status"]).toBe(503);
    expect(await countTitle(w.tenantId, "落ちてから作るチケット")).toBe(0);
    const again = await run(tool("create_ticket"), w.boss, { ...input, direct: true, draft_token: token });
    expect(sc(again)["draft"]).toBeUndefined();
    expect(await countTitle(w.tenantId, "落ちてから作るチケット")).toBe(1);
  });
});
