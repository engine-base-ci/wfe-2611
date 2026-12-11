// K-1532「Claude 自身がチケットの仕事をする口」の単体の試験（読む・始める・進み）。結果・止める・MCP の道具は claude-run-finish.test.ts と mcp/run-tools.test.ts。
//   名前の頭の行 ID（K1532-API-…）は 11_tickets/K-1532.md の行の表と 1 対 1。
// 口：GET /api/v1/tickets/:id/claude-run（getTicketClaudeRun）→ 200 { data: ClaudeRunView }
//     POST /api/v1/tickets/:id/claude-run（startTicketClaudeRun・体は空）→ 201 { data: ClaudeRunView }
//     POST /api/v1/action_runs/:id/progress（reportClaudeRunProgress・{kind, text}）→ 201 { data: ClaudeRunView }
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import type { Person } from "../fixture.js";
import { quietWrite } from "../fixture.js";
import { delegateOk, json } from "./delegate-kit.js";
import { makeRunKit, RUN_KEYS, TIMEOUT_WHY, VIEW_KEYS, view, type RunKit } from "./claude-run.kit.js";

let h: RunKit;
let owner: Person; // 担当者・書ける

beforeAll(async () => {
  h = await makeRunKit();
  owner = await h.person("高本");
}, 90_000);
afterAll(async () => {
  await h?.close();
});

describe("K-1532 読む（getTicketClaudeRun）", () => {
  it("K1532-API-001 実施事項 3（1 つ済み）・確認項目 2・実行なし × 書ける担当者：200。答えの鍵は 6 つちょうど・実施事項と確認項目の中身・run と busy は null・頼める", async () => {
    const t = await h.ticket(owner);
    const r = await h.get(owner, t);
    expect(r.status, await r.clone().text()).toBe(200);
    expect(r.headers.get("cache-control") ?? "").toMatch(/no-store/);
    const v = await view(r);
    expect(Object.keys(v).sort()).toEqual(VIEW_KEYS);
    expect(Object.keys(v.ticket).sort()).toEqual(["assignee", "id", "number", "stage", "title"]);
    expect(v.ticket).toMatchObject({ id: t, title: "見積を作る", assignee: { id: owner.id, name: "高本" } });
    expect(v.todo).toEqual({
      total: 3,
      open: 2,
      items: [
        { index: 0, text: "問い合わせのメールと添付を読む", done: false },
        { index: 1, text: "宛名を確かめる", done: true },
        { index: 2, text: "返信の下書きを書く", done: false },
      ],
    });
    expect(v.checks.total).toBe(2);
    expect(v.checks.items.map((x) => x.title)).toEqual(["金額と内訳がそろっている", "敬語と宛名が正しい 1"]);
    expect(v.run).toBeNull();
    expect(v.busy).toBeNull();
    expect(v.can).toEqual({ start: true, why: null, stop: false });
  });

  it("K1532-API-002 実施事項が無い（区画が無い・「- 」の行が無い本文）：200・todo.total 0・頼めない（why empty）", async () => {
    for (const todo of [null, "やることはまだ書いていない\n本文だけ"]) {
      const t = await h.ticket(owner, { todo });
      const v = await view(await h.get(owner, t));
      expect(v.todo).toEqual({ total: 0, open: 0, items: [] });
      expect(v.can).toEqual({ start: false, why: "empty", stop: false });
    }
  });

  it("K1532-API-003 見るだけの人は 200 で頼めない（why role）。見えない人・別の会社の人・無い id・消したチケットは 404（体に field・details・detail が無い）・ログインなしは 401", async () => {
    const t = await h.ticket(owner);
    const viewer = await h.person("見るだけの人", { ability: "view" });
    const v = await view(await h.get(viewer, t));
    expect(v.can).toEqual({ start: false, why: "role", stop: false });
    const blind = await h.person("見えない人", { ability: null, scope: "other" });
    const outsider = await h.k.f.person(h.k.O.tenantId, h.k.O.rootScope, {
      name: "別の会社の人",
      ticketAbility: "edit",
    });
    for (const [p, id] of [
      [blind, t],
      [outsider, t],
      [owner, randomUUID()],
    ] as const) {
      const r = await h.get(p, id);
      expect(r.status).toBe(404);
      const b = await json(r);
      expect(b.code).toBe("E-PAGE-001");
      for (const key of ["field", "details", "detail"]) expect(b).not.toHaveProperty(key);
    }
    const gone = await h.ticket(owner);
    await quietWrite(h.k.f, "update tickets set deleted_at = now() where id = $1", [gone]);
    expect((await h.get(owner, gone)).status).toBe(404);
    expect((await h.k.f.req("GET", `/tickets/${t}/claude-run`, {})).status).toBe(401);
  });

  it("K1532-API-004 PC の AI の実行が待っている：頼めない（why busy）・busy は {run_id, agent pc, by}", async () => {
    const p = await h.person("PC の人");
    await h.k.device(p, "PC の人の PC");
    const t = await h.ticket(p);
    const d = await delegateOk(h.k, p, t);
    // K-62 の任せる（app.ticket_delegate）は段を実行中へ移す。訳の順（role → stage → busy → empty・K-1532 の md）で
    // busy を見るため、PC の実行（queued）は残したまま段を頼める段（todo）へ戻す
    await h.setStage(t, "todo");
    const v = await view(await h.get(p, t));
    expect(v.can).toEqual({ start: false, why: "busy", stop: false });
    expect(v.busy).toEqual({ run_id: d.run_id, agent: "pc", by: { id: p.id, name: "PC の人" } });
    expect(v.run).toBeNull();
  });

  it("K1532-API-005 段が確認中・承認待ち・実行中・完了のチケット：頼めない（why stage）", async () => {
    for (const key of ["checking", "awaiting_approval", "running", "done"]) {
      const t = await h.ticket(owner);
      await h.setStage(t, key);
      const v = await view(await h.get(owner, t));
      expect(v.can, key).toEqual({ start: false, why: "stage", stop: false });
    }
  });

  it("K1532-API-006 時間：最後の記録から 10 分を超えた Claude の実行は、読むと止まった（failed）になる。9 分 59 秒なら動いたまま", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    await h.ago(id, 599);
    expect((await view(await h.get(owner, t))).run!.status).toBe("running");
    await h.ago(id, 601);
    const v = await view(await h.get(owner, t));
    expect(v.run).toMatchObject({ id, status: "failed", step: 1, stopped_reason: TIMEOUT_WHY });
    expect(v.run!.events.at(-1)).toMatchObject({ kind: "timeout", text: TIMEOUT_WHY });
    expect(v.can.start).toBe(true);
    expect(await h.runRow(id)).toMatchObject({
      status_id: "stopped",
      stop_kind: "timeout",
      error_summary: TIMEOUT_WHY,
    });
    expect(await h.lines(t, `高本の Claude が止まりました（${TIMEOUT_WHY}）`)).toBe(1);
    // もう 1 度読んでも行は増えない
    await h.get(owner, t);
    expect(await h.lines(t, "Claude が止まりました")).toBe(1);
  });

  it("K1532-API-007 入口：動いている実行を、頼んだ人・管理者・担当者・ほかの書ける人が読む。by は頼んだ人・止められるのは頼んだ人と管理者だけ（can.stop）", async () => {
    const asker = await h.person("頼んだ人");
    const t = await h.ticket(asker, { assignee: owner });
    await h.started(asker, t);
    const admin = await h.person("管理者", { admin: true });
    const mate = await h.person("ほかの書ける人");
    const seen = async (p: Person) => view(await h.get(p, t));
    expect((await seen(asker)).can).toEqual({ start: false, why: "busy", stop: true });
    expect((await seen(admin)).can.stop).toBe(true);
    expect((await seen(owner)).can.stop).toBe(false);
    expect((await seen(mate)).can.stop).toBe(false);
    const v = await seen(owner);
    expect(v.run!.by).toEqual({ id: asker.id, name: "頼んだ人" });
    expect(v.busy).toMatchObject({ run_id: v.run!.id, agent: "claude" });
  });
});

describe("K-1532 読むの失敗", () => {
  it("K1532-API-008 失敗：読む関数が使えない → 503・E-PAGE-003（体に本文・題名が出ない）。戻れば 200", async () => {
    const t = await h.ticket(owner);
    await h.k.f.admin.query("revoke execute on function app.claude_run_view(uuid) from kaname_app");
    try {
      const r = await h.get(owner, t);
      expect(r.status).toBe(503);
      const b = await json(r);
      expect(b.code).toBe("E-PAGE-003");
      expect(JSON.stringify(b)).not.toContain("見積を作る");
    } finally {
      await h.k.f.admin.query("grant execute on function app.claude_run_view(uuid) to kaname_app");
    }
    expect((await h.get(owner, t)).status).toBe(200);
  });
});

describe("K-1532 始める（startTicketClaudeRun）", () => {
  it("K1532-API-010 担当者が始める：201・run は running・step 1・記録は始めた 1 件。行は agent claude・phase make・仕事（bridge_jobs）なし。やり取りと証跡に 1 つずつ。段・任せている旗は前のまま", async () => {
    const t = await h.ticket(owner);
    const stageBefore = await h.k.stageOf(t);
    const r = await h.start(owner, t);
    expect(r.status, await r.clone().text()).toBe(201);
    const v = await view(r);
    expect(Object.keys(v).sort()).toEqual(VIEW_KEYS);
    expect(Object.keys(v.run!).sort()).toEqual(RUN_KEYS);
    expect(v.run).toMatchObject({
      status: "running",
      step: 1,
      by: { id: owner.id, name: "高本" },
      finished_at: null,
      stopped_reason: null,
      asking: null,
      events_total: 1,
      result: null,
    });
    expect(v.run!.events).toEqual([{ at: expect.any(String), kind: "start", text: "仕事を始めました" }]);
    expect(v.can).toEqual({ start: false, why: "busy", stop: true });
    const row = await h.runRow(v.run!.id);
    expect(row).toMatchObject({
      ticket_id: t,
      agent: "claude",
      phase: "make",
      status_id: "running",
      bridge_job_id: null,
      created_by: owner.id,
    });
    expect(row["last_report_at"]).not.toBeNull();
    expect(await h.lines(t, "高本が Claude で仕事を始めました")).toBe(1);
    expect(await h.audits("action_runs.claude_start", v.run!.id)).toBe(1);
    expect(await h.k.stageOf(t)).toBe(stageBefore);
    expect((await h.k.q("select delegated_to_clone as d from tickets where id = $1", [t]))[0]!["d"]).toBe(false);
  });

  it("K1532-API-011 担当者でない書ける人も始められる（AI に任せると同じ・D-128.138）：201・by はその人", async () => {
    const mate = await h.person("書ける同僚");
    const t = await h.ticket(owner);
    const v = await view(await h.start(mate, t));
    expect(v.run!.by).toEqual({ id: mate.id, name: "書ける同僚" });
  });

  it("K1532-API-012 守り：見るだけ・止められた人は 403、見えない・別の会社・無い id・消したは 404、ログインなしは 401。どれも実行の行・やり取りは増えない", async () => {
    const t = await h.ticket(owner);
    const viewer = await h.person("見るだけ", { ability: "view" });
    const halted = await h.person("止められた人");
    await h.k.f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [halted.id]);
    for (const p of [viewer, halted]) expect((await h.start(p, t)).status).toBe(403);
    const blind = await h.person("見えない", { ability: null, scope: "other" });
    const outsider = await h.k.f.person(h.k.O.tenantId, h.k.O.rootScope, { name: "外の人", ticketAbility: "edit" });
    for (const p of [blind, outsider]) expect((await h.start(p, t)).status).toBe(404);
    expect((await h.start(owner, randomUUID())).status).toBe(404);
    const gone = await h.ticket(owner);
    await quietWrite(h.k.f, "update tickets set deleted_at = now() where id = $1", [gone]);
    expect((await h.start(owner, gone)).status).toBe(404);
    expect((await h.k.f.req("POST", `/tickets/${t}/claude-run`, { body: {} })).status).toBe(401);
    expect(await h.claudeRuns(t)).toBe(0);
    expect(await h.lines(t, "Claude で仕事を始めました")).toBe(0);
  });

  it("K1532-API-013 実施事項が無い：409・E-RUN-006・実行の行は作らない", async () => {
    const t = await h.ticket(owner, { todo: null });
    const r = await h.start(owner, t);
    expect(r.status).toBe(409);
    expect((await json(r)).code).toBe("E-RUN-006");
    expect(await h.claudeRuns(t)).toBe(0);
  });

  it("K1532-API-014 1 チケット 1 実行：PC の実行が待っている・Claude の実行が動いている（二度押し）なら 409・E-CONF-013 と走っている実行の id。行は増えない", async () => {
    const p = await h.person("PC もある人");
    await h.k.device(p, "その PC");
    const t1 = await h.ticket(p);
    const d = await delegateOk(h.k, p, t1);
    const a = await h.start(p, t1);
    expect(a.status).toBe(409);
    expect(await json(a)).toMatchObject({ code: "E-CONF-013", run_id: d.run_id });
    expect(await h.claudeRuns(t1)).toBe(0);
    const t2 = await h.ticket(owner);
    const first = await h.started(owner, t2);
    const again = await h.start(owner, t2);
    expect(again.status).toBe(409);
    expect(await json(again)).toMatchObject({ code: "E-CONF-013", run_id: first });
    expect(await h.claudeRuns(t2)).toBe(1);
  });

  it("K1532-API-015 段が確認中・承認待ち・実行中・完了：409・E-CONF-014", async () => {
    for (const key of ["checking", "awaiting_approval", "running", "done"]) {
      const t = await h.ticket(owner);
      await h.setStage(t, key);
      const r = await h.start(owner, t);
      expect(r.status, key).toBe(409);
      expect((await json(r)).code).toBe("E-CONF-014");
      expect(await h.claudeRuns(t)).toBe(0);
    }
  });

  it("K1532-API-016 時間：前の Claude の実行が 10 分記録なしなら、片付けてから 201（前は stopped・stop_kind timeout、新しい行が running）", async () => {
    const t = await h.ticket(owner);
    const old = await h.started(owner, t);
    await h.ago(old, 601);
    const r = await h.start(owner, t);
    expect(r.status, await r.clone().text()).toBe(201);
    const v = await view(r);
    expect(v.run!.id).not.toBe(old);
    expect(await h.runRow(old)).toMatchObject({ status_id: "stopped", stop_kind: "timeout" });
    expect(await h.claudeRuns(t)).toBe(2);
  });

  it("K1532-API-017 操作の揺れ：同時に 2 つ始める → 1 つは 201・もう 1 つは 409 E-CONF-013。行は 1 つ", async () => {
    const t = await h.ticket(owner);
    const rs = await Promise.all([h.start(owner, t), h.start(owner, t)]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await h.claudeRuns(t)).toBe(1);
  });

  it("K1532-API-018 入力：体に知らない欄・:id が uuid でない → 422・VALIDATION_ERROR・行は作らない", async () => {
    const t = await h.ticket(owner);
    const a = await h.start(owner, t, { prompt: "勝手な文" });
    expect(a.status).toBe(422);
    expect((await json(a)).code).toBe("VALIDATION_ERROR");
    expect((await h.start(owner, "not-a-uuid")).status).toBe(422);
    expect(await h.claudeRuns(t)).toBe(0);
  });

  it("K1532-API-019 入口：Claude の実行が動いている間に PC に任せる（delegateTicket）→ 409・E-CONF-013 と Claude の実行の id", async () => {
    const p = await h.person("両方使う人");
    await h.k.device(p, "両方使う人の PC");
    const t = await h.ticket(p);
    const id = await h.started(p, t);
    const r = await h.k.delegate(p, t, {});
    expect(r.status).toBe(409);
    expect(await json(r)).toMatchObject({ code: "E-CONF-013", run_id: id });
  });

  it("K1532-API-020 失敗：手順 S1（実行の行を書く関数が使えない）→ 503・E-PAGE-003。行・やり取り・証跡は 0。戻れば 201", async () => {
    const t = await h.ticket(owner);
    await h.k.f.admin.query("revoke execute on function app.claude_run_start(uuid) from kaname_app");
    try {
      const r = await h.start(owner, t);
      expect(r.status).toBe(503);
      expect((await json(r)).code).toBe("E-PAGE-003");
    } finally {
      await h.k.f.admin.query("grant execute on function app.claude_run_start(uuid) to kaname_app");
    }
    expect(await h.claudeRuns(t)).toBe(0);
    expect(await h.lines(t, "Claude で仕事を始めました")).toBe(0);
    expect((await h.start(owner, t)).status).toBe(201);
  });
});

describe("K-1532 進みを残す（reportClaudeRunProgress）", () => {
  it("K1532-API-021 頼んだ人が「いま」を残す（note）：201・記録 2 件・最後の記録の時刻が進む・running のまま", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    await h.ago(id, 120);
    const before = (await h.runRow(id))["last_report_at"] as Date;
    const r = await h.progress(owner, id, { kind: "note", text: "返信の下書きを書いています" });
    expect(r.status, await r.clone().text()).toBe(201);
    const v = await view(r);
    expect(v.run).toMatchObject({ status: "running", events_total: 2, asking: null });
    expect(v.run!.events.at(-1)).toMatchObject({ kind: "note", text: "返信の下書きを書いています" });
    expect(((await h.runRow(id))["last_report_at"] as Date).getTime()).toBeGreaterThan(before.getTime());
  });

  it("K1532-API-022 入力：read・wrote を残す・前後の空白（全角も）を落とす・途中の空白と NFKC にない字（㌔①ＡＢＣ）はそのまま", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    await h.progress(owner, id, { kind: "read", text: "　 チケットの本文\t\n" });
    const v = await view(await h.progress(owner, id, { kind: "wrote", text: "返信 の下書き ㌔①ＡＢＣ" }));
    expect(v.run!.events.slice(1).map((e) => [e.kind, e.text])).toEqual([
      ["read", "チケットの本文"],
      ["wrote", "返信 の下書き ㌔①ＡＢＣ"],
    ]);
  });

  it("K1532-API-023 聞いている（ask）：status asking・asking に問いの字。次に note を残すと running に戻り asking は null", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    const a = await view(await h.progress(owner, id, { kind: "ask", text: "値引きの条件は 5% で書いてよいですか" }));
    expect(a.run).toMatchObject({ status: "asking", step: 1, asking: "値引きの条件は 5% で書いてよいですか" });
    expect(await h.runRow(id)).toMatchObject({ status_id: "asking" });
    const b = await view(await h.progress(owner, id, { kind: "note", text: "5% で書きます" }));
    expect(b.run).toMatchObject({ status: "running", asking: null });
  });

  it("K1532-API-024 入力の誤り：kind が無い・知らない・text が無い・空・空白だけ・501 字・数・知らない欄 → 422 VALIDATION_ERROR（欄 kind か text）。500 字は 201。記録は増えない", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    const bad: [unknown, string][] = [
      [{ text: "x" }, "kind"],
      [{ kind: "shout", text: "x" }, "kind"],
      [{ kind: "note" }, "text"],
      [{ kind: "note", text: "" }, "text"],
      [{ kind: "note", text: "　 \t" }, "text"],
      [{ kind: "note", text: "あ".repeat(501) }, "text"],
      [{ kind: "note", text: 5 }, "text"],
    ];
    for (const [body, field] of bad) {
      const r = await h.progress(owner, id, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      const b = await json(r);
      expect(b.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(b)).toContain(field);
    }
    expect((await h.progress(owner, id, { kind: "note", text: "x", extra: 1 })).status).toBe(422);
    expect((await h.progress(owner, id, { kind: "note", text: "あ".repeat(500) })).status).toBe(201);
    expect((await view(await h.get(owner, t))).run!.events_total).toBe(2);
  });

  it("K1532-API-025 守り：頼んだ人でない人（担当者・管理者・ほかの書ける人）は 403、見えない・別の会社・無い id は 404、PC の実行の id は 409 E-RUN-007、ログインなしは 401。記録は増えない", async () => {
    const asker = await h.person("頼む人");
    const t = await h.ticket(asker, { assignee: owner });
    const id = await h.started(asker, t);
    const admin = await h.person("管理者 2", { admin: true });
    const mate = await h.person("同僚 2");
    const body = { kind: "note", text: "横から書く" };
    for (const p of [owner, admin, mate]) expect((await h.progress(p, id, body)).status).toBe(403);
    const blind = await h.person("見えない 2", { ability: null, scope: "other" });
    const outsider = await h.k.f.person(h.k.O.tenantId, h.k.O.rootScope, { name: "外 2", ticketAbility: "edit" });
    for (const p of [blind, outsider]) expect((await h.progress(p, id, body)).status).toBe(404);
    expect((await h.progress(asker, randomUUID(), body)).status).toBe(404);
    expect((await h.k.f.req("POST", `/action_runs/${id}/progress`, { body })).status).toBe(401);
    const p = await h.person("PC の実行の人");
    await h.k.device(p, "PC");
    const pcT = await h.ticket(p);
    const d = await delegateOk(h.k, p, pcT);
    const r = await h.progress(p, d.run_id, body);
    expect(r.status).toBe(409);
    expect((await json(r)).code).toBe("E-RUN-007");
    expect((await view(await h.get(asker, t))).run!.events_total).toBe(1);
  });

  it("K1532-API-026 終わった実行（止めた・結果を残した）に残す：409・E-RUN-008・記録は増えない", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    expect((await h.stop(owner, id)).status).toBe(201);
    const r = await h.progress(owner, id, { kind: "note", text: "まだ書く" });
    expect(r.status).toBe(409);
    expect((await json(r)).code).toBe("E-RUN-008");
    const t2 = await h.ticket(owner);
    const id2 = await h.started(owner, t2);
    expect((await h.finish(owner, id2, { outcome: "done", artifact: "下書き" })).status).toBe(201);
    expect((await h.progress(owner, id2, { kind: "note", text: "後から" })).status).toBe(409);
    expect((await view(await h.get(owner, t2))).run!.events.some((e) => e.text === "後から")).toBe(false);
  });

  it("K1532-API-027 時間：最後の記録から 10 分を超えた後に残す → 409・E-RUN-008（その場で止まった扱い）。9 分 59 秒なら 201 で時刻が戻る", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    await h.ago(id, 599);
    expect((await h.progress(owner, id, { kind: "note", text: "間に合った" })).status).toBe(201);
    await h.ago(id, 601);
    const r = await h.progress(owner, id, { kind: "note", text: "遅れた" });
    expect(r.status).toBe(409);
    expect((await json(r)).code).toBe("E-RUN-008");
    expect(await h.runRow(id)).toMatchObject({ status_id: "stopped", stop_kind: "timeout" });
  });

  it("K1532-API-028 有限資源：記録は 1 つの実行で 300 件まで。301 件目は 409・E-RUN-009・記録は 300 のまま", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t); // 始めた 1 件
    await quietWrite(
      h.k.f,
      `update action_runs set claude_events = claude_events || (select jsonb_agg(jsonb_build_object('at', now(), 'kind', 'note', 'text', '埋め ' || g)) from generate_series(1, 298) g) where id = $1`,
      [id],
    );
    expect((await h.progress(owner, id, { kind: "note", text: "300 件目" })).status).toBe(201);
    const r = await h.progress(owner, id, { kind: "note", text: "301 件目" });
    expect(r.status).toBe(409);
    expect((await json(r)).code).toBe("E-RUN-009");
    const v = await view(await h.get(owner, t));
    expect(v.run!.events_total).toBe(300);
    expect(v.run!.events).toHaveLength(50); // 答えに載せるのは新しい 50 件（古い順）
    expect(v.run!.events.at(-1)!.text).toBe("300 件目");
  });

  it("K1532-API-029 利用者の状態：頼んだ人が途中で見るだけになった・止められた → 403。実行は動いたまま", async () => {
    const p = await h.person("途中で外れる人");
    const t = await h.ticket(p, { assignee: owner });
    const id = await h.started(p, t);
    await quietWrite(h.k.f, "update permissions set ability_id = 'view' where grantee_member_id = $1", [p.id]);
    expect((await h.progress(p, id, { kind: "note", text: "書けない" })).status).toBe(403);
    const q = await h.person("途中で止められる人");
    const t2 = await h.ticket(q);
    const id2 = await h.started(q, t2);
    await h.k.f.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [q.id]);
    expect((await h.progress(q, id2, { kind: "note", text: "書けない" })).status).toBe(403);
    expect(await h.runRow(id)).toMatchObject({ status_id: "running" });
  });

  it("K1532-API-030 失敗：手順 S3（記録を書く関数が使えない）→ 503・E-PAGE-003・記録は増えない・最後の記録の時刻は前のまま", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    const before = (await h.runRow(id))["last_report_at"] as Date;
    await h.k.f.admin.query("revoke execute on function app.claude_run_progress(uuid, text, text) from kaname_app");
    try {
      const r = await h.progress(owner, id, { kind: "note", text: "落ちる" });
      expect(r.status).toBe(503);
      expect((await json(r)).code).toBe("E-PAGE-003");
    } finally {
      await h.k.f.admin.query("grant execute on function app.claude_run_progress(uuid, text, text) to kaname_app");
    }
    const row = await h.runRow(id);
    expect((row["claude_events"] as unknown[]).length).toBe(1);
    expect((row["last_report_at"] as Date).getTime()).toBe(before.getTime());
  });

  it("K1532-API-031 対象の状態：動いている間にチケットが消された（消した印）→ 進みも結果も 404・E-PAGE-001・記録は増えない", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    await quietWrite(h.k.f, "update tickets set deleted_at = now() where id = $1", [t]);
    const r = await h.progress(owner, id, { kind: "note", text: "消えた後" });
    expect(r.status).toBe(404);
    expect((await json(r)).code).toBe("E-PAGE-001");
    expect((await h.finish(owner, id, { outcome: "done", artifact: "消えた後" })).status).toBe(404);
    expect(((await h.runRow(id))["claude_events"] as unknown[]).length).toBe(1);
  });
});
