// v1.0.5 K-1540 の試験の 2 枚目（節目の道具と、15 個に共通の守り・プラン・記録・失敗）。1 枚目 ticket_settings_lists.test.ts の頭の注が道具の形と土台の約束。
// テストの名前の頭の行 ID（K1540-API-…）は 11_tickets/K-1540.md の表の行に 1 対 1 で結ぶ。テストは切る段が書き、実装する人は変えない。
import { describe, expect, it } from "vitest";
import {
  A,
  B,
  PLAN_TEXT,
  READ_GROUP,
  READS,
  WRITE_GROUP,
  WRITES,
  addMile,
  auditCount,
  call,
  field,
  fresh,
  idOf,
  mcp,
  miles,
  prios,
  s,
  stages,
  ticketWith,
  useKit,
  type McpReply,
  type Row,
} from "./ticket_settings_lists.kit.js";

useKit();

describe("節目の道具", () => {
  it("K1540-API-024 list_ticket_milestones：data が口 GET /ticket_milestones と同じ（鍵 6）・edit を持つ人は ticket_count が数・持たない人は null", async () => {
    const w = await fresh();
    const m1 = await addMile(w, "12 月の締め");
    await ticketWith(w, { milestone: m1 });
    const r = await call(w.admin, "list_ticket_milestones");
    expect([r.isError, r.status]).toEqual([false, 200]);
    expect(r.data).toEqual(await miles(w));
    expect((r.data as Row[]).find((x) => x.id === m1)!.ticket_count).toBe(1);
    const m = await call(w.member, "list_ticket_milestones");
    expect((m.data as Row[]).every((x) => x.ticket_count === null)).toBe(true);
  });
  it("K1540-API-025 create_ticket_milestone：201・名前・期日が入り、説明を渡さなければ null・最後に入る・証跡 ticket_milestone.create が Claude からの印つき", async () => {
    const w = await fresh();
    await addMile(w, "先の節目");
    const r = await call(w.admin, "create_ticket_milestone", { name: "1 月の締め", due_on: "2027-01-29" });
    expect([r.isError, r.status]).toEqual([false, 201]);
    const made = r.data as Row;
    expect([made.name, made.due_on, made.description]).toEqual(["1 月の締め", "2027-01-29", null]);
    const now = await miles(w);
    expect(now[now.length - 1]!.id).toBe(made.id);
    const rows = (await (await mcp()).audits(w.tenantId, "ticket_milestones")).filter(
      (x) => x.action === "ticket_milestone.create",
    );
    expect(rows.every((x) => x.by_claude && x.actor_member_id === w.admin.id)).toBe(true);
    expect(rows).toHaveLength(2);
  });
  it("K1540-API-026 create_ticket_milestone の断り：期日 2026-02-30 は 422（欄 due_on）・41 字の名前は 422（欄 name）・同じ名前は 409 E-MIL-001・どれも増えない", async () => {
    const w = await fresh();
    await addMile(w, "締め");
    const n0 = (await miles(w)).length;
    const day = await call(w.admin, "create_ticket_milestone", { name: "日違い", due_on: "2026-02-30" });
    expect([day.status, field(day)]).toEqual([422, "due_on"]);
    const long = await call(w.admin, "create_ticket_milestone", { name: "あ".repeat(41), due_on: "2026-12-25" });
    expect([long.status, field(long)]).toEqual([422, "name"]);
    const dup = await call(w.admin, "create_ticket_milestone", { name: "締め", due_on: "2026-12-25" });
    expect([dup.status, dup.code]).toEqual([409, "E-MIL-001"]);
    expect((await miles(w)).length).toBe(n0);
  });
  it("K1540-API-027 update_ticket_milestone：期日と説明が変わる・説明に null を渡すと消える・名前は送らなければそのまま", async () => {
    const w = await fresh();
    const id = await addMile(w, "締め");
    const r = await call(w.admin, "update_ticket_milestone", { id, due_on: "2026-12-26", description: "請求の前" });
    expect([r.isError, r.status]).toEqual([false, 200]);
    let row = (await miles(w)).find((x) => x.id === id)!;
    expect([row.name, row.due_on, row.description]).toEqual(["締め", "2026-12-26", "請求の前"]);
    expect((await call(w.admin, "update_ticket_milestone", { id, description: null })).status).toBe(200);
    row = (await miles(w)).find((x) => x.id === id)!;
    expect(row.description).toBeNull();
  });
  it("K1540-API-028 delete_ticket_milestone：使っていない節目は 200 { id, moved: 0 }・口の読みから消える", async () => {
    const w = await fresh();
    const id = await addMile(w, "消す節目");
    const r = await call(w.admin, "delete_ticket_milestone", { id });
    expect([r.isError, r.status]).toEqual([false, 200]);
    expect(r.data).toEqual({ id, moved: 0 });
    expect((await miles(w)).some((x) => x.id === id)).toBe(false);
  });
  it("K1540-API-029 delete_ticket_milestone の使っている節目：どうするか無しは 409 E-MIL-004（detail.ticket_count）・move_to で 200 { moved }・チケットは移す先・clear true で 200・チケットの節目は null", async () => {
    const w = await fresh();
    const a = await addMile(w, "節目あ");
    const b = await addMile(w, "節目い");
    const c = await addMile(w, "節目う");
    const t1 = await ticketWith(w, { milestone: a });
    const t2 = await ticketWith(w, { milestone: c });
    const no = await call(w.admin, "delete_ticket_milestone", { id: a });
    expect([no.status, no.code]).toEqual([409, "E-MIL-004"]);
    expect((no.body["detail"] as { ticket_count: number }).ticket_count).toBe(1);
    const mv = await call(w.admin, "delete_ticket_milestone", { id: a, move_to: b });
    expect([mv.isError, mv.status]).toEqual([false, 200]);
    expect(mv.data).toEqual({ id: a, moved: 1 });
    expect(await s.one("select milestone_id as id from tickets where id = $1", [t1])).toBe(b);
    const cl = await call(w.admin, "delete_ticket_milestone", { id: c, clear: true });
    expect([cl.isError, cl.status]).toEqual([false, 200]);
    expect(
      (await s.f.admin.query<{ m: string | null }>("select milestone_id as m from tickets where id = $1", [t2]))
        .rows[0]!.m,
    ).toBeNull();
  });
  it("K1540-API-030 delete_ticket_milestone の揺れ：move_to と clear true を両方は 422（欄 move_to）・clear false は渡さないのと同じ（使っていれば 409 E-MIL-004）・どちらも消えない", async () => {
    const w = await fresh();
    const a = await addMile(w, "節目あ");
    const b = await addMile(w, "節目い");
    await ticketWith(w, { milestone: a });
    const both = await call(w.admin, "delete_ticket_milestone", { id: a, move_to: b, clear: true });
    expect([both.status, field(both)]).toEqual([422, "move_to"]);
    const off = await call(w.admin, "delete_ticket_milestone", { id: a, clear: false });
    expect([off.status, off.code]).toEqual([409, "E-MIL-004"]);
    expect((await miles(w)).some((x) => x.id === a)).toBe(true);
  });
  it("K1540-API-031 reorder_ticket_milestones：渡した順になる・別の会社の節目を混ぜると 409 E-MIL-003 で何も変わらない", async () => {
    const w = await fresh();
    const a = await addMile(w, "節目あ");
    const b = await addMile(w, "節目い");
    const r = await call(w.admin, "reorder_ticket_milestones", { milestone_ids: [b, a] });
    expect([r.isError, r.status]).toEqual([false, 200]);
    expect((await miles(w)).map((x) => x.id)).toEqual([b, a]);
    const other = await addMile(B, `よその節目 ${Math.random().toString(36).slice(2, 6)}`);
    const mixed = await call(w.admin, "reorder_ticket_milestones", { milestone_ids: [b, a, other] });
    expect([mixed.status, mixed.code]).toEqual([409, "E-MIL-003"]);
    expect((await miles(w)).map((x) => x.id)).toEqual([b, a]);
  });
  it("K1540-API-032 節目を書く 4 つの道具は、設定の edit を持たない人には 403 FORBIDDEN・何も変わらない", async () => {
    const w = await fresh();
    const id = await addMile(w, "節目");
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
  it("K1540-API-033 別の会社の物：A の管理者が B の段・優先・節目の id で直す・消すと 404 E-PAGE-001・B の物は変わらない", async () => {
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
  it("K1540-API-034 既定のプラン（何も閉じていない）では 15 個とも呼べる（プランで断られない）", async () => {
    const w = await fresh();
    for (const n of READS) expect((await call(w.admin, n)).status).toBe(200);
    const st = await call(w.admin, "create_ticket_stage", { name: "既定", color_key: "teal" });
    expect(st.status).toBe(201);
    expect(st.text).not.toContain(PLAN_TEXT);
  });
  it("K1540-API-035 プランが「設定の変更」を閉じた会社：書く 12 は isError・403・code E-MCP-PLAN・「いまのプランでは使えません」で口を呼ばない（何も変わらず証跡も増えない）・読む 3 つはそのまま 200", async () => {
    const w = await fresh();
    const m = await mcp();
    const before = { st: await stages(w), pr: await prios(w), mi: await miles(w) };
    const a0 = await auditCount(w);
    await m.setGroup(w.tenantId, WRITE_GROUP, false);
    try {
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
        update_ticket_milestone: { id: "00000000-0000-4000-8000-000000000000", name: "閉じた" },
        delete_ticket_milestone: { id: "00000000-0000-4000-8000-000000000000" },
        reorder_ticket_milestones: { milestone_ids: ["00000000-0000-4000-8000-000000000000"] },
      };
      expect(Object.keys(args).sort()).toEqual([...WRITES].sort());
      for (const n of WRITES) {
        const r = await call(w.admin, n, args[n]!);
        expect([n, r.isError, r.status, r.code]).toEqual([n, true, 403, "E-MCP-PLAN"]);
        expect(r.text).toContain(PLAN_TEXT);
      }
      for (const n of READS) expect((await call(w.admin, n)).status).toBe(200);
    } finally {
      await m.setGroup(w.tenantId, WRITE_GROUP, true);
    }
    expect(await stages(w)).toEqual(before.st);
    expect(await prios(w)).toEqual(before.pr);
    expect(await miles(w)).toEqual(before.mi);
    expect(await auditCount(w)).toBe(a0);
  });
  it("K1540-API-036 プランが「設定の読み」を閉じた会社：読む 3 つは 403 E-MCP-PLAN・「いまのプランでは使えません」・書く道具は閉じていないので呼べる（201）", async () => {
    const w = await fresh();
    const m = await mcp();
    await m.setGroup(w.tenantId, READ_GROUP, false);
    try {
      for (const n of READS) {
        const r = await call(w.admin, n);
        expect([r.isError, r.status, r.code]).toEqual([true, 403, "E-MCP-PLAN"]);
        expect(r.text).toContain(PLAN_TEXT);
        expect(r.data ?? null).toBeNull();
      }
      expect(
        (await call(w.admin, "create_ticket_milestone", { name: "読めない会社", due_on: "2026-12-25" })).status,
      ).toBe(201);
    } finally {
      await m.setGroup(w.tenantId, READ_GROUP, true);
    }
  });
  it("K1540-API-037 閉じたまとまりを開け直すと、次の呼び出しから使える（切り替わりの直後に前の断りが残らない）", async () => {
    const w = await fresh();
    const m = await mcp();
    await m.setGroup(w.tenantId, WRITE_GROUP, false);
    expect((await call(w.admin, "create_ticket_stage", { name: "開け直し", color_key: "teal" })).code).toBe(
      "E-MCP-PLAN",
    );
    await m.setGroup(w.tenantId, WRITE_GROUP, true);
    const r = await call(w.admin, "create_ticket_stage", { name: "開け直し", color_key: "teal" });
    expect([r.isError, r.status]).toEqual([false, 201]);
    expect((await stages(w)).some((x) => x.name === "開け直し")).toBe(true);
  });
  it("K1540-API-038 止められた管理者（suspended_at が在る）は読む・書くとも isError・403・何も変わらない", async () => {
    const w = await fresh();
    const before = await stages(w);
    await s.f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [w.admin.id]);
    const r1 = await call(w.admin, "list_ticket_stages");
    const r2 = await call(w.admin, "create_ticket_stage", { name: "止められた", color_key: "teal" });
    expect([r1.isError, r1.status]).toEqual([true, 403]);
    expect([r2.isError, r2.status]).toEqual([true, 403]);
    expect(
      await s.n("select count(*) n from ticket_stages where tenant_id = $1 and deleted_at is null", [w.tenantId]),
    ).toBe(before.length);
  });
  it("K1540-API-039 ログインなし（つなぎの印が無い）で道具を呼ぶと isError・401・口を呼ばない", async () => {
    const w = await fresh();
    const n0 = (await stages(w)).length;
    const r = await call(null, "create_ticket_stage", { name: "ログインなし", color_key: "teal" });
    expect([r.isError, r.status]).toEqual([true, 401]);
    expect((await stages(w)).length).toBe(n0);
  });
  it("K1540-API-040 id が無い・字でない：直す・消す道具は口を呼ばず 422 VALIDATION_ERROR（欄 id）・何も変わらない", async () => {
    const w = await fresh();
    const before = await stages(w);
    for (const n of [
      "update_ticket_stage",
      "delete_ticket_stage",
      "update_ticket_priority",
      "delete_ticket_priority",
      "update_ticket_milestone",
      "delete_ticket_milestone",
    ]) {
      for (const args of [{ name: "x" }, { id: 7, name: "x" }, { id: null }]) {
        const r = await call(w.admin, n, args);
        expect([n, r.isError, r.status, r.code, field(r)]).toEqual([n, true, 422, "VALIDATION_ERROR", "id"]);
      }
    }
    expect(await stages(w)).toEqual(before);
  });
  it("K1540-API-041 表記ゆらぎ：id を大文字・前後の空白つきで渡しても同じ段に当たる（200）・名前の前後の全角の空白は口が落として入る", async () => {
    const w = await fresh();
    const doing = idOf(await stages(w), "doing");
    const r = await call(w.admin, "update_ticket_stage", { id: ` ${doing.toUpperCase()}\n`, name: "　進行中　" });
    expect([r.isError, r.status]).toEqual([false, 200]);
    expect((await stages(w)).find((x) => x.id === doing)!.name).toBe("進行中");
    const ids = (await stages(w)).map((x) => x.id.toUpperCase());
    expect((await call(w.admin, "reorder_ticket_stages", { stage_ids: ids })).status).toBe(200);
  });
  it("K1540-API-042 二度押し：同じ名前の段を続けて 2 回足すと 201 と 409 E-STG-001・同じ節目を続けて 2 回消すと 200 と 404 E-PAGE-001", async () => {
    const w = await fresh();
    const one = await call(w.admin, "create_ticket_stage", { name: "二度押し", color_key: "teal" });
    const two = await call(w.admin, "create_ticket_stage", { name: "二度押し", color_key: "teal" });
    expect([one.status, two.status, two.code]).toEqual([201, 409, "E-STG-001"]);
    expect((await stages(w)).filter((x) => x.name === "二度押し")).toHaveLength(1);
    const id = await addMile(w, "二度消す");
    const d1 = await call(w.admin, "delete_ticket_milestone", { id });
    const d2 = await call(w.admin, "delete_ticket_milestone", { id });
    expect([d1.status, d2.status, d2.code]).toEqual([200, 404, "E-PAGE-001"]);
  });
  it("K1540-API-043 1 分あたりの上限：道具からの書きも口の上限（人ごと）に数えられ、超えると isError・429・body.retry_after_sec が数", async () => {
    const w = await fresh();
    s.f.limits["createTicketMilestone"] = 2;
    try {
      await call(w.admin, "create_ticket_milestone", { name: "上限 1", due_on: "2026-12-25" });
      await call(w.admin, "create_ticket_milestone", { name: "上限 2", due_on: "2026-12-25" });
      const r = await call(w.admin, "create_ticket_milestone", { name: "上限 3", due_on: "2026-12-25" });
      expect([r.isError, r.status]).toEqual([true, 429]);
      expect(typeof r.body["retry_after_sec"]).toBe("number");
    } finally {
      delete s.f.limits["createTicketMilestone"];
    }
  });
  it("K1540-API-044 失敗：段の行を書く所で DB が落ちる → isError・503 E-PAGE-003・text と体に段の名前が出ない・段も証跡も増えない・戻せば同じ呼び出しが 201", async () => {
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
    expect(JSON.stringify(r.body)).not.toContain("秘密の段");
    expect((await stages(w)).length).toBe(n0);
    expect(await auditCount(w)).toBe(a0);
    expect((await call(w.admin, "create_ticket_stage", { name: "秘密の段", color_key: "teal" })).status).toBe(201);
  });
  it("K1540-API-045 記録：道具で書いた 12 種の成功はどれも証跡 1 行（action が ticket_stage・ticket_priority・ticket_milestone の .create・.update・.reorder・.delete）・操作した人は本人・Claude からの印・読む道具と断られた書きは証跡を残さない", async () => {
    const w = await fresh();
    const m = await mcp();
    const st = ((await call(w.admin, "create_ticket_stage", { name: "記録", color_key: "teal" })).data as Row).id;
    await call(w.admin, "update_ticket_stage", { id: st, color_key: "plum" });
    await call(w.admin, "reorder_ticket_stages", { stage_ids: (await stages(w)).map((x) => x.id) });
    await call(w.admin, "delete_ticket_stage", { id: st });
    const pr = (
      (await call(w.admin, "create_ticket_priority", { name: "記録", color_key: "teal", dir: "up" })).data as Row
    ).id;
    await call(w.admin, "update_ticket_priority", { id: pr, dir: "down" });
    await call(w.admin, "reorder_ticket_priorities", { priority_ids: (await prios(w)).map((x) => x.id) });
    await call(w.admin, "delete_ticket_priority", { id: pr });
    const mi = await addMile(w, "記録");
    await call(w.admin, "update_ticket_milestone", { id: mi, due_on: "2026-12-31" });
    await call(w.admin, "reorder_ticket_milestones", { milestone_ids: [mi] });
    await call(w.admin, "delete_ticket_milestone", { id: mi });
    for (const n of READS) await call(w.admin, n);
    await call(w.member, "create_ticket_stage", { name: "断られる", color_key: "teal" });
    const all = [
      ...(await m.audits(w.tenantId, "ticket_stages")),
      ...(await m.audits(w.tenantId, "ticket_priorities")),
      ...(await m.audits(w.tenantId, "ticket_milestones")),
    ];
    const acts = ["create", "update", "reorder", "delete"];
    expect(all.map((x) => x.action).sort()).toEqual(
      ["ticket_stage", "ticket_priority", "ticket_milestone"].flatMap((t) => acts.map((a) => `${t}.${a}`)).sort(),
    );
    expect(all.every((x) => x.actor_member_id === w.admin.id && x.by_claude)).toBe(true);
  });
  it("K1540-API-046 同じ人が画面（口を直に）で書いた物は Claude からの印が付かない（印は道具から呼んだ時だけ）", async () => {
    const w = await fresh();
    expect((await s.call(w.admin, "POST", "/ticket_stages", { name: "画面から", color_key: "teal" })).status).toBe(201);
    await call(w.admin, "create_ticket_stage", { name: "Claude から", color_key: "teal" });
    const rows = (await (await mcp()).audits(w.tenantId, "ticket_stages")).filter(
      (x) => x.action === "ticket_stage.create",
    );
    expect(rows.map((x) => x.by_claude).sort()).toEqual([false, true]);
  });
});
