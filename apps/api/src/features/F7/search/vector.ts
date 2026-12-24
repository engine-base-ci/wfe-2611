// 探す口のベクトルの側（K-1614・D-098.3・D-098.5・D-193.7）：検索語のベクトルの形の確かめ・使用中のモデルかの確かめ・近いチケットの問い合わせ。
//   列は次元なしの vector なので、問い合わせにはモデルごとの式（embedding::vector(次元)）と model_id を字で書く（索引 migration 20261224110000 の ⑤ と同じ式）。
//   そのため、知っているモデル（key と次元）をここに持ち、SQL の字はこの表からだけ作る（外から来た字を SQL に入れない。ベクトルと境はパラメータ）。
//   モデルを足す時は、migration（行と索引）と一緒にこの表に 1 行足す。
//   今は、その会社の見える行を全部比べる（正確な近さ）。HNSW の索引から近い順に取ると、索引は会社と行の守りを知らないので、ほかの会社の行で
//   取る数が埋まり、自分の会社の近い行が落ちる（pgvector の続けて取る設定が要る・版は確かめていない）。索引に替えるのは版を確かめてから（聞くこと）。
//   見える範囲：search_embeddings の行の守り（元のチケットが見える人だけ・search_embeddings_source_read）の上で読み、口の文でも会社・消した行・
//   消したチケット・他の人の下書きを外す（2 重）。ログにベクトル・探す言葉を出さない
import type pg from "pg";
import type { QueryEmbedding } from "./embed-port.js";

/** 知っているモデル（embedding_models.key → 次元）。migration の行・索引と同じ */
export const VECTOR_MODELS = {
  "ruri-v3-310m-int8": { dim: 768 },
} as const satisfies Record<string, { dim: number }>;

/** ベクトルだけで当たったと見なすコサイン距離の上限（これより遠い物は出さない）。
 *  仮の値：本物のモデルの数字では確かめていない。20 問の測り（D-193.8）で決め直す */
export const VECTOR_MAX_DISTANCE = 0.2;

/** 形を確かめた検索語のベクトル */
export interface QueryVector {
  model: string;
  dim: number;
  /** SQL に渡す字（[a,b,…]）。パラメータで渡す */
  literal: string;
}
export interface NearTicket {
  id: string;
  number: string;
  title: string;
  stage_name: string;
}

const KEY_SHAPE = /^[a-z0-9][a-z0-9._-]{0,62}$/;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const dimOf = (model: string): number | null =>
  Object.prototype.hasOwnProperty.call(VECTOR_MODELS, model)
    ? VECTOR_MODELS[model as keyof typeof VECTOR_MODELS].dim
    : null;

/** 境界から来た答えの形を確かめる（知っているモデル・次元・全部が有限の数）。合わなければ null（投げない） */
export function vectorOf(e: QueryEmbedding | null | undefined): QueryVector | null {
  const raw: unknown = e;
  if (!isRecord(raw)) return null;
  const model = raw["model"];
  const vector = raw["vector"];
  if (typeof model !== "string" || !Array.isArray(vector)) return null;
  const dim = dimOf(model);
  if (dim === null || vector.length !== dim) return null;
  if (!vector.every((x: unknown) => typeof x === "number" && Number.isFinite(x))) return null;
  return { model, dim, literal: `[${vector.join(",")}]` };
}

const ACTIVE_SQL = "select true as ok from embedding_models where key = $1 and state_id = 'active' and dim = $2";

/** 形が合い、そのモデルが使用中（active）の時だけベクトルを返す。作り直し中・退役のモデルのベクトルでは探さない（D-098.5） */
export async function activeVector(cl: pg.PoolClient, e: QueryEmbedding | null): Promise<QueryVector | null> {
  const v = vectorOf(e);
  if (!v) return null;
  const rows = (await cl.query<{ ok: boolean }>(ACTIVE_SQL, [v.model, v.dim])).rows;
  return rows.length === 1 ? v : null;
}

// $1 検索語のベクトル・$2 距離の上限・$3 外すチケット（言葉で当たった物）・$4 件数。チケットごとに一番近い切れ端で比べる
function nearSql(model: string, dim: number): string {
  if (!KEY_SHAPE.test(model) || !Number.isInteger(dim) || dim < 1) throw new Error("モデルの表の形が違う");
  const col = `(e.embedding::vector(${dim}))`;
  return `
with best as (
  select e.target_id, min(${col} <=> $1::vector(${dim})) as dist
    from search_embeddings e
   where e.model_id = '${model}'
     and e.target_type_id = 'tickets'
     and e.tenant_id = app.tenant_id()
     and e.deleted_at is null
   group by e.target_id
)
select t.id, t.number, t.title, s.name as stage_name
  from best b
  join tickets t on t.id = b.target_id
  join ticket_stages s on s.id = t.stage_id
 where t.tenant_id = app.tenant_id()
   and t.deleted_at is null
   and app.ticket_draft_ok(t.draft_import_id, app.user_id())
   and b.dist <= $2::float8
   and not (t.id = any($3::uuid[]))
 order by b.dist asc, t.updated_at desc, t.id asc
 limit $4`;
}
/** モデルごとの問い合わせの字（読み込みの時に 1 回作る） */
const NEAR_SQL: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(VECTOR_MODELS).map(([model, m]) => [model, nearSql(model, m.dim)]),
);

/** 検索語のベクトルに近いチケットを近い順に返す（言葉で当たった物は外す）。行の守りの中の接続で呼ぶ */
export async function nearTickets(
  cl: pg.PoolClient,
  v: QueryVector,
  o: { exclude: readonly string[]; limit: number },
): Promise<NearTicket[]> {
  const sql = NEAR_SQL[v.model];
  if (!sql || o.limit < 1) return [];
  return (await cl.query<NearTicket>(sql, [v.literal, VECTOR_MAX_DISTANCE, [...o.exclude], o.limit])).rows;
}
