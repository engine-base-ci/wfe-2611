// K-1534「MCP の道具（M9・21 個）：ナレッジ」のフォルダ・共有・上げる頼みの道具 6 個の試験（本物の DB・本物の口の入口・偽のログイン）。
//   行 ID は K1534-API-050〜061（11_tickets/K-1534.md の表と 1 対 1）。道具は ctx.call を 1 回呼び、口の答えをそのまま返す。
//   書いた結果は別の読み（DB の行を admin で）で確かめる（R-044）。頼みの承認・断りは道具に無い（Kaname で・answer=ce184b1a0f0d ①）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { setupKnowledge } from "../features/F9/knowledge.harness.js";
import { makeWorld, num, requestRow, requestRows, seedRequest } from "../features/F9/knowledge.requests-kit.js";
import { dataOf, errOf, runTool } from "./tools-knowledge.kit.js";

const h = setupKnowledge();

const folderRow = async (id: string): Promise<Record<string, unknown> | undefined> =>
  (await h.admin.query("select * from knowledge_folders where id = $1", [id])).rows[0];
const foldersOf = (tenantId: string): Promise<number> =>
  num(h, "select count(*) as n from knowledge_folders where tenant_id = $1 and deleted_at is null", [tenantId]);

describe("K-1534 ナレッジのフォルダ・共有・上げる頼みの道具", () => {
  it("K1534-API-050 create_knowledge_folder：shelf・group_id・parent_folder_id・name を体にそのまま入れて createKnowledgeFolder を 1 回。グループの棚にフォルダの行が 1 つできる（scope は営業・名前・親なし）", async () => {
    const w = await makeWorld(h, "K1534 フォルダを作る");
    const { res, calls, reply } = await runTool(h, w.mgr1, "create_knowledge_folder", {
      shelf: "group",
      group_id: w.g1,
      name: "手順",
    });
    expect(calls).toEqual([
      { op: "createKnowledgeFolder", req: { body: { shelf: "group", group_id: w.g1, name: "手順" } } },
    ]);
    const id = dataOf({ res, reply })["id"] as string;
    expect(await folderRow(id)).toMatchObject({
      scope_id: w.g1,
      name: "手順",
      parent_folder_id: null,
      deleted_at: null,
    });
  });

  it("K1534-API-051 create_knowledge_folder の断り：同じ場所に同じ名前は isError・409 E-KNW-020・メンバーがグループの棚に作ると 403 FORBIDDEN。フォルダは増えない", async () => {
    const w = await makeWorld(h, "K1534 フォルダを作るの断り");
    await h.folder({ scope: w.g1, owner: w.mgr1, name: "手順" });
    const before = await foldersOf(w.co.tenantId);
    expect(
      errOf(await runTool(h, w.mgr1, "create_knowledge_folder", { shelf: "group", group_id: w.g1, name: "手順" })),
    ).toEqual({ isError: true, status: 409, code: "E-KNW-020" });
    expect(
      errOf(await runTool(h, w.mem1, "create_knowledge_folder", { shelf: "group", group_id: w.g1, name: "別" })),
    ).toEqual({ isError: true, status: 403, code: "FORBIDDEN" });
    expect(await foldersOf(w.co.tenantId)).toBe(before);
  });

  it("K1534-API-052 update_knowledge_folder：folder_id は道の id・name・parent_folder_id・position は渡した欄だけ体に入れて updateKnowledgeFolder を 1 回。名前が変わる", async () => {
    const w = await makeWorld(h, "K1534 フォルダを直す");
    const f = await h.folder({ scope: w.g1, owner: w.mgr1, name: "手順" });
    const { res, calls } = await runTool(h, w.mgr1, "update_knowledge_folder", {
      folder_id: f,
      name: "営業の手順",
    });
    expect(calls).toEqual([{ op: "updateKnowledgeFolder", req: { params: { id: f }, body: { name: "営業の手順" } } }]);
    expect(res.isError).toBeFalsy();
    expect(await folderRow(f)).toMatchObject({ name: "営業の手順" });
  });

  it("K1534-API-053 update_knowledge_folder の断り：自分の下へ動かすと isError・409 E-KNW-022・親は変わらない", async () => {
    const w = await makeWorld(h, "K1534 フォルダを直すの断り");
    const f = await h.folder({ scope: w.g1, owner: w.mgr1, name: "手順" });
    const { res } = await runTool(h, w.mgr1, "update_knowledge_folder", { folder_id: f, parent_folder_id: f });
    expect(errOf({ res })).toEqual({ isError: true, status: 409, code: "E-KNW-022" });
    expect(await folderRow(f)).toMatchObject({ parent_folder_id: null });
  });

  it("K1534-API-054 delete_knowledge_folder：folder_id を道の id にして deleteKnowledgeFolder を 1 回（体なし）。空のフォルダに消した印（deleted_at）が付く", async () => {
    const w = await makeWorld(h, "K1534 フォルダを消す");
    const f = await h.folder({ scope: w.g1, owner: w.mgr1, name: "空" });
    const { res, calls } = await runTool(h, w.mgr1, "delete_knowledge_folder", { folder_id: f });
    expect(calls).toEqual([{ op: "deleteKnowledgeFolder", req: { params: { id: f } } }]);
    expect(res.isError).toBeFalsy();
    expect((await folderRow(f))!["deleted_at"]).not.toBeNull();
  });

  it("K1534-API-055 delete_knowledge_folder の断り：中にページがあるフォルダは isError・409 E-KNW-024・フォルダもページも残る", async () => {
    const w = await makeWorld(h, "K1534 フォルダを消すの断り");
    const f = await h.folder({ scope: w.g1, owner: w.mgr1, name: "中あり" });
    const p = await h.page({ scope: w.g1, owner: w.mgr1, folder: f });
    const { res } = await runTool(h, w.mgr1, "delete_knowledge_folder", { folder_id: f });
    expect(errOf({ res })).toEqual({ isError: true, status: 409, code: "E-KNW-024" });
    expect((await folderRow(f))!["deleted_at"]).toBeNull();
    expect((await h.row(p))!["deleted_at"]).toBeNull();
  });

  it("K1534-API-056 set_knowledge_shares：page_id・group_ids・message を体にそのまま入れて setKnowledgeShares を 1 回。共有の頼みの行が 1 つできる（kind share・state pending・元は営業・先は受託開発・頼んだ人は呼んだ人）", async () => {
    const w = await makeWorld(h, "K1534 共有する");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    const { res, calls } = await runTool(h, w.mgr1, "set_knowledge_shares", {
      page_id: p,
      group_ids: [w.g2],
      message: "使ってください",
    });
    expect(calls).toEqual([
      { op: "setKnowledgeShares", req: { body: { page_id: p, group_ids: [w.g2], message: "使ってください" } } },
    ]);
    expect(res.isError).toBeFalsy();
    const rows = await requestRows(h, w);
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({
      kind: "share",
      state: "pending",
      page_id: p,
      from_scope_id: w.g1,
      to_scope_id: w.g2,
      requested_by: w.mgr1.id,
    });
  });

  it("K1534-API-057 set_knowledge_shares の断り：会社の棚のページは isError・409 E-KNW-121・メンバーは 403 FORBIDDEN。頼みはできない", async () => {
    const w = await makeWorld(h, "K1534 共有するの断り");
    const co = await h.page({ scope: w.co.rootScope, owner: w.boss });
    expect(errOf(await runTool(h, w.boss, "set_knowledge_shares", { page_id: co, group_ids: [w.g2] }))).toEqual({
      isError: true,
      status: 409,
      code: "E-KNW-121",
    });
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    expect(errOf(await runTool(h, w.mem1, "set_knowledge_shares", { page_id: p, group_ids: [w.g2] }))).toEqual({
      isError: true,
      status: 403,
      code: "FORBIDDEN",
    });
    expect((await requestRows(h, w)).length).toBe(0);
  });

  it("K1534-API-058 request_knowledge_raise：page_id は道の id・group_id・folder_id・message は渡した欄だけ体に入れて requestKnowledgeRaise を 1 回（何も渡さなければ体は {}）。グループのページを会社へ上げる頼みの行ができる（kind raise・state pending・先は会社のいちばん上）。ページは営業の棚のまま", async () => {
    const w = await makeWorld(h, "K1534 上げる");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    const { res, calls, reply } = await runTool(h, w.mgr1, "request_knowledge_raise", { page_id: p });
    expect(calls).toEqual([{ op: "requestKnowledgeRaise", req: { params: { id: p }, body: {} } }]);
    const id = dataOf({ res, reply })["id"] as string;
    expect(await requestRow(h, id)).toMatchObject({
      kind: "raise",
      state: "pending",
      page_id: p,
      to_scope_id: w.co.rootScope,
      requested_by: w.mgr1.id,
    });
    expect(await h.row(p)).toMatchObject({ scope_id: w.g1 });
  });

  it("K1534-API-059 request_knowledge_raise の断り：会社の棚のページは isError・409 E-KNW-100・頼みはできない", async () => {
    const w = await makeWorld(h, "K1534 上げるの断り");
    const co = await h.page({ scope: w.co.rootScope, owner: w.boss });
    const { res } = await runTool(h, w.boss, "request_knowledge_raise", { page_id: co });
    expect(errOf({ res })).toEqual({ isError: true, status: 409, code: "E-KNW-100" });
    expect((await requestRows(h, w)).length).toBe(0);
  });

  it("K1534-API-060 withdraw_knowledge_request：request_id を道の id にして withdrawKnowledgeRequest を 1 回（体なし）。承認待ちの頼みが取り下げ済み（state withdrawn）になる", async () => {
    const w = await makeWorld(h, "K1534 取り下げる");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    const r = await seedRequest(h, w, { page: p, fromScope: w.g1, toScope: w.co.rootScope, by: w.mgr1 });
    const { res, calls, reply } = await runTool(h, w.mgr1, "withdraw_knowledge_request", { request_id: r });
    expect(calls).toEqual([{ op: "withdrawKnowledgeRequest", req: { params: { id: r } } }]);
    expect(dataOf({ res, reply })).toMatchObject({ id: r, state: "withdrawn" });
    expect(await requestRow(h, r)).toMatchObject({ state: "withdrawn" });
  });

  it("K1534-API-061 withdraw_knowledge_request の断り：もう決まった頼み（承認済み）と、続けて 2 回目の取り下げは isError・409 E-KNW-104。頼んだ人でない人：承認する管理者は 403 FORBIDDEN・頼みの見えない別のグループの人は 404 NOT_FOUND（口の答えのまま・頼みの state は変わらない）", async () => {
    const w = await makeWorld(h, "K1534 取り下げるの断り");
    const p = await h.page({ scope: w.g1, owner: w.mgr1 });
    const done = await seedRequest(h, w, {
      page: p,
      fromScope: w.g1,
      toScope: w.co.rootScope,
      by: w.mgr1,
      state: "approved",
      decidedBy: w.boss,
    });
    expect(errOf(await runTool(h, w.mgr1, "withdraw_knowledge_request", { request_id: done }))).toEqual({
      isError: true,
      status: 409,
      code: "E-KNW-104",
    });
    expect(await requestRow(h, done)).toMatchObject({ state: "approved" });
    const q = await h.page({ scope: w.g1, owner: w.mgr1, title: "2 回目" });
    const r = await seedRequest(h, w, { page: q, fromScope: w.g1, toScope: w.co.rootScope, by: w.mgr1 });
    await runTool(h, w.mgr1, "withdraw_knowledge_request", { request_id: r });
    expect(errOf(await runTool(h, w.mgr1, "withdraw_knowledge_request", { request_id: r }))).toEqual({
      isError: true,
      status: 409,
      code: "E-KNW-104",
    });
    const s = await seedRequest(h, w, { page: q, fromScope: w.g1, toScope: w.co.rootScope, by: w.mgr1 });
    expect(errOf(await runTool(h, w.boss, "withdraw_knowledge_request", { request_id: s }))).toEqual({
      isError: true,
      status: 403,
      code: "FORBIDDEN",
    });
    expect(errOf(await runTool(h, w.mem2, "withdraw_knowledge_request", { request_id: s }))).toEqual({
      isError: true,
      status: 404,
      code: "NOT_FOUND",
    });
    expect(await requestRow(h, s)).toMatchObject({ state: "pending" });
  });
});
