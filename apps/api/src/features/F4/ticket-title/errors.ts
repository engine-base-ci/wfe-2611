// 題名を直す（K-1456）の答え：DB の答えの言葉 → HTTP と errors.json の文。断る番号は役割で分ける（代表の答え answer=f0f290e785a9）：
//   422＝形の誤り（題名が字でない・空・200 字を超える）／404＝指した物が無い・見えない（在るかを漏らさない）／403＝書けない・今のメンバーでない
//   404・503 の body は error と code などの正本の文だけ（field・details・detail を付けない）。ログに題名の字を出さない（場所と言葉の種類だけ）
import { kanameError } from "@kaname/errors";
import type { HookReply } from "../../../contract/deps.js";

export const TITLE_NOT_TEXT = "題名は字で送ってください";
export const TITLE_EMPTY = "題名を入れてください";
export const TITLE_LONG = "題名は 200 文字までです";

/** 入力の形違い（422・欄 title） */
export const invalidTitle = (message: string): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field: "title", message }] },
});

/** 正本のエラー（field・details・detail を付けない：在るかを漏らさない） */
const bare = (code: string, status: number): HookReply => {
  const body: Record<string, unknown> = { ...kanameError(code).toJSON() };
  delete body["detail"];
  return { status, body };
};

/** DB の関数 app.ticket_title_set の答え { error: <言葉> } → 答え。知らない言葉は止める側（503） */
export function replyOf(r: { error?: unknown }, where: string): HookReply {
  const word = String(r.error);
  if (word === "not_found") return bare("E-PAGE-001", 404);
  if (word === "not_member" || word === "not_writable")
    return { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
  // 守りの二重の層（口の前処理と同じ決まり。口を通れば起きない）
  if (word === "bad_title") return invalidTitle(TITLE_NOT_TEXT);
  if (word === "title_empty") return invalidTitle(TITLE_EMPTY);
  if (word === "title_long") return invalidTitle(TITLE_LONG);
  // 守りの判定で例外（guard_failed・D-136.1）・知らない言葉・空も止める側
  console.error(`[ticket-title] ${where}：知らない答え（${word}）なので止める側に倒した`);
  return bare("E-PAGE-003", 503);
}
