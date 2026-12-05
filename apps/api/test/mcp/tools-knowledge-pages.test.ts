// K-1534「MCP の道具（M9・21 個）：ナレッジ」のページを書く道具 8 個の試験（本物の DB・本物の口の入口・偽のログイン）。
//   行 ID は K1534-API-030〜046（11_tickets/K-1534.md の表と 1 対 1）。道具は ctx.call を 1 回呼び、口の答えをそのまま返す。
//   書いた結果は別の読み（DB の行を admin で）で確かめる（R-044）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { bodyOf, setupKnowledge } from "../features/F9/knowledge.harness.js";
import { breakWrites, makeWorld, num } from "../features/F9/knowledge.requests-kit.js";
import { dataOf, errOf, runTool } from "./tools-knowledge.kit.js";

const h = setupKnowledge();

const liveDrafts = (page: string): Promise<number> =>
  num(
    h,
    "select count(*) as n from knowledge_page_versions where page_id = $1 and kind = 'draft' and deleted_at is null",
    [page],
  );
const pagesOf = (tenantId: string): Promise<number> =>
  num(h, "select count(*) as n from knowledge_pages where tenant_id = $1", [tenantId]);

describe("K-1534 ナレッジのページを書く道具", () => {
  it("K1534-API-030 create_knowledge_page：shelf・title・desc（と渡した group_id・folder_id）を体にそのまま入れて createKnowledgePage を 1 回。自分の棚に下書きのページが 1 行できる（持ち主は呼んだ人・is_personal true・state draft・題名と説明が入る）", async () => {
    const w = await makeWorld(h, "K1534 ページを作る");
    const { res, calls, reply } = await runTool(h, w.mem1, "create_knowledge_page", {
      shelf: "me",
      title: "手順のメモ",
      desc: "朝の確かめ",
    });
    expect(calls).toEqual([
      { op: "createKnowledgePage", req: { body: { shelf: "me", title: "手順のメモ", desc: "朝の確かめ" } } },
    ]);
    const id = dataOf({ res, reply })["id"] as string;
    expect(await h.row(id)).toMatchObject({
      owner_member_id: w.mem1.id,
      is_personal: true,
      state: "draft",
      title: "手順のメモ",
      summary: "朝の確かめ",
    });
  });

  it("K1534-API-031 create_knowledge_page の守り：メンバーがグループの棚に作ると isError・403 FORBIDDEN で、ページは 1 行も増えない", async () => {
    const w = await makeWorld(h, "K1534 ページを作るの守り");
    const before = await pagesOf(w.co.tenantId);
    const { res, calls } = await runTool(h, w.mem1, "create_knowledge_page", {
      shelf: "group",
      group_id: w.g1,
      title: "営業の手順",
    });
    expect(calls[0]!.req).toEqual({ body: { shelf: "group", group_id: w.g1, title: "営業の手順" } });
    expect(res.isError).toBe(true);
    expect(errOf({ res })).toEqual({ isError: true, status: 403, code: "FORBIDDEN" });
    expect(await pagesOf(w.co.tenantId)).toBe(before);
  });

  it("K1534-API-032 save_knowledge_draft：page_id は道の id・title・desc・doc は体にそのまま入れて saveKnowledgeDraft を 1 回。題名と説明はページの行に入り、本文は呼んだ人の下書きの版が 1 つできる（公開の版は 1 のまま）", async () => {
    const w = await makeWorld(h, "K1534 下書き");
    const p = await h.page({ scope: w.g1, owner: w.mgr1, title: "前の題名" });
    const doc = bodyOf("直した本文").doc;
    const { res, calls } = await runTool(h, w.mgr1, "save_knowledge_draft", {
      page_id: p,
      title: "新しい題名",
      desc: "新しい説明",
      doc,
    });
    expect(calls).toEqual([
      { op: "saveKnowledgeDraft", req: { params: { id: p }, body: { title: "新しい題名", desc: "新しい説明", doc } } },
    ]);
    expect(res.isError).toBeFalsy();
    expect(await h.row(p)).toMatchObject({ title: "新しい題名", summary: "新しい説明", current_version: 1 });
    expect(await liveDrafts(p)).toBe(1);
  });

  it("K1534-API-033 save_knowledge_draft の守り：閲覧のみ（そのページを読めるが書けない人）は isError・403 FORBIDDEN・下書きの版はできず題名も変わらない", async () => {
    const w = await makeWorld(h, "K1534 下書きの守り");
    const p = await h.page({ scope: w.g1, owner: w.mgr1, title: "前の題名" });
    const { res } = await runTool(h, w.view1, "save_knowledge_draft", { page_id: p, title: "書き換え" });
    expect(errOf({ res })).toEqual({ isError: true, status: 403, code: "FORBIDDEN" });
    expect(await h.row(p)).toMatchObject({ title: "前の題名" });
    expect(await liveDrafts(p)).toBe(0);
  });

  it("K1534-API-034 discard_knowledge_draft：page_id を道の id にして discardKnowledgeDraft を 1 回（体なし）。公開済みのページの自分の下書きの版が消え（deleted_at）、ページは残る（state published・版 1）", async () => {
    const w = await makeWorld(h, "K1534 下書きを捨てる");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    await runTool(h, w.mgr1, "save_knowledge_draft", { page_id: p, doc: bodyOf("捨てる本文").doc });
    expect(await liveDrafts(p)).toBe(1);
    const { res, calls } = await runTool(h, w.mgr1, "discard_knowledge_draft", { page_id: p });
    expect(calls).toEqual([{ op: "discardKnowledgeDraft", req: { params: { id: p } } }]);
    expect(res.isError).toBeFalsy();
    expect(await liveDrafts(p)).toBe(0);
    expect(await h.row(p)).toMatchObject({ state: "published", current_version: 1, deleted_at: null });
  });

  it("K1534-API-035 discard_knowledge_draft の断り：下書きが無いページは isError・409 E-KNW-030（捨てる下書きがありません）。ページは変わらない", async () => {
    const w = await makeWorld(h, "K1534 下書きを捨てるの断り");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    const { res } = await runTool(h, w.mgr1, "discard_knowledge_draft", { page_id: p });
    expect(errOf({ res })).toEqual({ isError: true, status: 409, code: "E-KNW-030" });
    expect(await h.row(p)).toMatchObject({ state: "published", deleted_at: null });
  });

  it("K1534-API-036 publish_knowledge_page：page_id を道の id・体は空の {} にして publishKnowledgePage を 1 回。下書きが公開の版になり current_version が 2・下書きの版は残らない", async () => {
    const w = await makeWorld(h, "K1534 書き終える");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    await runTool(h, w.mgr1, "save_knowledge_draft", { page_id: p, doc: bodyOf("2 版目の本文").doc });
    const { res, calls } = await runTool(h, w.mgr1, "publish_knowledge_page", { page_id: p });
    expect(calls).toEqual([{ op: "publishKnowledgePage", req: { params: { id: p }, body: {} } }]);
    expect(res.isError).toBeFalsy();
    expect(await h.row(p)).toMatchObject({ state: "published", current_version: 2 });
    expect(await liveDrafts(p)).toBe(0);
  });

  it("K1534-API-037 publish_knowledge_page の断り：下書きが無いページは isError・409 E-KNW-040・版は 1 のまま", async () => {
    const w = await makeWorld(h, "K1534 書き終えるの断り");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    const { res } = await runTool(h, w.mgr1, "publish_knowledge_page", { page_id: p });
    expect(errOf({ res })).toEqual({ isError: true, status: 409, code: "E-KNW-040" });
    expect(await h.row(p)).toMatchObject({ current_version: 1 });
  });

  it("K1534-API-038 move_knowledge_page：page_id は道の id・folder_id と position は体にそのまま（null も null のまま）入れて updateKnowledgePage を 1 回。同じ棚のフォルダへ動き、null で棚の直下へ戻る", async () => {
    const w = await makeWorld(h, "K1534 動かす");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    const f = await h.folder({ scope: w.g1, owner: w.mgr1, name: "手順" });
    const { res, calls } = await runTool(h, w.mgr1, "move_knowledge_page", { page_id: p, folder_id: f });
    expect(calls).toEqual([{ op: "updateKnowledgePage", req: { params: { id: p }, body: { folder_id: f } } }]);
    expect(res.isError).toBeFalsy();
    expect(await h.row(p)).toMatchObject({ folder_id: f });
    const back = await runTool(h, w.mgr1, "move_knowledge_page", { page_id: p, folder_id: null, position: 0 });
    expect(back.calls[0]!.req).toEqual({ params: { id: p }, body: { folder_id: null, position: 0 } });
    expect(await h.row(p)).toMatchObject({ folder_id: null });
  });

  it("K1534-API-039 move_knowledge_page の断り：別の棚（自分の棚）のフォルダへは isError・409 E-KNW-052・フォルダは変わらない", async () => {
    const w = await makeWorld(h, "K1534 動かすの断り");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    const mine = await h.folder({ scope: w.mgr1.scopeId, owner: w.mgr1, name: "自分の", personal: true });
    const { res } = await runTool(h, w.mgr1, "move_knowledge_page", { page_id: p, folder_id: mine });
    expect(errOf({ res })).toEqual({ isError: true, status: 409, code: "E-KNW-052" });
    expect(await h.row(p)).toMatchObject({ folder_id: null });
  });

  it("K1534-API-040 copy_knowledge_page：page_id は道の id・folder_id は渡した時だけ体に入れて copyKnowledgePage を 1 回（渡さなければ体は {}）。会社のページの写しが呼んだ人の自分の棚にでき（is_personal true・持ち主は呼んだ人・copied_from_page_id は元）", async () => {
    const w = await makeWorld(h, "K1534 写す");
    const p = await h.page({ scope: w.co.rootScope, owner: w.boss, title: "就業規則" });
    const { res, calls, reply } = await runTool(h, w.mem1, "copy_knowledge_page", { page_id: p });
    expect(calls).toEqual([{ op: "copyKnowledgePage", req: { params: { id: p }, body: {} } }]);
    const id = dataOf({ res, reply })["id"] as string;
    expect(await h.row(id)).toMatchObject({ is_personal: true, owner_member_id: w.mem1.id, copied_from_page_id: p });
  });

  it("K1534-API-041 copy_knowledge_page の断り：自分の棚のページは isError・409 E-KNW-080・ページは増えない", async () => {
    const w = await makeWorld(h, "K1534 写すの断り");
    const mine = await h.page({ scope: w.mem1.scopeId, owner: w.mem1, personal: true });
    const before = await pagesOf(w.co.tenantId);
    const { res } = await runTool(h, w.mem1, "copy_knowledge_page", { page_id: mine });
    expect(errOf({ res })).toEqual({ isError: true, status: 409, code: "E-KNW-080" });
    expect(await pagesOf(w.co.tenantId)).toBe(before);
  });

  it("K1534-API-042 delete_knowledge_page：page_id を道の id にして deleteKnowledgePage を 1 回（体なし）。ページに消した印（deleted_at）が付き、同じ人の get_knowledge_page は 404", async () => {
    const w = await makeWorld(h, "K1534 消す");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    const { res, calls } = await runTool(h, w.mgr1, "delete_knowledge_page", { page_id: p });
    expect(calls).toEqual([{ op: "deleteKnowledgePage", req: { params: { id: p } } }]);
    expect(res.isError).toBeFalsy();
    expect((await h.row(p))!["deleted_at"]).not.toBeNull();
    expect(errOf(await runTool(h, w.mgr1, "get_knowledge_page", { page_id: p }))).toEqual({
      isError: true,
      status: 404,
      code: "NOT_FOUND",
    });
  });

  it("K1534-API-043 delete_knowledge_page の断り：必ず守るのページは isError・409 E-KNW-050・閲覧のみは 403 FORBIDDEN。どちらも消えない", async () => {
    const w = await makeWorld(h, "K1534 消すの断り");
    const must = await h.page({ scope: w.g1, owner: w.mgr1, must: true });
    expect(errOf(await runTool(h, w.mgr1, "delete_knowledge_page", { page_id: must }))).toEqual({
      isError: true,
      status: 409,
      code: "E-KNW-050",
    });
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    expect(errOf(await runTool(h, w.view1, "delete_knowledge_page", { page_id: p }))).toEqual({
      isError: true,
      status: 403,
      code: "FORBIDDEN",
    });
    for (const id of [must, p]) expect((await h.row(id))!["deleted_at"], id).toBeNull();
  });

  it("K1534-API-044 set_knowledge_must：page_id は道の id・must は体にそのまま入れて setKnowledgeMust を 1 回。true で is_must が真・false で偽に戻る", async () => {
    const w = await makeWorld(h, "K1534 必ず守る");
    const p = await h.page({ scope: w.g1, owner: w.mgr1, text: "短い決まり" });
    const { res, calls } = await runTool(h, w.mgr1, "set_knowledge_must", { page_id: p, must: true });
    expect(calls).toEqual([{ op: "setKnowledgeMust", req: { params: { id: p }, body: { must: true } } }]);
    expect(res.isError).toBeFalsy();
    expect(await h.row(p)).toMatchObject({ is_must: true });
    await runTool(h, w.mgr1, "set_knowledge_must", { page_id: p, must: false });
    expect(await h.row(p)).toMatchObject({ is_must: false });
  });

  it("K1534-API-045 set_knowledge_must の断り：本文が 2,001 字のページは isError・409 E-KNW-061・is_must は偽のまま", async () => {
    const w = await makeWorld(h, "K1534 必ず守るの断り");
    const p = await h.page({ scope: w.g1, owner: w.mgr1, text: "あ".repeat(2001) });
    const { res } = await runTool(h, w.mgr1, "set_knowledge_must", { page_id: p, must: true });
    expect(errOf({ res })).toEqual({ isError: true, status: 409, code: "E-KNW-061" });
    expect(await h.row(p)).toMatchObject({ is_must: false });
  });

  it("K1534-API-046 失敗：DB の書き込みが落ちると create_knowledge_page は isError・503 E-PAGE-003 をそのまま返し、ページは増えない（道具は口を呼び直さない＝calls は 1 回）", async () => {
    const w = await makeWorld(h, "K1534 落ちる");
    const before = await pagesOf(w.co.tenantId);
    const restore = await breakWrites(h, "knowledge_pages", w.co.tenantId);
    try {
      const { res, calls } = await runTool(h, w.mem1, "create_knowledge_page", { shelf: "me", title: "落ちる" });
      expect(calls.length).toBe(1);
      expect(errOf({ res })).toEqual({ isError: true, status: 503, code: "E-PAGE-003" });
    } finally {
      await restore();
    }
    expect(await pagesOf(w.co.tenantId)).toBe(before);
  });
});
