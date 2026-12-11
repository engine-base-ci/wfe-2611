// K-1532「Claude 自身がチケットの仕事をする口」の単体の試験（結果を残す・止める・実行の記録の読み）。読む・始める・進みは claude-run.test.ts。
//   名前の頭の行 ID（K1532-API-…）は 11_tickets/K-1532.md の行の表と 1 対 1。
// 口：POST /api/v1/action_runs/:id/result（finishClaudeRun・{outcome, artifact?, checks?, reason?}）→ 201 { data: ClaudeRunView }
//     POST /api/v1/action_runs/:id/stop（stopActionRun・K-731 の口を Claude の実行に広げる）→ 201 { data: ActionRunStopped }
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import type { Person } from "../fixture.js";
import { data, delegateOk, json } from "./delegate-kit.js";
import { makeRunKit, view, type RunKit } from "./claude-run.kit.js";

let h: RunKit;
let owner: Person;

beforeAll(async () => {
  h = await makeRunKit();
  owner = await h.person("高本");
}, 90_000);
afterAll(async () => {
  await h?.close();
});

const approvals = (t: string) =>
  h.k.q("select * from approvals where ticket_id = $1 and deleted_at is null order by created_at", [t]);
const artifactVersions = (t: string) =>
  h.k.q(
    "select v.* from ticket_section_versions v join ticket_sections s on s.id = v.section_id where s.ticket_id = $1 and s.section_key = 'artifacts' order by v.version",
    [t],
  );

describe("K-1532 結果を残す（finishClaudeRun）", () => {
  it("K1532-API-032 頼んだ人が done で成果物と確認項目の答え 2 件を残す：201・status done・step 3・result {2, 2}。成果物の区画に新しい版（書いた人は頼んだ人・AI の印）・承認待ちの行 1（承認する人は担当者）・段は承認待ち・やり取り 1・証跡 1・記録の最後は result", async () => {
    const asker = await h.person("頼んだ人");
    const t = await h.ticket(asker, { assignee: owner });
    const id = await h.started(asker, t);
    const [s1, s2] = await h.specIds(t);
    const r = await h.finish(asker, id, {
      outcome: "done",
      artifact: "山田様\nお問い合わせありがとうございます。",
      checks: [
        { id: s1, ok: true },
        { id: s2, ok: true, note: "敬語を直した" },
      ],
    });
    expect(r.status, await r.clone().text()).toBe(201);
    const v = await view(r);
    expect(v.run).toMatchObject({ id, status: "done", step: 3, result: { checks_ok: 2, checks_total: 2 } });
    expect(v.run!.finished_at).not.toBeNull();
    expect(v.run!.events.at(-1)).toMatchObject({ kind: "result", text: "結果を残しました。承認待ちです" });
    expect(v.can).toEqual({ start: false, why: "stage", stop: false });
    expect(await h.runRow(id)).toMatchObject({ status_id: "done" });
    const vs = await artifactVersions(t);
    expect(vs).toHaveLength(1);
    expect(vs[0]).toMatchObject({
      body: { text: "山田様\nお問い合わせありがとうございます。" },
      edited_by: asker.id,
      edited_by_clone: true,
    });
    const ap = await approvals(t);
    expect(ap).toHaveLength(1);
    expect(ap[0]).toMatchObject({
      kind: "artifact",
      action_run_id: id,
      requested_by: asker.id,
      approver_member_id: owner.id,
      status_id: "pending",
      subject_type: "ticket_section",
    });
    expect(await h.k.stageOf(t)).toBe("awaiting_approval");
    expect(await h.lines(t, "頼んだ人の Claude が作り終えました。承認待ちです")).toBe(1);
    expect(await h.audits("action_runs.claude_finish", id)).toBe(1);
  });

  it("K1532-API-033 入力の誤り（done）：artifact が無い・空白だけ・20001 字、checks が並びでない・101 件・知らない id・別のチケットの確認項目・同じ id 2 回・ok が真偽でない・note 501 字、outcome が知らない → 422 VALIDATION_ERROR（欄）。20000 字は 201。どれも版・承認・段は前のまま", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    const [s1] = await h.specIds(t);
    const other = await h.ticket(owner);
    const [o1] = await h.specIds(other);
    const bad: [unknown, string][] = [
      [{ outcome: "done" }, "artifact"],
      [{ outcome: "done", artifact: " 　\n" }, "artifact"],
      [{ outcome: "done", artifact: "あ".repeat(20001) }, "artifact"],
      [{ outcome: "done", artifact: "x", checks: "全部合う" }, "checks"],
      [{ outcome: "done", artifact: "x", checks: Array.from({ length: 101 }, () => ({ id: s1, ok: true })) }, "checks"],
      [{ outcome: "done", artifact: "x", checks: [{ id: randomUUID(), ok: true }] }, "checks"],
      [{ outcome: "done", artifact: "x", checks: [{ id: o1, ok: true }] }, "checks"],
      [
        {
          outcome: "done",
          artifact: "x",
          checks: [
            { id: s1, ok: true },
            { id: s1, ok: false },
          ],
        },
        "checks",
      ],
      [{ outcome: "done", artifact: "x", checks: [{ id: s1, ok: "yes" }] }, "checks"],
      [{ outcome: "done", artifact: "x", checks: [{ id: s1, ok: true, note: "あ".repeat(501) }] }, "checks"],
      [{ outcome: "finished", artifact: "x" }, "outcome"],
      [{ artifact: "x" }, "outcome"],
    ];
    for (const [body, field] of bad) {
      const r = await h.finish(owner, id, body);
      expect(r.status, JSON.stringify(body).slice(0, 80)).toBe(422);
      const b = await json(r);
      expect(b.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(b)).toContain(field);
    }
    expect(await artifactVersions(t)).toHaveLength(0);
    expect(await approvals(t)).toHaveLength(0);
    expect(await h.runRow(id)).toMatchObject({ status_id: "running" });
    const ok = await h.finish(owner, id, { outcome: "done", artifact: "あ".repeat(20000) });
    expect(ok.status).toBe(201);
  });

  it("K1532-API-034 failed で理由を残す：201・status failed・stopped_reason は理由（前後の空白を落とす）・承認と版は作らない・段は前のまま。理由が無い・空白だけ・501 字は 422（欄 reason）", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    const stageBefore = await h.k.stageOf(t);
    for (const body of [
      { outcome: "failed" },
      { outcome: "failed", reason: "　" },
      { outcome: "failed", reason: "あ".repeat(501) },
    ]) {
      const r = await h.finish(owner, id, body);
      expect(r.status).toBe(422);
      expect(JSON.stringify(await json(r))).toContain("reason");
    }
    const r = await h.finish(owner, id, { outcome: "failed", reason: "  添付が開けませんでした\n" });
    expect(r.status, await r.clone().text()).toBe(201);
    const v = await view(r);
    expect(v.run).toMatchObject({ status: "failed", step: 1, stopped_reason: "添付が開けませんでした", result: null });
    expect(v.can.start).toBe(true);
    expect(await h.runRow(id)).toMatchObject({
      status_id: "stopped",
      stop_kind: "claude",
      error_summary: "添付が開けませんでした",
    });
    expect(await approvals(t)).toHaveLength(0);
    expect(await artifactVersions(t)).toHaveLength(0);
    expect(await h.k.stageOf(t)).toBe(stageBefore);
    expect(await h.lines(t, "高本の Claude が止まりました（添付が開けませんでした）")).toBe(1);
  });

  it("K1532-API-035 操作の揺れ：結果を 2 回（二度押し・同時）→ 1 つ目だけ 201・残りは 409 E-RUN-008。承認と版は 1 つずつ", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    const body = { outcome: "done", artifact: "下書き" };
    const rs = await Promise.all([h.finish(owner, id, body), h.finish(owner, id, body)]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    const late = await h.finish(owner, id, body);
    expect(late.status).toBe(409);
    expect((await json(late)).code).toBe("E-RUN-008");
    expect(await approvals(t)).toHaveLength(1);
    expect(await artifactVersions(t)).toHaveLength(1);
  });

  it("K1532-API-036 守り：ログインなしは 401、頼んだ人でない（担当者・管理者）は 403、無い id・別の会社は 404、PC の実行は 409 E-RUN-007、10 分を超えた実行は 409 E-RUN-008", async () => {
    const asker = await h.person("頼む人 3");
    const t = await h.ticket(asker, { assignee: owner });
    const id = await h.started(asker, t);
    const admin = await h.person("管理者 3", { admin: true });
    const body = { outcome: "done", artifact: "横取り" };
    for (const p of [owner, admin]) expect((await h.finish(p, id, body)).status).toBe(403);
    expect((await h.k.f.req("POST", `/action_runs/${id}/result`, { body })).status).toBe(401);
    expect((await h.finish(asker, randomUUID(), body)).status).toBe(404);
    const outsider = await h.k.f.person(h.k.O.tenantId, h.k.O.rootScope, { name: "外 3", ticketAbility: "edit" });
    expect((await h.finish(outsider, id, body)).status).toBe(404);
    const p = await h.person("PC の人 3");
    await h.k.device(p, "PC 3");
    const pcT = await h.ticket(p);
    const d = await delegateOk(h.k, p, pcT);
    const pc = await h.finish(p, d.run_id, body);
    expect(pc.status).toBe(409);
    expect((await json(pc)).code).toBe("E-RUN-007");
    await h.ago(id, 601);
    const late = await h.finish(asker, id, body);
    expect(late.status).toBe(409);
    expect((await json(late)).code).toBe("E-RUN-008");
    expect(await approvals(t)).toHaveLength(0);
  });

  it("K1532-API-037 失敗：手順 S5（承認の行を書く所で DB が落ちる）→ 503・E-PAGE-003。同じ取引なので版も段も実行も前のまま（running）", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    await h.k.f.admin.query(
      `create or replace function public.k1532_fail_approval() returns trigger language plpgsql as $$
       begin if new.action_run_id is not null and new.kind = 'artifact' then raise exception 'K-1532 試験：承認の行が書けない'; end if; return new; end $$`,
    );
    await h.k.f.admin.query(
      "create trigger k1532_fail_approval before insert on approvals for each row execute function public.k1532_fail_approval()",
    );
    try {
      const r = await h.finish(owner, id, { outcome: "done", artifact: "下書き" });
      expect(r.status).toBe(503);
      const b = await json(r);
      expect(b.code).toBe("E-PAGE-003");
      expect(JSON.stringify(b)).not.toContain("下書き");
    } finally {
      await h.k.f.admin.query("drop trigger if exists k1532_fail_approval on approvals");
    }
    expect(await artifactVersions(t)).toHaveLength(0);
    expect(await h.runRow(id)).toMatchObject({ status_id: "running" });
    expect(await h.k.stageOf(t)).not.toBe("awaiting_approval");
    expect((await h.finish(owner, id, { outcome: "done", artifact: "下書き" })).status).toBe(201);
  });

  it("K1532-API-039 失敗：手順 S4（成果物の版を書く所で DB が落ちる）→ 503・E-PAGE-003。版・承認は 0・段は承認待ちでない・実行は running のまま", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    await h.k.f.admin.query(
      `create or replace function public.k1532_fail_version() returns trigger language plpgsql as $$
       begin raise exception 'K-1532 試験：成果物の版が書けない'; end $$`,
    );
    await h.k.f.admin.query(
      "create trigger k1532_fail_version before insert on ticket_section_versions for each row execute function public.k1532_fail_version()",
    );
    try {
      const r = await h.finish(owner, id, { outcome: "done", artifact: "版が落ちる" });
      expect(r.status).toBe(503);
      expect((await json(r)).code).toBe("E-PAGE-003");
    } finally {
      await h.k.f.admin.query("drop trigger if exists k1532_fail_version on ticket_section_versions");
    }
    expect(await artifactVersions(t)).toHaveLength(0);
    expect(await approvals(t)).toHaveLength(0);
    expect(await h.k.stageOf(t)).not.toBe("awaiting_approval");
    expect(await h.runRow(id)).toMatchObject({ status_id: "running" });
  });

  it("K1532-API-038 入力：成果物は送った字のまま（NFKC を当てない・途中の改行と空白を残す・前後も落とさない）", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    const text = "  ㌔①ＡＢＣ\n\n  二段目  ";
    expect((await h.finish(owner, id, { outcome: "done", artifact: text })).status).toBe(201);
    expect((await artifactVersions(t))[0]).toMatchObject({ body: { text } });
  });
});

describe("K-1532 止める（stopActionRun を Claude の実行に広げる）", () => {
  it("K1532-API-040 頼んだ人が止める：201・ActionRunStopped の 6 鍵・stopped_reason「高本が止めました」。行は stop_kind person・記録の最後は stop・やり取りと証跡に 1 つずつ・段は前のまま。以後の進み・結果は 409 E-RUN-008", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    const stageBefore = await h.k.stageOf(t);
    const r = await h.stop(owner, id);
    expect(r.status, await r.clone().text()).toBe(201);
    const v = await data<Record<string, unknown>>(r);
    expect(Object.keys(v).sort()).toEqual(["id", "phase", "status", "stopped_at", "stopped_reason", "ticket_id"]);
    expect(v).toMatchObject({ id, ticket_id: t, phase: "make", status: "stopped", stopped_reason: "高本が止めました" });
    expect(await h.runRow(id)).toMatchObject({ status_id: "stopped", stop_kind: "person" });
    const after = await view(await h.get(owner, t));
    expect(after.run).toMatchObject({ status: "stopped", stopped_reason: "高本が止めました" });
    expect(after.run!.events.at(-1)).toMatchObject({ kind: "stop", text: "高本が止めました" });
    expect(after.can).toEqual({ start: true, why: null, stop: false });
    expect(await h.lines(t, "高本が Claude の仕事を止めました")).toBe(1);
    expect(await h.audits("action_runs.stop", id)).toBe(1);
    expect(await h.k.stageOf(t)).toBe(stageBefore);
    for (const res of [
      await h.progress(owner, id, { kind: "note", text: "続き" }),
      await h.finish(owner, id, { outcome: "done", artifact: "続き" }),
    ]) {
      expect(res.status).toBe(409);
      expect((await json(res)).code).toBe("E-RUN-008");
    }
  });

  it("K1532-API-041 止められる人：ワークスペースの管理者は 201。担当者・ほかの書ける人（頼んだ人でも管理者でもない）は 403・E-RUN-010（何も変わらない）", async () => {
    const asker = await h.person("頼む人 4");
    const t = await h.ticket(asker, { assignee: owner });
    const id = await h.started(asker, t);
    const mate = await h.person("同僚 4");
    for (const p of [owner, mate]) {
      const r = await h.stop(p, id);
      expect(r.status).toBe(403);
      expect((await json(r)).code).toBe("E-RUN-010");
    }
    expect(await h.runRow(id)).toMatchObject({ status_id: "running" });
    expect(await h.audits("action_runs.stop", id)).toBe(0);
    const admin = await h.person("管理者 4", { admin: true });
    const r = await h.stop(admin, id);
    expect(r.status).toBe(201);
    expect((await data<{ stopped_reason: string }>(r)).stopped_reason).toBe("管理者 4が止めました");
  });

  it("K1532-API-042 止めた・結果を残した・止まった実行を止める（二度押し）→ 409・E-RUN-002。やり取りも証跡も増えない", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    expect((await h.stop(owner, id)).status).toBe(201);
    const again = await h.stop(owner, id);
    expect(again.status).toBe(409);
    expect((await json(again)).code).toBe("E-RUN-002");
    expect(await h.audits("action_runs.stop", id)).toBe(1);
    const t2 = await h.ticket(owner);
    const id2 = await h.started(owner, t2);
    await h.finish(owner, id2, { outcome: "done", artifact: "済み" });
    expect((await h.stop(owner, id2)).status).toBe(409);
  });

  it("K1532-API-043 PC の実行は前のまま：管理者（担当者でない）が PC の実行を止める → 403・E-RUN-001。担当者は 201", async () => {
    const p = await h.person("PC の担当 5");
    const pc = await h.k.device(p, "PC 5");
    const t = await h.ticket(p);
    const d = await delegateOk(h.k, p, t);
    await h.k.takeJob(pc);
    const admin = await h.person("管理者 5", { admin: true });
    const r = await h.stop(admin, d.run_id);
    expect(r.status).toBe(403);
    expect((await json(r)).code).toBe("E-RUN-001");
    expect((await h.stop(p, d.run_id)).status).toBe(201);
  });

  it("K1532-API-044 時間：10 分記録の無い実行を止める → 先に止まった扱いにして 409・E-RUN-002（stop_kind は timeout のまま）", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    await h.ago(id, 601);
    const r = await h.stop(owner, id);
    expect(r.status).toBe(409);
    expect((await json(r)).code).toBe("E-RUN-002");
    expect(await h.runRow(id)).toMatchObject({ status_id: "stopped", stop_kind: "timeout" });
  });

  it("K1532-API-045 失敗：手順 S6（止める関数で証跡が書けない）→ 503・E-PAGE-003。実行は動いたまま・記録も増えない", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    await h.k.f.admin.query(
      `create or replace function public.k1532_fail_audit() returns trigger language plpgsql as $$
       begin if new.action = 'action_runs.stop' then raise exception 'K-1532 試験：証跡が書けない'; end if; return new; end $$`,
    );
    await h.k.f.admin.query(
      "create trigger k1532_fail_audit before insert on audit_events for each row execute function public.k1532_fail_audit()",
    );
    try {
      const r = await h.stop(owner, id);
      expect(r.status).toBe(503);
      expect((await json(r)).code).toBe("E-PAGE-003");
    } finally {
      await h.k.f.admin.query("drop trigger if exists k1532_fail_audit on audit_events");
    }
    const row = await h.runRow(id);
    expect(row).toMatchObject({ status_id: "running", stop_kind: null });
    expect((row["claude_events"] as unknown[]).length).toBe(1);
  });
});

describe("K-1532 実行の記録の読み（前からの口に Claude の実行が出る）", () => {
  it("K1532-API-046 入口：実行の一覧（listTicketRuns）と 1 件（getActionRun）に Claude の実行が出る（phase make・status は行のまま）", async () => {
    const t = await h.ticket(owner);
    const id = await h.started(owner, t);
    const list = await h.k.runs(owner, t);
    expect(list.status).toBe(200);
    const rows = (await json(list)).data as { id: string; phase: string; status: string }[];
    expect(rows.find((x) => x.id === id)).toMatchObject({ phase: "make", status: "running" });
    const one = await h.k.run(owner, id);
    expect(one.status).toBe(200);
    expect(await data(one)).toMatchObject({ id, ticket_id: t, phase: "make", status: "running" });
  });

  it("K1532-API-047 上限（人ごと 1 分）：読む 120・始める 10・進み 120・結果 10。超えた 1 回目は 429 と待つ秒数 retry_after_sec 1〜60（上限は入口が中身より先に数える）。ログインなしは 401", async () => {
    const p = await h.person("急ぐ人");
    const t = await h.ticket(p, { todo: null }); // 実施事項なし＝始めるは毎回 409 で行は作らない（上限だけを数える）
    expect((await h.k.f.req("POST", `/tickets/${t}/claude-run`, { body: {} })).status).toBe(401);
    const runId = randomUUID(); // 進み・結果は無い id（404）で上限だけを数える
    const cases: [string, number, () => Promise<Response>][] = [
      ["getTicketClaudeRun", 120, () => h.get(p, t)],
      ["startTicketClaudeRun", 10, () => h.start(p, t)],
      ["reportClaudeRunProgress", 120, () => h.progress(p, runId, { kind: "note", text: "x" })],
      ["finishClaudeRun", 10, () => h.finish(p, runId, { outcome: "failed", reason: "x" })],
    ];
    for (const [op, max, call] of cases) {
      const saved = h.k.f.limits[op];
      delete h.k.f.limits[op];
      try {
        for (let i = 0; i < max; i++) expect((await call()).status, `${op} ${i}`).not.toBe(429);
        const last = await call();
        expect(last.status, op).toBe(429);
        const sec = Number((await json(last))["retry_after_sec"]);
        expect(Number.isInteger(sec) && sec >= 1 && sec <= 60).toBe(true);
      } finally {
        if (saved !== undefined) h.k.f.limits[op] = saved;
      }
    }
    expect(await h.claudeRuns(t)).toBe(0);
  });
});
