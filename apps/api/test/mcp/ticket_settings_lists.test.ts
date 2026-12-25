// v1.0.5 K-1540「MCP の道具（M14b・15 個）：チケットの設定 2（段・優先・節目）」の単体の試験（MCP の口と API と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1540-API-…）は 11_tickets/K-1540.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人（切る段）が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める道具の形（決め D-191.5・D-191.6・D-191.7・mcp-tools.md の M14b・土台は K-1516 の types.ts の McpTool）:
//   道具のファイル apps/api/src/mcp/tools/ticket_settings_lists.ts の `export const tools: readonly McpTool[]` に 15 個。道具は今の口を中で呼ぶだけで判定を別に持たない
//   段   list_ticket_stages（listTicketStages）・create_ticket_stage・update_ticket_stage・delete_ticket_stage・reorder_ticket_stages
//   優先 list_ticket_priorities（listTicketPriorities）・create_ticket_priority・update_ticket_priority・delete_ticket_priority・reorder_ticket_priorities
//   節目 list_ticket_milestones（listTicketMilestones）・create_ticket_milestone・update_ticket_milestone・delete_ticket_milestone・reorder_ticket_milestones
//   読む 3 つ＝まとまり settings_read・readOnly。書く 12＝settings_write。消す 3 つだけ destructive。card は null
//   run：id は道の params.id、消すの move_to・clear は問い合わせ（clear は true の時だけ "true"）、ほかは体。id・move_to・並びの id は渡したまま（前後の空白は K-1516 の checkInput が外す＝PM14 の決め P5・道具は整えない）
//   答えは K-1516 の toResult(口の答え, ctx.openLink("/"))。2xx でなく体に detail（物）が在れば structuredContent に detail を足し、ticket_count が在れば本文に「（使っているチケット：N 枚）」を足す
// 入力の形の誤り（必須・型・enum・知らない欄）は K-1516 の土台が口を呼ぶ前に isError「入力を直してください：<欄>…」で返す。字数・uuid・日付の誤りは口の 422
import { describe, expect, it } from "vitest";
import {
  A,
  B,
  DELETES,
  NAMES,
  READS,
  auditsOf,
  call,
  def,
  fresh,
  idOf,
  kit,
  prios,
  runDirect,
  s,
  stages,
  ticketWith,
  toolCalls,
  toolDefs,
  useKit,
} from "./ticket_settings_lists.kit.js";

useKit();

const U = "0B8E0E1C-1D2E-4F5A-9B6C-7D8E9F0A1B2C";
const u = U.toLowerCase();

describe("道具の形（tools/list と道具のファイル）", () => {
  it("K1540-API-001 tools/list にこの 15 個がちょうど在り、読む 3 つだけ readOnlyHint true・消す 3 つだけ destructiveHint true・openWorldHint false・title が在る・カードの印（_meta.ui）が無い", async () => {
    const listed = (await (await kit()).list(A.admin)).filter((t) => t.name in NAMES);
    expect(listed.map((t) => t.name).sort()).toEqual(Object.keys(NAMES).sort());
    for (const t of listed) {
      expect([t.name, t.annotations.readOnlyHint]).toEqual([t.name, READS.includes(t.name)]);
      expect([t.name, t.annotations.destructiveHint]).toEqual([t.name, DELETES.includes(t.name)]);
      expect(t.annotations.openWorldHint).toBe(false);
      expect(t.title.trim().length).toBeGreaterThan(0);
      expect(t._meta?.["ui"]).toBeUndefined();
    }
  });
  it("K1540-API-002 道具のファイル：名前は表の 15 個・operationIds はちょうど [契約の operationId]・まとまりは読む 3 つが settings_read で書く 12 が settings_write・readOnly と destructive が表どおり・card は null", async () => {
    const defs = await toolDefs();
    expect(defs.map((t) => t.name)).toEqual(Object.keys(NAMES));
    for (const t of defs) {
      expect([t.name, [...t.operationIds]]).toEqual([t.name, [NAMES[t.name]]]);
      expect([t.name, t.group]).toEqual([t.name, READS.includes(t.name) ? "settings_read" : "settings_write"]);
      expect([t.name, t.readOnly, t.destructive]).toEqual([t.name, READS.includes(t.name), DELETES.includes(t.name)]);
      expect(t.card).toBeNull();
    }
  });
  it("K1540-API-003 引数の形（inputSchema）：読む 3 つは properties 空・必須・型・色と印の並びが契約と同じ・15 個とも additionalProperties false", async () => {
    const p = async (n: string) => (await def(n)).inputSchema;
    for (const n of READS) expect((await p(n)).properties).toEqual({});
    const cs = await p("create_ticket_stage");
    expect([...(cs.required ?? [])].sort()).toEqual(["color_key", "name"]);
    // 選べる色 16（K-1620・契約の COLOR_KEYS と同じ並び）
    expect(cs.properties["color_key"]!["enum"]).toEqual([
      "gray",
      "brown",
      "red",
      "coral",
      "orange",
      "amber",
      "sage",
      "green",
      "teal",
      "teal-light",
      "blue",
      "indigo",
      "violet",
      "lavender",
      "plum",
      "pink",
    ]);
    expect(cs.properties["name"]!["type"]).toBe("string");
    expect((await p("update_ticket_stage")).required).toEqual(["id"]);
    expect((await p("delete_ticket_stage")).required).toEqual(["id"]);
    expect((await p("reorder_ticket_stages")).required).toEqual(["stage_ids"]);
    expect((await p("reorder_ticket_stages")).properties["stage_ids"]!["type"]).toBe("array");
    const cp = await p("create_ticket_priority");
    expect([...(cp.required ?? [])].sort()).toEqual(["color_key", "dir", "name"]);
    expect(cp.properties["dir"]!["enum"]).toEqual(["up2", "up", "flat", "down"]);
    // 優先度は 16 と、今の版だけ受ける前の名前 danger・neutral（口が red・gray にして保存する）
    expect(cp.properties["color_key"]!["enum"]).toEqual([
      "gray",
      "brown",
      "red",
      "coral",
      "orange",
      "amber",
      "sage",
      "green",
      "teal",
      "teal-light",
      "blue",
      "indigo",
      "violet",
      "lavender",
      "plum",
      "pink",
      "danger",
      "neutral",
    ]);
    expect(cp.properties["reason_required"]!["type"]).toBe("boolean");
    expect(Object.keys((await p("update_ticket_priority")).properties).sort()).toEqual([
      "color_key",
      "dir",
      "id",
      "name",
      "reason_required",
    ]);
    expect(Object.keys((await p("delete_ticket_priority")).properties).sort()).toEqual(["id", "move_to"]);
    const cm = await p("create_ticket_milestone");
    expect([...(cm.required ?? [])].sort()).toEqual(["due_on", "name"]);
    expect(Object.keys(cm.properties).sort()).toEqual(["color_key", "description", "due_on", "name"]);
    const dm = await p("delete_ticket_milestone");
    expect(Object.keys(dm.properties).sort()).toEqual(["clear", "id", "move_to"]);
    expect(dm.properties["clear"]!["type"]).toBe("boolean");
    expect((await p("reorder_ticket_milestones")).required).toEqual(["milestone_ids"]);
    for (const t of await toolDefs()) {
      expect([t.name, t.inputSchema["type"], t.inputSchema["additionalProperties"]]).toEqual([t.name, "object", false]);
      // 識別子の欄は checkInput に任せる印として description に「uuid」（PM14 の決め P13 の足し）
      const props = (t.inputSchema.properties ?? {}) as Record<string, Record<string, unknown>>;
      for (const k of ["id", "move_to", "stage_ids", "priority_ids", "milestone_ids"].filter((x) => x in props))
        expect(String(props[k]!["description"] ?? ""), `${t.name}.${k}`).toMatch(/uuid/i);
    }
  });
  it("K1540-API-004 説明：15 個とも title と description が空でない・消す 3 つの description に「戻せない」・優先と節目の消すに move_to・節目の消すに clear・足すの description に字数の上限（20 字・40 字）", async () => {
    for (const t of await toolDefs()) {
      expect([t.name, t.title.trim().length > 0, t.description.trim().length > 10]).toEqual([t.name, true, true]);
    }
    for (const n of DELETES) expect((await def(n)).description).toMatch(/戻せない/);
    expect((await def("delete_ticket_priority")).description).toMatch(/move_to/);
    expect((await def("delete_ticket_milestone")).description).toMatch(/move_to/);
    expect((await def("delete_ticket_milestone")).description).toMatch(/clear/);
    expect((await def("create_ticket_stage")).description).toMatch(/20 字/);
    expect((await def("create_ticket_priority")).description).toMatch(/20 字/);
    expect((await def("create_ticket_milestone")).description).toMatch(/40 字/);
  });
  it("K1540-API-005 run の要求（偽の口で直に）：どの道具も口を 1 回だけ・自分の operationId で呼ぶ・id は params（渡したまま・道具は整えない＝P5）・move_to と clear=true は query・clear false は出さない・並びの id も渡したまま・ほかは体（id を体に入れない）", async () => {
    const one = async (name: string, input: Record<string, unknown>) => {
      const r = await runDirect(name, input);
      expect([name, r.calls.length, r.calls[0]![0]]).toEqual([name, 1, NAMES[name]]);
      return r.calls[0]![1] ?? {};
    };
    expect(await one("update_ticket_stage", { id: u, name: "作業中" })).toEqual({
      params: { id: u },
      body: { name: "作業中" },
    });
    expect(await one("update_ticket_priority", { id: U })).toEqual({ params: { id: U }, body: {} });
    expect(await one("delete_ticket_stage", { id: U })).toEqual({ params: { id: U } });
    expect(await one("delete_ticket_priority", { id: u, move_to: U })).toEqual({
      params: { id: u },
      query: { move_to: U },
    });
    expect(await one("delete_ticket_milestone", { id: u, clear: true })).toEqual({
      params: { id: u },
      query: { clear: "true" },
    });
    expect(await one("delete_ticket_milestone", { id: u, clear: false })).toEqual({ params: { id: u } });
    expect(await one("reorder_ticket_priorities", { priority_ids: [U, u] })).toEqual({
      body: { priority_ids: [U, u] },
    });
    expect(await one("create_ticket_milestone", { name: "締め", due_on: "2026-12-25", description: null })).toEqual({
      body: { name: "締め", due_on: "2026-12-25", description: null },
    });
    for (const n of READS) expect(await one(n, {})).toEqual({});
  });
  it("K1540-API-006 run の答え（偽の口で直に）：2xx は structuredContent が口の体のまま・409 で体に detail が在れば structuredContent に status・code・detail と本文に「（使っているチケット：2 枚）」・detail の無い 403 は status と code だけ", async () => {
    const okBody = { data: { id: u, moved: 0 } };
    const ok = (await runDirect("delete_ticket_priority", { id: u }, { status: 200, body: okBody })).result;
    expect([ok.isError ?? false, ok.structuredContent]).toEqual([false, okBody]);
    const used = (
      await runDirect(
        "delete_ticket_stage",
        { id: u },
        { status: 409, body: { error: "conflict", code: "E-STG-005", detail: { ticket_count: 2 } } },
      )
    ).result;
    expect(used.isError).toBe(true);
    expect(used.structuredContent).toEqual({ status: 409, code: "E-STG-005", detail: { ticket_count: 2 } });
    expect(used.content[0]!.text).toContain("（使っているチケット：2 枚）");
    const no = (
      await runDirect(
        "create_ticket_stage",
        { name: "x", color_key: "teal" },
        { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } },
      )
    ).result;
    expect(no.structuredContent).toEqual({ status: 403, code: "FORBIDDEN" });
    expect(no.content[0]!.text).toBe("この操作をする権限がありません");
  });
});

describe("段（状態）の道具", () => {
  it("K1540-API-007 list_ticket_stages：structuredContent.data が口 GET /ticket_stages と同じ（鍵 6・並びの順）・設定の edit を持たない人も読める・別の会社の段は出ない", async () => {
    const r = await call(A.admin, "list_ticket_stages");
    expect(r.isError).toBe(false);
    expect(r.data).toEqual(await stages(A));
    const m = await call(A.member, "list_ticket_stages");
    expect(m.isError).toBe(false);
    expect((m.data as { id: string }[]).map((x) => x.id)).toEqual((await stages(A)).map((x) => x.id));
    const theirs = new Set((await stages(B)).map((x) => x.id));
    expect((r.data as { id: string }[]).some((x) => theirs.has(x.id))).toBe(false);
  });
  it("K1540-API-008 create_ticket_stage：data は足した段（鍵 6）・口の読み直しに在り完了が最後・口の証跡 ticket_stage.create（本人）と道具の記録 mcp.tool_call（本人・target は道具の名前・via claude・operations [createTicketStage 201]）が 1 行ずつ", async () => {
    const w = await fresh();
    const r = await call(w.admin, "create_ticket_stage", { name: "見直し", color_key: "plum" });
    expect(r.isError).toBe(false);
    const made = r.data as { id: string };
    expect(Object.keys(made).sort()).toEqual(["color_key", "id", "key", "lock", "name", "position"]);
    const now = await stages(w);
    expect(now.find((x) => x.id === made.id)!.name).toBe("見直し");
    expect(now[now.length - 1]!.key).toBe("done");
    expect(
      (await auditsOf(w, "ticket_stages"))
        .filter((x) => x.action === "ticket_stage.create")
        .map((x) => x.actor_member_id),
    ).toEqual([w.admin.id]);
    const tc = await toolCalls(w);
    expect(tc).toHaveLength(1);
    expect([tc[0]!.actor_member_id, tc[0]!.target_id]).toEqual([w.admin.id, "create_ticket_stage"]);
    expect(tc[0]!.payload["via"]).toBe("claude");
    expect(tc[0]!.payload["operations"]).toEqual([{ operation_id: "createTicketStage", status: 201 }]);
  });
  it("K1540-API-009 create_ticket_stage の断り：21 字の名前は口の 422（本文に name）・16 色の外（danger）は口を呼ばず「入力を直してください：color_key」・同じ名前は 409 E-STG-001・どれも isError で段は増えず道具の記録も無い", async () => {
    const w = await fresh();
    const n0 = (await stages(w)).length;
    const long = await call(w.admin, "create_ticket_stage", { name: "あ".repeat(21), color_key: "teal" });
    expect([long.isError, long.status, long.code]).toEqual([true, 422, "VALIDATION_ERROR"]);
    expect(long.text).toContain("name");
    const tone = await call(w.admin, "create_ticket_stage", { name: "色違い", color_key: "danger" });
    expect(tone.isError).toBe(true);
    expect(tone.text).toMatch(/^入力を直してください：.*color_key/);
    const dup = await call(w.admin, "create_ticket_stage", { name: "作業中", color_key: "teal" });
    expect([dup.isError, dup.status, dup.code]).toEqual([true, 409, "E-STG-001"]);
    expect((await stages(w)).length).toBe(n0);
    expect(await toolCalls(w)).toHaveLength(0);
  });
  it("K1540-API-010 update_ticket_stage：色だけ送ると色だけ変わり名前は「作業中」のまま・道具の記録 operations [updateTicketStage 200]", async () => {
    const w = await fresh();
    const id = idOf(await stages(w), "doing");
    const r = await call(w.admin, "update_ticket_stage", { id, color_key: "coral" });
    expect(r.isError).toBe(false);
    const after = (await stages(w)).find((x) => x.id === id)!;
    expect([after.name, after.color_key]).toEqual(["作業中", "coral"]);
    expect((await toolCalls(w)).map((x) => x.payload["operations"])).toEqual([
      [{ operation_id: "updateTicketStage", status: 200 }],
    ]);
  });
  it("K1540-API-011 update_ticket_stage の断り：id だけ（直す欄なし）は口の 422（本文に body）・id が uuid でない（doing）は 422・無い id は 404 E-PAGE-001「見つかりません」・仕組みの段（実行中）の名前は 409 E-STG-004", async () => {
    const w = await fresh();
    const empty = await call(w.admin, "update_ticket_stage", { id: idOf(await stages(w), "doing") });
    expect([empty.isError, empty.status, empty.code]).toEqual([true, 422, "VALIDATION_ERROR"]);
    expect(empty.text).toContain("body");
    expect((await call(w.admin, "update_ticket_stage", { id: "doing", name: "x" })).status).toBe(422);
    const none = await call(w.admin, "update_ticket_stage", { id: "00000000-0000-4000-8000-000000000000", name: "x" });
    expect([none.isError, none.status, none.code]).toEqual([true, 404, "E-PAGE-001"]);
    expect(none.text).toMatch(/^見つかりません/);
    const sys = await call(w.admin, "update_ticket_stage", { id: idOf(await stages(w), "running"), name: "動かす" });
    expect([sys.status, sys.code]).toEqual([409, "E-STG-004"]);
  });
  it("K1540-API-012 delete_ticket_stage：使っていない段は data { id }・口の読みから消える・口の証跡 ticket_stage.delete", async () => {
    const w = await fresh();
    const id = (
      (await call(w.admin, "create_ticket_stage", { name: "消す段", color_key: "sage" })).data as { id: string }
    ).id;
    const r = await call(w.admin, "delete_ticket_stage", { id });
    expect(r.isError).toBe(false);
    expect(r.data).toEqual({ id });
    expect((await stages(w)).some((x) => x.id === id)).toBe(false);
    expect((await auditsOf(w, "ticket_stages")).map((x) => x.action)).toContain("ticket_stage.delete");
  });
  it("K1540-API-013 delete_ticket_stage の断り：使っているチケットが 2 枚の段は 409 E-STG-005・structuredContent.detail.ticket_count 2・本文に「2 枚」・未着手と完了は 409 E-STG-003・どれも消えない", async () => {
    const w = await fresh();
    const doing = idOf(await stages(w), "doing");
    await ticketWith(w, { stage: doing });
    await ticketWith(w, { stage: doing });
    const used = await call(w.admin, "delete_ticket_stage", { id: doing });
    expect([used.isError, used.status, used.code]).toEqual([true, 409, "E-STG-005"]);
    expect(used.sc["detail"]).toEqual({ ticket_count: 2 });
    expect(used.text).toContain("（使っているチケット：2 枚）");
    for (const key of ["todo", "done"]) {
      const r = await call(w.admin, "delete_ticket_stage", { id: idOf(await stages(w), key) });
      expect([key, r.status, r.code]).toEqual([key, 409, "E-STG-003"]);
    }
    expect((await stages(w)).some((x) => x.id === doing)).toBe(true);
  });
  it("K1540-API-014 reorder_ticket_stages：渡した順になり口の読み直しも同じ・1 つ足りない並びは 409 E-STG-006 で何も変わらない", async () => {
    const w = await fresh();
    const now = (await stages(w)).map((x) => x.id);
    const swapped = [now[0]!, now[2]!, now[1]!, ...now.slice(3)];
    const r = await call(w.admin, "reorder_ticket_stages", { stage_ids: swapped });
    expect(r.isError).toBe(false);
    expect((r.data as { id: string }[]).map((x) => x.id)).toEqual(swapped);
    expect((await stages(w)).map((x) => x.id)).toEqual(swapped);
    const short = await call(w.admin, "reorder_ticket_stages", { stage_ids: swapped.slice(1) });
    expect([short.status, short.code]).toEqual([409, "E-STG-006"]);
    expect((await stages(w)).map((x) => x.id)).toEqual(swapped);
  });
  it("K1540-API-015 段を書く 4 つの道具は、設定の edit を持たない人（チケットは書ける）には 403 FORBIDDEN「この操作をする権限がありません」・段も証跡も前のまま・道具の記録も無い", async () => {
    const w = await fresh();
    const before = await stages(w);
    const a0 = (await auditsOf(w, "ticket_stages")).length;
    const doing = idOf(before, "doing");
    const rs = [
      await call(w.member, "create_ticket_stage", { name: "権限なし", color_key: "teal" }),
      await call(w.member, "update_ticket_stage", { id: doing, name: "権限なし" }),
      await call(w.member, "delete_ticket_stage", { id: doing }),
      await call(w.member, "reorder_ticket_stages", { stage_ids: before.map((x) => x.id) }),
    ];
    for (const r of rs) {
      expect([r.isError, r.status, r.code]).toEqual([true, 403, "FORBIDDEN"]);
      expect(r.text).toBe("この操作をする権限がありません");
    }
    expect(await stages(w)).toEqual(before);
    expect(await auditsOf(w, "ticket_stages")).toHaveLength(a0);
    expect(await toolCalls(w)).toHaveLength(0);
  });
});

describe("優先度の道具", () => {
  it("K1540-API-016 list_ticket_priorities：data が口 GET /ticket_priorities と同じ（鍵 9）・edit を持つ人は ticket_count が数・持たない人は null", async () => {
    const w = await fresh();
    await ticketWith(w, { priority: "high" });
    const r = await call(w.admin, "list_ticket_priorities");
    expect(r.isError).toBe(false);
    expect(r.data).toEqual(await prios(w));
    expect((r.data as { key: string; ticket_count: number | null }[]).find((x) => x.key === "high")!.ticket_count).toBe(
      1,
    );
    const m = await call(w.member, "list_ticket_priorities");
    expect((m.data as { ticket_count: number | null }[]).every((x) => x.ticket_count === null)).toBe(true);
  });
  it("K1540-API-017 create_ticket_priority：名前・色（前の名前 danger は red で保存・K-1620）・印・理由の必須が入る・key はサーバーが決め high・mid・low でない・口の証跡 ticket_priority.create（本人）", async () => {
    const w = await fresh();
    const r = await call(w.admin, "create_ticket_priority", {
      name: "最優先",
      color_key: "danger",
      dir: "up2",
      reason_required: true,
    });
    expect(r.isError).toBe(false);
    const made = r.data as {
      id: string;
      key: string;
      name: string;
      color_key: string;
      dir: string;
      reason_required: boolean;
    };
    expect([made.name, made.color_key, made.dir, made.reason_required]).toEqual(["最優先", "red", "up2", true]);
    expect(["high", "mid", "low"]).not.toContain(made.key);
    expect((await prios(w)).some((x) => x.id === made.id)).toBe(true);
    expect(
      (await auditsOf(w, "ticket_priorities"))
        .filter((x) => x.action === "ticket_priority.create")
        .map((x) => x.actor_member_id),
    ).toEqual([w.admin.id]);
  });
  it("K1540-API-018 create_ticket_priority の断り：印 up3 は口を呼ばず「入力を直してください：dir」・知らない引数 key は「入力を直してください：key」（黙って落とさない）・9 段目は 409 E-PRI-002・段は 8 のまま", async () => {
    const w = await fresh();
    const bad = await call(w.admin, "create_ticket_priority", { name: "印違い", color_key: "teal", dir: "up3" });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/^入力を直してください：.*dir/);
    const extra = await call(w.admin, "create_ticket_priority", {
      name: "鍵つき",
      color_key: "teal",
      dir: "up",
      key: "x",
    });
    expect(extra.isError).toBe(true);
    expect(extra.text).toMatch(/^入力を直してください：.*key/);
    for (let i = (await prios(w)).length; i < 8; i++) {
      const r = await call(w.admin, "create_ticket_priority", { name: `段${i}`, color_key: "teal", dir: "flat" });
      expect(r.isError).toBe(false);
    }
    const ninth = await call(w.admin, "create_ticket_priority", { name: "九つ目", color_key: "teal", dir: "flat" });
    expect([ninth.status, ninth.code]).toEqual([409, "E-PRI-002"]);
    expect((await prios(w)).length).toBe(8);
  });
  it("K1540-API-019 update_ticket_priority：高を理由の必須にでき口の読み直しも true・既定の段（中）を理由の必須にすると 409 E-PRI-007 で false のまま", async () => {
    const w = await fresh();
    const high = idOf(await prios(w), "high");
    const r = await call(w.admin, "update_ticket_priority", { id: high, reason_required: true });
    expect(r.isError).toBe(false);
    expect((await prios(w)).find((x) => x.id === high)!.reason_required).toBe(true);
    const mid = idOf(await prios(w), "mid");
    const d = await call(w.admin, "update_ticket_priority", { id: mid, reason_required: true });
    expect([d.status, d.code]).toEqual([409, "E-PRI-007"]);
    expect((await prios(w)).find((x) => x.id === mid)!.reason_required).toBe(false);
  });
  it("K1540-API-020 delete_ticket_priority：使っていない低は data { id, moved: 0 }・読みから消える／既定の段（中）は 409 E-PRI-003 で消えない", async () => {
    const w = await fresh();
    const low = idOf(await prios(w), "low");
    const r = await call(w.admin, "delete_ticket_priority", { id: low });
    expect(r.isError).toBe(false);
    expect(r.data).toEqual({ id: low, moved: 0 });
    expect((await prios(w)).some((x) => x.id === low)).toBe(false);
    const mid = idOf(await prios(w), "mid");
    const d = await call(w.admin, "delete_ticket_priority", { id: mid });
    expect([d.status, d.code]).toEqual([409, "E-PRI-003"]);
    expect((await prios(w)).some((x) => x.id === mid)).toBe(true);
  });
  it("K1540-API-021 delete_ticket_priority の移す先：使っている 2 枚で move_to 無しは 409 E-PRI-005（detail.ticket_count 2）・中へ移すと data { id, moved: 2 } でチケットの優先は mid・道具の記録 operations [deleteTicketPriority 200]", async () => {
    const w = await fresh();
    const t1 = await ticketWith(w, { priority: "low" });
    await ticketWith(w, { priority: "low" });
    const low = idOf(await prios(w), "low");
    const mid = idOf(await prios(w), "mid");
    const no = await call(w.admin, "delete_ticket_priority", { id: low });
    expect([no.status, no.code]).toEqual([409, "E-PRI-005"]);
    expect(no.sc["detail"]).toEqual({ ticket_count: 2 });
    const r = await call(w.admin, "delete_ticket_priority", { id: low, move_to: mid });
    expect(r.isError).toBe(false);
    expect(r.data).toEqual({ id: low, moved: 2 });
    expect(await s.one("select priority as id from tickets where id = $1", [t1])).toBe("mid");
    expect((await toolCalls(w)).map((x) => x.payload["operations"])).toEqual([
      [{ operation_id: "deleteTicketPriority", status: 200 }],
    ]);
  });
  it("K1540-API-022 delete_ticket_priority の移す先が使えない：自分を move_to にすると 409 E-PRI-006・move_to が uuid でない（中）と口の 422（本文に move_to）・どちらも消えない", async () => {
    const w = await fresh();
    const high = idOf(await prios(w), "high");
    await ticketWith(w, { priority: "high" });
    const self = await call(w.admin, "delete_ticket_priority", { id: high, move_to: high });
    expect([self.status, self.code]).toEqual([409, "E-PRI-006"]);
    const bad = await call(w.admin, "delete_ticket_priority", { id: high, move_to: "中" });
    expect(bad.status).toBe(422);
    expect(bad.text).toContain("move_to");
    expect((await prios(w)).some((x) => x.id === high)).toBe(true);
  });
  it("K1540-API-023 reorder_ticket_priorities：逆順を渡すと読み直しも逆順・重なる並びは 409 E-PRI-004 で何も変わらない", async () => {
    const w = await fresh();
    const rev = (await prios(w)).map((x) => x.id).reverse();
    const r = await call(w.admin, "reorder_ticket_priorities", { priority_ids: rev });
    expect(r.isError).toBe(false);
    expect((await prios(w)).map((x) => x.id)).toEqual(rev);
    const dup = await call(w.admin, "reorder_ticket_priorities", { priority_ids: [rev[0]!, rev[0]!, rev[1]!] });
    expect([dup.status, dup.code]).toEqual([409, "E-PRI-004"]);
    expect((await prios(w)).map((x) => x.id)).toEqual(rev);
  });
  it("K1540-API-024 優先度を書く 4 つの道具は、設定の edit を持たない人には 403 FORBIDDEN・何も変わらない", async () => {
    const w = await fresh();
    const before = await prios(w);
    const high = idOf(before, "high");
    const rs = [
      await call(w.member, "create_ticket_priority", { name: "権限なし", color_key: "teal", dir: "up" }),
      await call(w.member, "update_ticket_priority", { id: high, name: "権限なし" }),
      await call(w.member, "delete_ticket_priority", { id: high }),
      await call(w.member, "reorder_ticket_priorities", { priority_ids: before.map((x) => x.id) }),
    ];
    for (const r of rs) expect([r.isError, r.status, r.code]).toEqual([true, 403, "FORBIDDEN"]);
    expect(await prios(w)).toEqual(before);
  });
});
