// 本人の PC（Bridge）で埋め込みを作る（K-1613・D-193.3・D-193.4・D-193.6）の契約の口の振る舞い。どれも PC の印で呼ぶ（入口が ctx.role = "device"・ctx.sessionId にする）。
//   getBridgeEmbeddingModel（GET /bridge/embedding-model）→ 使用中のモデルの key・次元と、配布物（目録）の受け取り先・指紋。
//     ?file=<名前> を付けると、その配布物の 1 ファイルの受け取り先。配布物の名前と指紋がまだ無い・置き場の頭が空の間は artifact: null
//     （PC は「モデルがまだ無い」として何もしない）。置き場の頭は設定 BRIDGE_MODEL_BASE（D-193.6：表は名前だけを持つ）。
//     公開の置き場（GitHub の Releases・publicReleaseBase の形・D-192.10）は会社の鍵で署名せず、Bridge 本体の口と同じ守り（X-006・D-193.10）：
//     {頭}/{名前} を口が先に 1 回だけ引き（302 を追わない）、302 の先が https の *.githubusercontent.com の時だけその URL を渡す。
//     守りの関数は auth/bridge-release.ts の resolvePublicAsset（写しを作らない）。許した先でない・読めないは 503（URL を渡さない）。
//     ほかの頭は関門 C4 の signExternal が置き場の仕組みで作った期限つきの URL を渡す
//     もう受け取ってある PC（頭 x-bridge-model-sha256 に、手元にそろっている目録の指紋を載せて聞く）には、指紋が今の行と同じなら
//     置き場を引かず・署名もせず artifact.url を null で返す（聞き直すたびに GitHub を引かない・GitHub に届かない間も 503 にしない）。
//     指紋が違う・頭が無い PC は今までどおり。?file= は今までどおり毎回引く（受け取る直前にだけ呼ばれる）
//   takeEmbeddingTargets（POST /bridge/embeddings/take）→ 埋め込みを作る元（その PC の人が見えるチケットの文と指紋）
//   putTicketEmbedding（POST /bridge/embeddings）→ ベクトルを書く（行の守りは元の行に従う・見えないチケットは 404）
//   takeEmbeddingQueries（POST /bridge/embedding-queries/take）→ 検索語の専用の取り口。前に受け取った検索語の答えを一緒に受け、
//     待っている検索語を返す（無ければ wait_sec まで待ち受ける）。今の仕事の列（takeBridgeJob）とは別の道
// DB に触るのは関門 C2 の関数（app.bridge_embedding_*）だけ。ログに検索語・チケットの文・ベクトル・PC の印を出さない
import type pg from "pg";
import { publicReleaseBase } from "@kaname/config";
import { KanameError } from "@kaname/errors";
import type { ObjectStore } from "@kaname/storage";
import { resolvePublicAsset, type PublicAsset } from "../../../auth/bridge-release.js";
import type { Hook, HookArgs, HookReply } from "../../../contract/deps.js";
import {
  HELD_HEADER,
  TARGETS_MAX,
  clampInt,
  isArtifactName,
  isModelKey,
  parseHeld,
  parsePut,
  parseResults,
} from "./shape.js";

/** 検索語の待ち受けは最長 20 秒・中で 0.25 秒ごとに見る（探す口の待ちは 1.8 秒なので、仕事の列の 1 秒ごとより細かく見る） */
const QUERY_WAIT_MAX_SEC = 20;
const QUERY_TICK_MS = 250;
/** 1 回に渡す検索語の数 */
const QUERY_BATCH = 8;
/** 作る元が無かった時に、PC が次に聞くまでの間 */
const TARGETS_IDLE_MS = 60_000;
/** モデルが合わない PC が次に聞くまでの間（先にモデルを取り直す） */
const MODEL_RETRY_MS = 60_000;

export interface EmbeddingDeps {
  appPool: pg.Pool;
  /** モデルの配布物の置き場の頭（設定 BRIDGE_MODEL_BASE）。試験が替えるので呼ぶたびに読む */
  model: { base: string };
  /** 外の置き場の署名 URL を出す関門 C4（packages/storage・D-128.153） */
  objects: Pick<ObjectStore, "signExternal">;
  /** 公開の置き場の {頭}/{名前} を 1 回引いて 302 の先を確かめる口。既定は Bridge 本体と同じ resolvePublicAsset（X-006）。
   *  試験が外へ出ない形に差し替える（守りの関数そのものは替えず、中の fetch だけを差す） */
  resolvePublic?: (base: string, name: string) => Promise<PublicAsset>;
}
/** 受け取り先：ok＝渡せる URL／missing＝公開の置き場のその札に無い／down＝作れない・読めない・許した先でない */
type Dest = { state: "ok"; url: string } | { state: "missing" } | { state: "down" };

interface ModelRow {
  key: string;
  dim: number;
  artifact_url: string | null;
  sha256: string | null;
}

const gone = (): HookReply => ({ status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } });
const notFound = (): HookReply => ({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
const invalid = (field: string, message: string): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field, message }] },
});
/** DB に読み書きできない：503・E-PAGE-003。ログは口の名前と例外の名前だけ（D-130.2） */
const dbDown = (op: string, e: unknown): HookReply => {
  console.error(`[embedding] ${op}: DB に読み書きできなかった（${(e as Error)?.name ?? "Error"}）`);
  return { status: 503, body: new KanameError("E-PAGE-003").toJSON() };
};
const storeDown = (): HookReply => ({ status: 503, body: new KanameError("E-PAGE-007").toJSON() });
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** DB の誤りの番号（ベクトルの形・次元が違う） */
const BAD_VECTOR = new Set(["22023", "22P02", "22003"]);

export function embeddingHooks(d: EmbeddingDeps): Record<string, Hook> {
  const one = async <T>(sql: string, args: unknown[]): Promise<T | null> =>
    (await d.appPool.query<{ v: T | null }>(sql, args)).rows[0]?.v ?? null;
  /** 使用中のモデル。PC の行が無ければ null（口は 401）。使用中のモデルが無ければ { model: null } */
  const modelOf = (sid: string): Promise<{ model: ModelRow | null } | null> =>
    one<{ model: ModelRow | null }>("select app.bridge_embedding_model($1) as v", [sid]);
  /** 置き場の中の 1 ファイルの受け取り先。公開の置き場は口が先に 1 回引いた 302 の先（許したドメインの時だけ）、
   *  ほかは置き場の仕組みの期限つき URL。{頭}/{名前} をそのまま渡す事はしない（PC に 302 を追わせない） */
  const urlOf = async (a: HookArgs, name: string): Promise<Dest> => {
    const base = d.model.base.replace(/\/$/, "");
    if (publicReleaseBase(base) !== null) {
      const p = await (d.resolvePublic ?? resolvePublicAsset)(base, name);
      if (p.state === "ok") return { state: "ok", url: p.url };
      return { state: p.state === "missing" ? "missing" : "down" };
    }
    const s = await d.objects.signExternal(a.ctx, base, name);
    return s.status === "done" ? { state: "ok", url: s.value.url } : { state: "down" };
  };

  return {
    getBridgeEmbeddingModel: {
      before: async (a: HookArgs) => {
        const sid = a.ctx.sessionId;
        if (!sid) return gone();
        const file = a.c.req.query("file");
        if (file !== undefined && !isArtifactName(file)) return invalid("file", "file は英数字と . _ - だけの名前です");
        const held = parseHeld(a.c.req.header(HELD_HEADER));
        if (!held.ok) return invalid(held.field, held.message);
        let got: { model: ModelRow | null } | null;
        try {
          got = await modelOf(sid);
        } catch (e) {
          return dbDown("getBridgeEmbeddingModel", e);
        }
        if (!got) return gone();
        const m = got.model;
        // 配れる＝行に名前と指紋が在り、置き場の頭が決まっている。どれかが無い間は「まだ配っていない」（誤りにしない）
        const ready = m !== null && m.artifact_url !== null && m.sha256 !== null && d.model.base !== "";
        if (file !== undefined) {
          if (!ready) return notFound();
          const dest = await urlOf(a, file);
          // 公開の置き場のその札に無い名前：404（配っていないファイル）。読めない・許した先でない：503
          if (dest.state === "missing") return notFound();
          if (dest.state !== "ok") return storeDown();
          return {
            status: 200,
            body: { data: { key: m.key, dim: m.dim, artifact: null, file: { name: file, url: dest.url } } },
          };
        }
        if (!m) return { status: 200, body: { data: { key: null, dim: null, artifact: null, file: null } } };
        if (!ready || m.artifact_url === null || m.sha256 === null)
          return { status: 200, body: { data: { key: m.key, dim: m.dim, artifact: null, file: null } } };
        // もう受け取ってある PC（手元の目録の指紋が今の行と同じ）：置き場を引かない・受け取り先を作らない（url は null）
        if (held.value.includes(m.sha256))
          return {
            status: 200,
            body: {
              data: {
                key: m.key,
                dim: m.dim,
                artifact: { name: m.artifact_url, url: null, sha256: m.sha256 },
                file: null,
              },
            },
          };
        const dest = await urlOf(a, m.artifact_url);
        // 行に名前が在るのに置き場に無い・読めない・許した先でない：503（配っていない〔artifact: null〕と混ぜない）
        if (dest.state !== "ok") return storeDown();
        return {
          status: 200,
          body: {
            data: {
              key: m.key,
              dim: m.dim,
              artifact: { name: m.artifact_url, url: dest.url, sha256: m.sha256 },
              file: null,
            },
          },
        };
      },
    },
    takeEmbeddingTargets: {
      noIdempotency: true, // 受け取る元は呼ぶたびに今の DB から決める（答えを器に残さない）
      before: async (a: HookArgs) => {
        const sid = a.ctx.sessionId;
        if (!sid) return gone();
        const key = a.input["model_key"];
        if (!isModelKey(key)) return invalid("model_key", "model_key が要ります");
        const limit = clampInt(a.input["limit"], 1, TARGETS_MAX, TARGETS_MAX);
        let got: { model: ModelRow | null } | null;
        let targets: unknown[] | null;
        try {
          got = await modelOf(sid);
          targets = got
            ? await one<unknown[]>("select app.bridge_embedding_targets($1, $2, $3) as v", [sid, key, limit])
            : null;
        } catch (e) {
          return dbDown("takeEmbeddingTargets", e);
        }
        if (!got || targets === null) return gone();
        const modelOk = got.model?.key === key;
        const nextMs = !modelOk ? MODEL_RETRY_MS : targets.length > 0 ? 0 : TARGETS_IDLE_MS;
        return { status: 201, body: { data: { targets, model_ok: modelOk, next_ms: nextMs } } };
      },
    },
    putTicketEmbedding: {
      noIdempotency: true, // 同じ体でも毎回 DB の今の中身と比べて決める（答えを器に残さない・体が大きい）
      before: async (a: HookArgs) => {
        const sid = a.ctx.sessionId;
        if (!sid) return gone();
        const parsed = parsePut(a.input);
        if (!parsed.ok) return invalid(parsed.field, parsed.message);
        const p = parsed.value;
        let state: string | null;
        try {
          if (!(await modelOf(sid))) return gone();
          state = await one<string>("select app.bridge_embedding_write($1, $2, $3, $4, $5::jsonb) as v", [
            sid,
            p.ticketId,
            p.modelKey,
            p.contentHash,
            JSON.stringify(p.vectors),
          ]);
        } catch (e) {
          // 次元がモデルと違う・数として読めない：何も書かずに 422（DB の引き金と関数が止めた）
          if (BAD_VECTOR.has((e as { code?: string }).code ?? ""))
            return invalid("vectors", "vectors の次元がモデルと合いません");
          return dbDown("putTicketEmbedding", e);
        }
        // 無い・消した・その PC の人に見えないチケット：どれも同じ 404（在るかを漏らさない）
        if (!state) return notFound();
        return { status: 201, body: { data: { state } } };
      },
    },
    takeEmbeddingQueries: {
      noIdempotency: true, // 待ち受ける口。答えは毎回違う
      before: async (a: HookArgs) => {
        const sid = a.ctx.sessionId;
        if (!sid) return gone();
        const key = a.input["model_key"];
        if (!isModelKey(key)) return invalid("model_key", "model_key が要ります");
        const results = parseResults(a.input["results"]);
        if (!results.ok) return invalid(results.field, results.message);
        const wait = clampInt(a.input["wait_sec"], 0, QUERY_WAIT_MAX_SEC, 0);
        try {
          const got = await modelOf(sid);
          if (!got) return gone();
          // 前に受け取った検索語の答えを先に置く（その PC が受け取った、まだ答えていない問いだけ。ほかは黙って捨てる）
          for (const r of results.value)
            await d.appPool.query("select app.bridge_embedding_query_done($1, $2, $3::jsonb)", [
              sid,
              r.id,
              r.vector === null ? null : JSON.stringify(r.vector),
            ]);
          const modelOk = got.model?.key === key;
          const until = Date.now() + (modelOk ? wait * 1000 : 0);
          for (;;) {
            const queries = await one<unknown[]>("select app.bridge_embedding_queries_take($1, $2, $3) as v", [
              sid,
              key,
              QUERY_BATCH,
            ]);
            if (queries === null) return gone();
            if (queries.length > 0 || Date.now() >= until)
              return {
                status: 201,
                body: { data: { queries, model_ok: modelOk, next_ms: modelOk ? 0 : MODEL_RETRY_MS } },
              };
            await sleep(Math.min(QUERY_TICK_MS, Math.max(until - Date.now(), 0)));
          }
        } catch (e) {
          return dbDown("takeEmbeddingQueries", e);
        }
      },
    },
  };
}
