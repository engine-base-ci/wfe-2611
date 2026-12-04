// 種別とグループを変える（K-1457）の答え：DB の答えの言葉 → HTTP と errors.json の文。文言はコードに書かず正本（errors.json）から引く。
//   断る番号は役割で分ける（代表の答え answer=f0f290e785a9・03_architecture/共通の決まり.md）：
//     422＝形の誤り（契約に書ける物だけ）／404＝指した物が無い・見えない（在るかを漏らさない）／403＝書けない／409＝今の状態ではできない
//   404・503 の body は正本の文だけ（field・details・detail を付けない）。ログに名前の字を出さない（ログは場所と言葉の種類だけ）
import { kanameError } from "@kaname/errors";
import type { HookReply } from "../../../contract/deps.js";

/** uuid の形でない欄の文 */
export const UUID_MESSAGE = "uuid で送ってください";

/** 入力の形違い（422・欄ごとの文）。入口（op.ts）と同じ形 */
export const invalid = (details: { field: string; message: string }[]): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details },
});

/** 正本のエラー（field・details・detail を付けない：在るかを漏らさない） */
export const bare = (code: string, status: number): HookReply => {
  const body: Record<string, unknown> = { ...kanameError(code).toJSON() };
  delete body["detail"];
  return { status, body };
};

/** 止める側に倒す（fail-closed・503・E-PAGE-003）。ログには場所と言葉の種類だけ */
export const down = (where: string, word: string): HookReply => {
  console.error(`[ticket-kind-scope] ${where}：知らない答え（${word}）なので止める側に倒した`);
  return bare("E-PAGE-003", 503);
};

const FORBIDDEN: HookReply = { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
const asText = (v: unknown): string => (typeof v === "string" ? v : "");

/** DB の関数 app.ticket_kind_scope_set の答え { error: <言葉>, field?, 名前? } → 答え。知らない言葉・空は止める側（503） */
export function replyOf(r: { error?: unknown; field?: unknown; [k: string]: unknown }, where: string): HookReply {
  const word = String(r.error);
  if (word === "not_found" || word === "kind_not_found" || word === "scope_not_found") return bare("E-PAGE-001", 404);
  if (word === "not_member" || word === "not_writable" || word === "scope_forbidden") return FORBIDDEN;
  // 守りの二重の層（入口の契約の uuid と同じ決まり。口を通れば起きない）
  if (word === "bad_input") return invalid([{ field: asText(r.field), message: UUID_MESSAGE }]);
  // 待っている渡しがある間はグループを移せない（D-128.205 ⑦・番号と文は K-401 の物）
  if (word === "handover_waiting")
    return { status: 409, body: { ...kanameError("E-HND-004", { 名前: asText(r["名前"]) }).toJSON() } };
  // 守りの判定で例外（guard_failed・D-136.1）。知らない言葉・空も止める側
  return down(where, word);
}
