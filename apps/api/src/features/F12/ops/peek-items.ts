// 運営が 1 社の中を見ている間に、その会社の物を見るだけで読む口（K-1934・関門 C2・D-192.17・D-156.50・D-128.68・D-128.108）：
//   listOpsPeekItems（GET /api/v1/ops/workspaces/:id/peek_items?kind=）… チケット・承認待ち・分身の実行の記録のどれかを新しい順に 50 件まで。200 { data: 行の並び }
//   getOpsPeekItem（GET /api/v1/ops/peek_items/:id）… その 1 件を本文まで。200 { data: 行 ＋ workspace_id・sections・note }
//   振る舞いの本体は DB の関数 app.ops_peek_items・app.ops_peek_item（20261226001000_ops_peek_items.sql）。読むたびに運営の記録と会社の記録に残る。
//   上限・認証・運営の人だけ（ops:peek）・道の id と問い合わせの値の形は契約の入口（op.ts）が先に確かめる。
//   ここでも道の id（uuid）と種類（tickets・approvals・runs）を確かめ（入口に頼らない 2 層目）、opsTx の 1 取引で関数を 1 回呼ぶ。
//   関数の断り：not_open → 409 E-OPS-002（その会社をいま開いていない・欄なし）。DB の断りは opsErrorReply（K-947）：
//   できることが無い 403・会社／物が無い・見えない 404（欄なし）・ほか 503 E-PAGE-003（ログに会社の中身を出さない）
import type pg from "pg";
import { isUuid } from "@kaname/contracts";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { opsErrorReply, opsTx } from "./db.js";

const WHERE = "peek-items";

/** 読める物の種類（契約の QUERY_RANGES と同じ字・05_flow/screen_api.d/K-1934.py） */
export const PEEK_KINDS = ["tickets", "approvals", "runs"] as const;
export type PeekKind = (typeof PEEK_KINDS)[number];
/** 契約の問い合わせの名前（listOpsPeekItems）。cursor・limit は形だけ（読まない・いつも新しい順に 50 件まで） */
const QUERY_KEYS: ReadonlySet<string> = new Set(["kind", "cursor", "limit"]);

interface Issue {
  field: string;
  message: string;
}
type Answer = { data?: unknown; error?: unknown };

const invalid = (details: Issue[]): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details },
});

const isKind = (v: unknown): v is PeekKind => typeof v === "string" && (PEEK_KINDS as readonly string[]).includes(v);

/** 問い合わせの値を整える。種類を省く（無い・空）とチケット・知らない値と知らない名前は 422（入口の zod は問い合わせを見ない） */
export function parsePeekQuery(
  raw: Record<string, string>,
): { ok: true; kind: PeekKind } | { ok: false; details: Issue[] } {
  const issues: Issue[] = [];
  for (const k of Object.keys(raw)) if (!QUERY_KEYS.has(k)) issues.push({ field: k, message: "知らない問い合わせ" });
  const kind = raw["kind"] === undefined || raw["kind"] === "" ? "tickets" : raw["kind"];
  if (!isKind(kind)) issues.push({ field: "kind", message: PEEK_KINDS.join("・") });
  if (issues.length || !isKind(kind)) return { ok: false, details: issues };
  return { ok: true, kind };
}

/** 関数の答え（{ data } か { error }）を口の答えに直す。知らない言葉は止める側（503） */
function toReply(j: Answer | undefined): HookReply {
  if (j?.error === "not_open") return { status: 409, body: { error: "conflict", code: "E-OPS-002" } };
  if (!j || j.error !== undefined || j.data === undefined) {
    console.error(`[ops] ${WHERE} の DB が知らない答えを返した`);
    return { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } };
  }
  return { status: 200, body: { data: j.data } };
}

const idOf = (a: HookArgs): string => a.id ?? a.c.req.param("id") ?? "";

export function createListOpsPeekItems(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const id = idOf(a);
    if (!isUuid(id)) return invalid([{ field: "id", message: "uuid" }]);
    const q = parsePeekQuery(a.c.req.query());
    if (!q.ok) return invalid(q.details);
    try {
      const j = await opsTx(appPool, a.ctx, async (cl: pg.PoolClient) => {
        const r = await cl.query<{ j: Answer }>("select app.ops_peek_items($1::uuid, $2) as j", [id, q.kind]);
        return r.rows[0]?.j;
      });
      return toReply(j);
    } catch (e) {
      return opsErrorReply(e, WHERE);
    }
  };
}

export function createGetOpsPeekItem(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const id = idOf(a);
    if (!isUuid(id)) return invalid([{ field: "id", message: "uuid" }]);
    try {
      const j = await opsTx(appPool, a.ctx, async (cl: pg.PoolClient) => {
        const r = await cl.query<{ j: Answer }>("select app.ops_peek_item($1::uuid) as j", [id]);
        return r.rows[0]?.j;
      });
      return toReply(j);
    } catch (e) {
      return opsErrorReply(e, WHERE);
    }
  };
}
