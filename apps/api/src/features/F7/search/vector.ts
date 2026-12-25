// 探す口のベクトルの側（K-1614・D-098.3・D-098.5・D-193.7）：検索語のベクトルの形の確かめ・使用中のモデルかの確かめ・近いチケットの問い合わせ。
//   列は次元なしの vector なので、問い合わせにはモデルごとの式（embedding::vector(次元)）と model_id を字で書く（索引 migration 20261224110000 の ⑤ と同じ式）。
//   そのため、知っているモデル（key と次元）をここに持ち、SQL の字はこの表からだけ作る（外から来た字を SQL に入れない。ベクトルと境はパラメータ）。
//   モデルを足す時は、migration（行と索引）と一緒にこの表に 1 行足す。
//   近い行の取り方（nearTickets）は 2 つの形：
//     index：HNSW の索引（⑤）が効く形。内側の問い合わせが「model_id = '…'（部分索引の条件と同じ字）・索引と同じ式の <=> で order by・limit」。
//            会社・消した行・行の守り・言葉で当たった物は、その索引の走査の絞り込みに掛かる。索引は会社と行の守りを知らないので、
//            pgvector の「続けて取る」設定（hnsw.iterative_scan・0.8.0 から）を取引の中だけ立て、絞り込みで落ちた分を索引から取り足す。
//            取るのは近い切れ端 VECTOR_CANDIDATES 個まで。その中でチケットごとに一番近い切れ端で比べる。
//     exact：その会社の見える行を全部比べる（正確）。「続けて取る」が無い版（0.8.0 より前）はこちら：無いまま索引から取ると、
//            ほかの会社の行で取る数が埋まり、自分の会社の近い行が落ちるため。
//   どちらの形かは、取引ごとに拡張の版を見て決める（iterativeScan）。
//   見える範囲：search_embeddings の行の守り（元のチケットが見える人だけ・search_embeddings_source_read）の上で読み、口の文でも会社・消した行・
//   消したチケット・他の人の下書きを外す（2 重）。ログにベクトル・探す言葉を出さない
import type pg from "pg";
import type { QueryEmbedding } from "./embed-port.js";

/** 知っているモデル（embedding_models.key → 次元）。migration の行・索引と同じ */
export const VECTOR_MODELS = {
  "ruri-v3-310m-int8": { dim: 768 },
} as const satisfies Record<string, { dim: number }>;

/** ベクトルだけで当たったと見なすコサイン距離の上限（これより遠い物は出さない）。
 *  仮の値（本決まりではない）：本物のモデルの数字では確かめていない。実機で 20 問の測り（D-193.8）をして決める。値はここ 1 か所 */
export const VECTOR_MAX_DISTANCE = 0.2;

/** ベクトルの枠：言葉の一致で件数が埋まっていても、意味が近い物（言葉で当たっていない物）に取っておく件数。値はここ 1 か所。
 *  種類ごとの上限が小さい時は「上限 − 1」まで（言葉の一致の 1 件目は必ず出す） */
export const VECTOR_SLOTS = 2;

/** index の形で、索引から取る近い切れ端の数（チケットごとにまとめる前）。pgvector の hnsw.ef_search の既定と同じ 40 */
export const VECTOR_CANDIDATES = 40;

/** 近い行の取り方（頭の説明） */
export type NearScan = "index" | "exact";

/** ベクトルだけの物を何件まで取るか：枠（VECTOR_SLOTS・上限 − 1 まで）と、言葉の一致で余った数の、多い方 */
export function vectorRoom(limit: number, wordHits: number): number {
  const slots = Math.min(VECTOR_SLOTS, limit - 1);
  return Math.max(slots, limit - wordHits, 0);
}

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
  /** 段の色の鍵（K-1621）。言葉で当たった物と同じ形で返す */
  stage_color_key: string | null;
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

// $1 検索語のベクトル・$2 距離の上限・$3 外すチケット（言葉で当たった物）・$4 件数・$5（index だけ）索引から取る切れ端の数。
//   チケットごとに一番近い切れ端で比べる。index の内側は、索引 ⑤ と同じ式・同じ model_id の字・order by … limit（索引が効く形）
//   チケットの行は、近い物 1 件ごとに主キーで 1 行だけ引く（lateral … offset 0）。ただの join だと、表の数え（統計）が無い・古い DB で
//   「近い物 1 件ごとに、その会社のチケットを全部なめて id を比べる」計画になり、チケットの行の守り（visible_scopes を呼ぶ）を
//   近い物の数 × 会社のチケットの数だけ評価する（K-1614 の CI の時間切れ・K1614-API-015）。offset 0 は、この副問い合わせを外の join に
//   溶かさせないための字（溶けると上の計画に戻れる）
function nearSql(model: string, dim: number, scan: NearScan): string {
  if (!KEY_SHAPE.test(model) || !Number.isInteger(dim) || dim < 1) throw new Error("モデルの表の形が違う");
  const dist = `(e.embedding::vector(${dim})) <=> $1::vector(${dim})`;
  const rows = `
    from search_embeddings e
   where e.model_id = '${model}'
     and e.target_type_id = 'tickets'
     and e.tenant_id = app.tenant_id()
     and e.deleted_at is null
     and not (e.target_id = any($3::uuid[]))`;
  const best =
    scan === "index"
      ? `
with cand as materialized (
  select e.target_id, ${dist} as dist${rows}
   order by ${dist}
   limit $5
), best as (
  select c.target_id, min(c.dist) as dist from cand c group by c.target_id
)`
      : `
with best as (
  select e.target_id, min(${dist}) as dist${rows}
   group by e.target_id
)`;
  return `${best}
select k.id, k.number, k.title, s.name as stage_name, s.color_key as stage_color_key
  from best b
 cross join lateral (
   select t.id, t.number, t.title, t.stage_id, t.updated_at
     from tickets t
    where t.id = b.target_id
      and t.tenant_id = app.tenant_id()
      and t.deleted_at is null
      and app.ticket_draft_ok(t.draft_import_id, app.user_id())
   offset 0
 ) k
  join ticket_stages s on s.id = k.stage_id
 where b.dist <= $2::float8
 order by b.dist asc, k.updated_at desc, k.id asc
 limit $4`;
}
/** モデルと形ごとの問い合わせの字（読み込みの時に 1 回作る） */
const NEAR_SQL: Readonly<Record<string, Readonly<Record<NearScan, string>>>> = Object.fromEntries(
  Object.entries(VECTOR_MODELS).map(([model, m]) => [
    model,
    { index: nearSql(model, m.dim, "index"), exact: nearSql(model, m.dim, "exact") },
  ]),
);
/** 近いチケットの問い合わせの字（試験が索引の効く形かを見る）。知らないモデルは null */
export const nearSqlOf = (model: string, scan: NearScan): string | null => NEAR_SQL[model]?.[scan] ?? null;

// pgvector が 0.8.0 以上の時だけ「続けて取る」を取引の中だけ立てる（行が返れば立った）。古い版は行が返らない（知らない設定に触らない）。
//   vector_dims('[0]'::vector) は計画の時に畳まれ、その時に拡張の部品が読み込まれる（設定の名前が先に在る状態で set_config が動く）
const ITERATIVE_SQL = `
select set_config('hnsw.iterative_scan', 'relaxed_order', true) as v
  from pg_extension x
 where x.extname = 'vector'
   and (string_to_array(x.extversion, '.'))[1:2]::int[] >= array[0, 8]
   and vector_dims('[0]'::vector) = 1`;

/** この取引で「続けて取る」を立てられたか（立てば index の形で取れる）。行の守りの中の接続で呼ぶ */
export async function iterativeScan(cl: pg.PoolClient): Promise<boolean> {
  return (await cl.query<{ v: string }>(ITERATIVE_SQL)).rows.length === 1;
}

/** 検索語のベクトルに近いチケットを近い順に返す（言葉で当たった物は外す）。行の守りの中の接続で呼ぶ。
 *  scan は試験だけが決める（既定は、続けて取れる版なら index・取れない版は exact） */
export async function nearTickets(
  cl: pg.PoolClient,
  v: QueryVector,
  o: { exclude: readonly string[]; limit: number; scan?: NearScan },
): Promise<NearTicket[]> {
  if (!NEAR_SQL[v.model] || o.limit < 1) return [];
  const iterative = await iterativeScan(cl);
  const scan: NearScan = o.scan ?? (iterative ? "index" : "exact");
  const sql = nearSqlOf(v.model, scan);
  if (!sql) return [];
  const params: unknown[] = [v.literal, VECTOR_MAX_DISTANCE, [...o.exclude], o.limit];
  return (await cl.query<NearTicket>(sql, scan === "index" ? [...params, VECTOR_CANDIDATES] : params)).rows;
}
