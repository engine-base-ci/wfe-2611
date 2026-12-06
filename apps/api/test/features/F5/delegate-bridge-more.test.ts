// K-62「AI に任せる」の単体の試験：PC が呼ぶ口（takeBridgeJob・reportJobProgress・getJobControl・callKanameTool・finishBridgeJob）（口・本物の DB）。
//   名前の頭の行 ID（K62-API-…）は 11_tickets/K-62.md の表のマスと分岐に 1 対 1 で結ぶ。人が呼ぶ口は delegate.test.ts。
//   PC の印は本物（引き取りで返った "kpc_…" を x-bridge-session に載せる）。時刻は眠らずに DB の行の時刻を動かす（D-128.130）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
//   K-1463 で 800 行の上限（R-161）に合わせて delegate-bridge.test.ts から分けた後ろの半分（中身は分ける前のまま）。土台と道具は delegate-bridge.harness.ts。
import { describe, expect, it } from "vitest";
import type { Person } from "../fixture.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ActionRunView, JobControl } from "@kaname/contracts/schemas";
import { createRepository } from "@kaname/db/repository";
import { ObjectStore } from "@kaname/storage";
import { localDriver } from "@kaname/storage/local";
import { agentToolRoutes } from "../../../src/auth/agent-tools.js";
import { data, delegateOk, MSG, sha, type Device } from "./delegate-kit.js";
import {
  setupDelegateBridge,
  k,
  other,
  SESS,
  fresh,
  started,
  runRow,
  artifactVersions,
  systemLines,
} from "./delegate-bridge.harness.js";

setupDelegateBridge();

describe("K-62 AI に任せる：PC が取る・様子を返す・終わる（PC の口・本物の DB）", () => {
  it("K62-API-054 動いている × PC が止まった・やめたで「終わった」：実行は stopped・cancelled、段は作業中に戻り、やり取りに止まった 1 行", async () => {
    for (const [state, status] of [
      ["stopped", "stopped"],
      ["cancelled", "cancelled"],
    ] as const) {
      const { p, pc } = await fresh(`${state} の人`);
      const { t, d } = await started(p, pc);
      const r = await k.finish(pc, d.job_id, { state, reason: "あなたが止めました" });
      expect(await data(r)).toMatchObject({ outcome: "stopped" });
      expect(await runRow(d.run_id)).toMatchObject({ status_id: status });
      expect(await k.stageOf(t)).toBe("doing");
      expect((await systemLines(t)).at(-1)).toContain("止まりました");
    }
  });

  it("K62-API-055 動いている（受け取った PC の列が空の古い行）× その人の PC が「何も動かしていない」と取りに来る：古い行は止める（どの PC が受け取ったか分からないので、その人の PC で片づける）", async () => {
    const { p, pc } = await fresh("古い行の人");
    const { d } = await started(p, pc);
    await k.f.admin.query("update bridge_jobs set taken_session_id = null where id = $1", [d.job_id]);
    const another = await k.device(p, "別の 1 台");
    await k.take(another, { idle: true });
    expect((await runRow(d.run_id))["status_id"]).toBe("stopped");
  });

  it("K62-API-043 会話（chat）の仕事が待っている間に任せる：同じ PC が古い順に片づける。会話の仕事も契約の口で取れて、結末が会話に入る", async () => {
    const { p, pc } = await fresh("会話もする人");
    const conv = (
      await k.q<{ id: string }>(
        "insert into conversations (tenant_id, scope_id, owner_member_id, title) values ($1, $2, $3, 'K62 の会話') returning id",
        [k.T.tenantId, k.T.rootScope, p.id],
      )
    )[0]!.id;
    await k.f.admin.query(
      "insert into bridge_jobs (tenant_id, scope_id, member_id, conversation_id, state_id, prompt, kind, permission_mode) values ($1, $2, $3, $4, 'queued', '今月の売上は？', 'chat', 'manual')",
      [k.T.tenantId, k.T.rootScope, p.id, conv],
    );
    const t = await k.ticket(p);
    const d = await delegateOk(k, p, t);
    const chat = await k.takeJob(pc);
    expect(chat).toMatchObject({ kind: "chat", conversation_id: conv });
    expect(await data(await k.finish(pc, chat.job_id, { state: "done", result: "120 万円です" }))).toMatchObject({
      outcome: "done",
    });
    expect(
      await k.n(
        "select count(*) as n from messages where conversation_id = $1 and kind = 'ai' and body = '120 万円です'",
        [conv],
      ),
    ).toBe(1);
    expect((await k.takeJob(pc)).job_id).toBe(d.job_id);
  });
});

/** 会話の仕事を 1 件積み、その人の PC で取る（会話の仕事は契約の口の上で前と同じに動く・K62-API-043） */
const chatTaken = async (p: Person, pc: Device, prompt = "今月の売上は？") => {
  const conv = (
    await k.q<{ id: string }>(
      "insert into conversations (tenant_id, scope_id, owner_member_id, title) values ($1, $2, $3, 'K62 の会話') returning id",
      [k.T.tenantId, k.T.rootScope, p.id],
    )
  )[0]!.id;
  await k.f.admin.query(
    "insert into bridge_jobs (tenant_id, scope_id, member_id, conversation_id, state_id, prompt, kind, permission_mode) values ($1, $2, $3, $4, 'queued', $5, 'chat', 'manual')",
    [k.T.tenantId, k.T.rootScope, p.id, conv, prompt],
  );
  const job = await k.takeJob(pc);
  expect(job.kind).toBe("chat");
  return { conv, job };
};
/** 記憶のまとめ（D-105.2）を始め、その人の PC で取る。会話の無い仕事 */
const digestTaken = async (p: Person, pc: Device) => {
  const digest = (
    await k.q<{ v: string }>("select app.agent_digest_start($1, current_date - 1, current_date, 1, $2) as v", [
      p.id,
      "きのうの会話を記憶にまとめて、JSON 1 つで答えてください",
    ])
  )[0]!.v;
  expect(digest, "PC がつながっていればまとめが始まる").toBeTruthy();
  const job = await k.takeJob(pc);
  expect(job.conversation_id).toBeNull();
  return { digest, job };
};
const digestRow = async (id: string) =>
  (
    await k.q<{ state_id: string; reason: string | null }>(
      "select state_id, result->>'reason' as reason from memory_digests where id = $1",
      [id],
    )
  )[0]!;

describe("K-62 AI に任せる：前の道すじから契約の口へ移した中身（途中の様子の形・待ち受け・会話の結末・道具の失敗）", () => {
  it("K62-API-063 途中の様子の種類ごとの形：決めた欄だけを残し、知らない欄と全文は持たない（init・tool・usage・plan・limit・blocked・reply・notice・D-100・D-104）", async () => {
    const { p, pc } = await fresh("様子の形の人");
    const { d } = await started(p, pc);
    const send = async (seq: number, body: Record<string, unknown>) =>
      expect((await k.progress(pc, d.job_id, { seq, ...body })).status, JSON.stringify(body).slice(0, 80)).toBe(201);
    await send(1, { kind: "init", agent_session_id: SESS.k6263, model: "claude-opus-5-5" });
    await send(2, { kind: "init", agent_session_id: SESS.k6263b, model: "悪い 名前; drop" });
    await send(3, {
      kind: "tool",
      tool: { name: "Read", target: "見積.xlsx", ok: true, ms: 12.6, input: "全文は持たない" },
    });
    await send(4, { kind: "tool", tool: { name: "Bash", ok: "yes", ms: -5 } });
    await send(5, {
      kind: "usage",
      usage: { turns: 3, input_tokens: "120", output_tokens: null, cost_usd: "", secret: 9 },
    });
    await send(6, {
      kind: "plan",
      todos: [
        { content: "前回の見積を読む", status: "completed" },
        { activeForm: "内訳を書いています", status: "謎" },
        null,
      ],
    });
    await send(7, {
      kind: "limit",
      windows: [
        { window: "five_hour", utilization: 1.7, resets_at: 1_900_000_000 },
        { window: "month", utilization: 0.1, resets_at: 1 },
        { window: "week", utilization: "x", resets_at: 1 },
      ],
    });
    await send(8, {
      kind: "blocked",
      blocked: { tool: "Navigate", domain: "bank.example.jp", service: "銀行", target: "/login", extra: "捨てる" },
    });
    await send(9, { kind: "notice", text: "お".repeat(500) });
    const ev = Object.fromEntries(
      (
        await k.q<{ seq: number; payload: Record<string, unknown> }>(
          "select seq, payload from bridge_job_events where job_id = $1 order by seq",
          [d.job_id],
        )
      ).map((x) => [x.seq, x.payload]),
    );
    expect(ev[1]).toEqual({ agent_session_id: SESS.k6263, model: "claude-opus-5-5" });
    expect(ev[2]).toEqual({ agent_session_id: SESS.k6263b, model: null }); // 名前の形でないモデルは持たない
    expect(ev[3]).toEqual({ name: "Read", target: "見積.xlsx", ok: true, ms: 13 });
    expect(ev[4]).toEqual({ name: "Bash", target: "", ok: false, ms: null }); // ok は true だけ・負の時間は持たない
    expect(ev[5]).toEqual({
      turns: 3,
      duration_ms: null,
      api_ms: null,
      input_tokens: 120,
      output_tokens: null,
      cache_read_tokens: null,
      cache_write_tokens: null,
      cost_usd: null,
    });
    expect(ev[6]).toEqual({
      todos: [
        { content: "前回の見積を読む", status: "completed" },
        { content: "内訳を書いています", status: "pending" },
        { content: "", status: "pending" },
      ],
    });
    expect(ev[7]).toEqual({ windows: [{ window: "five_hour", utilization: 1, resets_at: 1_900_000_000 }] });
    expect(ev[8]).toEqual({ tool: "Navigate", domain: "bank.example.jp", service: "銀行", target: "/login" });
    expect((ev[9] as { text: string }).text).toHaveLength(400);
    expect(JSON.stringify(ev)).not.toContain("全文は持たない");
    expect(JSON.stringify(ev)).not.toContain("捨てる");
  });

  it("K62-API-064 待ち受け（取る）：渡す仕事が無ければ、動きのある人の PC は wait_sec だけ待って返し、間をあけずに聞き直してもらう（next_ms 0）。動きの無い人の PC は待たずに返し 5 秒あけてもらう（D-097・G-16）", async () => {
    const quiet = await fresh("動きの無い人");
    let t0 = Date.now();
    const a = await data<{ job: unknown; next_ms: number; outdated: boolean }>(await k.take(quiet.pc, { wait_sec: 1 }));
    expect(Date.now() - t0, "待たない").toBeLessThan(900);
    expect(a).toMatchObject({ job: null, next_ms: 5000, outdated: false });

    const busy = await fresh("さっきまで動いていた人");
    const { d } = await started(busy.p, busy.pc);
    await k.finish(busy.pc, d.job_id, { state: "done", result: "見積です" }); // 5 分以内に終わった仕事がある＝動きがある
    t0 = Date.now();
    const b = await data<{ job: unknown; next_ms: number }>(await k.take(busy.pc, { wait_sec: 1 }));
    expect(Date.now() - t0, "wait_sec だけ待つ").toBeGreaterThanOrEqual(900);
    expect(b).toMatchObject({ job: null, next_ms: 0 });
  });

  it("K62-API-065 会話の仕事の結末：返事の「[[覚える: …]]」は返事から消して個人の記憶に入れる（D-105.1）。結末は会話に入る", async () => {
    const { p, pc } = await fresh("覚えさせる人");
    const { conv, job } = await chatTaken(p, pc);
    const r = await k.finish(pc, job.job_id, { state: "done", result: "120 万円です。[[覚える: 締めは毎月 25 日]]" });
    expect(await data(r)).toMatchObject({ ok: true, outcome: "done" });
    const msg = await k.q<{ body: string }>(
      "select body from messages where conversation_id = $1 and kind = 'ai' order by created_at",
      [conv],
    );
    expect(msg.map((x) => x.body)).toEqual(["120 万円です。"]);
    expect(
      await k.n("select count(*) as n from memories where owner_member_id = $1 and body = '締めは毎月 25 日'", [p.id]),
    ).toBe(1);
  });

  it("K62-API-066 記憶のまとめの仕事の結末：決まった形（JSON）なら記憶に入れて済み。形が違う・止まった（理由あり／なし）なら入れずに失敗と理由を残す（D-105.4）", async () => {
    const { p, pc } = await fresh("まとめる人");
    // 決まった形
    const ok = await digestTaken(p, pc);
    const json =
      '```json\n{"remembered":[{"title":"定休","body":"金曜は定休","kind":"rule"}],"merged":[],"propose":[],"discarded":[]}\n```';
    expect((await k.finish(pc, ok.job.job_id, { state: "done", result: json })).status).toBe(201);
    expect(await digestRow(ok.digest)).toMatchObject({ state_id: "done", reason: null });
    expect(
      await k.n(
        "select count(*) as n from memories where owner_member_id = $1 and body = '金曜は定休' and digest_id = $2",
        [p.id, ok.digest],
      ),
    ).toBe(1);
    // 形が違う・止まった（理由あり・理由なし）
    for (const [body, reason] of [
      [
        { state: "done", result: "まとめました。特にありません" },
        "自分のAI の答えが決まった形（JSON）ではありませんでした。もう一度押してください",
      ],
      [{ state: "stopped", reason: "あなたが止めました" }, "あなたが止めました"],
      [{ state: "stopped" }, "止まりました"],
    ] as const) {
      const g = await digestTaken(p, pc);
      expect((await k.finish(pc, g.job.job_id, body)).status, JSON.stringify(body)).toBe(201);
      expect(await digestRow(g.digest), JSON.stringify(body)).toEqual({ state_id: "failed", reason });
    }
    expect(await k.n("select count(*) as n from memories where owner_member_id = $1", [p.id])).toBe(1);
  });

  it("K62-API-067 会話の仕事の道具（契約の口へ移した 8 つ）：道具の答えが失敗（error）なら 422 と理由を返し、何も書かない。通れば 201 と答え", async () => {
    const { p, pc } = await fresh("会話の道具の人");
    const { job } = await chatTaken(p, pc, "目標を置いて");
    const goals = () => k.n("select count(*) as n from goals where created_by = $1", [p.id]);
    const before = await goals();
    const bad = await k.tool(pc, job.job_id, "goal_set", job.tool_token, { target_value: 100 });
    expect(bad.status).toBe(422);
    const b = (await bad.json()) as { code: string; details: { field: string; message: string }[] };
    expect(b.code).toBe("VALIDATION_ERROR");
    expect(b.details).toEqual([{ field: "input", message: "目標の名前が要ります" }]);
    expect(await goals()).toBe(before);
    const good = await k.tool(pc, job.job_id, "goal_set", job.tool_token, { name: "売上 1000 万", target_value: 1000 });
    expect(good.status, await good.clone().text()).toBe(201);
    expect((await data<{ result: { done: string; name: string } }>(good)).result).toMatchObject({
      done: "created",
      name: "売上 1000 万",
    });
    expect(await goals()).toBe(before + 1);
  });
});

/** 前の道すじ /api/auth-ext/bridge/artifact（道具の鍵だけで受ける口）を、本物の置き場の代わりの一時のフォルダで立てる */
const artifactRoute = async () => {
  const objects = new ObjectStore(
    await createRepository(k.f.pool),
    localDriver(mkdtempSync(join(tmpdir(), "k62-art-"))),
    {
      signingSecret: "k62-test",
    },
  );
  const app = agentToolRoutes({ appPool: k.f.pool, objects });
  return (token: string | null, name = "見積.txt") =>
    app.request("http://localhost/bridge/artifact", {
      method: "POST",
      headers: {
        "content-type": "application/octet-stream",
        ...(token ? { "x-kaname-tool-token": token } : {}),
        "x-artifact-name": encodeURIComponent(name),
      },
      body: "成果物の中身",
    });
};
const artifactsOf = (jobId: string) => k.n("select count(*) as n from artifacts where source_job_id = $1", [jobId]);

describe("K-62 AI に任せる：回 2 の確かめで出た守りと形（契約の形・前の道すじ・結果の扱い・DB の 2 層目・会話の続き）", () => {
  it("K62-API-069 答えが契約の形どおり：実行の 1 件・実行の一覧の 1 件（ActionRunView）と止める合図（JobControl）は、まだ無い時刻・途中の 1 行・止まった理由・差し戻しの理由・止める理由を null で返し、契約の形で読める", async () => {
    const { p, pc } = await fresh("契約の形の人");
    // 待っている（始めた時刻・途中の 1 行・止まった理由が無い）
    const t = await k.ticket(p);
    const d = await delegateOk(k, p, t);
    const queued = await data(await k.run(p, d.run_id));
    expect(queued).toMatchObject({
      started_at: null,
      finished_at: null,
      progress: null,
      stopped_reason: null,
      return_reason: null,
    });
    const parse = (v: unknown, what: string) => {
      const r = ActionRunView.safeParse(v);
      expect(r.success, `${what}：${JSON.stringify(r.error?.issues ?? [])}`).toBe(true);
    };
    parse(queued, "待っている実行");
    // 動いている → 止まった（理由あり・終わった時刻あり）
    await k.takeJob(pc);
    const ctl = await data(await k.control(pc, d.job_id));
    expect(ctl).toMatchObject({ stop: false, reason: null });
    const c = JobControl.safeParse(ctl);
    expect(c.success, JSON.stringify(c.error?.issues ?? [])).toBe(true);
    await k.finish(pc, d.job_id, { state: "stopped", reason: "枠に達しました" });
    const stopped = await data(await k.run(p, d.run_id));
    expect(stopped).toMatchObject({ status: "stopped", stopped_reason: "枠に達しました" });
    parse(stopped, "止まった実行");
    const list = await data<unknown[]>(await k.runs(p, t));
    expect(list.length).toBeGreaterThan(0);
    list.forEach((x, i) => parse(x, `一覧の ${i} 件目`));
  });

  it("K62-API-070 守り：前の道すじ /api/auth-ext/bridge/artifact は、チケットの仕事の道具の鍵では成果物を置けない（403・置き場にも成果物にも何も残らない）。会話の仕事の鍵でも、押した人が止められた後は 401（D-110・D-129.44・G-14）", async () => {
    const put = await artifactRoute();
    // チケットの仕事の鍵：その仕事で使える道具は ticket_read だけ（契約の口と同じ決め）
    const { p, pc } = await fresh("鍵だけで置こうとする人");
    const { d, job } = await started(p, pc);
    const r = await put(job.tool_token, "id_rsa.txt");
    expect(r.status).toBe(403);
    expect(await artifactsOf(d.job_id)).toBe(0);
    // 会話の仕事の鍵：止められる前は置ける（前の道すじの振る舞いのまま）、止められた後は 401
    const q = await fresh("会話で成果物を置く人");
    const { job: chat } = await chatTaken(q.p, q.pc);
    expect((await put(chat.tool_token)).status).toBe(201);
    expect(await artifactsOf(chat.job_id)).toBe(1);
    await k.f.admin.query("update members set suspended_at = now(), suspended_by = $2 where id = $1", [
      q.p.id,
      other.id,
    ]);
    expect((await put(chat.tool_token)).status).toBe(401);
    expect(await artifactsOf(chat.job_id)).toBe(1);
  });

  it("K62-API-071 チケットの仕事の結果は本人の書いたまま成果物に残す（空白・空行・「[[覚える: …]]」も消さない）。個人の記憶には書かない（会話の仕事だけの後処理・D-105.1 はチケットの仕事に効かない）", async () => {
    const { p, pc } = await fresh("書いたまま残す人");
    const raw = "  見積\n\n\n\n  1 行目 [[覚える: 先方Aは値引き不可]] \n";
    const { t, d } = await started(p, pc);
    expect(await data(await k.finish(pc, d.job_id, { state: "done", result: raw }))).toMatchObject({
      outcome: "awaiting_approval",
    });
    expect((await artifactVersions(t)).map((v) => v.body.text)).toEqual([raw]);
    // 印だけの結果も、返した結果なので承認待ちにする（止まった扱いにしない）
    const second = await k.ticket(p);
    const d2 = await delegateOk(k, p, second);
    await k.takeJob(pc);
    expect(await data(await k.finish(pc, d2.job_id, { state: "done", result: "[[覚える: x]]" }))).toMatchObject({
      outcome: "awaiting_approval",
    });
    expect((await artifactVersions(second)).map((v) => v.body.text)).toEqual(["[[覚える: x]]"]);
    expect(await k.n("select count(*) as n from memories where owner_member_id = $1", [p.id])).toBe(0);
  });

  it("K62-API-072 守り（2 層目）：前の道すじ /bridge/ask の関数 app.bridge_ask は、チケットの仕事の問い合わせを積まない（false・確認待ちにしない・出来事も残らない）。会話の仕事は前のとおり積む（D-129.44）", async () => {
    const { p, pc } = await fresh("ticket で聞かせる人");
    const { d } = await started(p, pc);
    const ask = async (jobId: string, req: string) =>
      (
        await k.f.pool.query<{ v: boolean }>("select app.bridge_ask($1, $2, $3, $4::jsonb) as v", [
          pc.sessionId,
          jobId,
          req,
          JSON.stringify({ tool: "Bash", input: { command: "送る" }, summary: "送ります" }),
        ])
      ).rows[0]!.v;
    expect(await ask(d.job_id, "req-ticket-1")).toBe(false);
    expect(
      await k.n("select count(*) as n from bridge_job_events where job_id = $1 and kind = 'ask'", [d.job_id]),
    ).toBe(0);
    expect(
      (await k.q<{ state_id: string }>("select state_id from bridge_jobs where id = $1", [d.job_id]))[0]!.state_id,
    ).toBe("running");
    expect(await runRow(d.run_id)).toMatchObject({ status_id: "running" });
    await k.finish(pc, d.job_id, { state: "done", result: "見積です" });
    const { job: chat } = await chatTaken(p, pc);
    expect(await ask(chat.job_id, "req-chat-1")).toBe(true);
  });

  it("K62-API-073 守り（2 層目）：DB の app.ticket_tool_read(仕事, 鍵のハッシュ, PC) は、鍵が今の仕事の鍵で、その仕事を受け取った PC のときだけ区画を返す。鍵違い・別の PC は null。仕事の id だけでは呼べない", async () => {
    const { p, pc } = await fresh("DB で読む人");
    const pc2 = await k.device(p, "同じ人の 2 台目");
    const { d, job } = await started(p, pc, "DB の 2 層目の目的");
    const read = async (hash: string, session: string) =>
      (await k.f.pool.query<{ v: unknown }>("select app.ticket_tool_read($1, $2, $3) as v", [d.job_id, hash, session]))
        .rows[0]!.v;
    expect(JSON.stringify(await read(sha(job.tool_token!), pc.sessionId))).toContain("DB の 2 層目の目的");
    expect(await read(sha("x".repeat(43)), pc.sessionId)).toBeNull();
    expect(await read(sha(job.tool_token!), pc2.sessionId)).toBeNull();
    await expect(k.f.pool.query("select app.ticket_tool_read($1) as v", [d.job_id])).rejects.toThrow(
      /does not exist|permission denied/,
    );
  });

  it("K62-API-074 会話の続きは、前と同じ人が同じ PC で任せたときだけ。同じ人の別の PC・別の人が任せたときは前の会話の番号を渡さず、チケットの記録（やり取り・決定・実行の記録）の要約から新しい会話で始める（D-129.46・D-125.155）", async () => {
    const { p, pc } = await fresh("前に任せた人");
    const pc2 = await k.device(p, "前に任せた人の 2 台目");
    const t = await k.ticket(p);
    const first = await delegateOk(k, p, t);
    expect((await k.takeJob(pc)).job_id).toBe(first.job_id);
    await k.finish(pc, first.job_id, { state: "stopped", reason: "あなたが止めました", agent_session_id: SESS.a1 });
    // 同じ人の 2 台目の PC が取る：続きにしない
    const again = await delegateOk(k, p, t);
    const onPc2 = await k.takeJob(pc2);
    expect(onPc2.job_id).toBe(again.job_id);
    expect(onPc2["agent_session_id"]).toBeNull();
    await k.finish(pc2, again.job_id, { state: "stopped", reason: "あなたが止めました", agent_session_id: SESS.a2 });
    // 別の人が任せる：その人の PC にも、仕事の行にも、前の人の会話の番号を渡さない
    // チケットの記録（やり取りの書き込み・決定・実行の記録）を置く
    const post = (
      await k.q<{ id: string }>(
        "insert into ticket_messages (tenant_id, ticket_id, author_member_id, kind, body) values ($1, $2, $3, 'post', '先方は 11 月末までに欲しいと言っています') returning id",
        [k.T.tenantId, t, p.id],
      )
    )[0]!.id;
    await k.f.admin.query(
      "insert into ticket_decisions (tenant_id, ticket_id, text, decided_by, source_message_id) values ($1, $2, '値引きはしない', $3, $4)",
      [k.T.tenantId, t, p.id, post],
    );
    const b = await fresh("あとから任せる別の人");
    const byOther = await delegateOk(k, b.p, t);
    const row = (
      await k.q<{ agent_session_id: string | null }>("select agent_session_id from bridge_jobs where id = $1", [
        byOther.job_id,
      ])
    )[0]!;
    expect(row.agent_session_id).toBeNull();
    const got = await k.takeJob(b.pc);
    expect(got.job_id).toBe(byOther.job_id);
    expect(got["agent_session_id"]).toBeNull();
    // 新しい会話は、チケットの記録の要約から始める（D-129.46・D-125.155 と同じ形）：やり取り・決定・前の実行の記録が prompt に入る
    const prompt = String(got["prompt"]);
    expect(prompt, "やり取りの書き込み").toContain("先方は 11 月末までに欲しいと言っています");
    expect(prompt, "決定").toContain("値引きはしない");
    expect(prompt, "前の実行の記録（止まった理由）").toContain("あなたが止めました");
    expect(prompt, "前の人の会話の番号は prompt にも入れない").not.toContain(SESS.a1);
    expect(prompt, "前の人の会話の番号は prompt にも入れない").not.toContain(SESS.a2);
  });
});

describe("K-62 AI に任せる：記録の要約の大きさ（G-16・D-129.46）", () => {
  it("K62-API-076 区画・やり取り・決定・実行の記録が長いチケット：本文は切らずに全文が入る（K-578 の後は本文 1 枚。前の区画は読まない）。要約だけを上限で切る（書き込みは新しい 10 件・1 件 400 字、決定は新しい 20 件、前の実行の記録は新しい 10 件・1 件 200 字。古いものから落ちる）。本文の後ろに足した要約は 8000 字まで", async () => {
    const { p, pc } = await fresh("長いやり取りの人");
    const t = await k.ticket(p);
    const nn = (i: number) => String(i).padStart(2, "0");
    // 本文 1 枚（鍵 body）を 95000 字近くにする（頭と末尾に印）。前の区画の行は読まれない（K-578）ので、入らない印の区画を 1 つ置く
    const longText = `本文頭 ${"え".repeat(94_800)} 本文末`;
    await k.f.admin.query(
      `update ticket_sections set body = jsonb_build_object(
         'doc', jsonb_build_object('type', 'doc', 'content', jsonb_build_array(jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', $2::text))))),
         'text', $2::text)
       where ticket_id = $1 and section_key = 'body'`,
      [t, longText],
    );
    await k.f.admin.query(
      "insert into ticket_sections (tenant_id, ticket_id, section_key, position, body) values ($1, $2, 'purpose', 10, jsonb_build_object('text', '読まれない前の区画の字')) on conflict (ticket_id, section_key) do nothing",
      [k.T.tenantId, t],
    );
    // 記録の無いときの中身（本文だけ）。要約はこの後ろに足す
    const base = (await k.q<{ v: { prompt: string } }>("select app.ticket_job_context($1) as v", [t]))[0]!.v.prompt;
    // 前の作る実行 12 件（止まった理由は 262 字：200 字を越えた所に末尾の印）
    for (let i = 1; i <= 12; i++) {
      const d = await delegateOk(k, p, t);
      expect((await k.takeJob(pc)).job_id).toBe(d.job_id);
      await k.finish(pc, d.job_id, { state: "stopped", reason: `実行-${nn(i)} ${"う".repeat(250)}末尾実行-${nn(i)}` });
    }
    // 12 回の任せると止まりで、引き金 tickets_change_stage が段と任せる印の更新の行を今の時刻で書く（K-1463・answer=dfc2e6da006c）。
    //   この試験が見るのは書き込みの上限なので、その行を書き込み 25 件より前（1 時間前）に置く（新しい 10 件を更新の行で埋めない）
    const changed = await k.f.admin.query(
      "update ticket_messages set created_at = now() - interval '1 hour' where ticket_id = $1 and kind = 'change'",
      [t],
    );
    expect(changed.rowCount, "任せる・止まるたびに段と印の行が残る").toBeGreaterThan(0);
    // 書き込み 25 件（古い順に 1 秒ずつ）。どれも 600 字：頭に印、400 字を越えた所に末尾の印
    for (let i = 1; i <= 25; i++)
      await k.f.admin.query(
        "insert into ticket_messages (tenant_id, ticket_id, author_member_id, kind, body, created_at) values ($1, $2, $3, 'post', $4, now() - make_interval(secs => $5))",
        [k.T.tenantId, t, p.id, `書き込み-${nn(i)} ${"あ".repeat(450)}末尾-${nn(i)}${"い".repeat(140)}`, 100 - i],
      );
    for (let i = 1; i <= 25; i++)
      await k.f.admin.query(
        "insert into ticket_decisions (tenant_id, ticket_id, text, decided_by, decided_at, created_at) values ($1, $2, $3, $4, now() - make_interval(secs => $5), now() - make_interval(secs => $5))",
        [k.T.tenantId, t, `決定-${nn(i)}`, p.id, 100 - i],
      );
    const d = await delegateOk(k, p, t);
    const job = await k.takeJob(pc);
    expect(job.job_id).toBe(d.job_id);
    const prompt = String(job["prompt"]);
    // 本文は切らずに全文・前の区画の字は入らない
    expect(prompt, "本文は全文").toContain(longText);
    expect(prompt, "前の区画は読まない").not.toContain("読まれない前の区画の字");
    // 書き込み
    for (let i = 16; i <= 25; i++) expect(prompt, `新しい書き込み ${nn(i)} は入る`).toContain(`書き込み-${nn(i)}`);
    for (let i = 1; i <= 15; i++) expect(prompt, `古い書き込み ${nn(i)} は落ちる`).not.toContain(`書き込み-${nn(i)}`);
    for (let i = 1; i <= 25; i++) expect(prompt, `書き込み ${nn(i)} は 400 字で切る`).not.toContain(`末尾-${nn(i)}`);
    // 決定
    for (let i = 6; i <= 25; i++) expect(prompt, `新しい決定 ${nn(i)} は入る`).toContain(`決定-${nn(i)}`);
    for (let i = 1; i <= 5; i++) expect(prompt, `古い決定 ${nn(i)} は落ちる`).not.toContain(`決定-${nn(i)}`);
    // 前の実行の記録
    for (let i = 3; i <= 12; i++) expect(prompt, `新しい実行 ${nn(i)} は入る`).toContain(`実行-${nn(i)}`);
    for (let i = 1; i <= 2; i++) expect(prompt, `古い実行 ${nn(i)} は落ちる`).not.toContain(`実行-${nn(i)} `);
    for (let i = 1; i <= 12; i++) expect(prompt, `実行 ${nn(i)} は 200 字で切る`).not.toContain(`末尾実行-${nn(i)}`);
    // 古い順に並べる
    expect(prompt.indexOf("書き込み-16")).toBeLessThan(prompt.indexOf("書き込み-25"));
    expect(prompt.indexOf("実行-03")).toBeLessThan(prompt.indexOf("実行-12"));
    // 本文の後ろに足した要約は 8000 字まで（本文だけのときより伸びた分）
    const added = prompt.length - base.length;
    expect(added, "要約が入る").toBeGreaterThan(0);
    expect(added, "要約は 8000 字まで").toBeLessThanOrEqual(8_000);
    // 仕事の行にも同じ中身で入る
    const row = (await k.q<{ prompt: string }>("select prompt from bridge_jobs where id = $1", [d.job_id]))[0]!;
    expect(row.prompt).toBe(prompt);
  }, 60_000);
});

describe("K-62 AI に任せる：止まったときに帯に出す文（決める人の決定 D-129.47）", () => {
  it("K62-API-075 止まった理由が届かない・PC でやめた・PC の Bridge が途中で止まった：実行の 1 件の止まった理由（帯に出る文）は決めた 3 つの文。段は作業中で、また任せられる", async () => {
    const reasonOf = async (p: Person, runId: string) =>
      (await data<{ stopped_reason: string }>(await k.run(p, runId))).stopped_reason;
    // ① 理由の無い「止まった」
    const a = await fresh("理由の届かない人");
    const ra = await started(a.p, a.pc);
    await k.finish(a.pc, ra.d.job_id, { state: "stopped" });
    expect(await reasonOf(a.p, ra.d.run_id)).toBe(MSG.noReason);
    expect(await k.stageOf(ra.t)).toBe("doing");
    // ② PC で「やめた」
    const b = await fresh("PC でやめる人");
    const rb = await started(b.p, b.pc);
    await k.finish(b.pc, rb.d.job_id, { state: "cancelled" });
    expect(await runRow(rb.d.run_id)).toMatchObject({ status_id: "cancelled" });
    expect(await reasonOf(b.p, rb.d.run_id)).toBe(MSG.cancelledOnPc);
    expect(await k.stageOf(rb.t)).toBe("doing");
    // ③ 動いている間に PC の Bridge が止まり、つながり直して「何も動かしていない」と取りに来た
    const c = await fresh("Bridge が落ちた人");
    const rc = await started(c.p, c.pc);
    await k.take(c.pc, { idle: true });
    expect(await reasonOf(c.p, rc.d.run_id)).toBe(MSG.bridgeDown);
    expect(await k.stageOf(rc.t)).toBe("doing");
    for (const t of [ra.t, rb.t, rc.t]) expect((await systemLines(t)).at(-1)).toContain("止まりました");
    // どれも走っている実行が残らないので、また任せられる
    expect((await k.delegate(a.p, ra.t)).status).toBe(201);
  });

  it("K62-API-077 入力：finish の止まった理由（reason）が長い（401 字・2001 字・5000 字）：422 にせず、切らずに全文を記録する（実行の 1 件・action_runs・bridge_jobs・やり取りの 1 行）。段は作業中（D-130.1・D-130.4）", async () => {
    for (const n of [401, 2001, 5000]) {
      const { p, pc } = await fresh(`長い理由 ${n} の人`);
      const { t, d } = await started(p, pc);
      const tail = `【おわり${n}】`;
      const reason = "理".repeat(n) + tail;
      const r = await k.finish(pc, d.job_id, { state: "stopped", reason });
      expect(r.status, `${n} 字：${await r.clone().text()}`).toBe(201);
      expect(await data(r)).toMatchObject({ outcome: "stopped" });
      const view = await data<{ status: string; stopped_reason: string }>(await k.run(p, d.run_id));
      expect(view.status, `${n} 字`).toBe("stopped");
      expect(view.stopped_reason, `${n} 字：実行の 1 件の止まった理由は全文`).toBe(reason);
      expect((await runRow(d.run_id))["error_summary"], `${n} 字：action_runs.error_summary は全文`).toBe(reason);
      const job = (
        await k.q<{ stopped_reason: string }>("select stopped_reason from bridge_jobs where id = $1", [d.job_id])
      )[0]!;
      expect(job.stopped_reason, `${n} 字：bridge_jobs.stopped_reason は全文`).toBe(reason);
      expect((await systemLines(t)).at(-1), `${n} 字：やり取りの 1 行も切らない`).toContain(tail);
      expect(await k.stageOf(t)).toBe("doing");
    }
  });

  it("K62-API-080 止まった・やめた後は tickets.delegated_to_clone が false に戻る（PC が止まった／やめたで終わった・PC の Bridge が途中で止まった・押した人が止められた）。任せている間は true", async () => {
    const flag = async (t: string) =>
      (await k.q<{ delegated_to_clone: boolean }>("select delegated_to_clone from tickets where id = $1", [t]))[0]!
        .delegated_to_clone;
    // ① PC が「止まった」「やめた」で終わる
    for (const state of ["stopped", "cancelled"] as const) {
      const { p, pc } = await fresh(`${state} で旗を下ろす人`);
      const { t, d } = await started(p, pc);
      expect(await flag(t), `${state}：任せている間は true`).toBe(true);
      await k.finish(pc, d.job_id, { state });
      expect(await flag(t), `${state}：止まったら false`).toBe(false);
      expect(await k.stageOf(t)).toBe("doing");
    }
    // ② PC の Bridge が途中で止まり、つながり直して「何も動かしていない」と取りに来た
    const b = await fresh("Bridge が落ちて旗を下ろす人");
    const rb = await started(b.p, b.pc);
    await k.take(b.pc, { idle: true });
    expect(await flag(rb.t)).toBe(false);
    // ③ 押した人が止められた
    const c = await fresh("止められて旗を下ろす人");
    const rc = await started(c.p, c.pc);
    await k.f.admin.query("update members set suspended_at = now(), suspended_by = $2 where id = $1", [
      c.p.id,
      other.id,
    ]);
    expect(await flag(rc.t)).toBe(false);
  });

  it("K62-API-078 終わった・止まった・やめた仕事 × 受け取った PC が止める合図を見に来る：200・stop: true・reason null（終わった仕事は続けない）。重ねた finish は 404。実行・仕事・段は変わらない", async () => {
    for (const [state, body] of [
      ["done", { state: "done", result: "見積の案：合計 120,000 円" }],
      ["stopped", { state: "stopped", reason: "あなたが止めました" }],
      ["cancelled", { state: "cancelled" }],
    ] as const) {
      const { p, pc } = await fresh(`${state} の後の合図の人`);
      const { t, d } = await started(p, pc);
      expect((await k.finish(pc, d.job_id, body)).status, state).toBe(201);
      const before = {
        run: (await runRow(d.run_id))["status_id"],
        job: (await k.q<{ state_id: string }>("select state_id from bridge_jobs where id = $1", [d.job_id]))[0]!
          .state_id,
        stage: await k.stageOf(t),
        lines: (await systemLines(t)).length,
      };
      const r = await k.control(pc, d.job_id);
      expect(r.status, state).toBe(200);
      expect(await data(r), state).toMatchObject({ stop: true, reason: null });
      // 終わった仕事に finish を重ねても動いている仕事でないので 404（Bridge は捨てる・K62-BRG-018）
      expect((await k.finish(pc, d.job_id, { state: "stopped", reason: "あなたが止めました" })).status, state).toBe(
        404,
      );
      expect((await runRow(d.run_id))["status_id"], state).toBe(before.run);
      expect(
        (await k.q<{ state_id: string }>("select state_id from bridge_jobs where id = $1", [d.job_id]))[0]!.state_id,
        state,
      ).toBe(before.job);
      expect(await k.stageOf(t), state).toBe(before.stage);
      expect((await systemLines(t)).length, state).toBe(before.lines);
    }
  });

  it("K62-API-079 動いている × 受け取った PC が眠っていて同じ人の別の PC が起きている：実行の 1 件・一覧の pc は受け取った PC で見て asleep。待っている実行は、その人の PC のどれかが起きていれば live（D-128.163）", async () => {
    const { p, pc } = await fresh("2 台持ちの人");
    const second = await k.device(p, "起きている 2 台目");
    const { t, d } = await started(p, pc); // pc が受け取った
    await k.lastSeen(pc, 600); // 受け取った PC は眠った
    await k.lastSeen(second, 0); // 別の PC は起きている
    expect(await data(await k.run(p, d.run_id))).toMatchObject({ status: "running", pc: "asleep" });
    const list = await data<{ id: string; pc: string }[]>(await k.runs(p, t));
    expect(list.find((x) => x.id === d.run_id)).toMatchObject({ pc: "asleep" });
    // 待っている実行（別のチケット）は、起きている 2 台目があるので live
    const q = await delegateOk(k, p, await k.ticket(p));
    expect(q).toMatchObject({ status: "queued", pc: "live" });
    expect(await data(await k.run(p, q.run_id))).toMatchObject({ status: "queued", pc: "live" });
    // 受け取った PC が起きたら、動いている実行も live に戻る
    await k.lastSeen(pc, 0);
    expect(await data(await k.run(p, d.run_id))).toMatchObject({ status: "running", pc: "live" });
  });
});
