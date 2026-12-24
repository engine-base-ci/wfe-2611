// 埋め込みの口（K-1613）の入力の形の確かめ。口は境界なので、PC から来た値をここで全部確かめてから DB の関数に渡す。
//   ベクトルは有限の数の並び（次元は DB の引き金がモデルと比べる）。数・名前の上限は DB の関数と同じ値
import { isUuid as isContractUuid } from "@kaname/contracts";

const SHA256 = /^[0-9a-f]{64}$/;
const MODEL_KEY = /^[a-z0-9][a-z0-9._-]{0,62}$/;
/** 配布物のファイルの名前（embedding_models.artifact_url と同じ形・道の区切りを含まない） */
export const ARTIFACT_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
/** 1 つのチケットの切れ端の数の上限（DB の app.bridge_embedding_write と同じ） */
export const VECTORS_MAX = 64;
/** ベクトルの次元の上限（embedding_models.dim の上限と同じ） */
export const DIM_MAX = 2000;
/** 1 回の問い合わせで返せる検索語の答えの数 */
export const RESULTS_MAX = 16;
/** 受け取る元の件数の上限（DB の app.bridge_embedding_targets と同じ） */
export const TARGETS_MAX = 20;

export type Checked<T> = { ok: true; value: T } | { ok: false; field: string; message: string };
const bad = (field: string, message: string): { ok: false; field: string; message: string } => ({
  ok: false,
  field,
  message,
});

/** 正式な uuid の形（契約の入口と同じ isUuid・K-145） */
export const isUuid = (v: unknown): v is string => typeof v === "string" && isContractUuid(v);
export const isModelKey = (v: unknown): v is string => typeof v === "string" && MODEL_KEY.test(v);
export const isArtifactName = (v: unknown): v is string =>
  typeof v === "string" && ARTIFACT_NAME.test(v) && !v.includes("..");

/** PC が「もう受け取ってある」と名乗る目録の指紋の頭（要求の頭の名前）。値は 16 進 64 字を , でつないだ物（HELD_MAX 個まで） */
export const HELD_HEADER = "x-bridge-model-sha256";
export const HELD_MAX = 8;
/** 頭 HELD_HEADER を読む。無ければ空の並び。形が違えば誤り（口は 422） */
export function parseHeld(v: string | undefined): Checked<string[]> {
  if (v === undefined) return { ok: true, value: [] };
  const all = v.split(",").map((x) => x.trim());
  if (all.length > HELD_MAX || !all.every((x) => SHA256.test(x)))
    return bad(HELD_HEADER, `${HELD_HEADER} は 16 進 64 字の指紋を , でつないだ物（${HELD_MAX} 個まで）です`);
  return { ok: true, value: all };
}

/** 有限の数だけの、空でない並びか（次元の上限まで） */
export function isVector(v: unknown): v is number[] {
  return (
    Array.isArray(v) &&
    v.length >= 1 &&
    v.length <= DIM_MAX &&
    v.every((x) => typeof x === "number" && Number.isFinite(x))
  );
}

export interface PutInput {
  ticketId: string;
  modelKey: string;
  contentHash: string;
  vectors: number[][];
}
/** ベクトルを書く口の体：ticket_id（uuid）・model_key・content_hash（sha256 の 16 進 64 字）・vectors（1〜64 個・同じ次元） */
export function parsePut(o: Record<string, unknown>): Checked<PutInput> {
  if (!isUuid(o["ticket_id"])) return bad("ticket_id", "ticket_id は uuid です");
  if (!isModelKey(o["model_key"])) return bad("model_key", "model_key が要ります");
  const hash = o["content_hash"];
  if (typeof hash !== "string" || !SHA256.test(hash))
    return bad("content_hash", "content_hash は sha256 の 16 進 64 字です");
  const vs = o["vectors"];
  if (!Array.isArray(vs) || vs.length < 1 || vs.length > VECTORS_MAX)
    return bad("vectors", `vectors は 1〜${VECTORS_MAX} 個の並びです`);
  if (!vs.every(isVector)) return bad("vectors", "vectors の中身は数の並びです");
  const dim = (vs[0] as number[]).length;
  if (!vs.every((v) => (v as number[]).length === dim)) return bad("vectors", "vectors の次元がそろっていません");
  return {
    ok: true,
    value: { ticketId: o["ticket_id"], modelKey: o["model_key"], contentHash: hash, vectors: vs as number[][] },
  };
}

export interface QueryResult {
  id: string;
  /** null＝この PC では作れなかった */
  vector: number[] | null;
}
/** 検索語の答えの並び：無ければ空。1 つは { id（uuid）, vector（数の並びか null） } */
export function parseResults(v: unknown): Checked<QueryResult[]> {
  if (v === undefined || v === null) return { ok: true, value: [] };
  if (!Array.isArray(v) || v.length > RESULTS_MAX) return bad("results", `results は ${RESULTS_MAX} 個までの並びです`);
  const out: QueryResult[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object" || Array.isArray(x)) return bad("results", "results の中身の形が違います");
    const r = x as Record<string, unknown>;
    if (!isUuid(r["id"])) return bad("results", "results の id は uuid です");
    const vec = r["vector"];
    if (vec !== null && vec !== undefined && !isVector(vec))
      return bad("results", "results の vector は数の並びか null です");
    out.push({ id: r["id"], vector: vec === null || vec === undefined ? null : vec });
  }
  return { ok: true, value: out };
}

/** 整数を下限と上限の間に丸める（数でなければ既定） */
export function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : fallback;
  return Math.max(min, Math.min(max, n));
}
