// 1 往復の確かめ（K-1511・D-191.1）：Kaname（K-1510）が渡す { id, challenge } に、道具を一切持たせずに自分の AI を 1 回動かして答える。
//   「使える」を決めるのは Kaname（answer が challenge と同じか）。窓の「使えます」は Kaname が ready と返した時だけ。
//   答えに送るのは challenge（返事に在れば）か返事の頭から 40 字だけ。返事の全文・ログ・投げた字（道を含みうる）は送らない。
//   子プロセスを起こすのは前からの runClaude だけ（関門 C5）。AI を動かし直さない（1 つの確かめで 1 回）
import { UUID_RE } from "./pairing";
import { BRIDGE_UA } from "./ua";
import type { Finish, runClaude } from "./runner";

export interface Probe {
  id: string;
  challenge: string;
}
const CHALLENGE_RE = /^[A-Za-z0-9]{6,40}$/;
/** 外から来た値が確かめの形か（id は uuid・challenge は英数字 6〜40 字） */
export function isProbe(x: unknown): x is Probe {
  if (typeof x !== "object" || x === null) return false;
  const p = x as Record<string, unknown>;
  return (
    typeof p["id"] === "string" &&
    UUID_RE.test(p["id"]) &&
    typeof p["challenge"] === "string" &&
    CHALLENGE_RE.test(p["challenge"])
  );
}

/** 確かめの上限（Kaname の 180 秒より前に答える） */
export const PROBE_WAIT_MS = 120_000;
export const PROBE_ANSWER_MAX = 40;
const DETAIL_MAX = 500;
export const PROBE_PROMPT = (challenge: string): string =>
  `Kaname の確かめです。次の字だけを 1 行で返してください（ほかは書かない）：${challenge}`;
export const PROBE_FAILED = {
  notRun: "自分の AI が動きませんでした",
  timeout: "確かめが 2 分で終わりませんでした",
  mismatch: "自分の AI の返事が確かめの合図と合いませんでした",
  rejected: "Kaname が確かめの結果を受け取りませんでした",
  unreachable: "Kaname に確かめの結果を届けられませんでした",
  expired: "確かめの時間が切れました。Kaname の画面からもう一度確かめてください",
} as const;
const PROBE_ASK_DENY = { allow: false, note: "この仕事では道具を使わず、文だけで答えてください" } as const;

export type Verify = { state: "checking" | "ready" | "failed"; at: string; reason: string | null };
export type ProbeReport = "ready" | "failed" | "stale" | "rejected" | "gone" | "unreachable";
export interface ProbeDeps {
  run: typeof runClaude;
  stop: (reason: string) => void;
  report: (body: Record<string, unknown>) => Promise<ProbeReport>;
  onVerify: (v: Verify) => void;
  waitMs?: number;
}

const cut = (s: string, n: number): string => [...s].slice(0, n).join("");
/** AI の返事から答えを作る：合図が在れば合図だけ、無ければ前後の空白を落とした頭から 40 字 */
export function answerOf(result: string, challenge: string): string {
  return result.includes(challenge) ? challenge : cut(result.trim(), PROBE_ANSWER_MAX);
}
const failBody = (detail: string): Record<string, unknown> => ({
  ok: false,
  answer: "",
  code: "E-CONN-021",
  detail: cut(detail, DETAIL_MAX),
});

/** 自分の AI を 1 回動かして送る体を作る（投げない） */
async function askAi(deps: ProbeDeps, probe: Probe): Promise<Record<string, unknown>> {
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    deps.stop(PROBE_FAILED.timeout);
  }, deps.waitMs ?? PROBE_WAIT_MS);
  let f: Finish | null;
  try {
    f = await deps.run(
      {
        job_id: `probe-${probe.id}`,
        prompt: PROBE_PROMPT(probe.challenge),
        agent_session_id: null,
        conversation_id: null,
        tools: [],
        allowed_tools: [],
        browser: "off",
        tool_token: null,
        attachments: null,
      },
      { ask: async () => ({ ...PROBE_ASK_DENY }) },
    );
  } catch {
    f = null; // 起こせなかった（投げた字は道を含みうるので送らない）
  } finally {
    clearTimeout(timer);
  }
  if (timedOut) return failBody(PROBE_FAILED.timeout);
  if (!f) return failBody(PROBE_FAILED.notRun);
  if (f.state === "done") return { ok: true, answer: answerOf(f.result, probe.challenge) };
  return failBody(`${PROBE_FAILED.notRun}（${f.reason}）`);
}

/** 確かめを 1 つこなす：checking → AI → 答えの口 → Kaname の判定で ready／failed（投げない） */
export async function runProbe(deps: ProbeDeps, probe: Probe): Promise<void> {
  // 知らせの手の答え（例：並びの長さ）を runProbe の答えに漏らさない（K1511-BRG-036：投げずに undefined で返る）
  const verify = (state: Verify["state"], reason: string | null): void => {
    deps.onVerify({ state, at: new Date().toISOString(), reason });
  };
  verify("checking", null);
  const body = await askAi(deps, probe);
  let r: ProbeReport;
  try {
    r = await deps.report(body);
  } catch {
    r = "unreachable";
  }
  if (r === "gone") return; // 鍵が通らない：輪が verify を null にする
  if (r === "ready") return verify("ready", null);
  if (r === "failed") return verify("failed", body["ok"] === true ? PROBE_FAILED.mismatch : String(body["detail"]));
  if (r === "rejected") return verify("failed", PROBE_FAILED.rejected);
  if (r === "stale") return verify("failed", PROBE_FAILED.expired);
  verify("failed", PROBE_FAILED.unreachable);
}

/** 結末・答えが届かない（回線・Kaname の一時的な不調）ときに同じ冪等キーで送り直す回数と間（K-62。輪の finish と共通） */
export const FINISH_TRIES = 8;
export const FINISH_RETRY_MS: readonly number[] = [300, 600, 1_200, 2_400, 5_000, 10_000, 20_000];
/** 送り直しの i 回目（0 から）の間 */
export const retryMs = (i: number): number => FINISH_RETRY_MS[Math.min(i, FINISH_RETRY_MS.length - 1)]!;

/** 答えの口（K-1510 の reportProbeResult）へ送る。届かない・5xx は同じ冪等キーで送り直し、回し切ったら unreachable。
 *  401／403／410 は gone（鍵を捨てるのは呼び手）・404 は stale・422 は rejected */
export async function sendProbeResult(
  apiBase: string,
  sessionId: string,
  id: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<ProbeReport> {
  for (let i = 0; i < FINISH_TRIES; i++) {
    if (signal?.aborted) return "unreachable";
    try {
      const r = await fetch(`${apiBase}/api/v1/bridge/probes/${encodeURIComponent(id)}/result`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-bridge-session": sessionId,
          "user-agent": BRIDGE_UA,
          "idempotency-key": `probe-${id}`,
        },
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      });
      if (r.ok) {
        let j: { data?: { state?: unknown } } | null;
        try {
          j = (await r.json()) as { data?: { state?: unknown } };
        } catch {
          j = null; // 答えの体が読めない：ready と言わず failed として扱う（下の比べ）
        }
        return j?.data?.state === "ready" ? "ready" : "failed";
      }
      if ([401, 403, 410].includes(r.status)) return "gone";
      if (r.status === 404) return "stale";
      if (r.status < 500) return "rejected"; // 422（形が違う）ほか送り直しても入らない断り
    } catch {
      if (signal?.aborted) return "unreachable";
    }
    if (i < FINISH_TRIES - 1) await new Promise((res) => setTimeout(res, retryMs(i)));
  }
  return "unreachable";
}

export interface ProbeSlot {
  /** 待っている確かめ（無ければ null） */
  pending: () => Probe | null;
  /** 生きている知らせ・取る口の答えの確かめを置く。形が違う・今答えている・答えた id は捨てる（同じ確かめで AI を 2 回動かさない） */
  queue: (p: unknown) => void;
  /** 取る口の答えの確かめ（仕事の無い答えだけ渡す）。新しい確かめなら置いて 0（取り直す前に答える）。
   *  答えた id（送り切れなかった物も）なら AI を動かし直さず次の取りまでの間（P41：続けて来た回数で FINISH_RETRY_MS の順と next_ms の大きい方）。
   *  確かめが無い・形が違うなら null（続けた回数は 0 に戻す） */
  fromTake: (p: unknown, nextMs: unknown) => number | null;
  /** 待っている確かめがあれば答えて（runProbe）true。答えた id を覚える。無ければ false */
  answerPending: () => Promise<boolean>;
}
/** 輪が渡す依存：答えの口は確かめの id ごとに呼ぶ */
export type SlotDeps = Omit<ProbeDeps, "report"> & {
  report: (id: string, body: Record<string, unknown>) => Promise<ProbeReport>;
};

/** 輪が持つ確かめの順番（K-1511）：待っている確かめ・今答えている id・答えた id（最後の 1 つ）・同じ id が続けて来た回数 */
export function probeSlot(deps: SlotDeps): ProbeSlot {
  let pending: Probe | null = null;
  let answering: string | null = null;
  let answered: string | null = null;
  let same = 0;
  const isAnswered = (id: string): boolean => id === answering || id === answered;
  const queue = (p: unknown): void => {
    if (!isProbe(p) || isAnswered(p.id) || pending?.id === p.id) return;
    pending = p;
  };
  return {
    pending: () => pending,
    queue,
    fromTake: (p, nextMs) => {
      if (!isProbe(p)) {
        same = 0;
        return null;
      }
      if (isAnswered(p.id)) {
        same++;
        const next = typeof nextMs === "number" && nextMs >= 0 ? nextMs : 0;
        return Math.max(retryMs(same - 1), next);
      }
      same = 0;
      queue(p);
      return 0;
    },
    answerPending: async () => {
      const p = pending;
      if (!p) return false;
      pending = null;
      answering = p.id;
      try {
        await runProbe({ ...deps, report: (b) => deps.report(p.id, b) }, p);
        return true;
      } finally {
        answered = p.id;
        answering = null;
      }
    },
  };
}
