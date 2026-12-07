// K-1511「Bridge が 1 往復の確かめ（K-1510 の probe）に自分の AI で答える」の試験。行 ID（K1511-BRG-…）は 11_tickets/K-1511.md の表の行と 1 対 1。
//   確かめの渡し方と答えの口は K-1510 の形：生きている知らせ（POST /api/v1/bridge/heartbeat）の答えの data.probe に { id（uuid）, challenge（英数字 8 けた）}、
//   答えは POST /api/v1/bridge/probes/{id}/result に { ok, answer, code?, detail? }（冪等キーの頭が要る）・答えは 200 { data: { state: ready|failed } }／404 E-CONN-020。
//   輪の行は本物の startLoop を、この試験の中の偽の Kaname（node:http・頭も貯める）と偽の CLI（fake-claude.mjs：「答え:」＋指示文の 1 行目を返す・
//   SILENT＝返事なしで終わる・SLOW＝居座る・ゆっくり＝0.9 秒かけて返す）で通す。runProbe を直に呼ぶ行（026・030・033・036・086）は、
//   新しいファイル apps/bridge/src/probe.ts を試験の中で読む（実装の前の切る段の確かめで、ファイルが無いことをファイルの外の赤にしない）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BRIDGE_PROTOCOL, startLoop, type LoopState } from "../src/loop";
import { forgetClaude } from "../src/runner";

const MINE = "kpc_k1511probe_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const PID = (n: number) => `00000000-0000-4000-8000-0000000015${String(n).padStart(2, "0")}`;
const CH = "Ab3dE5gH";
type Verify = { state: "checking" | "ready" | "failed"; at: string; reason: string | null } | null;
interface Hit {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
  key: string | null;
  at: number;
}

const PROBE_MISMATCH = "自分の AI の返事が確かめの合図と合いませんでした";
const PROBE_TIMEOUT = "確かめが 2 分で終わりませんでした";
const PROBE_NOT_RUN = "自分の AI が動きませんでした";
const PROBE_REJECTED = "Kaname が確かめの結果を受け取りませんでした";
const PROBE_EXPIRED = "確かめの時間が切れました。Kaname の画面からもう一度確かめてください";

beforeAll(() => {
  process.env["KANAME_CLAUDE_BIN"] = join(__dirname, "fake-claude.mjs");
  forgetClaude();
});
afterAll(() => {
  delete process.env["KANAME_CLAUDE_BIN"];
  forgetClaude();
});

interface Kaname {
  /** 生きている知らせに付ける確かめ（呼ばれるたびに 1 つ取り出す。空なら null） */
  probes: ({ id: string; challenge: string } | null)[];
  /** 仕事を取る口が返す仕事（1 つずつ取り出す） */
  jobs: Record<string, unknown>[];
  /** 仕事を取る口の答えに付ける確かめ（K-1510 の渡す前の 1 往復・A7。取るたびに 1 つ取り出し、付けた回は job null） */
  takeProbes: ({ id: string; challenge: string } | null)[];
  /** 答えの口の状態コードと state（既定 200・ready）。関数なら呼ばれるたびに決める */
  result: { status: number; state: string } | (() => { status: number; state: string });
  /** 生きている知らせの答えを遅らせる ms */
  beatDelay: number;
}
async function fakeKaname(k: Kaname): Promise<{ base: string; hits: Hit[]; close: () => Promise<void> }> {
  const hits: Hit[] = [];
  const server: Server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const path = req.url ?? "";
      const key = typeof req.headers["idempotency-key"] === "string" ? req.headers["idempotency-key"] : null;
      hits.push({
        method: req.method ?? "",
        path,
        body: raw ? (JSON.parse(raw) as Record<string, unknown>) : null,
        key,
        at: Date.now(),
      });
      const send = (data: unknown, status = 200) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(status < 300 ? { data } : { error: "x", code: "E-CONN-020" }));
      };
      if (path === "/api/v1/bridge/heartbeat")
        return void setTimeout(
          () => send({ ok: true, browser: null, device_id: "d1", probe: k.probes.shift() ?? null }, 201),
          k.beatDelay,
        );
      if (path === "/api/v1/bridge/jobs/take") {
        const tp = k.takeProbes.shift() ?? null;
        if (tp) return send({ job: null, forbidden_domains: [], next_ms: 0, outdated: false, probe: tp }, 201);
        return send({ job: k.jobs.shift() ?? null, forbidden_domains: [], next_ms: 50, outdated: false }, 201);
      }
      if (path === "/api/v1/bridge/mirror-targets") return send([]);
      if (/\/control$/.test(path)) return send({ stop: false });
      if (/^\/api\/v1\/bridge\/probes\/[^/]+\/result$/.test(path)) {
        const rr = typeof k.result === "function" ? k.result() : k.result;
        return send({ state: rr.state }, rr.status);
      }
      return send({ ok: true }, req.method === "POST" ? 201 : 200);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const a = server.address();
  const base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
  return { base, hits, close: () => new Promise<void>((r) => server.close(() => r())) };
}
const isResult = (h: Hit, n?: number) =>
  h.method === "POST" &&
  (n === undefined
    ? /\/bridge\/probes\/[^/]+\/result$/.test(h.path)
    : h.path === `/api/v1/bridge/probes/${PID(n)}/result`);

/** 輪を回し、until が真（既定：答えの口が呼ばれた）になるまで最大 10 秒（maxMs）待って止める。見た呼び出しと verify の並びを返す */
async function run(
  k: Partial<Kaname>,
  o: {
    until?: (h: Hit[]) => boolean;
    probeWaitMs?: number;
    heartbeatMs?: number;
    gone?: () => void;
    settle?: number;
    maxMs?: number;
  } = {},
) {
  const kk: Kaname = {
    probes: [],
    jobs: [],
    takeProbes: [],
    result: { status: 200, state: "ready" },
    beatDelay: 0,
    ...k,
  };
  const f = await fakeKaname(kk);
  const states: LoopState[] = [];
  const t0 = Date.now();
  const stop = startLoop({
    apiBase: f.base,
    sessionId: () => MINE,
    health: async () => ({}),
    onChange: (s) => states.push(s),
    onGone: o.gone ?? (() => undefined),
    ...(o.heartbeatMs ? { heartbeatMs: o.heartbeatMs } : {}),
    ...(o.probeWaitMs ? { probeWaitMs: o.probeWaitMs } : {}),
  } as Parameters<typeof startLoop>[0]);
  const done = o.until ?? ((h: Hit[]) => h.some((x) => isResult(x)));
  while (!done(f.hits) && Date.now() - t0 < (o.maxMs ?? 10_000)) await new Promise((r) => setTimeout(r, 30));
  const ms = Date.now() - t0;
  await new Promise((r) => setTimeout(r, o.settle ?? 200));
  stop();
  await f.close();
  const verifies = states.map((s) => ((s as unknown as { verify?: Verify }).verify ?? null) as Verify);
  return { hits: f.hits, verifies, states, ms, stop };
}
const last = (v: Verify[]) => v[v.length - 1] ?? null;

describe("K-1511 1 往復の確かめに答える（輪の中）", () => {
  it("K1511-BRG-025 正常：知らせの答えに確かめが来たら、自分の AI を 1 回動かし、答えの口に {ok: true, answer: <challenge>} を冪等キー probe-<id> で 1 回送る。Kaname が ready と返すと verify は checking の後に ready。仕事の口（/jobs/…）は呼ばない", async () => {
    const r = await run({ probes: [{ id: PID(1), challenge: CH }] });
    const res = r.hits.filter((h) => isResult(h, 1));
    expect(res).toHaveLength(1);
    expect(res[0]!.body).toEqual({ ok: true, answer: CH });
    expect(res[0]!.key).toBe(`probe-${PID(1)}`);
    const seq = r.verifies.filter((v): v is NonNullable<Verify> => v !== null).map((v) => v.state);
    expect(seq[0]).toBe("checking");
    expect(last(r.verifies)).toMatchObject({ state: "ready", reason: null });
    expect(Number.isNaN(Date.parse(last(r.verifies)!.at))).toBe(false);
    expect(r.hits.some((h) => /\/bridge\/jobs\/[^/]+\//.test(h.path))).toBe(false);
  });

  it("K1511-BRG-027 Kaname が通さない（答えの口が {state: failed}）：verify は failed・理由「自分の AI の返事が確かめの合図と合いませんでした」", async () => {
    const r = await run({ probes: [{ id: PID(2), challenge: CH }], result: { status: 200, state: "failed" } });
    expect(last(r.verifies)).toMatchObject({ state: "failed", reason: PROBE_MISMATCH });
  });

  it("K1511-BRG-034 約束の版：BRIDGE_PROTOCOL は 6（確かめに答えられる版）で、生きている知らせと仕事を取る口の体の protocol も 6", async () => {
    expect(BRIDGE_PROTOCOL).toBe(6);
    const r = await run(
      {},
      {
        until: (h) =>
          h.some((x) => x.path === "/api/v1/bridge/jobs/take") && h.some((x) => x.path === "/api/v1/bridge/heartbeat"),
      },
    );
    expect(r.hits.find((h) => h.path === "/api/v1/bridge/heartbeat")?.body?.["protocol"]).toBe(6);
    expect(r.hits.find((h) => h.path === "/api/v1/bridge/jobs/take")?.body?.["protocol"]).toBe(6);
  });

  it("K1511-BRG-031 失敗（手順 2 答えが 404 E-CONN-020＝その確かめは Kaname で終わっている：時間切れ・新しい確かめに替わった）：verify は failed・理由「確かめの時間が切れました。…」（確かめていないのに「確かめています」と出し続けない）。鍵は捨てない。新しい id の確かめが来たら checking に戻って答え直す", async () => {
    let gone = 0;
    let n = 0;
    const r = await run(
      {
        probes: [
          { id: PID(5), challenge: CH },
          null, // 404 の答えを先に済ませる間（新しい確かめは後の知らせで来る）
          null,
          { id: PID(11), challenge: CH },
        ],
        result: () => (++n === 1 ? { status: 404, state: "" } : { status: 200, state: "ready" }),
      },
      { gone: () => gone++, heartbeatMs: 150, until: (h) => h.some((x) => isResult(x, 11)) },
    );
    expect(r.hits.filter((h) => isResult(h, 5))).toHaveLength(1);
    const seq = r.verifies.filter((v): v is NonNullable<Verify> => v !== null);
    const i = seq.findIndex((v) => v.state === "failed" && v.reason === PROBE_EXPIRED);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(seq.slice(i + 1).some((v) => v.state === "checking")).toBe(true);
    expect(last(r.verifies)).toMatchObject({ state: "ready", reason: null });
    expect(gone).toBe(0);
  });

  it("K1511-BRG-032 守り（手順 2 答えが 410 で拒まれる＝この PC の鍵がもう通らない）：onGone を 1 回呼び、verify は failed にせず null（null にした後の onChange で窓に届く＝最後の状態が checking のまま残らない）", async () => {
    let gone = 0;
    const r = await run(
      { probes: [{ id: PID(6), challenge: CH }], result: { status: 410, state: "" } },
      { gone: () => gone++ },
    );
    expect(gone).toBe(1);
    expect(last(r.verifies)).toBeNull();
    expect(r.verifies.some((v) => v?.state === "failed")).toBe(false);
  });

  it("K1511-BRG-037 失敗（手順 2 答えの形を断られる：422）：送り直さず（1 回だけ）、verify は failed・理由「Kaname が確かめの結果を受け取りませんでした」", async () => {
    const r = await run({ probes: [{ id: PID(7), challenge: CH }], result: { status: 422, state: "" } });
    expect(r.hits.filter((h) => isResult(h, 7))).toHaveLength(1);
    expect(last(r.verifies)).toMatchObject({ state: "failed", reason: PROBE_REJECTED });
  });

  it("K1511-BRG-038 失敗（手順 2 Kaname が一時的に落ちている：503）：同じ冪等キーで送り直し、2 回目が 200 ready なら verify は ready", async () => {
    let n = 0;
    const r = await run(
      {
        probes: [{ id: PID(8), challenge: CH }],
        result: () => (++n === 1 ? { status: 503, state: "" } : { status: 200, state: "ready" }),
      },
      { until: (h) => h.filter((x) => isResult(x, 8)).length >= 2 },
    );
    const res = r.hits.filter((h) => isResult(h, 8));
    expect(res.length).toBeGreaterThanOrEqual(2);
    expect(new Set(res.map((h) => h.key))).toEqual(new Set([`probe-${PID(8)}`]));
    expect(last(r.verifies)).toMatchObject({ state: "ready" });
  });

  it("K1511-BRG-035 二重に入らない：答える前の知らせで同じ id の確かめがもう 1 回来ても AI は 1 回・答えも 1 回。違う id が来たらもう 1 回答える", async () => {
    const r = await run(
      {
        probes: [
          { id: PID(9), challenge: CH },
          { id: PID(9), challenge: CH },
          { id: PID(9), challenge: CH },
          { id: PID(10), challenge: "Zz9yX8wV" },
        ],
      },
      { heartbeatMs: 150, until: (h) => h.some((x) => isResult(x, 10)) },
    );
    expect(r.hits.filter((h) => isResult(h, 9))).toHaveLength(1);
    expect(r.hits.filter((h) => isResult(h, 10))).toHaveLength(1);
    expect(r.hits.find((h) => isResult(h, 10))!.body).toEqual({ ok: true, answer: "Zz9yX8wV" });
  });

  it("K1511-BRG-039 時間（仕事の最中に確かめが来た）：AI は同時に 2 つ動かさない。いまの仕事の結末（finish）を送ってから確かめに答える", async () => {
    const job = {
      job_id: "00000000-0000-4000-8000-000000001599",
      prompt: "ゆっくり 答えて",
      agent_session_id: null,
      conversation_id: null,
    };
    const r = await run(
      { probes: [{ id: PID(11), challenge: CH }], jobs: [job], beatDelay: 150 },
      { until: (h) => h.some((x) => isResult(x, 11)) },
    );
    const fin = r.hits.findIndex((h) => h.path === `/api/v1/bridge/jobs/${job.job_id}/finish`);
    const res = r.hits.findIndex((h) => isResult(h, 11));
    expect(fin).toBeGreaterThanOrEqual(0);
    expect(res).toBeGreaterThan(fin);
    expect(r.hits[res]!.body).toEqual({ ok: true, answer: CH });
  });

  it("K1511-BRG-040 入力（確かめの形が違う）：id が uuid でない・challenge が英数字 6〜40 字でない確かめは、AI を起こさず答えの口も呼ばず、verify は変えない（null のまま）", async () => {
    const r = await run(
      {
        probes: [
          { id: "not-a-uuid", challenge: CH },
          { id: PID(12), challenge: "ab" },
          { id: PID(12), challenge: "Ab3dE5gH!" },
          { id: PID(12), challenge: "a".repeat(41) },
        ],
      },
      { heartbeatMs: 100, until: () => false, settle: 0 },
    );
    expect(r.hits.filter((h) => isResult(h))).toEqual([]);
    expect(r.verifies.every((v) => v === null)).toBe(true);
  }, 15_000);

  it("K1511-BRG-042 時間（つないだ直後）：startLoop が返す止める関数の beatNow() を呼ぶと、60 秒を待たずに生きている知らせを 1 回送る（つないだ直後の確かめを早く受け取る）", async () => {
    const f = await fakeKaname({
      probes: [],
      jobs: [],
      takeProbes: [],
      result: { status: 200, state: "ready" },
      beatDelay: 0,
    });
    const stop = startLoop({
      apiBase: f.base,
      sessionId: () => MINE,
      health: async () => ({}),
      onChange: () => undefined,
      onGone: () => undefined,
    }) as ReturnType<typeof startLoop> & { beatNow: () => void };
    const beats = () => f.hits.filter((h) => h.path === "/api/v1/bridge/heartbeat").length;
    const t0 = Date.now();
    while (beats() < 1 && Date.now() - t0 < 3_000) await new Promise((r) => setTimeout(r, 20));
    expect(beats()).toBe(1);
    stop.beatNow();
    const t1 = Date.now();
    while (beats() < 2 && Date.now() - t1 < 3_000) await new Promise((r) => setTimeout(r, 20));
    expect(beats()).toBe(2);
    expect(Date.now() - t1).toBeLessThan(3_000);
    stop();
    await f.close();
  });
});

describe("K-1511 仕事を渡す前の 1 往復（K-1510 の取る口の答えの確かめ・代表の答え A7 answer=736fd53b74d9）", () => {
  const isTake = (h: Hit) => h.method === "POST" && h.path === "/api/v1/bridge/jobs/take";
  const job = {
    job_id: "00000000-0000-4000-8000-000000001598",
    prompt: "答えて",
    agent_session_id: null,
    conversation_id: null,
  };

  it("K1511-BRG-083 入口（取る口の答えに確かめ）：1 回目の取りの答えに probe が付いたら、取り直す前に {ok: true, answer: <challenge>} を冪等キー probe-<id> で 1 回送り、その後に取り直して仕事を受け取る（finish を送る）", async () => {
    const r = await run(
      { takeProbes: [{ id: PID(13), challenge: CH }], jobs: [job] },
      { until: (h) => h.some((x) => x.path === `/api/v1/bridge/jobs/${job.job_id}/finish`) },
    );
    const first = r.hits.findIndex(isTake);
    const res = r.hits.findIndex((h) => isResult(h, 13));
    const fin = r.hits.findIndex((h) => h.path === `/api/v1/bridge/jobs/${job.job_id}/finish`);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(res).toBeGreaterThan(first);
    expect(r.hits.slice(first + 1, res).filter(isTake)).toEqual([]);
    expect(r.hits.filter((h) => isResult(h, 13))).toHaveLength(1);
    expect(r.hits[res]!.body).toEqual({ ok: true, answer: CH });
    expect(r.hits[res]!.key).toBe(`probe-${PID(13)}`);
    expect(r.hits.slice(res + 1).some(isTake)).toBe(true);
    expect(fin).toBeGreaterThan(res);
  });

  it("K1511-BRG-084 時間（確かめ中に仕事が来た）：取る口の答えの確かめに AI が居座る間（合図に SLOW・probeWaitMs 600）、Kaname に仕事が在っても取る口を呼ばない（答えの口まで 500ms 以上・その間の取りは 0）", async () => {
    const r = await run(
      { takeProbes: [{ id: PID(14), challenge: "SLOWab12" }], jobs: [job], result: { status: 200, state: "failed" } },
      { probeWaitMs: 600, until: (h) => h.some((x) => isResult(x, 14)) },
    );
    const first = r.hits.findIndex(isTake);
    const res = r.hits.findIndex((h) => isResult(h, 14));
    expect(first).toBeGreaterThanOrEqual(0);
    expect(res).toBeGreaterThan(first);
    expect(r.hits[res]!.at - r.hits[first]!.at).toBeGreaterThanOrEqual(500);
    expect(r.hits.slice(first + 1, res).filter(isTake)).toEqual([]);
  });

  it(`K1511-BRG-085 失敗（1 往復が時間切れ）：{ok: false, answer: "", code: "E-CONN-021", detail: 「確かめが 2 分で終わりませんでした」} を 1 回だけ送る。その後の取り（job null・probe なし）が 2 回以上続いても AI を動かし直さず、verify は failed のまま`, async () => {
    const r = await run(
      { takeProbes: [{ id: PID(15), challenge: "SLOWcd34" }], result: { status: 200, state: "failed" } },
      {
        probeWaitMs: 600,
        until: (h) => {
          const res = h.findIndex((x) => isResult(x, 15));
          return res >= 0 && h.slice(res + 1).filter(isTake).length >= 2;
        },
      },
    );
    const res = r.hits.findIndex((h) => isResult(h, 15));
    expect(res).toBeGreaterThanOrEqual(0);
    expect(r.hits.slice(res + 1).filter(isTake).length).toBeGreaterThanOrEqual(2);
    expect(r.hits.filter((h) => isResult(h))).toHaveLength(1);
    expect(r.hits[res]!.body).toEqual({ ok: false, answer: "", code: "E-CONN-021", detail: PROBE_TIMEOUT });
    expect(last(r.verifies)).toMatchObject({ state: "failed", reason: PROBE_TIMEOUT });
  });

  it(`K1511-BRG-087 操作の揺れ（答えを送り切れず同じ確かめがまた来る・PM の決め P41）：答えの口が 503 を回し切る（8 回・unreachable）→ その後の取りの答えにも同じ id の確かめ → AI を動かし直さず（答えの口は 8 回のまま）、次の取りまで 0 でなく間を置く（300ms・600ms と FINISH_RETRY_MS の順に延ばす）・verify は failed のまま`, async () => {
    const p = { id: PID(17), challenge: CH };
    const after8 = (h: Hit[]) => {
      const rs = h.map((x, i) => (isResult(x, 17) ? i : -1)).filter((i) => i >= 0);
      return rs.length >= 8 ? rs[7]! : -1;
    };
    const r = await run(
      { takeProbes: [p, p, p, p, p, p, p], result: { status: 503, state: "x" } },
      {
        maxMs: 75_000,
        until: (h) => {
          const i = after8(h);
          return i >= 0 && h.slice(i + 1).filter(isTake).length >= 3;
        },
      },
    );
    const i = after8(r.hits);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(r.hits.filter((h) => isResult(h))).toHaveLength(8);
    expect(r.hits.filter((h) => isResult(h)).every((h) => h.key === `probe-${PID(17)}`)).toBe(true);
    const takes = r.hits.slice(i + 1).filter(isTake);
    expect(takes.length).toBeGreaterThanOrEqual(3);
    expect(takes[1]!.at - takes[0]!.at).toBeGreaterThanOrEqual(250);
    expect(takes[2]!.at - takes[1]!.at).toBeGreaterThanOrEqual(550);
    expect(last(r.verifies)).toMatchObject({ state: "failed", reason: "Kaname に確かめの結果を届けられませんでした" });
  }, 90_000);
});

describe("K-1511 確かめの中身（runProbe を直に呼ぶ）", () => {
  type Rep = "ready" | "failed" | "stale" | "rejected" | "gone" | "unreachable";
  const load = async () => await import("../src/probe");
  const probe = { id: PID(20), challenge: CH };

  it("K1511-BRG-026 渡す仕事の形：自分の AI には道具・ブラウザ・会話・道具の鍵・付けた資料・前の会話を渡さない（tools [] ・allowed_tools [] ・browser off・conversation_id／tool_token／attachments／agent_session_id null）。指示文は PROBE_PROMPT(challenge)（1 行目に challenge）・job_id は probe-<id>。許可や問い合わせには許さないで答える", async () => {
    const { runProbe, PROBE_PROMPT } = await load();
    const got: Record<string, unknown>[] = [];
    let answer: unknown = null;
    const reports: Record<string, unknown>[] = [];
    await runProbe(
      {
        run: (async (job: Record<string, unknown>, hooks: { ask: (q: unknown) => Promise<unknown> }) => {
          got.push(job);
          answer = await hooks.ask({ requestId: "r1", tool: "Bash", input: {}, summary: "ls" });
          return { state: "done", result: `ok ${CH}`, agent_session_id: null };
        }) as never,
        stop: () => undefined,
        report: async (b: Record<string, unknown>): Promise<Rep> => (reports.push(b), "ready"),
        onVerify: () => undefined,
      },
      probe,
    );
    expect(PROBE_PROMPT(CH).split("\n")[0]).toContain(CH);
    expect(got).toHaveLength(1);
    expect(got[0]).toEqual({
      job_id: `probe-${PID(20)}`,
      prompt: PROBE_PROMPT(CH),
      agent_session_id: null,
      conversation_id: null,
      tools: [],
      allowed_tools: [],
      browser: "off",
      tool_token: null,
      attachments: null,
    });
    expect(answer).toMatchObject({ allow: false });
    expect(reports).toEqual([{ ok: true, answer: CH }]);
  });

  it("K1511-BRG-033 返事に合図が無い：answer は返事の前後の空白を落とした頭から 40 字（コードポイント）。合図があれば合図だけ（前後の字は送らない）", async () => {
    const { runProbe } = await load();
    for (const [result, want] of [
      [`  ${"字".repeat(60)}  `, "字".repeat(40)],
      [`はい。合図は ${CH} です`, CH],
    ] as const) {
      const reports: Record<string, unknown>[] = [];
      await runProbe(
        {
          run: (async () => ({ state: "done", result, agent_session_id: null })) as never,
          stop: () => undefined,
          report: async (b: Record<string, unknown>): Promise<Rep> => (reports.push(b), "failed"),
          onVerify: () => undefined,
        },
        probe,
      );
      expect(reports).toEqual([{ ok: true, answer: want }]);
    }
  });

  it("K1511-BRG-030 入力（確かめの形）：isProbe は id が uuid で challenge が英数字 6〜40 字の物だけ真（null・欄が無い・数・記号入り・41 字は偽）", async () => {
    const { isProbe } = await load();
    expect(isProbe({ id: PID(21), challenge: CH })).toBe(true);
    expect(isProbe({ id: PID(21), challenge: "a".repeat(40) })).toBe(true);
    for (const x of [
      null,
      undefined,
      "x",
      { id: PID(21) },
      { id: 1, challenge: CH },
      { id: "x", challenge: CH },
      { id: PID(21), challenge: "abcde" },
      { id: PID(21), challenge: "ab-cd-ef" },
      { id: PID(21), challenge: "a".repeat(41) },
    ])
      expect(isProbe(x), JSON.stringify(x)).toBe(false);
  });

  it('K1511-BRG-028 失敗（手順 1 自分の AI が返事なしで終わる：runClaude が stopped）：{ok: false, answer: "", code: "E-CONN-021", detail: 「自分の AI が動きませんでした（<runClaude の理由>）」}。verify は failed で reason は detail と同じ', async () => {
    const { runProbe } = await load();
    const reports: Record<string, unknown>[] = [];
    const verifies: { state: string; reason: string | null }[] = [];
    await runProbe(
      {
        run: (async () => ({
          state: "stopped",
          reason: "Claude Code が何も返さずに終わりました",
          agent_session_id: null,
        })) as never,
        stop: () => undefined,
        report: async (b: Record<string, unknown>): Promise<Rep> => (reports.push(b), "failed"),
        onVerify: (v: { state: string; reason: string | null }) => verifies.push(v),
      },
      probe,
    );
    const detail = `${PROBE_NOT_RUN}（Claude Code が何も返さずに終わりました）`;
    expect(reports).toEqual([{ ok: false, answer: "", code: "E-CONN-021", detail }]);
    expect(verifies.map((v) => v.state)).toEqual(["checking", "failed"]);
    expect(verifies.at(-1)).toMatchObject({ reason: detail });
  });

  it('K1511-BRG-029 時間（手順 1 が時間切れ）：待つ上限（waitMs 300）で stop を 1 回呼び、{ok: false, answer: "", code: "E-CONN-021", detail: 「確かめが 2 分で終わりませんでした」}。verify も failed で同じ理由。5 秒以内に返る', async () => {
    const { runProbe } = await load();
    const reports: Record<string, unknown>[] = [];
    const verifies: { state: string; reason: string | null }[] = [];
    let release: (() => void) | null = null;
    const stops: string[] = [];
    const t0 = Date.now();
    await runProbe(
      {
        run: (() =>
          new Promise((res) => {
            release = () => res({ state: "stopped", reason: "止めました", agent_session_id: null });
          })) as never,
        stop: (why: string) => {
          stops.push(why);
          release?.();
        },
        report: async (b: Record<string, unknown>): Promise<Rep> => (reports.push(b), "failed"),
        onVerify: (v: { state: string; reason: string | null }) => verifies.push(v),
        waitMs: 300,
      },
      probe,
    );
    expect(Date.now() - t0).toBeLessThan(5_000);
    expect(stops).toEqual([PROBE_TIMEOUT]);
    expect(reports).toEqual([{ ok: false, answer: "", code: "E-CONN-021", detail: PROBE_TIMEOUT }]);
    expect(verifies.at(-1)).toMatchObject({ state: "failed", reason: PROBE_TIMEOUT });
  });

  it('K1511-BRG-036 失敗（手順 1 起こす所で投げる）：投げずに返り、{ok: false, answer: "", code: "E-CONN-021", detail: 「自分の AI が動きませんでした」}（投げた字は入れない）。verify は failed で同じ理由', async () => {
    const { runProbe } = await load();
    const reports: Record<string, unknown>[] = [];
    const verifies: { state: string; reason: string | null }[] = [];
    await expect(
      runProbe(
        {
          run: (async () => {
            throw new Error("秘密の道 /Users/someone/.claude");
          }) as never,
          stop: () => undefined,
          report: async (b: Record<string, unknown>): Promise<Rep> => (reports.push(b), "failed"),
          onVerify: (v: { state: string; reason: string | null }) => verifies.push(v),
        },
        probe,
      ),
    ).resolves.toBeUndefined();
    expect(reports).toEqual([{ ok: false, answer: "", code: "E-CONN-021", detail: PROBE_NOT_RUN }]);
    expect(verifies.at(-1)).toMatchObject({ state: "failed", reason: PROBE_NOT_RUN });
    expect(JSON.stringify(reports)).not.toContain("/Users/");
  });

  it("K1511-BRG-041 届けられない（手順 2 を送り直し切った）：report が unreachable なら verify は failed・理由「Kaname に確かめの結果を届けられませんでした」", async () => {
    const { runProbe } = await load();
    const verifies: { state: string; reason: string | null }[] = [];
    await runProbe(
      {
        run: (async () => ({ state: "done", result: CH, agent_session_id: null })) as never,
        stop: () => undefined,
        report: async (): Promise<Rep> => "unreachable",
        onVerify: (v: { state: string; reason: string | null }) => verifies.push(v),
      },
      probe,
    );
    expect(verifies.at(-1)).toMatchObject({ state: "failed", reason: "Kaname に確かめの結果を届けられませんでした" });
  });
  it("K1511-BRG-086 守り（答えない試験の PC を作らない）：画面の試験の偽の CLI（scripts/dev/fake-claude-demo.mjs）でも、本物の runClaude の確かめは合図を返して通る（送る体 {ok: true, answer: <challenge>}・verify は ready）", async () => {
    const { runProbe } = await load();
    const { runClaude, stopCurrent } = await import("../src/runner");
    process.env["KANAME_CLAUDE_BIN"] = join(__dirname, "..", "..", "..", "scripts", "dev", "fake-claude-demo.mjs");
    forgetClaude();
    try {
      const reports: Record<string, unknown>[] = [];
      const verifies: { state: string; reason: string | null }[] = [];
      await runProbe(
        {
          run: runClaude,
          stop: stopCurrent,
          report: async (b: Record<string, unknown>): Promise<Rep> => (reports.push(b), "ready"),
          onVerify: (v: { state: string; reason: string | null }) => verifies.push(v),
          waitMs: 20_000,
        },
        { id: PID(21), challenge: CH },
      );
      expect(reports).toEqual([{ ok: true, answer: CH }]);
      expect(verifies.at(-1)).toMatchObject({ state: "ready" });
    } finally {
      process.env["KANAME_CLAUDE_BIN"] = join(__dirname, "fake-claude.mjs");
      forgetClaude();
    }
  }, 30_000);
});
