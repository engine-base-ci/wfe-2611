// v1.0.5 K-1540「MCP の道具（M14b・15 個）：チケットの設定 2（段・優先・節目）」の単体の試験（MCP の口と API と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1540-API-…）は 11_tickets/K-1540.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人（切る段）が書き、実装する人は変えない。実装の前に流して赤を確かめない。
//
// 試験が決める道具の形（決め D-191.5・D-191.6・D-191.7・mcp-tools.md の M14b）:
//   道具のファイル apps/api/src/mcp/tools/ticket_settings_lists.ts の `tools`（K-1516 の道具の型）に 15 個。道具は今の口を中で呼ぶだけで判定を別に持たない
//   段   list_ticket_stages（listTicketStages）・create_ticket_stage・update_ticket_stage・delete_ticket_stage・reorder_ticket_stages
//   優先 list_ticket_priorities（listTicketPriorities）・create_ticket_priority・update_ticket_priority・delete_ticket_priority・reorder_ticket_priorities
//   節目 list_ticket_milestones（listTicketMilestones）・create_ticket_milestone・update_ticket_milestone・delete_ticket_milestone・reorder_ticket_milestones
//   読む 3 つ＝まとまり「設定の読み」・readOnly。書く 12＝まとまり「設定の変更」。消す 3 つだけ destructive。カードは無し
//   引数 id は道の :id、消すの move_to・clear は問い合わせ（clear は true の時だけ clear=true）、ほかは体。id・move_to・並びの id は前後の空白を落とし小文字にして渡す
//   id が無い・字でない時は口を呼ばず 422 VALIDATION_ERROR（欄 id）
//
// 土台（K-1516 が作る・名前は K-1516 の md が正）：apps/api/test/mcp/mcp.harness.ts の mcpOn(f)
//   call(who, 道具の名前, 引数) → { isError, status, code, data, body, text }（口の答えの状態コード・code・data・体をそのまま運ぶ。プランで閉じた時は status 403・code "E-MCP-PLAN"・text に「いまのプランでは使えません」）
//   list(who) → tools/list の道具（name・description・inputSchema・annotations）
//   setGroup(tenantId, まとまり, open) → その会社のプランのまとまりを閉じる・開ける（K-1517 の持ち方）
//   audits(tenantId, target_type) → 証跡の行 { action, actor_member_id, by_claude }（by_claude は「本人（Claude から）」の印）
// 土台のファイルと道具のファイルは準備（beforeAll）で読まない（実装の前の smoke で準備ごと落とさない・leaf-hooks.ts と同じ訳）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  A,
  B,
  DELETES,
  NAMES,
  OPENAPI,
  READ_GROUP,
  READS,
  WRITE_GROUP,
  auditCount,
  call,
  def,
  field,
  fresh,
  idOf,
  mcp,
  prios,
  s,
  stages,
  ticketWith,
  toolDefs,
  useKit,
  type Row,
} from "./ticket_settings_lists.kit.js";

useKit();

describe("道具の形（tools/list と道具のファイル）", () => {
  it("K1540-API-001 tools/list にこの 15 個がちょうど在り、読む 3 つだけ readOnlyHint true・消す 3 つだけ destructiveHint true・カードの印（_meta.ui）が無い", async () => {
    const listed = (await (await mcp()).list(A.admin)).filter((t) => t.name in NAMES);
    expect(listed.map((t) => t.name).sort()).toEqual(Object.keys(NAMES).sort());
    for (const t of listed) {
      expect(t.annotations?.readOnlyHint === true).toBe(READS.includes(t.name));
      expect(t.annotations?.destructiveHint === true).toBe(DELETES.includes(t.name));
      expect(t._meta?.["ui"]).toBeUndefined();
    }
    const defs = await toolDefs();
    expect(defs.map((t) => t.name).sort()).toEqual(Object.keys(NAMES).sort());
  });
  it("K1540-API-002 道具ごとの呼ぶ口（op）が契約の operationId・まとまりは読む 3 つが「設定の読み」で書く 12 が「設定の変更」・card は null", async () => {
    for (const t of await toolDefs()) {
      expect(t.op).toBe(NAMES[t.name]);
      expect(t.group).toBe(READS.includes(t.name) ? READ_GROUP : WRITE_GROUP);
      expect(t.readOnly).toBe(READS.includes(t.name));
      expect(t.destructive).toBe(DELETES.includes(t.name));
      expect(t.card ?? null).toBeNull();
    }
  });
  it("K1540-API-003 引数の形（inputSchema）：必須・色と印の値の並び・字数の上限・uuid・日付が契約と同じ・知らない引数を許さない（additionalProperties false）", async () => {
    const yaml = readFileSync(OPENAPI, "utf8");
    const p = async (n: string) => (await def(n)).inputSchema;
    expect((await p("list_ticket_stages")).properties ?? {}).toEqual({});
    const cs = await p("create_ticket_stage");
    expect(cs.required?.sort()).toEqual(["color_key", "name"]);
    expect(cs.properties!["color_key"]!["enum"]).toEqual([
      "indigo",
      "teal",
      "amber",
      "coral",
      "sage",
      "plum",
      "lavender",
      "teal-light",
    ]);
    expect(cs.properties!["name"]!["maxLength"]).toBe(20);
    expect(cs["additionalProperties"]).toBe(false);
    const us = await p("update_ticket_stage");
    expect(us.required).toEqual(["id"]);
    expect(us.properties!["id"]!["format"]).toBe("uuid");
    expect((await p("reorder_ticket_stages")).required).toEqual(["stage_ids"]);
    const cp = await p("create_ticket_priority");
    expect(cp.required?.sort()).toEqual(["color_key", "dir", "name"]);
    expect(cp.properties!["dir"]!["enum"]).toEqual(["up2", "up", "flat", "down"]);
    expect(cp.properties!["color_key"]!["enum"]).toEqual([
      "danger",
      "neutral",
      "indigo",
      "teal",
      "amber",
      "coral",
      "sage",
      "plum",
      "lavender",
      "teal-light",
    ]);
    expect(cp.properties!["reason_required"]!["type"]).toBe("boolean");
    expect(Object.keys((await p("delete_ticket_priority")).properties!).sort()).toEqual(["id", "move_to"]);
    const cm = await p("create_ticket_milestone");
    expect(cm.required?.sort()).toEqual(["due_on", "name"]);
    expect(cm.properties!["name"]!["maxLength"]).toBe(40);
    expect(cm.properties!["due_on"]!["format"]).toBe("date");
    expect(cm.properties!["description"]!["maxLength"]).toBe(500);
    const dm = await p("delete_ticket_milestone");
    expect(Object.keys(dm.properties!).sort()).toEqual(["clear", "id", "move_to"]);
    expect(dm.properties!["clear"]!["type"]).toBe("boolean");
    expect((await p("reorder_ticket_milestones")).required).toEqual(["milestone_ids"]);
    for (const t of await toolDefs()) expect(t.inputSchema["additionalProperties"]).toBe(false);
    // 契約の側の上限が道具と同じ字であること（契約を変えたら道具も変える）
    expect(yaml).toMatch(/TicketMilestoneCreateInput:[\s\S]*?maxLength: 40/);
  });
  it("K1540-API-004 説明（description）：15 個とも空でない日本語・消す 3 つは「戻せない」と使っている時の扱い（段は消せない・優先と節目は移す先）を書く", async () => {
    for (const t of await toolDefs()) expect(t.description.trim().length).toBeGreaterThan(10);
    expect((await def("delete_ticket_stage")).description).toMatch(/戻せない/);
    expect((await def("delete_ticket_stage")).description).toMatch(/使っているチケット/);
    expect((await def("delete_ticket_priority")).description).toMatch(/move_to/);
    expect((await def("delete_ticket_milestone")).description).toMatch(/move_to/);
    expect((await def("delete_ticket_milestone")).description).toMatch(/clear/);
    for (const n of DELETES) expect((await def(n)).description).toMatch(/戻せない/);
  });
  it("K1540-API-005 引数 → 口の要求（request）：id は道・消すの move_to と clear=true は問い合わせ・ほかは体・id と move_to と並びの id は前後の空白を落とし小文字・clear が false なら問い合わせに出さない・id が無い・字でないは invalid id", async () => {
    const U = "0B8E0E1C-1D2E-4F5A-9B6C-7D8E9F0A1B2C";
    const u = U.toLowerCase();
    expect((await def("update_ticket_stage")).request({ id: ` ${U}\t`, name: "作業中" })).toEqual({
      params: { id: u },
      body: { name: "作業中" },
    });
    expect((await def("delete_ticket_priority")).request({ id: U, move_to: ` ${U} ` })).toEqual({
      params: { id: u },
      query: { move_to: u },
    });
    expect((await def("delete_ticket_milestone")).request({ id: u, clear: true })).toEqual({
      params: { id: u },
      query: { clear: "true" },
    });
    expect((await def("delete_ticket_milestone")).request({ id: u, clear: false })).toEqual({ params: { id: u } });
    expect((await def("reorder_ticket_priorities")).request({ priority_ids: [U, ` ${U}`] })).toEqual({
      body: { priority_ids: [u, u] },
    });
    expect((await def("create_ticket_milestone")).request({ name: "締め", due_on: "2026-12-25" })).toEqual({
      body: { name: "締め", due_on: "2026-12-25" },
    });
    for (const n of [
      "update_ticket_stage",
      "delete_ticket_stage",
      "update_ticket_priority",
      "delete_ticket_milestone",
    ]) {
      expect((await def(n)).request({ name: "x" })).toEqual({ invalid: "id" });
      expect((await def(n)).request({ id: 5 })).toEqual({ invalid: "id" });
    }
  });
});

describe("段（状態）の道具", () => {
  it("K1540-API-006 list_ticket_stages：答えの data が口 GET /ticket_stages と同じ（鍵 6・並びの順）・設定の edit を持たない人も読める・別の会社の段は出ない", async () => {
    const r = await call(A.admin, "list_ticket_stages");
    expect(r.isError).toBe(false);
    expect(r.status).toBe(200);
    expect(r.data).toEqual(await stages(A));
    const m = await call(A.member, "list_ticket_stages");
    expect(m.status).toBe(200);
    expect((m.data as Row[]).map((x) => x.id)).toEqual((await stages(A)).map((x) => x.id));
    const theirs = new Set((await stages(B)).map((x) => x.id));
    expect((r.data as Row[]).some((x) => theirs.has(x.id))).toBe(false);
  });
  it("K1540-API-007 create_ticket_stage：201・data は足した段（鍵 6・終わりの段の直前）・口で読み直すと在る・証跡 ticket_stage.create が 1 行で、操作した人は本人・Claude からの印つき", async () => {
    const w = await fresh();
    const r = await call(w.admin, "create_ticket_stage", { name: "見直し", color_key: "plum" });
    expect(r.isError).toBe(false);
    expect(r.status).toBe(201);
    const made = r.data as Row;
    expect(Object.keys(made).sort()).toEqual(["color_key", "id", "key", "lock", "name", "position"]);
    const now = await stages(w);
    expect(now.find((x) => x.id === made.id)!.name).toBe("見直し");
    expect(now[now.length - 1]!.key).toBe("done");
    const rows = (await (await mcp()).audits(w.tenantId, "ticket_stages")).filter(
      (x) => x.action === "ticket_stage.create",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.actor_member_id).toBe(w.admin.id);
    expect(rows[0]!.by_claude).toBe(true);
  });
  it("K1540-API-008 create_ticket_stage の断り：21 字の名前は 422 VALIDATION_ERROR（欄 name）・8 色の外は 422（欄 color_key）・同じ名前は 409 E-STG-001・どれも isError で段は増えない", async () => {
    const w = await fresh();
    const n0 = (await stages(w)).length;
    const long = await call(w.admin, "create_ticket_stage", { name: "あ".repeat(21), color_key: "teal" });
    expect([long.isError, long.status, long.code, field(long)]).toEqual([true, 422, "VALIDATION_ERROR", "name"]);
    const tone = await call(w.admin, "create_ticket_stage", { name: "色違い", color_key: "danger" });
    expect([tone.isError, tone.status, field(tone)]).toEqual([true, 422, "color_key"]);
    const dup = await call(w.admin, "create_ticket_stage", { name: "作業中", color_key: "teal" });
    expect([dup.isError, dup.status, dup.code]).toEqual([true, 409, "E-STG-001"]);
    expect((await stages(w)).length).toBe(n0);
  });
  it("K1540-API-009 update_ticket_stage：id は道へ・送った欄だけ変わる（色だけ送ると名前はそのまま）・証跡 ticket_stage.update が Claude からの印つき", async () => {
    const w = await fresh();
    const id = idOf(await stages(w), "doing");
    const r = await call(w.admin, "update_ticket_stage", { id, color_key: "coral" });
    expect([r.isError, r.status]).toEqual([false, 200]);
    const after = (await stages(w)).find((x) => x.id === id)!;
    expect([after.name, after.color_key]).toEqual(["作業中", "coral"]);
    const rows = (await (await mcp()).audits(w.tenantId, "ticket_stages")).filter(
      (x) => x.action === "ticket_stage.update",
    );
    expect(rows.map((x) => [x.actor_member_id, x.by_claude])).toEqual([[w.admin.id, true]]);
  });
  it("K1540-API-010 update_ticket_stage の断り：id だけ（直す欄なし）は 422（欄 body）・id が uuid でないは 422・無い id は 404 E-PAGE-001（体に field・details が無い）・仕組みの段の名前を変えると 409 E-STG-004", async () => {
    const w = await fresh();
    const empty = await call(w.admin, "update_ticket_stage", { id: idOf(await stages(w), "doing") });
    expect([empty.status, empty.code, field(empty)]).toEqual([422, "VALIDATION_ERROR", "body"]);
    expect((await call(w.admin, "update_ticket_stage", { id: "doing", name: "x" })).status).toBe(422);
    const none = await call(w.admin, "update_ticket_stage", { id: "00000000-0000-4000-8000-000000000000", name: "x" });
    expect([none.isError, none.status, none.code]).toEqual([true, 404, "E-PAGE-001"]);
    expect("field" in none.body || "details" in none.body).toBe(false);
    const sys = await call(w.admin, "update_ticket_stage", { id: idOf(await stages(w), "running"), name: "動かす" });
    expect([sys.status, sys.code]).toEqual([409, "E-STG-004"]);
  });
  it("K1540-API-011 delete_ticket_stage：使っていない段は 200・data { id }・口の読みから消える・証跡 ticket_stage.delete が Claude からの印つき", async () => {
    const w = await fresh();
    const id = ((await call(w.admin, "create_ticket_stage", { name: "消す段", color_key: "sage" })).data as Row).id;
    const r = await call(w.admin, "delete_ticket_stage", { id });
    expect([r.isError, r.status]).toEqual([false, 200]);
    expect(r.data).toEqual({ id });
    expect((await stages(w)).some((x) => x.id === id)).toBe(false);
    const rows = (await (await mcp()).audits(w.tenantId, "ticket_stages")).filter(
      (x) => x.action === "ticket_stage.delete",
    );
    expect(rows.map((x) => x.by_claude)).toEqual([true]);
  });
  it("K1540-API-012 delete_ticket_stage の断り：使っているチケットが在る段は 409 E-STG-005・body.detail.ticket_count が枚数・始め（未着手）と終わり（完了）は 409 E-STG-003・どれも消えない", async () => {
    const w = await fresh();
    const doing = idOf(await stages(w), "doing");
    await ticketWith(w, { stage: doing });
    await ticketWith(w, { stage: doing });
    const used = await call(w.admin, "delete_ticket_stage", { id: doing });
    expect([used.isError, used.status, used.code]).toEqual([true, 409, "E-STG-005"]);
    expect((used.body["detail"] as { ticket_count: number }).ticket_count).toBe(2);
    for (const key of ["todo", "done"]) {
      const r = await call(w.admin, "delete_ticket_stage", { id: idOf(await stages(w), key) });
      expect([r.status, r.code]).toEqual([409, "E-STG-003"]);
    }
    expect((await stages(w)).some((x) => x.id === doing)).toBe(true);
  });
  it("K1540-API-013 reorder_ticket_stages：渡した順になり口の読み直しも同じ・並びが今と合わない（1 つ足りない）は 409 E-STG-006 で何も変わらない", async () => {
    const w = await fresh();
    const now = (await stages(w)).map((x) => x.id);
    const swapped = [now[0]!, now[2]!, now[1]!, ...now.slice(3)];
    const r = await call(w.admin, "reorder_ticket_stages", { stage_ids: swapped });
    expect([r.isError, r.status]).toEqual([false, 200]);
    expect((r.data as Row[]).map((x) => x.id)).toEqual(swapped);
    expect((await stages(w)).map((x) => x.id)).toEqual(swapped);
    const short = await call(w.admin, "reorder_ticket_stages", { stage_ids: swapped.slice(1) });
    expect([short.status, short.code]).toEqual([409, "E-STG-006"]);
    expect((await stages(w)).map((x) => x.id)).toEqual(swapped);
  });
  it("K1540-API-014 段を書く 4 つの道具は、設定の edit を持たない人（チケットは書ける）には 403 FORBIDDEN・何も変わらず証跡も増えない", async () => {
    const w = await fresh();
    const before = await stages(w);
    const a0 = await auditCount(w);
    const doing = idOf(before, "doing");
    const rs = [
      await call(w.member, "create_ticket_stage", { name: "権限なし", color_key: "teal" }),
      await call(w.member, "update_ticket_stage", { id: doing, name: "権限なし" }),
      await call(w.member, "delete_ticket_stage", { id: doing }),
      await call(w.member, "reorder_ticket_stages", { stage_ids: before.map((x) => x.id) }),
    ];
    for (const r of rs) expect([r.isError, r.status, r.code]).toEqual([true, 403, "FORBIDDEN"]);
    expect(await stages(w)).toEqual(before);
    expect(await auditCount(w)).toBe(a0);
  });
});

describe("優先度の道具", () => {
  it("K1540-API-015 list_ticket_priorities：data が口 GET /ticket_priorities と同じ（鍵 9）・edit を持つ人は ticket_count が数・持たない人は null", async () => {
    const w = await fresh();
    await ticketWith(w, { priority: "high" });
    const r = await call(w.admin, "list_ticket_priorities");
    expect([r.isError, r.status]).toEqual([false, 200]);
    expect(r.data).toEqual(await prios(w));
    expect((r.data as Row[]).find((x) => x.key === "high")!.ticket_count).toBe(1);
    const m = await call(w.member, "list_ticket_priorities");
    expect(m.status).toBe(200);
    expect((m.data as Row[]).every((x) => x.ticket_count === null)).toBe(true);
  });
  it("K1540-API-016 create_ticket_priority：201・名前・色・印・理由の必須が入る・key はサーバーが決める・証跡 ticket_priority.create が Claude からの印つき", async () => {
    const w = await fresh();
    const r = await call(w.admin, "create_ticket_priority", {
      name: "最優先",
      color_key: "danger",
      dir: "up2",
      reason_required: true,
    });
    expect([r.isError, r.status]).toEqual([false, 201]);
    const made = r.data as Row;
    expect([made.name, made.color_key, made.dir, made.reason_required]).toEqual(["最優先", "danger", "up2", true]);
    expect(["high", "mid", "low"]).not.toContain(made.key);
    expect((await prios(w)).some((x) => x.id === made.id)).toBe(true);
    const rows = (await (await mcp()).audits(w.tenantId, "ticket_priorities")).filter(
      (x) => x.action === "ticket_priority.create",
    );
    expect(rows.map((x) => [x.actor_member_id, x.by_claude])).toEqual([[w.admin.id, true]]);
  });
  it("K1540-API-017 create_ticket_priority の断り：印が 4 つの外は 422（欄 dir）・知らない引数 key は 422（黙って落とさない）・9 段目は 409 E-PRI-002・どれも段は増えない", async () => {
    const w = await fresh();
    const bad = await call(w.admin, "create_ticket_priority", { name: "印違い", color_key: "teal", dir: "up3" });
    expect([bad.status, bad.code, field(bad)]).toEqual([422, "VALIDATION_ERROR", "dir"]);
    const extra = await call(w.admin, "create_ticket_priority", {
      name: "鍵つき",
      color_key: "teal",
      dir: "up",
      key: "x",
    });
    expect([extra.isError, extra.status]).toEqual([true, 422]);
    for (let i = (await prios(w)).length; i < 8; i++)
      expect(
        (await call(w.admin, "create_ticket_priority", { name: `段${i}`, color_key: "teal", dir: "flat" })).status,
      ).toBe(201);
    const ninth = await call(w.admin, "create_ticket_priority", { name: "九つ目", color_key: "teal", dir: "flat" });
    expect([ninth.status, ninth.code]).toEqual([409, "E-PRI-002"]);
    expect((await prios(w)).length).toBe(8);
  });
  it("K1540-API-018 update_ticket_priority：理由の必須を true にでき口の読み直しで同じ・既定の段（中）を理由の必須にすると 409 E-PRI-007 で変わらない", async () => {
    const w = await fresh();
    const high = idOf(await prios(w), "high");
    const r = await call(w.admin, "update_ticket_priority", { id: high, reason_required: true });
    expect([r.isError, r.status]).toEqual([false, 200]);
    expect((await prios(w)).find((x) => x.id === high)!.reason_required).toBe(true);
    const mid = idOf(await prios(w), "mid");
    const d = await call(w.admin, "update_ticket_priority", { id: mid, reason_required: true });
    expect([d.status, d.code]).toEqual([409, "E-PRI-007"]);
    expect((await prios(w)).find((x) => x.id === mid)!.reason_required).toBe(false);
  });
  it("K1540-API-019 delete_ticket_priority：使っていない段は 200 { id, moved: 0 }・既定の段（中）は 409 E-PRI-003 で消えない", async () => {
    const w = await fresh();
    const low = idOf(await prios(w), "low");
    const r = await call(w.admin, "delete_ticket_priority", { id: low });
    expect([r.isError, r.status]).toEqual([false, 200]);
    expect(r.data).toEqual({ id: low, moved: 0 });
    expect((await prios(w)).some((x) => x.id === low)).toBe(false);
    const mid = idOf(await prios(w), "mid");
    const d = await call(w.admin, "delete_ticket_priority", { id: mid });
    expect([d.status, d.code]).toEqual([409, "E-PRI-003"]);
  });
  it("K1540-API-020 delete_ticket_priority の移す先：使っている段に move_to が無いと 409 E-PRI-005（detail.ticket_count）・move_to を渡すと 200 { moved: 枚数 } でチケットは移る・証跡 ticket_priority.delete が Claude からの印つき", async () => {
    const w = await fresh();
    const t1 = await ticketWith(w, { priority: "low" });
    await ticketWith(w, { priority: "low" });
    const low = idOf(await prios(w), "low");
    const mid = idOf(await prios(w), "mid");
    const no = await call(w.admin, "delete_ticket_priority", { id: low });
    expect([no.status, no.code]).toEqual([409, "E-PRI-005"]);
    expect((no.body["detail"] as { ticket_count: number }).ticket_count).toBe(2);
    const r = await call(w.admin, "delete_ticket_priority", { id: low, move_to: mid });
    expect([r.isError, r.status]).toEqual([false, 200]);
    expect(r.data).toEqual({ id: low, moved: 2 });
    expect(await s.one("select priority as id from tickets where id = $1", [t1])).toBe("mid");
    const rows = (await (await mcp()).audits(w.tenantId, "ticket_priorities")).filter(
      (x) => x.action === "ticket_priority.delete",
    );
    expect(rows.map((x) => x.by_claude)).toEqual([true]);
  });
  it("K1540-API-021 delete_ticket_priority の移す先が使えない：自分を move_to にすると 409 E-PRI-006・move_to が uuid でないと 422（欄 move_to）・どちらも消えない", async () => {
    const w = await fresh();
    const high = idOf(await prios(w), "high");
    await ticketWith(w, { priority: "high" });
    const self = await call(w.admin, "delete_ticket_priority", { id: high, move_to: high });
    expect([self.status, self.code]).toEqual([409, "E-PRI-006"]);
    const bad = await call(w.admin, "delete_ticket_priority", { id: high, move_to: "中" });
    expect([bad.status, field(bad)]).toEqual([422, "move_to"]);
    expect((await prios(w)).some((x) => x.id === high)).toBe(true);
  });
  it("K1540-API-022 reorder_ticket_priorities：渡した順になる・並びが今と合わない（重なる）は 409 E-PRI-004 で何も変わらない", async () => {
    const w = await fresh();
    const now = (await prios(w)).map((x) => x.id);
    const rev = [...now].reverse();
    const r = await call(w.admin, "reorder_ticket_priorities", { priority_ids: rev });
    expect([r.isError, r.status]).toEqual([false, 200]);
    expect((await prios(w)).map((x) => x.id)).toEqual(rev);
    const dup = await call(w.admin, "reorder_ticket_priorities", { priority_ids: [rev[0]!, rev[0]!, rev[1]!] });
    expect([dup.status, dup.code]).toEqual([409, "E-PRI-004"]);
    expect((await prios(w)).map((x) => x.id)).toEqual(rev);
  });
  it("K1540-API-023 優先度を書く 4 つの道具は、設定の edit を持たない人には 403 FORBIDDEN・何も変わらない", async () => {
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
