// 欄の組「題名」（K-1456・段 v1.0.4・R15「詳細で題名をその場で直す」）。チケットを直す口（updateTicket）の欄ごとの処理の表に登録する（ticket-update/fields.ts）。
//   題名の決まりは作るとき（F4/create-ticket/input.ts の checkCreate・D-150.34）と同じ：送った字のまま受け（入口の NFKC を当てない＝asSent）、
//   前後の空白だけ落とし、送った字をコードポイントで数えて 200 字まで。
//   前処理（inputIssues）は入口が揃えた値で「字か・空か」だけを見る（NFKC で字数が変わるので、長さは apply が送った字で数える）。
//   書くのは関門 C2 の DB の関数 app.ticket_title_set（列だけ）。更新の行と証跡は取引の終わりの引き金（K-1464）が残すので、答えの message_id はいつも null。
//   段は見ない。知らせ（受け箱）は出さない（D-128.208）。答え：200 { ticket, changed, message_id }（ticket は id・number・updated_at・title）
import type pg from "pg";
import type { Row } from "@kaname/db/repository";
import type { HookReply } from "../../../contract/deps.js";
import { TITLE_MAX } from "../create-ticket/input.js";
import type { GroupResult, TicketFieldGroup } from "../../ticket-update/fields.js";
import { TITLE_EMPTY, TITLE_LONG, TITLE_NOT_TEXT, invalidTitle, replyOf } from "./errors.js";

/** この組が受ける欄 */
export const TITLE_FIELDS = ["title"] as const;

/** 形の決まり（字か・空か）。違えば 422 の答え、合えば null。長さは見ない */
export function titleIssues(raw: Row): HookReply | null {
  if (!Object.prototype.hasOwnProperty.call(raw, "title")) return null;
  const v = raw["title"];
  if (typeof v !== "string") return invalidTitle(TITLE_NOT_TEXT);
  if (v.trim() === "") return invalidTitle(TITLE_EMPTY);
  return null;
}

type Titled = Row & { error?: unknown };

async function apply(cl: pg.PoolClient, ticketId: string, input: Row): Promise<GroupResult> {
  const where = "題名を直す";
  const s = input["title"];
  if (typeof s !== "string") return { ok: false, reply: invalidTitle(TITLE_NOT_TEXT) };
  if ([...s].length > TITLE_MAX) return { ok: false, reply: invalidTitle(TITLE_LONG) };
  if (s.trim() === "") return { ok: false, reply: invalidTitle(TITLE_EMPTY) };
  const r = (
    await cl.query<{ v: Titled | null }>("select app.ticket_title_set($1, $2::jsonb) as v", [
      ticketId,
      JSON.stringify({ title: s.trim() }),
    ])
  ).rows[0]?.v;
  if (!r) return { ok: false, reply: replyOf({ error: "empty" }, where) };
  if (r.error !== undefined) return { ok: false, reply: replyOf(r, where) };
  return { ok: true, data: { ticket: r["ticket"], changed: r["changed"], message_id: r["message_id"] ?? null } };
}

export const ticketTitleFields: TicketFieldGroup = {
  name: "ticketTitle",
  fields: TITLE_FIELDS,
  asSent: TITLE_FIELDS,
  inputIssues: titleIssues,
  apply,
};
