// v1.0.5 K-1540 の試験の 2 枚目（節目の道具と、15 個に共通の守り・プラン・記録・失敗）。1 枚目 ticket_settings_lists.test.ts の頭の注が道具の形の約束。
// テストの名前の頭の行 ID（K1540-API-…）は 11_tickets/K-1540.md の表の行に 1 対 1 で結ぶ。テストは切る段が書き、実装する人は変えない。
import { describe, expect, it } from "vitest";
import {
  A,
  B,
  NAMES,
  NOWHERE,
  READS,
  WRITES,
  addMile,
  auditCount,
  auditsOf,
  call,
  fresh,
  idOf,
  kit,
  miles,
  prios,
  s,
  stages,
  ticketWith,
  toolCalls,
  useKit,
  type McpReply,
} from "./ticket_settings_lists.kit.js";

useKit();

const READ_TEXT = "いまのプランでは使えません（設定の読み）";
const WRITE_TEXT = "いまのプランでは使えません（設定の変更）";

describe("節目の道具", () => {
  it("K1540-API-025 list_ticket_milestones：data が口 GET /ticket_milestones と同じ（鍵 6）・edit を持つ人は ticket_count が数・持たない人は null", async () => {
    const w = await fresh();
    const m1 = await addMile(w, "12 月の締め");
    await ticketWith(w, { milestone: m1 });
    const r = await call(w.admin, "list_ticket_milestones");
    expect(r.isError).toBe(false);
    expect(r.data).toEqual(await miles(w));
    expect((r.data as { id: string; ticket_count: number | null }[]).find((x) => x.id === m1)!.ticket_count).toBe(1);
    const m = await call(w.member, "list_ticket_milestones");
    expect((m.data as { ticket_count: number | null }[]).every((x) => x.ticket_count === null)).toBe(true);
  });
  it("K1540-API-026 create_ticket_milestone：名前・期日が入り、説明を渡さなければ null・最後に入る・口の証跡 ticket_milestone.create（本人）", async () => {
    const w = await fresh();
    await addMile(w, "先のマイルストーン");
    const r = await call(w.admin, "create_ticket_milestone", { name: "1 月の締め", due_on: "2027-01-29" });
    expect(r.isError).toBe(false);
    const made = r.data as { id: string; name: string; due_on: string; description: string | null };
    expect([made.name, made.due_on, made.description]).toEqual(["1 月の締め", "2027-01-29", null]);
    const now = await miles(w);
    expect(now[now.length - 1]!.id).toBe(made.id);
    expect(
      (await auditsOf(w, "ticket_milestones"))
        .filter((x) => x.action === "ticket_milestone.create")
        .map((x) => x.actor_member_id),
    ).toEqual([w.admin.id, w.admin.id]);
  });
  it("K1540-API-027 create_ticket_milestone の断り：期日 2026-02-30 は口の 422（本文に due_on）・41 字の名前は口の 422（本文に name）・同じ名前は 409 E-MIL-001・どれも増えない", async () => {
    const w = await fresh();
    await addMile(w, "締め");
    const n0 = (await miles(w)).length;
    const day = await call(w.admin, "create_ticket_milestone", { name: "日違い", due_on: "2026-02-30" });
    expect([day.isError, day.status]).toEqual([true, 422]);
    expect(day.text).toContain("due_on");
    const long = await call(w.admin, "create_ticket_milestone", { name: "あ".repeat(41), due_on: "2026-12-25" });
    expect(long.status).toBe(422);
    expect(long.text).toContain("name");
    const dup = await call(w.admin, "create_ticket_milestone", { name: "締め", due_on: "2026-12-25" });
    expect([dup.status, dup.code]).toEqual([409, "E-MIL-001"]);
    expect((await miles(w)).length).toBe(n0);
  });
  it("K1540-API-028 update_ticket_milestone：期日と説明が変わり名前はそのまま・説明に null を渡すと消える", async () => {
    const w = await fresh();
    const id = await addMile(w, "締め");
    const r = await call(w.admin, "update_ticket_milestone", { id, due_on: "2026-12-26", description: "請求の前" });
    expect(r.isError).toBe(false);
    let row = (await miles(w)).find((x) => x.id === id)!;
    expect([row.name, row.due_on, row.description]).toEqual(["締め", "2026-12-26", "請求の前"]);
    expect((await call(w.admin, "update_ticket_milestone", { id, description: null })).isError).toBe(false);
    row = (await miles(w)).find((x) => x.id === id)!;
    expect(row.description).toBeNull();
  });
  it("K1540-API-029 delete_ticket_milestone：使っていない節目は data { id, moved: 0 }・口の読みから消える", async () => {
    const w = await fresh();
    const id = await addMile(w, "消すマイルストーン");
    const r = await call(w.admin, "delete_ticket_milestone", { id });
    expect(r.isError).toBe(false);
    expect(r.data).toEqual({ id, moved: 0 });
    expect((await miles(w)).some((x) => x.id === id)).toBe(false);
  });
  it("K1540-API-030 delete_ticket_milestone の使っている節目：どうするか無しは 409 E-MIL-004（detail.ticket_count 1・本文に「1 枚」）・move_to で data { id, moved: 1 } とチケットは移す先・clear true でチケットの節目は null", async () => {
    const w = await fresh();
    const a = await addMile(w, "マイルストーンあ");
    const b = await addMile(w, "マイルストーンい");
    const c = await addMile(w, "マイルストーンう");
    const t1 = await ticketWith(w, { milestone: a });
    const t2 = await ticketWith(w, { milestone: c });
    const no = await call(w.admin, "delete_ticket_milestone", { id: a });
    expect([no.status, no.code]).toEqual([409, "E-MIL-004"]);
    expect(no.sc["detail"]).toEqual({ ticket_count: 1 });
    expect(no.text).toContain("（使っているチケット：1 枚）");
    const mv = await call(w.admin, "delete_ticket_milestone", { id: a, move_to: b });
    expect(mv.isError).toBe(false);
    expect(mv.data).toEqual({ id: a, moved: 1 });
    expect(await s.one("select milestone_id as id from tickets where id = $1", [t1])).toBe(b);
    const cl = await call(w.admin, "delete_ticket_milestone", { id: c, clear: true });
    expect(cl.isError).toBe(false);
    const left = await s.f.admin.query<{ m: string | null }>("select milestone_id as m from tickets where id = $1", [
      t2,
    ]);
    expect(left.rows[0]!.m).toBeNull();
  });
  it("K1540-API-031 delete_ticket_milestone の揺れ：move_to と clear true を両方は口の 422（本文に move_to）・clear false は渡さないのと同じ（使っていれば 409 E-MIL-004）・どちらも消えない", async () => {
    const w = await fresh();
    const a = await addMile(w, "マイルストーンあ");
    const b = await addMile(w, "マイルストーンい");
    await ticketWith(w, { milestone: a });
    const both = await call(w.admin, "delete_ticket_milestone", { id: a, move_to: b, clear: true });
    expect(both.status).toBe(422);
    expect(both.text).toContain("move_to");
    const off = await call(w.admin, "delete_ticket_milestone", { id: a, clear: false });
    expect([off.status, off.code]).toEqual([409, "E-MIL-004"]);
    expect((await miles(w)).some((x) => x.id === a)).toBe(true);
  });
  it("K1540-API-032 reorder_ticket_milestones：渡した順になる・別の会社の節目を混ぜると 409 E-MIL-003 で何も変わらない", async () => {
    const w = await fresh();
    const a = await addMile(w, "マイルストーンあ");
    const b = await addMile(w, "マイルストーンい");
    const r = await call(w.admin, "reorder_ticket_milestones", { milestone_ids: [b, a] });
    expect(r.isError).toBe(false);
    expect((await miles(w)).map((x) => x.id)).toEqual([b, a]);
    const other = await addMile(B, `よそのマイルストーン ${Math.random().toString(36).slice(2, 6)}`);
    const mixed = await call(w.admin, "reorder_ticket_milestones", { milestone_ids: [b, a, other] });
    expect([mixed.status, mixed.code]).toEqual([409, "E-MIL-003"]);
    expect((await miles(w)).map((x) => x.id)).toEqual([b, a]);
  });
  it("K1540-API-033 節目を書く 4 つの道具は、設定の edit を持たない人には 403 FORBIDDEN・何も変わらない", async () => {
    const w = await fresh();
    const id = await addMile(w, "マイルストーン");
    const before = await miles(w);
    const rs = [
      await call(w.member, "create_ticket_milestone", { name: "権限なし", due_on: "2026-12-25" }),
      await call(w.member, "update_ticket_milestone", { id, name: "権限なし" }),
      await call(w.member, "delete_ticket_milestone", { id }),
      await call(w.member, "reorder_ticket_milestones", { milestone_ids: [id] }),
    ];
    for (const r of rs) expect([r.isError, r.status, r.code]).toEqual([true, 403, "FORBIDDEN"]);
    expect(await miles(w)).toEqual(before);
  });
});

describe("守り・プラン・記録・失敗（15 個に共通）", () => {
  it("K1540-API-034 別の会社の物：A の管理者が B の段・優先・節目の id で直す・消すと 404 E-PAGE-001・B の物は変わらない", async () => {
    const theirStage = idOf(await stages(B), "doing");
    const theirPrio = idOf(await prios(B), "high");
    const theirMile = await addMile(B, `よそ ${Math.random().toString(36).slice(2, 6)}`);
    const rs = [
      await call(A.admin, "update_ticket_stage", { id: theirStage, name: "のっとり" }),
      await call(A.admin, "delete_ticket_stage", { id: theirStage }),
      await call(A.admin, "update_ticket_priority", { id: theirPrio, name: "のっとり" }),
      await call(A.admin, "delete_ticket_priority", { id: theirPrio }),
      await call(A.admin, "update_ticket_milestone", { id: theirMile, name: "のっとり" }),
      await call(A.admin, "delete_ticket_milestone", { id: theirMile }),
    ];
    for (const r of rs) expect([r.isError, r.status, r.code]).toEqual([true, 404, "E-PAGE-001"]);
    expect((await stages(B)).find((x) => x.id === theirStage)!.name).toBe("作業中");
    expect((await prios(B)).find((x) => x.id === theirPrio)!.name).not.toBe("のっとり");
    expect((await miles(B)).some((x) => x.id === theirMile)).toBe(true);
  });
  it("K1540-API-035 既定のプラン（何も閉じていない）では読む 3 つも書く道具も呼べる（本文にプランの断りが無い）", async () => {
    const w = await fresh();
    for (const n of READS) expect([n, (await call(w.admin, n)).isError]).toEqual([n, false]);
    const st = await call(w.admin, "create_ticket_stage", { name: "既定", color_key: "teal" });
    expect(st.isError).toBe(false);
    expect(st.text).not.toContain("いまのプランでは使えません");
  });
  it("K1540-API-036 プランが settings_write を閉じた会社：書く 12 は isError「いまのプランでは使えません（設定の変更）」で口を呼ばない（段・優先・節目・証跡・道具の記録は前のまま）・読む 3 つはそのまま使える", async () => {
    const w = await fresh();
    const k = await kit();
    const before = { st: await stages(w), pr: await prios(w), mi: await miles(w) };
    const a0 = await auditCount(w);
    const doing = idOf(before.st, "doing");
    const high = idOf(before.pr, "high");
    const args: Record<string, Record<string, unknown>> = {
      create_ticket_stage: { name: "閉じた", color_key: "teal" },
      update_ticket_stage: { id: doing, name: "閉じた" },
      delete_ticket_stage: { id: doing },
      reorder_ticket_stages: { stage_ids: before.st.map((x) => x.id) },
      create_ticket_priority: { name: "閉じた", color_key: "teal", dir: "up" },
      update_ticket_priority: { id: high, name: "閉じた" },
      delete_ticket_priority: { id: high },
      reorder_ticket_priorities: { priority_ids: before.pr.map((x) => x.id) },
      create_ticket_milestone: { name: "閉じた", due_on: "2026-12-25" },
      update_ticket_milestone: { id: NOWHERE, name: "閉じた" },
      delete_ticket_milestone: { id: NOWHERE },
      reorder_ticket_milestones: { milestone_ids: [NOWHERE] },
    };
    expect(Object.keys(args).sort()).toEqual([...WRITES].sort());
    k.setGroup(w.tenantId, "settings_write", false);
    try {
      for (const n of WRITES) {
        const r = await call(w.admin, n, args[n]!);
        expect([n, r.isError, r.text]).toEqual([n, true, WRITE_TEXT]);
      }
      for (const n of READS) expect([n, (await call(w.admin, n)).isError]).toEqual([n, false]);
    } finally {
      k.setGroup(w.tenantId, "settings_write", true);
    }
    expect(await stages(w)).toEqual(before.st);
    expect(await prios(w)).toEqual(before.pr);
    expect(await miles(w)).toEqual(before.mi);
    expect(await auditCount(w)).toBe(a0);
  });
  it("K1540-API-037 プランが settings_read を閉じた会社：読む 3 つは isError「いまのプランでは使えません（設定の読み）」で data が無い・書く道具は閉じていないので使える", async () => {
    const w = await fresh();
    const k = await kit();
    k.setGroup(w.tenantId, "settings_read", false);
    try {
      for (const n of READS) {
        const r = await call(w.admin, n);
        expect([n, r.isError, r.text]).toEqual([n, true, READ_TEXT]);
        expect(r.data).toBeUndefined();
      }
      const made = await call(w.admin, "create_ticket_milestone", { name: "読めない会社", due_on: "2026-12-25" });
      expect(made.isError).toBe(false);
    } finally {
      k.setGroup(w.tenantId, "settings_read", true);
    }
  });
  it("K1540-API-038 閉じたまとまりを開け直すと、次の呼び出しから使える（前の断りが残らない）・ほかの会社は閉じても混ざらない", async () => {
    const w = await fresh();
    const k = await kit();
    k.setGroup(w.tenantId, "settings_write", false);
    const shut = await call(w.admin, "create_ticket_stage", { name: "開け直し", color_key: "teal" });
    expect(shut.text).toBe(WRITE_TEXT);
    const other = await call(B.admin, "list_ticket_stages");
    expect(other.isError).toBe(false);
    k.setGroup(w.tenantId, "settings_write", true);
    const r = await call(w.admin, "create_ticket_stage", { name: "開け直し", color_key: "teal" });
    expect(r.isError).toBe(false);
    expect((await stages(w)).some((x) => x.name === "開け直し")).toBe(true);
  });
  it("K1540-API-039 入力の確かめはプランと口より先：直す・消す 6 つの id が無い・数 7・null は「入力を直してください：id」で口を呼ばない・settings_write を閉じていても同じ文・何も変わらない", async () => {
    const w = await fresh();
    const k = await kit();
    const before = await stages(w);
    const sixes = [
      "update_ticket_stage",
      "delete_ticket_stage",
      "update_ticket_priority",
      "delete_ticket_priority",
      "update_ticket_milestone",
      "delete_ticket_milestone",
    ];
    const check = async () => {
      for (const n of sixes) {
        for (const args of [{ name: "x" }, { id: 7, name: "x" }, { id: null }]) {
          const r = await call(w.admin, n, n.startsWith("delete") ? { ...args, name: undefined } : args);
          expect([n, r.isError]).toEqual([n, true]);
          expect(r.text).toMatch(/^入力を直してください：.*id/);
        }
      }
    };
    await check();
    k.setGroup(w.tenantId, "settings_write", false);
    try {
      await check();
    } finally {
      k.setGroup(w.tenantId, "settings_write", true);
    }
    expect(await stages(w)).toEqual(before);
    expect(await toolCalls(w)).toHaveLength(0);
  });
  it("K1540-API-040 鍵なし（つなぎの印が無い）で道具を呼ぶと HTTP 401・段は増えない", async () => {
    const w = await fresh();
    const n0 = (await stages(w)).length;
    const r = await (await kit()).noToken("create_ticket_stage", { name: "鍵なし", color_key: "teal" });
    expect(r.status).toBe(401);
    expect((await stages(w)).length).toBe(n0);
  });
  it("K1540-API-041 表記ゆらぎ：id を大文字・前後に空白と改行つきで渡しても同じ段に当たる・名前の前後の全角の空白は口が落として「進行中」・並びの id を大文字で渡しても並べられる", async () => {
    const w = await fresh();
    const doing = idOf(await stages(w), "doing");
    const r = await call(w.admin, "update_ticket_stage", { id: ` ${doing.toUpperCase()}\n`, name: "　進行中　" });
    expect(r.isError).toBe(false);
    expect((await stages(w)).find((x) => x.id === doing)!.name).toBe("進行中");
    const ids = (await stages(w)).map((x) => x.id.toUpperCase()).reverse();
    const lock = await call(w.admin, "reorder_ticket_stages", { stage_ids: ids });
    expect([lock.status, lock.code]).toEqual([409, "E-STG-007"]);
    const same = (await stages(w)).map((x) => ` ${x.id.toUpperCase()}`);
    expect((await call(w.admin, "reorder_ticket_stages", { stage_ids: same })).isError).toBe(false);
  });
  it("K1540-API-042 二度押し：同じ名前の段を続けて 2 回足すと 2 回目は 409 E-STG-001（段は 1 つ）・同じ節目を続けて 2 回消すと 2 回目は 404 E-PAGE-001", async () => {
    const w = await fresh();
    const one = await call(w.admin, "create_ticket_stage", { name: "二度押し", color_key: "teal" });
    const two = await call(w.admin, "create_ticket_stage", { name: "二度押し", color_key: "teal" });
    expect([one.isError, two.status, two.code]).toEqual([false, 409, "E-STG-001"]);
    expect((await stages(w)).filter((x) => x.name === "二度押し")).toHaveLength(1);
    const id = await addMile(w, "二度消す");
    const d1 = await call(w.admin, "delete_ticket_milestone", { id });
    const d2 = await call(w.admin, "delete_ticket_milestone", { id });
    expect([d1.isError, d2.status, d2.code]).toEqual([false, 404, "E-PAGE-001"]);
  });
  it("K1540-API-043 1 分あたりの上限：道具からの書きも口の上限に数えられ、超えると isError・429・本文「混み合っています」", async () => {
    const w = await fresh();
    const k = await kit();
    k.limits["createTicketMilestone"] = 2;
    try {
      await call(w.admin, "create_ticket_milestone", { name: "上限 1", due_on: "2026-12-25" });
      await call(w.admin, "create_ticket_milestone", { name: "上限 2", due_on: "2026-12-25" });
      const r = await call(w.admin, "create_ticket_milestone", { name: "上限 3", due_on: "2026-12-25" });
      expect([r.isError, r.status]).toEqual([true, 429]);
      expect(r.text).toMatch(/^混み合っています/);
    } finally {
      delete k.limits["createTicketMilestone"];
    }
    expect((await miles(w)).some((x) => x.name === "上限 3")).toBe(false);
  });
  it("K1540-API-044 失敗：段の行を書く所で DB が落ちる → isError・503 E-PAGE-003・本文と structuredContent に段の名前が出ない・段も証跡も道具の記録も増えない・戻せば同じ呼び出しが通る", async () => {
    const w = await fresh();
    const n0 = (await stages(w)).length;
    const a0 = await auditCount(w);
    const fix = await s.breakWrites("ticket_stages");
    let r!: McpReply;
    try {
      r = await call(w.admin, "create_ticket_stage", { name: "秘密の段", color_key: "teal" });
    } finally {
      await fix();
    }
    expect([r.isError, r.status, r.code]).toEqual([true, 503, "E-PAGE-003"]);
    expect(r.text).not.toContain("秘密の段");
    expect(JSON.stringify(r.sc)).not.toContain("秘密の段");
    expect((await stages(w)).length).toBe(n0);
    expect(await auditCount(w)).toBe(a0);
    expect((await call(w.admin, "create_ticket_stage", { name: "秘密の段", color_key: "teal" })).isError).toBe(false);
  });
  it("K1540-API-045 記録：書く 12 の成功は道具の記録 mcp.tool_call がちょうど 12 行（target は道具の名前・本人・via claude・operations はその道具の口 1 つと 2xx）・読む 3 つと断られた書きは記録しない", async () => {
    const w = await fresh();
    const st = (
      (await call(w.admin, "create_ticket_stage", { name: "記録", color_key: "teal" })).data as { id: string }
    ).id;
    await call(w.admin, "update_ticket_stage", { id: st, color_key: "plum" });
    await call(w.admin, "reorder_ticket_stages", { stage_ids: (await stages(w)).map((x) => x.id) });
    await call(w.admin, "delete_ticket_stage", { id: st });
    const pr = (
      (await call(w.admin, "create_ticket_priority", { name: "記録", color_key: "teal", dir: "up" })).data as {
        id: string;
      }
    ).id;
    await call(w.admin, "update_ticket_priority", { id: pr, dir: "down" });
    await call(w.admin, "reorder_ticket_priorities", { priority_ids: (await prios(w)).map((x) => x.id) });
    await call(w.admin, "delete_ticket_priority", { id: pr });
    const mi = (
      (await call(w.admin, "create_ticket_milestone", { name: "記録", due_on: "2026-12-25" })).data as {
        id: string;
      }
    ).id;
    await call(w.admin, "update_ticket_milestone", { id: mi, due_on: "2026-12-31" });
    await call(w.admin, "reorder_ticket_milestones", { milestone_ids: [mi] });
    await call(w.admin, "delete_ticket_milestone", { id: mi });
    for (const n of READS) await call(w.admin, n);
    await call(w.member, "create_ticket_stage", { name: "断られる", color_key: "teal" });
    const rows = await toolCalls(w);
    expect(rows.map((x) => x.target_id).sort()).toEqual([...WRITES].sort());
    for (const x of rows) {
      expect([x.target_id, x.actor_member_id, x.payload["via"]]).toEqual([x.target_id, w.admin.id, "claude"]);
      const ops = x.payload["operations"] as { operation_id: string; status: number }[];
      expect(ops.map((o) => o.operation_id)).toEqual([NAMES[x.target_id]]);
      expect(ops[0]!.status >= 200 && ops[0]!.status < 300).toBe(true);
    }
  });
  it("K1540-API-046 同じ人が画面（口を直に）で足した段は、口の証跡 ticket_stage.create は残るが道具の記録 mcp.tool_call は増えない", async () => {
    const w = await fresh();
    const r = await s.call(w.admin, "POST", "/ticket_stages", { name: "画面から", color_key: "teal" });
    expect(r.status).toBe(201);
    expect((await auditsOf(w, "ticket_stages")).some((x) => x.action === "ticket_stage.create")).toBe(true);
    expect(await toolCalls(w)).toHaveLength(0);
    await call(w.admin, "create_ticket_stage", { name: "Claude から", color_key: "teal" });
    expect(await toolCalls(w)).toHaveLength(1);
  });
});
