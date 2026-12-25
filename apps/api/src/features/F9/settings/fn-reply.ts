// 設定の書く口で共にする「DB の関数を呼ぶ → 口の答えにする」部品（状態 K-705 の stages.ts・マイルストーン K-1491 の milestones.ts）。
//   関数の答え（Outcome）は { data } か { error, field?, ticket_count? }。断りの言葉 → 番号の表は口ごとに渡す。
//   not_found＝404 E-PAGE-001（欄・details なし）／forbidden＝403／invalid＝422（欄つき）／表に無い言葉・想定外の例外＝503 E-PAGE-003。
//   ログに名前や説明を出さない（口の名前と例外の種類だけ）
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

export type Outcome = { data: unknown } | { error: string; field?: string; ticket_count?: number };

// 名前は invalidField（同じフォルダの fields.ts の invalid と別の名前にする。契約の形の検査 K144-SHAPE-010 は同じ名前の定義を 1 つに寄せて読む）
export function invalidField(field: string): HookReply {
  const details = [{ field, message: "入力内容を確認してください" }];
  return { status: 422, body: { error: "validation_failed", code: "VALIDATION_ERROR", details } };
}
export function notFound(): HookReply {
  return { status: 404, body: { error: "not_found", code: "E-PAGE-001" } };
}
export function forbidden(): HookReply {
  return { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
}
export function unavailable(): HookReply {
  return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
}
export function conflict(code: string, detail?: Record<string, unknown>): HookReply {
  const e = kanameError(code);
  return { status: e.status, body: { error: e.entry.cls, code: e.code, ...(detail ? { detail } : {}) } };
}
export function kindOf(e: unknown): string {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
}

export interface Settlers {
  /** 対象を指さない口（足す・並べる）用：404 は返さない */
  settle: (v: Outcome | undefined, okStatus: number) => HookReply;
  /** 対象（:id）を指す口（直す・消す）用：無い・消した・別の会社の物は 404 */
  settleTarget: (v: Outcome | undefined, okStatus: number) => HookReply;
}

/** 断りの言葉 → 番号の表から、関数の答え → 口の答え（ok は okStatus）を作る。in_use は detail.ticket_count をつける */
export function settlers(conflicts: Readonly<Record<string, string>>): Settlers {
  const settle = (v: Outcome | undefined, okStatus: number): HookReply => {
    if (!v) return unavailable();
    if ("data" in v) return { status: okStatus, body: { data: v.data } };
    if (v.error === "forbidden") return forbidden();
    if (v.error === "invalid") return invalidField(v.field ?? "body");
    const code = conflicts[v.error];
    if (!code) return unavailable();
    return v.error === "in_use" ? conflict(code, { ticket_count: v.ticket_count ?? 0 }) : conflict(code);
  };
  const settleTarget = (v: Outcome | undefined, okStatus: number): HookReply => {
    if (v && "error" in v && v.error === "not_found") return notFound();
    return settle(v, okStatus);
  };
  return { settle, settleTarget };
}

export type CallFn = (
  appPool: pg.Pool,
  where: string,
  sql: string,
  params: (a: HookArgs) => unknown[] | HookReply,
  answer: (v: Outcome | undefined) => HookReply,
) => (a: HookArgs) => Promise<HookReply>;

/** 関数を 1 つの取引で呼ぶ口を作る（tag はログの頭）。例外（commit の例外も）は 503（何も残らない）。答えの形は口ごとに answer が決める */
export function fnCaller(tag: string): CallFn {
  return (appPool, where, sql, params, answer) =>
    async (a: HookArgs): Promise<HookReply> => {
      const p = params(a);
      if (!Array.isArray(p)) return p;
      try {
        const v = await withTenant(appPool, a.ctx, async (cl) => (await cl.query<{ v: Outcome }>(sql, p)).rows[0]?.v);
        return answer(v);
      } catch (e) {
        console.error(`[${tag}] ${where}できなかった（${kindOf(e)}）`);
        return unavailable();
      }
    };
}
