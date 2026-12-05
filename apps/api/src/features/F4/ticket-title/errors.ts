// 題名を直す（K-1456）の答え：DB の答えの言葉 → HTTP と errors.json の文。断る番号は役割で分ける（代表の答え answer=f0f290e785a9）：
//   422＝形の誤り（題名が字でない・空・200 字を超える）／404＝指した物が無い・見えない（在るかを漏らさない）／403＝書けない・今のメンバーでない
//   404・503 の body は error と code などの正本の文だけ（field・details・detail を付けない）。ログに題名の字を出さない（場所と言葉の種類だけ）
import type { HookReply } from "../../../contract/deps.js";
// 正本の文だけの答え（bare）は、先に作った予定時間の組（K-583）の部品を使う（写さない・段の CI の G75）
import { bare } from "../ticket-estimate/errors.js";

export const TITLE_NOT_TEXT = "題名は字で送ってください";
export const TITLE_EMPTY = "題名を入れてください";
export const TITLE_LONG = "題名は 200 文字までです";

/** 入力の形違い（422・欄 title） */
export const invalidTitle = (message: string): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field: "title", message }] },
});

/** 題名の形の断り（DB の関数の言葉 → 欄 title の文）。守りの二重の層（口の前処理と同じ決まり。口を通れば起きない） */
const TITLE_WORDS: Readonly<Record<string, string>> = {
  bad_title: TITLE_NOT_TEXT,
  title_empty: TITLE_EMPTY,
  title_long: TITLE_LONG,
};

/** DB の関数 app.ticket_title_set の答え { error: <言葉> } → 答え。知らない言葉は止める側（503） */
export function replyOf(r: { error?: unknown }, where: string): HookReply {
  const word = String(r.error);
  if (Object.hasOwn(TITLE_WORDS, word)) return invalidTitle(TITLE_WORDS[word] as string);
  if (word === "not_found") return bare("E-PAGE-001", 404);
  if (word === "not_member" || word === "not_writable")
    return { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
  // 守りの判定で例外（guard_failed・D-136.1）・知らない言葉・空も止める側
  console.error(`[ticket-title] ${where}：知らない答え（${word}）なので止める側に倒した`);
  return bare("E-PAGE-003", 503);
}
