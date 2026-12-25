// マイルストーンを選ぶ・替える・外す（K-1492）の答え：DB の答えの言葉 → HTTP と errors.json の文。文言はコードに書かず正本（errors.json）から引く。
//   断る番号は役割で分ける（代表の答え answer=f0f290e785a9・03_architecture/共通の決まり.md）：
//     422＝形の誤り（契約に書ける物だけ）／404＝指した物が無い・見えない（在るかを漏らさない）／403＝変えられない人
//   選べないマイルストーン（無い・消した・別の会社）は、前からの「選べない選び先」と同じ 404 E-PAGE-001（欄・明細なし）。
//   404・503 の body は error と code などの正本の文だけ（field・details・detail を付けない）。ログにマイルストーンの名前を出さない（ログは場所と言葉の種類だけ）
import type { HookReply } from "../../../contract/deps.js";
// 422 の形（invalid）と正本の文だけの答え（bare）は、先に作った予定時間の組（K-583）の部品を使う（写さない・段の CI の G75）
import { bare, invalid } from "../ticket-estimate/errors.js";

/** 止める側に倒す（fail-closed・503・E-PAGE-003）。ログには場所と言葉の種類だけ */
export const down = (where: string, word: string): HookReply => {
  console.error(`[ticket-milestone] ${where}：知らない答え（${word}）なので止める側に倒した`);
  return bare("E-PAGE-003", 503);
};

export const MILESTONE_MESSAGE = "マイルストーンを選び直してください";

/** DB の関数 app.ticket_milestone_set の答え { error: <言葉> } → 答え。知らない言葉・空は止める側（503） */
export function replyOf(r: { error?: unknown }, where: string): HookReply {
  const word = String(r.error);
  if (word === "not_found" || word === "milestone_gone") return bare("E-PAGE-001", 404);
  if (word === "not_member" || word === "not_writable")
    return { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
  // 守りの二重の層（入口の契約の形と同じ決まり。入口を通れば起きない）
  if (word === "bad_milestone") return invalid([{ field: "milestone_id", message: MILESTONE_MESSAGE }]);
  // 守りの判定で例外（guard_failed・D-136.1）。知らない言葉・空も止める側
  return down(where, word);
}
