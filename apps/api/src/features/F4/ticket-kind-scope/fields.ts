// 欄の組「種別とグループ」（K-1457・段 v1.0.4 F4「チケットを作って中身を決める」）。チケットを直す口（updateTicket）の欄ごとの処理の表に登録する（ticket-update/fields.ts）。
//   形（uuid・null を受けない）は入口の契約が 422 にするので、前処理（inputIssues）は持たない。
//   書くのは関門 C2 の DB の関数 app.ticket_kind_scope_set（列を update するだけ）。更新の行と証跡は取引の終わりに引き金 tickets_change_people（K-1464）が書く。
//   移す先は見えて書けるグループ・種別は同じ会社の消していない物・番号と会社の項目の値と本文はそのまま・段は見ない（D-128.205）。
//   答え：200 { ticket, changed, message_id: null }（ticket は id・number・updated_at と送った欄の kind_id・scope_id）
//   K-1499：欄 with_children（真偽）を足した。真でグループが変わるときだけ子・孫も同じ取引で同じグループへ移す（D-128.214）。
//     with_children を送ったときだけ答えに children_moved（列を書いた子・孫の数）を載せる。直せない子・孫があれば 403 E-TKT-005
import type pg from "pg";
import type { Row } from "@kaname/db/repository";
import type { GroupResult, TicketFieldGroup } from "../../ticket-update/fields.js";
import { replyOf } from "./errors.js";

/** この組が受ける欄 */
export const KIND_SCOPE_FIELDS = ["kind_id", "scope_id", "with_children"] as const;

type Answer = Row & { error?: unknown };

async function apply(cl: pg.PoolClient, ticketId: string, input: Row): Promise<GroupResult> {
  const where = "種別とグループを変える";
  const sent = Object.fromEntries(KIND_SCOPE_FIELDS.filter((k) => k in input).map((k) => [k, input[k]]));
  const r = (
    await cl.query<{ v: Answer | null }>("select app.ticket_kind_scope_set($1, $2::jsonb) as v", [
      ticketId,
      JSON.stringify(sent),
    ])
  ).rows[0]?.v;
  if (!r) return { ok: false, reply: replyOf({ error: "empty" }, where) };
  if (r.error !== undefined) return { ok: false, reply: replyOf(r, where) };
  const data: Row = { ticket: r["ticket"], changed: r["changed"], message_id: r["message_id"] ?? null };
  return { ok: true, data: "children_moved" in r ? { ...data, children_moved: r["children_moved"] } : data };
}

export const ticketKindScopeFields: TicketFieldGroup = {
  name: "ticketKindScope",
  fields: KIND_SCOPE_FIELDS,
  apply,
};
