// 欄の組「マイルストーン」（K-1492・v1.0.4「チケットを作って中身を決める」・D-128.211）。チケットを直す口（updateTicket）の欄ごとの処理の表に登録する（ticket-update/fields.ts）。
//   milestone_id（uuid か null＝外す）。形（uuid でない字・数・並び・空の字）は入口の契約が 422 にするので、前処理（inputIssues）は持たない。
//   書くのは関門 C2 の DB の関数 app.ticket_milestone_set（20261202130200）だけ。列を書くだけで、更新の行と証跡は取引の終わりに
//     K-1490 の引き金 tickets_change_milestone が K-1462 の app.ticket_change_log で書く（だから答えの message_id はいつも null）。知らせは出さない。
//   段は見ない（完了・承認待ち・実行中でも変えられる）。選べないマイルストーン（無い・消した・別の会社）は 404 E-PAGE-001（欄・明細なし）。
//   答え：200 { ticket, changed, message_id }（ticket は id・number・updated_at・milestone_id）
import type pg from "pg";
import type { Row } from "@kaname/db/repository";
import type { GroupResult, TicketFieldGroup } from "../../ticket-update/fields.js";
import { replyOf } from "./errors.js";

/** この組が受ける欄 */
export const MILESTONE_FIELDS = ["milestone_id"] as const;

type Placed = Row & { error?: unknown };

async function apply(cl: pg.PoolClient, ticketId: string, input: Row): Promise<GroupResult> {
  const where = "マイルストーンを変える";
  const r = (
    await cl.query<{ v: Placed | null }>("select app.ticket_milestone_set($1, $2::jsonb) as v", [
      ticketId,
      JSON.stringify({ milestone_id: input["milestone_id"] ?? null }),
    ])
  ).rows[0]?.v;
  if (!r) return { ok: false, reply: replyOf({ error: "empty" }, where) };
  if (r.error !== undefined) return { ok: false, reply: replyOf(r, where) };
  return { ok: true, data: { ticket: r["ticket"], changed: r["changed"], message_id: r["message_id"] ?? null } };
}

export const ticketMilestoneFields: TicketFieldGroup = {
  name: "ticketMilestone",
  fields: MILESTONE_FIELDS,
  apply,
};
