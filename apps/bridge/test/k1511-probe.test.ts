// K-1511「Bridge が確かめの仕事（kind probe）に答える」の試験。行 ID（K1511-BRG-…）は 11_tickets/K-1511.md の表の行と 1 対 1。
//   輪の行（025・027〜029・031〜035）は本物の startLoop を偽の Kaname（fake-kaname.ts）と偽の CLI（fake-claude.mjs：「答え:」＋指示文の 1 行目を返す・
//   SILENT＝返事を出さずに終わる・SLOW＝居座る）で通す。runProbe を直に呼ぶ行（026・030・036）は、新しいファイル apps/bridge/src/probe.ts を
//   試験の中で読む（実装の前の切る段の確かめで、ファイルが無いことをファイルの外の赤にしない）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BRIDGE_PROTOCOL, startLoop, type LoopState } from "../src/loop";
import { restoreClaude, startFakeKaname, useFakeClaude, type Handler, type Seen } from "./fake-kaname";

const NONCE = "nonce_Ab12Cd34Ef56Gh78";
const MINE = "kpc_k1511probe_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const JOB_ID = (n: number) => `00000000-0000-4000-8000-0000000015${String(n).padStart(2, "0")}`;
type Verify = { state: "checking" | "ready" | "failed"; at: string; reason: string | null } | null;

const PROBE_MISMATCH = "自分の AI の返事が確かめの合図と合いませんでした";
const PROBE_TIMEOUT = "確かめが 2 分で終わりませんでした";
const PROBE_SHAPE = "確かめの仕事の形が違います";
const PROBE_NOT_RUN = "自分の AI が動きませんでした";
const PROBE_REJECTED = "Kaname が確かめの結果を受け取りませんでした";

const probeJob = (n: number, prompt: string, over: Record<string, unknown> = {}) => ({
  job_id: JOB_ID(n),
  kind: "probe",
  prompt,
  probe_nonce: NONCE,
  agent_session_id: null,
  conversation_id: null,
  tools: [],
  ...over,
});

beforeAll(() => useFakeClaude());
afterAll(() => restoreClaude());

/** 確かめの仕事を 1 つ渡して輪を回す。finish が届く（か until が真）まで最大 10 秒待つ。見た呼び出しと、輪の状態の verify の並びを返す */
async function runProbeJob(
  job: Record<string, unknown>,
  o: { handler?: Handler; until?: (s: Seen[]) => boolean; probeWaitMs?: number; gone?: () => void } = {},
): Promise<{ seen: Seen[]; verifies: Verify[]; states: LoopState[]; ms: number }> {
  const k = await startFakeKaname({ job: () => job, mine: () => MINE, ...(o.handler ? { handler: o.handler } : {}) });
  const states: LoopState[] = [];
  const t0 = Date.now();
  const stop = startLoop({
    apiBase: k.base,
    sessionId: () => MINE,
    health: async () => ({}),
    onChange: (s) => states.push(s),
    onGone: o.gone ?? (() => undefined),
    ...(o.probeWaitMs ? { probeWaitMs: o.probeWaitMs } : {}),
  } as Parameters<typeof startLoop>[0]);
  const done = o.until ?? ((s: Seen[]) => s.some((x) => x.path.endsWith(`/jobs/${String(job["job_id"])}/finish`)));
  while (!done(k.seen) && Date.now() - t0 < 10_000) await new Promise((r) => setTimeout(r, 50));
  const ms = Date.now() - t0;
  // 結末の後の状態の知らせ（verify と working）が届くまで少し待つ
  await new Promise((r) => setTimeout(r, 200));
  stop();
  await k.close();
  const verifies = states.map((s) => ((s as unknown as { verify?: Verify }).verify ?? null) as Verify);
  return { seen: k.seen, verifies, states, ms };
}
const finishOf = (seen: Seen[], n: number) => seen.find((s) => s.path === `/api/v1/bridge/jobs/${JOB_ID(n)}/finish`);
const lastVerify = (v: Verify[]) => v[v.length - 1] ?? null;

describe("K-1511 確かめの仕事に答える（輪の中）", () => {
  it("K1511-BRG-025 正常：合図を含む指示の確かめの仕事を取ると、自分の AI を 1 回動かし、finish に state done と合図を含む返事を返す。輪の verify は checking の後に ready になり、途中経過・書きかけ・会話の写しは送らない", async () => {
    const r = await runProbeJob(probeJob(1, `合図 ${NONCE} をそのまま返してください`));
    const f = finishOf(r.seen, 1);
    expect(f, "finish が届く").toBeTruthy();
    expect(f!.body).toMatchObject({ state: "done" });
    expect(String(f!.body!["result"])).toContain(NONCE);
    const states = r.verifies.filter((v): v is NonNullable<Verify> => v !== null).map((v) => v.state);
    expect(states[0]).toBe("checking");
    expect(states.at(-1)).toBe("ready");
    expect(lastVerify(r.verifies)).toMatchObject({ state: "ready", reason: null });
    expect(Number.isNaN(Date.parse(lastVerify(r.verifies)!.at))).toBe(false);
    const own = r.seen.filter((s) => s.path.includes(JOB_ID(1)));
    expect(own.map((s) => s.path)).toEqual([`/api/v1/bridge/jobs/${JOB_ID(1)}/finish`]);
    expect(r.seen.some((s) => s.path === "/api/auth-ext/bridge/partial")).toBe(false);
  });

  it("K1511-BRG-027 返事が合図と合わない：finish には state done と AI の返事をそのまま返し（判定は Kaname）、輪の verify は failed・理由「自分の AI の返事が確かめの合図と合いませんでした」", async () => {
    const r = await runProbeJob(probeJob(2, `合図を書かずに答えてください\n合図は ${NONCE}`));
    const f = finishOf(r.seen, 2);
    expect(f!.body).toMatchObject({ state: "done", result: "答え:合図を書かずに答えてください" });
    expect(lastVerify(r.verifies)).toMatchObject({ state: "failed", reason: PROBE_MISMATCH });
  });

  it("K1511-BRG-028 失敗（自分の AI が返事を出さずに終わる）：finish は state stopped・理由は「自分の AI が動きませんでした（」で始まり、輪の verify も failed で同じ理由", async () => {
    const r = await runProbeJob(probeJob(3, `SILENT ${NONCE}`));
    const f = finishOf(r.seen, 3);
    expect(f!.body!["state"]).toBe("stopped");
    expect(String(f!.body!["reason"]).startsWith(`${PROBE_NOT_RUN}（`)).toBe(true);
    expect(f!.body).not.toHaveProperty("result");
    expect(lastVerify(r.verifies)).toMatchObject({ state: "failed", reason: f!.body!["reason"] });
  });

  it("K1511-BRG-029 時間（自分の AI が居座る）：待つ上限（試験は 300ms）で AI を止め、finish は state stopped・理由「確かめが 2 分で終わりませんでした」、verify も failed で同じ理由。上限から 5 秒以内に返る", async () => {
    const r = await runProbeJob(probeJob(4, `SLOW ${NONCE}`), { probeWaitMs: 300 });
    const f = finishOf(r.seen, 4);
    expect(f!.body).toMatchObject({ state: "stopped", reason: PROBE_TIMEOUT });
    expect(lastVerify(r.verifies)).toMatchObject({ state: "failed", reason: PROBE_TIMEOUT });
    expect(r.ms).toBeLessThan(5_300);
  });

  it("K1511-BRG-031 失敗（Kaname が結果を受け取らない：finish が 404）：verify は failed・理由「Kaname が確かめの結果を受け取りませんでした」。鍵は捨てない（onGone を呼ばない）", async () => {
    let gone = 0;
    const r = await runProbeJob(probeJob(5, `合図 ${NONCE}`), {
      handler: (s) => (s.path.endsWith(`/jobs/${JOB_ID(5)}/finish`) ? { status: 404, data: null } : undefined),
      gone: () => gone++,
    });
    expect(lastVerify(r.verifies)).toMatchObject({ state: "failed", reason: PROBE_REJECTED });
    expect(gone).toBe(0);
  });

  it("K1511-BRG-032 守り（finish が 410＝この PC の鍵がもう通らない）：onGone を呼び、verify は failed にせず null（確かめていない）に戻す", async () => {
    let gone = 0;
    const r = await runProbeJob(probeJob(6, `合図 ${NONCE}`), {
      handler: (s) => (s.path.endsWith(`/jobs/${JOB_ID(6)}/finish`) ? { status: 410, data: null } : undefined),
      gone: () => gone++,
    });
    expect(gone).toBe(1);
    expect(lastVerify(r.verifies)).toBeNull();
    expect(r.verifies.some((v) => v?.state === "failed")).toBe(false);
  });

  it("K1511-BRG-033 長さ：AI の返事が 5000 字（合図は頭）でも、finish の result は頭から 2000 字（文字＝コードポイントで数える）。verify は ready", async () => {
    const long = `${NONCE}${"字".repeat(5000)}`;
    const r = await runProbeJob(probeJob(7, long));
    const result = String(finishOf(r.seen, 7)!.body!["result"]);
    expect([...result].length).toBe(2000);
    expect(result.startsWith(`答え:${NONCE}`)).toBe(true);
    expect(lastVerify(r.verifies)).toMatchObject({ state: "ready" });
  });

  it("K1511-BRG-034 約束の版：Bridge は確かめの仕事に答えられる版 6 を名乗る（BRIDGE_PROTOCOL が 6・生きている知らせと仕事の取りに行く体の protocol が 6）", async () => {
    expect(BRIDGE_PROTOCOL).toBe(6);
    const r = await runProbeJob(probeJob(8, `合図 ${NONCE}`));
    const beat = r.seen.find((s) => s.path === "/api/v1/bridge/heartbeat");
    const take = r.seen.find((s) => s.path === "/api/v1/bridge/jobs/take");
    expect(beat?.body?.["protocol"]).toBe(6);
    expect(take?.body?.["protocol"]).toBe(6);
  });

  it("K1511-BRG-035 時間の流れ：確かめが済んだら輪は止まらず次の仕事を取りに行き（finish の後に take がもう 1 回）、working は null に戻る", async () => {
    const r = await runProbeJob(probeJob(9, `合図 ${NONCE}`), {
      until: (s) => {
        const i = s.findIndex((x) => x.path.endsWith(`/jobs/${JOB_ID(9)}/finish`));
        return i >= 0 && s.slice(i + 1).some((x) => x.path === "/api/v1/bridge/jobs/take");
      },
    });
    const i = r.seen.findIndex((x) => x.path.endsWith(`/jobs/${JOB_ID(9)}/finish`));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(r.seen.slice(i + 1).some((x) => x.path === "/api/v1/bridge/jobs/take")).toBe(true);
    expect(r.states.at(-1)?.working).toBeNull();
  });
});

describe("K-1511 確かめの仕事の中身（runProbe を直に呼ぶ）", () => {
  type Rep = "ok" | "rejected" | "gone" | "unreachable";
  const load = async () => await import("../src/probe");

  it("K1511-BRG-026 渡す仕事の形：自分の AI には道具・ブラウザ・会話・道具の鍵・付けた資料・前の会話を渡さず（tools [] ・allowed_tools [] ・browser off・conversation_id null・tool_token null・attachments null・agent_session_id null）、指示文とモデルはそのまま。許可や問い合わせには許さないで答える", async () => {
    const { runProbe } = await load();
    const got: Record<string, unknown>[] = [];
    let answer: unknown = null;
    const reports: Record<string, unknown>[] = [];
    await runProbe(
      {
        run: (async (job: Record<string, unknown>, hooks: { ask: (q: unknown) => Promise<unknown> }) => {
          got.push(job);
          answer = await hooks.ask({ requestId: "r1", tool: "Bash", input: {}, summary: "ls" });
          return { state: "done", result: `ok ${NONCE}`, agent_session_id: null };
        }) as never,
        stop: () => undefined,
        report: async (b: Record<string, unknown>): Promise<Rep> => (reports.push(b), "ok"),
        onVerify: () => undefined,
      },
      {
        ...probeJob(20, `合図 ${NONCE}`, {
          model: "haiku",
          allowed_tools: ["Read"],
          browser: "chrome",
          conversation_id: "c-1",
          tool_token: "tt",
          attachments: [{ id: "a", name: "x", mime: "text/plain", size: 1 }],
          agent_session_id: "s-1",
          tools: ["Read"],
        }),
      } as never,
    );
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({
      prompt: `合図 ${NONCE}`,
      model: "haiku",
      tools: [],
      allowed_tools: [],
      browser: "off",
      conversation_id: null,
      tool_token: null,
      attachments: null,
      agent_session_id: null,
    });
    expect(answer).toMatchObject({ allow: false });
    expect(reports).toEqual([{ state: "done", result: `ok ${NONCE}` }]);
  });

  it("K1511-BRG-030 入力（合図が無い・形が違う）：probe_nonce が無い／15 字以下／使えない字を含むなら、AI を起こさず finish に state stopped・理由「確かめの仕事の形が違います」を返し、verify は failed で同じ理由", async () => {
    const { runProbe } = await load();
    for (const nonce of [undefined, null, "short_15_chars_", "nonce with space 0000", `${"a".repeat(65)}`]) {
      let runs = 0;
      const reports: Record<string, unknown>[] = [];
      const verifies: { state: string; reason: string | null }[] = [];
      await runProbe(
        {
          run: (async () => (runs++, { state: "done", result: "x", agent_session_id: null })) as never,
          stop: () => undefined,
          report: async (b: Record<string, unknown>): Promise<Rep> => (reports.push(b), "ok"),
          onVerify: (v: { state: string; reason: string | null }) => verifies.push(v),
        },
        probeJob(21, "合図を返して", { probe_nonce: nonce }) as never,
      );
      expect(runs, String(nonce)).toBe(0);
      expect(reports, String(nonce)).toEqual([{ state: "stopped", reason: PROBE_SHAPE }]);
      expect(verifies.at(-1), String(nonce)).toMatchObject({ state: "failed", reason: PROBE_SHAPE });
    }
  });

  it("K1511-BRG-036 失敗（自分の AI を起こす所で投げる）：輪は止めず、finish に state stopped・理由「自分の AI が動きませんでした」（投げた字は入れない）、verify は failed で同じ理由", async () => {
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
          report: async (b: Record<string, unknown>): Promise<Rep> => (reports.push(b), "ok"),
          onVerify: (v: { state: string; reason: string | null }) => verifies.push(v),
        },
        probeJob(22, `合図 ${NONCE}`) as never,
      ),
    ).resolves.toBeUndefined();
    expect(reports).toEqual([{ state: "stopped", reason: PROBE_NOT_RUN }]);
    expect(verifies.at(-1)).toMatchObject({ state: "failed", reason: PROBE_NOT_RUN });
    expect(JSON.stringify(reports)).not.toContain("/Users/");
  });
});
