// K-1534「MCP の道具（M9・21 個）：ナレッジ」の読む道具 7 個の試験（本物の DB・本物の口の入口・偽のログイン）。
//   行 ID は K1534-API-010〜023（11_tickets/K-1534.md の表と 1 対 1）。道具は ctx.call を 1 回呼び、口の答えをそのまま返す。
//   土台は F9 の knowledge.harness.ts（K-675）と knowledge.requests-kit.ts（K-687）・この葉の tools-knowledge.kit.ts。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { setupKnowledge } from "../features/F9/knowledge.harness.js";
import { findNode, makeWorld } from "../features/F9/knowledge.requests-kit.js";
import { dataOf, errOf, runTool, type Json } from "./tools-knowledge.kit.js";

const h = setupKnowledge();

describe("K-1534 ナレッジの読む道具", () => {
  it("K1534-API-010 get_knowledge_tree：引数なしで getKnowledgeTree を 1 回（道の値・問い合わせ・体なし）。答えは口の答えのまま（会社の公開済みページが company_nodes に・自分の棚のページが my_nodes に）", async () => {
    const w = await makeWorld(h, "K1534 木");
    const co = await h.page({ scope: w.co.rootScope, owner: w.boss, title: "就業規則" });
    const mine = await h.page({ scope: w.mem1.scopeId, owner: w.mem1, personal: true, title: "自分の覚え" });
    const { res, calls, reply } = await runTool(h, w.mem1, "get_knowledge_tree", {});
    expect(calls).toEqual([{ op: "getKnowledgeTree", req: {} }]);
    const d = dataOf({ res, reply });
    expect(findNode({ company_nodes: d["company_nodes"] } as Json, co)).not.toBeNull();
    expect(findNode({ my_nodes: d["my_nodes"] } as Json, mine)).not.toBeNull();
    const direct = await h.json(await h.req("GET", "/knowledge/tree", { headers: h.as(w.mem1) }));
    expect(res.structuredContent).toEqual(direct);
  });

  it("K1534-API-011 get_knowledge_tree の守り：他人の自分の棚・入っていないグループ・別の会社のページは、呼んだ人の木に出ない（口の行の守りのまま）", async () => {
    const w = await makeWorld(h, "K1534 木の守り");
    const other = await h.page({ scope: w.mem2.scopeId, owner: w.mem2, personal: true, title: "他人の覚え" });
    const g2 = await h.page({ scope: w.g2, owner: w.mgr2, title: "開発の手順" });
    const w2 = await makeWorld(h, "K1534 木の守り 別の会社");
    const foreign = await h.page({ scope: w2.co.rootScope, owner: w2.boss, title: "別の会社の規則" });
    const d = dataOf(await runTool(h, w.mem1, "get_knowledge_tree", {}));
    for (const id of [other, g2, foreign]) expect(findNode(d, id), id).toBeNull();
  });

  it("K1534-API-012 get_knowledge_page：page_id を道の id にして getKnowledgePage を 1 回。答えは口の答えと同じ（題名・本文）", async () => {
    const w = await makeWorld(h, "K1534 ページ");
    const p = await h.page({ scope: w.g1, owner: w.mgr1, title: "値引きの決まり", text: "1 割まで" });
    const { res, calls, reply } = await runTool(h, w.mem1, "get_knowledge_page", { page_id: p });
    expect(calls).toEqual([{ op: "getKnowledgePage", req: { params: { id: p } } }]);
    expect(dataOf({ res, reply })["title"]).toBe("値引きの決まり");
    expect(JSON.stringify(dataOf({ res, reply }))).toContain("1 割まで");
    const direct = await h.json(await h.req("GET", `/knowledge_pages/${p}`, { headers: h.as(w.mem1) }));
    expect(res.structuredContent).toEqual(direct);
  });

  it("K1534-API-013 get_knowledge_page の守り：入っていないグループのページ・別の会社のページ・無い id は isError で status 404・code NOT_FOUND（在るかを漏らさない）", async () => {
    const w = await makeWorld(h, "K1534 ページの守り");
    const g1 = await h.page({ scope: w.g1, owner: w.mgr1 });
    const w2 = await makeWorld(h, "K1534 ページの守り 別の会社");
    const foreign = await h.page({ scope: w2.co.rootScope, owner: w2.boss });
    for (const id of [g1, foreign, randomUUID()]) {
      const { res } = await runTool(h, w.mem2, "get_knowledge_page", { page_id: id });
      expect(res.isError, id).toBe(true);
      expect(errOf({ res }), id).toEqual({ isError: true, status: 404, code: "NOT_FOUND" });
    }
  });

  it('K1534-API-014 list_knowledge_versions：page_id は道の id・limit は問い合わせの字（"1"）にして listKnowledgeVersions を 1 回。cursor を渡さなければ問い合わせに入れない。答えは公開した版 1 件（version 1）', async () => {
    const w = await makeWorld(h, "K1534 版の一覧");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    const { res, calls, reply } = await runTool(h, w.mem1, "list_knowledge_versions", { page_id: p, limit: 1 });
    expect(calls).toEqual([{ op: "listKnowledgeVersions", req: { params: { id: p }, query: { limit: "1" } } }]);
    const rows = dataOf({ res, reply }) as unknown as Json[];
    expect(rows.map((r) => r["version"])).toEqual([1]);
    const { calls: c2 } = await runTool(h, w.mem1, "list_knowledge_versions", { page_id: p, cursor: "5" });
    expect(c2[0]!.req).toEqual({ params: { id: p }, query: { cursor: "5" } });
  });

  it('K1534-API-015 list_knowledge_versions の守り：見えないページは isError・404 NOT_FOUND。形の外の cursor（"a"）は口が 422 VALIDATION_ERROR で断り、そのまま返す', async () => {
    const w = await makeWorld(h, "K1534 版の一覧の守り");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    expect(errOf(await runTool(h, w.mem2, "list_knowledge_versions", { page_id: p }))).toEqual({
      isError: true,
      status: 404,
      code: "NOT_FOUND",
    });
    const bad = await runTool(h, w.mem1, "list_knowledge_versions", { page_id: p, cursor: "a" });
    expect(errOf(bad)).toEqual({ isError: true, status: 422, code: "VALIDATION_ERROR" });
  });

  it('K1534-API-016 get_knowledge_page_version：page_id は道の id・version は道の v の字（"1"）にして getKnowledgePageVersion を 1 回。答えは版 1 の本文', async () => {
    const w = await makeWorld(h, "K1534 前の版");
    const p = await h.page({ scope: w.g1, owner: w.mgr1, text: "最初の本文" });
    const { res, calls, reply } = await runTool(h, w.mem1, "get_knowledge_page_version", { page_id: p, version: 1 });
    expect(calls).toEqual([{ op: "getKnowledgePageVersion", req: { params: { id: p, v: "1" } } }]);
    expect(JSON.stringify(dataOf({ res, reply }))).toContain("最初の本文");
  });

  it("K1534-API-017 get_knowledge_page_version の守り：無い版（9）・見えないページは isError・404 NOT_FOUND", async () => {
    const w = await makeWorld(h, "K1534 前の版の守り");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    expect(errOf(await runTool(h, w.mem1, "get_knowledge_page_version", { page_id: p, version: 9 }))).toEqual({
      isError: true,
      status: 404,
      code: "NOT_FOUND",
    });
    expect(errOf(await runTool(h, w.mem2, "get_knowledge_page_version", { page_id: p, version: 1 }))).toEqual({
      isError: true,
      status: 404,
      code: "NOT_FOUND",
    });
  });

  it("K1534-API-018 find_similar_knowledge：title・desc・text・exclude_page_id を体にそのまま入れて findSimilarKnowledge を 1 回（渡さない欄は体に入れない）。同じ題名の会社のページが data.pages に出る・exclude_page_id のページは出ない", async () => {
    const w = await makeWorld(h, "K1534 似たページ");
    const p = await h.page({ scope: w.co.rootScope, owner: w.boss, title: "請求書の送り方" });
    const q = await h.page({ scope: w.co.rootScope, owner: w.boss, title: "請求書の送り方（古い）" });
    const { res, calls, reply } = await runTool(h, w.mem1, "find_similar_knowledge", {
      title: "請求書の送り方",
      exclude_page_id: q,
    });
    expect(calls).toEqual([
      { op: "findSimilarKnowledge", req: { body: { title: "請求書の送り方", exclude_page_id: q } } },
    ]);
    const ids = ((dataOf({ res, reply })["pages"] as Json[]) ?? []).map((x) => x["id"]);
    expect(ids).toContain(p);
    expect(ids).not.toContain(q);
  });

  it("K1534-API-019 find_similar_knowledge の守り：入っていないグループのページ・他人の自分の棚のページは、同じ題名でも出ない", async () => {
    const w = await makeWorld(h, "K1534 似たページの守り");
    const g2 = await h.page({ scope: w.g2, owner: w.mgr2, title: "納品の前の確かめ" });
    const other = await h.page({ scope: w.mem2.scopeId, owner: w.mem2, personal: true, title: "納品の前の確かめ" });
    const ids = (
      (dataOf(await runTool(h, w.mem1, "find_similar_knowledge", { title: "納品の前の確かめ" }))["pages"] as Json[]) ??
      []
    ).map((x) => x["id"]);
    expect(ids).not.toContain(g2);
    expect(ids).not.toContain(other);
  });

  it("K1534-API-020 get_knowledge_review：引数なしで getKnowledgeReview を 1 回。管理者には data の鍵 unused・conflicts・broken（口の答えのまま）", async () => {
    const w = await makeWorld(h, "K1534 見直す");
    const { res, calls, reply } = await runTool(h, w.boss, "get_knowledge_review", {});
    expect(calls).toEqual([{ op: "getKnowledgeReview", req: {} }]);
    expect(Object.keys(dataOf({ res, reply })).sort()).toEqual(["broken", "conflicts", "unused"]);
  });

  it("K1534-API-021 get_knowledge_review の守り：メンバー・閲覧のみ（どのグループのマネージャーでもない人）は isError・403 FORBIDDEN", async () => {
    const w = await makeWorld(h, "K1534 見直すの守り");
    for (const who of [w.mem1, w.view1]) {
      const { res } = await runTool(h, who, "get_knowledge_review", {});
      expect(res.isError, who.id).toBe(true);
      expect(errOf({ res }), who.id).toEqual({ isError: true, status: 403, code: "FORBIDDEN" });
    }
  });

  it("K1534-API-022 get_knowledge_shares：page_id を問い合わせにして getKnowledgeShares を 1 回（folder_id も同じく問い合わせ）。元のグループのマネージャーには data.target がそのページ", async () => {
    const w = await makeWorld(h, "K1534 共有を読む");
    const p = await h.page({ scope: w.g1, owner: w.mgr1, title: "見積もり" });
    const { res, calls, reply } = await runTool(h, w.mgr1, "get_knowledge_shares", { page_id: p });
    expect(calls).toEqual([{ op: "getKnowledgeShares", req: { query: { page_id: p } } }]);
    expect(dataOf({ res, reply })["target"]).toEqual({ page_id: p, folder_id: null, title: "見積もり" });
    const f = await h.folder({ scope: w.g1, owner: w.mgr1, name: "手順" });
    const { calls: c2 } = await runTool(h, w.mgr1, "get_knowledge_shares", { folder_id: f });
    expect(c2[0]!.req).toEqual({ query: { folder_id: f } });
  });

  it("K1534-API-023 get_knowledge_shares の守り：見えるが共有を決められない人（メンバー・閲覧のみ）は 403 FORBIDDEN・ページもフォルダも渡さないと 404 NOT_FOUND（口の答えのまま）", async () => {
    const w = await makeWorld(h, "K1534 共有を読むの守り");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    for (const who of [w.mem1, w.view1])
      expect(errOf(await runTool(h, who, "get_knowledge_shares", { page_id: p })), who.id).toEqual({
        isError: true,
        status: 403,
        code: "FORBIDDEN",
      });
    expect(errOf(await runTool(h, w.mgr1, "get_knowledge_shares", {}))).toEqual({
      isError: true,
      status: 404,
      code: "NOT_FOUND",
    });
  });
});
