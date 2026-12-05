// K-1526「MCP の道具（M1・13 個）：チケット本体」の単体の試験（道具の中身と、中で呼ぶ契約の口・本物の Postgres）。
// テストの名前の頭の行 ID（K1526-API-…）は 11_tickets/K-1526.md の行の表に 1 対 1 で結ぶ。
// 決め：D-191.5（今の API の利用者の操作を 1 つずつ道具に・中身の無い口の道具は口ができた版で出す）・D-191.10（カード）・D-191.11（作る・直す・完了・消すは下書きを人が押す・
//   「そのまま作って」と言われた時だけ直接）・mcp-tools.md の M1 の表（answer=ce184b1a0f0d）。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める道具の形（apps/api/src/mcp/tools/tickets.ts が `export const tools` で 13 個を並べる・型は K-1516 の apps/api/src/mcp/types.ts）:
//   { name, title, description, input（zod の形・strict）, readOnly, destructive, group（D-191.7 の 12 のまとまりの名前そのまま）,
//     card（"ui://kaname/list"｜"ui://kaname/one"｜"ui://kaname/confirm"｜null）, ops（呼ぶ口の operationId・主の口が先頭・まとめた口が後）,
//     run(ctx, input) → CallToolResult { isError, structuredContent, content, _meta? } }
//   ctx.call(operationId, { params?, query?, body?, headers? }) → { status, body } は K-1516 が作る「API を中で呼ぶ形」。この試験は同じ形を
//   本物の口（createApp と契約の op・fixture の req）で作って渡す（OAuth・プランの判定・「本人（Claude から）」の印は K-1516 の試験が受ける）
//   答えの形：読む・押した後 { data, meta }（口の答えのまま）／下書き { state: "draft", draft, changes?, impact?, can_apply, reason? }＋_meta["kaname/draft_token"]
//     ／押した後 { state: "done", data }／断り isError true・{ error: { status, code, message? , retry_after_sec? } }（口の答えの status・code のまま）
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
        ops: [...t.ops],
      }).toEqual({
        ...want,
        ops: [...want.ops],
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
      for (const op of t.ops) expect(ENDPOINTS.some((e) => e.operationId === op)).toBe(true);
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
      .filter((t) => !have.has(t.ops[0]!))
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
    await mkTicket(fx(), w, { title: "見えないチケット", scope: secret });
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

  it("K1526-API-014 形の外（limit 0・101・view の知らない値・知らない欄）は道具の形で断る", async () => {
    await ready();
    const t = tool("list_tickets");
    for (const bad of [{ limit: 0 }, { limit: 101 }, { view: "everyone" }, { foo: "bar" }])
      expect(t.input.safeParse(bad).success).toBe(false);
    expect(t.input.safeParse({}).success).toBe(true);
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
    const hidden = await mkTicket(fx(), w, { title: "見えない", scope: secret });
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

  it("K1526-API-022 id の形：uuid でなければ断り・全角の uuid と前後の空白は正規化して読める", async () => {
    await ready();
    const w = await world(fx(), "K1526-022");
    const t = await mkTicket(fx(), w, { title: "全角の id" });
    const g = tool("get_ticket");
    expect(g.input.safeParse({ ticket_id: "EG-119" }).success).toBe(false);
    expect(g.input.safeParse({}).success).toBe(false);
    const r = await run(g, w.boss, { ticket_id: ` ${toWide(t.id)} ` });
    expect(((sc(r)["data"] as Json)["ticket"] as Json)["id"]).toBe(t.id);
  });
});

describe("K-1526 create_ticket（下書き → 押して作る・D-191.11）", () => {
  it("K1526-API-030 既定は下書き：口を呼ばず何も作らない・下書きと合言葉（uuid）とカード", async () => {
    await ready();
    const w = await world(fx(), "K1526-030");
    const seen: string[] = [];
    const input = createInput(w, "下書きのチケット");
    const r = await run(tool("create_ticket"), w.boss, input, seen);
    expect(r.isError ?? false).toBe(false);
    expect(seen).toEqual([]);
    expect(await countTitle(w.tenantId, "下書きのチケット")).toBe(0);
    expect(sc(r)["state"]).toBe("draft");
    expect(sc(r)["draft"]).toEqual(input);
    expect(sc(r)["can_apply"]).toBe(true);
    expect(tokenOf(r)).toMatch(UUID);
  });

  it("K1526-API-031 合言葉を添えて押すと 1 本できる（作ったのは押した人）", async () => {
    await ready();
    const w = await world(fx(), "K1526-031");
    const input = createInput(w, "押して作るチケット");
    const token = tokenOf(await run(tool("create_ticket"), w.boss, input));
    const r = await run(tool("create_ticket"), w.boss, { ...input, draft_token: token });
    expect(r.isError ?? false).toBe(false);
    expect(sc(r)["state"]).toBe("done");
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
      run(tool("create_ticket"), w.boss, { ...input, draft_token: token }),
      run(tool("create_ticket"), w.boss, { ...input, draft_token: token }),
    ]);
    expect((sc(a)["data"] as Json)["id"]).toBe((sc(b)["data"] as Json)["id"]);
    expect(await countTitle(w.tenantId, "二度押しのチケット")).toBe(1);
  });

  it("K1526-API-033 同じ合言葉で中身を変えて押すと 409 で 2 本目は作らない", async () => {
    await ready();
    const w = await world(fx(), "K1526-033");
    const input = createInput(w, "中身を変えるチケット");
    const token = tokenOf(await run(tool("create_ticket"), w.boss, input));
    await run(tool("create_ticket"), w.boss, { ...input, draft_token: token });
    const r = await run(tool("create_ticket"), w.boss, { ...input, title: "変えた題名", draft_token: token });
    expect(r.isError).toBe(true);
    expect(errOf(r)["status"]).toBe(409);
    expect(errOf(r)["code"]).toBe("CONFLICT");
    expect(await countTitle(w.tenantId, "変えた題名")).toBe(0);
  });

  it("K1526-API-034 direct 真（「そのまま作って」）は下書きを出さずすぐ 1 本作る", async () => {
    await ready();
    const w = await world(fx(), "K1526-034");
    const r = await run(tool("create_ticket"), w.boss, { ...createInput(w, "そのまま作るチケット"), direct: true });
    expect(sc(r)["state"]).toBe("done");
    expect(r._meta?.["kaname/draft_token"]).toBeUndefined();
    expect(await countTitle(w.tenantId, "そのまま作るチケット")).toBe(1);
  });

  it("K1526-API-035 見るだけの人が押すと口の 403 をそのまま返し、何も作らない", async () => {
    await ready();
    const w = await world(fx(), "K1526-035");
    const v = await viewer(w);
    const input = { ...createInput(w, "見るだけの人のチケット"), assignee_member_id: v.id };
    const token = tokenOf(await run(tool("create_ticket"), v, input));
    const r = await run(tool("create_ticket"), v, { ...input, draft_token: token });
    expect(r.isError).toBe(true);
    expect(errOf(r)["status"]).toBe(403);
    expect(await countTitle(w.tenantId, "見るだけの人のチケット")).toBe(0);
  });

  it("K1526-API-036 形の外（題名なし・空白だけ・期限の形・知らない欄・direct と合言葉の両方）は道具の形で断る", async () => {
    await ready();
    const w = await world(fx(), "K1526-036");
    const t = tool("create_ticket");
    const base = createInput(w, "形を見るチケット");
    const noTitle = Object.fromEntries(Object.entries(base).filter(([k]) => k !== "title"));
    for (const bad of [
      noTitle,
      { ...base, title: "　 " },
      { ...base, due_on: "2026/12/10" },
      { ...base, assignee_name: "佐藤" },
      { ...base, direct: true, draft_token: "11111111-1111-4111-8111-111111111111" },
      { ...base, draft_token: "合言葉" },
    ])
      expect(t.input.safeParse(bad).success).toBe(false);
  });

  it("K1526-API-037 押した所で DB が落ちると 503 で何も残らず、同じ合言葉で押し直すと 1 本できる", async () => {
    await ready();
    const w = await world(fx(), "K1526-037");
    const input = createInput(w, "落ちてから作るチケット");
    const token = tokenOf(await run(tool("create_ticket"), w.boss, input));
    let failed: Result | undefined;
    await failInsert(fx(), "tickets", w.tenantId, async () => {
      failed = await run(tool("create_ticket"), w.boss, { ...input, draft_token: token });
    });
    expect(failed?.isError).toBe(true);
    expect(errOf(failed!)["status"]).toBe(503);
    expect(await countTitle(w.tenantId, "落ちてから作るチケット")).toBe(0);
    const again = await run(tool("create_ticket"), w.boss, { ...input, draft_token: token });
    expect(sc(again)["state"]).toBe("done");
    expect(await countTitle(w.tenantId, "落ちてから作るチケット")).toBe(1);
  });
});
