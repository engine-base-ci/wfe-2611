// 検索語のベクトルを本人の PC（Bridge）に作ってもらう境界（K-1613・D-193.4）。探す口（K-1614）がここを呼ぶ。
//   置く：app.embedding_query_ask（本人の PC が取り口を待っていなければ置かずに null）
//   待つ：app.embedding_query_result を短い間で見に行く（上限は既定 1.8 秒）。返らない・作れなかった・PC が居ない は null。
//   null のとき探す口は言葉の検索だけで答える（口を落とさない・誤りにしない）。DB に届かないなどの誤りも null に倒し、場所と例外の名前だけを残す。
//   ログに検索語・ベクトルを出さない
import type pg from "pg";
import { assertContext, type TenantContext } from "@kaname/db/context";
import type { EmbedQuery } from "../../F7/search/embed-port.js";

/** 探す口が待つ上限（1.5〜2 秒の間・持ち主の決め 2026-12-24） */
export const EMBED_QUERY_TIMEOUT_MS = 1_800;
const EMBED_QUERY_POLL_MS = 100;

export interface QueryEmbedding {
  /** 作ったモデルの key（search_embeddings.model_id と同じ値で探す） */
  model: string;
  vector: number[];
}
export interface EmbedQueryOptions {
  timeoutMs?: number;
  pollMs?: number;
  /** 立ったら待つのをやめる（探す口の待ちの長さが先に切れた時） */
  signal?: AbortSignal;
}
type Asked = { state: "waiting" | "done" | "failed"; model: string; embedding: string | null } | null;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** 呼んだ人の文脈で関数を 1 回呼び、すぐ commit する。
 *  要求の取引（withRequest・K-234）には入らない：置いた検索語は、探す口の要求が終わる前に PC から見えなければならない */
async function callNow<T>(pool: pg.Pool, ctx: TenantContext, sql: string, args: unknown[]): Promise<T | undefined> {
  assertContext(ctx);
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      "select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', $3, true)",
      [ctx.tenantId ?? "", ctx.userId ?? "", ctx.role],
    );
    const out = (await client.query<{ v: T }>(sql, args)).rows[0]?.v;
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

/** pgvector の字の形（'[1,2,3]'）を数の並びに。形が違えば null */
function parseVector(text: string | null): number[] | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text) as unknown;
    return Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "number" && Number.isFinite(x))
      ? (v as number[])
      : null;
  } catch {
    return null;
  }
}

/** 検索語のベクトルを本人の PC に作ってもらう。上限までに返らなければ null（言葉の検索だけで答える） */
export async function embedQueryViaBridge(
  pool: pg.Pool,
  ctx: TenantContext,
  text: string,
  o: EmbedQueryOptions = {},
): Promise<QueryEmbedding | null> {
  const until = Date.now() + (o.timeoutMs ?? EMBED_QUERY_TIMEOUT_MS);
  const pollMs = o.pollMs ?? EMBED_QUERY_POLL_MS;
  try {
    const id = await callNow<string | null>(pool, ctx, "select app.embedding_query_ask($1) as v", [text]);
    if (!id) return null;
    for (;;) {
      const r = await callNow<Asked>(pool, ctx, "select app.embedding_query_result($1) as v", [id]);
      if (!r) return null;
      if (r.state === "failed") return null;
      if (r.state === "done") {
        const vector = parseVector(r.embedding);
        return vector ? { model: r.model, vector } : null;
      }
      const left = until - Date.now();
      if (left <= 0 || o.signal?.aborted) return null;
      await sleep(Math.min(pollMs, left));
    }
  } catch (e) {
    console.error(
      `[embedding] embedQueryViaBridge: 検索語のベクトルを受け取れなかった（${(e as Error)?.name ?? "Error"}）`,
    );
    return null;
  }
}

/** 探す口の境界（K-1614 の EmbedQuery）の本物：探した人の PC の Bridge の取り口に作らせる。
 *  Ruri v3 の検索語の頭を付けるのは Bridge の側（apps/bridge/src/embed/text.ts） */
export function bridgeEmbedQuery(pool: pg.Pool): EmbedQuery {
  return (req) =>
    embedQueryViaBridge(pool, { tenantId: req.tenantId, userId: req.memberId, role: "member" }, req.text, {
      signal: req.signal,
    });
}
