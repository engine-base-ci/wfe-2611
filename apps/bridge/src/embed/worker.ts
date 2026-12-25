// 本人の PC で埋め込みを作る 2 つの仕事（K-1613・D-193.3・D-193.4）。今の仕事の列（loop.ts の takeBridgeJob）とは別の道で、AI の仕事を止めない。
//   (a) チケットの埋め込み：POST /bridge/embeddings/take で「その PC の人が見えるチケットの文と指紋」を受け取り、切って作り、
//       POST /bridge/embeddings で書く（行の守りと「作っている間に変わった」は Kaname の側が決める）
//   (b) 検索語の専用の取り口：POST /bridge/embedding-queries/take で待ち受け、受け取った検索語を作り、答えは次の問い合わせの results に載せる
// 流れ：PC の印が無ければ何もしない → モデルを使える状態にする（model-fetch.ts。まだ配っていなければ静かに待つ）→ 2 つの仕事を並べて回す。
//   Kaname の使用中のモデルが替わった（model_ok false）・印が通らない → 間を置いてモデルを聞き直す。
//   実行の部品がこの PC で動かない → 受け取った検索語には「作れなかった」（vector null）を返して止まり、自己診断の行で知らせる
//   （取り口を待たなくなるので、Kaname の探す口は待たずに言葉の検索だけで返す）。
// ログ・記録に検索語・チケットの文・ベクトル・PC の印を出さない
import { UUID_RE } from "../pairing";
import { BRIDGE_UA } from "../ua";
import { UNSUPPORTED_TEXT, type Engine, type ModelRef } from "./engine";
import { MODEL_NONE_TEXT, MODEL_SPACE_TEXT, ModelGoneError, ModelSpaceError, ensureModel } from "./model-fetch";
import { chunks, forDocument, forQuery } from "./text";

const HEALTH_NAME = "検索のモデル";
/** 1 回に受け取るチケットの数（1 件ずつ作って書くので小さく） */
const TARGETS_LIMIT = 5;
const WAIT_MAX_MS = 10 * 60_000;

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}
export interface EmbedWorkerDeps {
  apiBase: string;
  /** つないだ PC の印（無ければ何もしない） */
  token: () => string | null;
  /** モデルを置く場所（userData の下の models） */
  dir: string;
  /** 実行の部品を作る（本物は engine.ts の createEngine＋backends.ts。試験は作り物） */
  makeEngine: (m: ModelRef & { dim: number }) => Engine;
  /** 記録（窓・ログ）。文の中身は渡さない */
  onNote?: (text: string) => void;
  /** 検索語の待ち受けの秒（既定 20・口の上限と同じ） */
  queryWaitSec?: number;
  /** 問い合わせの間の下限 ms（既定 1000） */
  minWaitMs?: number;
  /** モデルを聞き直す間 ms（既定 10 分） */
  modelRetryMs?: number;
}
export interface EmbedWorker {
  stop: () => void;
  /** 自己診断の 1 行（生きている知らせの health に載る） */
  health: () => Check;
}

type Status = "off" | "none" | "fetching" | "ready" | "failed" | "full" | "unsupported";
const DETAIL: Record<Status, string> = {
  off: "Kaname につなぐと用意します",
  none: MODEL_NONE_TEXT,
  fetching: "モデルを受け取っています",
  ready: "使えます",
  failed: "モデルを受け取れませんでした。しばらくしてからもう一度試します",
  full: `${MODEL_SPACE_TEXT}。空きを作ると、しばらくして受け取り直します`,
  unsupported: UNSUPPORTED_TEXT,
};
/** 回の終わり方：モデルを聞き直す・この PC では動かせない・止めた */
type End = "model" | "unsupported" | "stopped";
interface Target {
  ticket_id: string;
  content_hash: string;
  text: string;
}
const isTarget = (x: unknown): x is Target => {
  const t = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  return (
    typeof t["ticket_id"] === "string" &&
    UUID_RE.test(t["ticket_id"]) &&
    typeof t["content_hash"] === "string" &&
    typeof t["text"] === "string"
  );
};
const isQuery = (x: unknown): x is { id: string; text: string } => {
  const q = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  return typeof q["id"] === "string" && UUID_RE.test(q["id"]) && typeof q["text"] === "string";
};

export function startEmbedWorker(d: EmbedWorkerDeps): EmbedWorker {
  const minWait = d.minWaitMs ?? 1000;
  const retryMs = d.modelRetryMs ?? 10 * 60_000;
  const waitSec = d.queryWaitSec ?? 20;
  const abort = new AbortController();
  let stopped = false;
  let status: Status = "off";
  let engine: { of: string; e: Engine } | null = null;
  /** この立ち上がりの間に書けなかった物（チケットと指紋）。同じ物を作り直し続けない */
  const failed = new Set<string>();

  const sleep = (ms: number, signal: AbortSignal): Promise<void> =>
    new Promise((res) => {
      if (signal.aborted) return res();
      const t = setTimeout(done, ms);
      function done(): void {
        clearTimeout(t);
        signal.removeEventListener("abort", done);
        res();
      }
      signal.addEventListener("abort", done, { once: true });
    });
  const note = (text: string): void => d.onNote?.(text);
  /** 口を呼ぶ。印が通らなければ ModelGoneError、ほかの失敗は投げる */
  const post = async (
    token: string,
    path: string,
    body: Record<string, unknown>,
    signal: AbortSignal,
    timeoutMs = 30_000,
  ): Promise<Record<string, unknown>> => {
    const r = await fetch(`${d.apiBase}/api/v1/bridge/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-bridge-session": token, "user-agent": BRIDGE_UA },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    });
    if (r.status === 401 || r.status === 403) throw new ModelGoneError("PC の印が通りません");
    if (!r.ok) throw new Error(`Kaname が ${r.status}`);
    return ((await r.json()) as { data?: Record<string, unknown> }).data ?? {};
  };
  const unsupported = (e: Engine): boolean => e.state().state === "unsupported";

  /** (a) チケットの埋め込みを作って書く */
  const targetsLoop = async (token: string, key: string, e: Engine, round: AbortSignal): Promise<End> => {
    while (!round.aborted) {
      let wait = minWait;
      try {
        const r = await post(token, "embeddings/take", { model_key: key, limit: TARGETS_LIMIT }, round);
        if (r["model_ok"] === false) return "model";
        const all = Array.isArray(r["targets"]) ? r["targets"].filter(isTarget) : [];
        const todo = all.filter((t) => !failed.has(`${t.ticket_id}:${t.content_hash}`));
        for (const t of todo) {
          if (round.aborted) return "stopped";
          const vectors: number[][] = [];
          for (const c of chunks(t.text)) {
            const v = await e.embed([forDocument(c)]);
            if (!v) return "unsupported";
            vectors.push(v[0]!);
          }
          try {
            await post(
              token,
              "embeddings",
              { ticket_id: t.ticket_id, model_key: key, content_hash: t.content_hash, vectors },
              round,
              60_000,
            );
          } catch (err) {
            if (err instanceof ModelGoneError) throw err;
            failed.add(`${t.ticket_id}:${t.content_hash}`);
            note(`チケットの埋め込みを書けませんでした（${err instanceof Error ? err.name : "Error"}）`);
          }
        }
        const next = typeof r["next_ms"] === "number" ? r["next_ms"] : 60_000;
        // 受け取った物を全部とばした回は、すぐ聞き直さない
        wait = Math.min(Math.max(todo.length === 0 && all.length > 0 ? 60_000 : next, minWait), WAIT_MAX_MS);
      } catch (err) {
        if (round.aborted) return "stopped";
        if (err instanceof ModelGoneError) return "model";
        note(`埋め込みを作る元を受け取れませんでした（${err instanceof Error ? err.name : "Error"}）`);
        wait = Math.max(minWait * 5, minWait);
      }
      if (unsupported(e)) return "unsupported";
      await sleep(wait, round);
    }
    return "stopped";
  };

  /** (b) 検索語の専用の取り口 */
  const queriesLoop = async (token: string, key: string, e: Engine, round: AbortSignal): Promise<End> => {
    let results: { id: string; vector: number[] | null }[] = [];
    while (!round.aborted) {
      try {
        const dead = unsupported(e);
        if (dead && results.length === 0) return "unsupported";
        // 動かせない PC は、受け取ってしまった検索語の「作れなかった」だけを返して終わる（待ち受けない）
        const body = { model_key: key, wait_sec: dead ? 0 : waitSec, ...(results.length ? { results } : {}) };
        results = [];
        const r = await post(token, "embedding-queries/take", body, round, (waitSec + 15) * 1000);
        if (r["model_ok"] === false) return "model";
        const queries = Array.isArray(r["queries"]) ? r["queries"].filter(isQuery) : [];
        const made: { id: string; vector: number[] | null }[] = [];
        for (const q of queries) {
          const v = await e.embed([forQuery(q.text)]);
          made.push({ id: q.id, vector: v ? v[0]! : null });
        }
        results = made;
        if (queries.length === 0) await sleep(minWait, round);
      } catch (err) {
        if (round.aborted) return "stopped";
        if (err instanceof ModelGoneError) return "model";
        results = []; // 返せなかった答えは捨てる（探す側は 2 秒足らずで言葉の検索に倒れている）
        note(`検索語の取り口に届きませんでした（${err instanceof Error ? err.name : "Error"}）`);
        await sleep(Math.max(minWait * 5, minWait), round);
      }
    }
    return "stopped";
  };

  const run = async (): Promise<void> => {
    while (!stopped) {
      const token = d.token();
      if (!token) {
        status = "off";
        await sleep(retryMs, abort.signal);
        continue;
      }
      try {
        if (status !== "ready") status = "fetching";
        const m = await ensureModel({
          apiBase: d.apiBase,
          token,
          dir: d.dir,
          signal: abort.signal,
          ...(d.onNote ? { onNote: d.onNote } : {}),
        });
        if (m.state === "none") {
          status = "none";
          await sleep(retryMs, abort.signal);
          continue;
        }
        const of = `${m.key}:${m.dtype}:${m.dir}`;
        if (engine?.of !== of) engine = { of, e: d.makeEngine({ dir: m.dir, key: m.key, dtype: m.dtype, dim: m.dim }) };
        const e = engine.e;
        status = "ready";
        // 片方が「モデルを聞き直す」で終わったら、もう片方も止める。「動かせない」の時は、検索語の側が答えを返し終えるのを待つ
        const round = new AbortController();
        const onStop = (): void => round.abort();
        abort.signal.addEventListener("abort", onStop, { once: true });
        const settle = (p: Promise<End>): Promise<End> =>
          p.then((end) => {
            if (end === "model") round.abort();
            return end;
          });
        const ends = await Promise.all([
          settle(targetsLoop(token, m.key, e, round.signal)),
          settle(queriesLoop(token, m.key, e, round.signal)),
        ]);
        abort.signal.removeEventListener("abort", onStop);
        if (ends.includes("unsupported") || unsupported(e)) {
          status = "unsupported";
          return; // Bridge を立ち上げ直すまで試さない
        }
      } catch (err) {
        if (stopped) return;
        if (!(err instanceof ModelGoneError)) {
          status = err instanceof ModelSpaceError ? "full" : "failed";
          note(`検索のモデルを用意できませんでした（${err instanceof Error ? err.name : "Error"}）`);
        } else status = "off";
      }
      await sleep(retryMs, abort.signal);
    }
  };
  void run();

  return {
    stop: () => {
      stopped = true;
      abort.abort();
    },
    health: () => {
      const s = engine?.e.state();
      const live: Status = s?.state === "unsupported" ? "unsupported" : status;
      const via = live === "ready" && s?.state === "ready" ? `（${s.backend}）` : "";
      return {
        name: HEALTH_NAME,
        ok: live !== "failed" && live !== "full" && live !== "unsupported",
        detail: `${DETAIL[live]}${via}`,
      };
    },
  };
}
