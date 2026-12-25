// チケットを直す口（updateTicket・PATCH /api/v1/tickets/:id）の「欄ごとの処理の表」（K-387）。
//   同じ口を 2 つの hooks のファイルが持つと口の登録（registry）が止めるので、口は 1 つ（hooks/ticket-update.ts）にして、
//   欄の組（どの欄を受け、どう書くか）をこの表に足す形にする。後の段（段 8 の K-67 の残り・F7）は組のファイルを作り、下の並びに 1 行足す。
//   表のどの組にも無い欄は、口の前処理が 422 E-VAL-018（まだ変えられない・黙って無視しない・D-128.152）で断る（update.ts）
import type pg from "pg";
import type { Row } from "@kaname/db/repository";
import type { HookReply } from "../../contract/deps.js";
import { dueFields } from "../F7/due/fields.js";
import { ticketEstimateFields } from "../F4/ticket-estimate/fields.js";
import { ticketFieldsFields } from "../F4/ticket-fields/fields.js";
import { ticketKindScopeFields } from "../F4/ticket-kind-scope/fields.js";
import { ticketSortFields } from "../F4/ticket-sort/fields.js";
import { ticketTitleFields } from "../F4/ticket-title/fields.js";
import { progressFields } from "../F6/progress/fields.js";
import { ticketMilestoneFields } from "../F4/ticket-milestone/fields.js";

/** 組の答え：書けた（答えの data に足す鍵）か、断った（その答えをそのまま返し、同じ処理で書いた物は全部戻す） */
export type GroupResult = { ok: true; data: Row } | { ok: false; reply: HookReply };

/** 欄の組。apply は送られた欄のうち fields に入る物だけを受け、口の 1 つの処理（withTenant）の中で書く。
 *  inputIssues は前処理で、契約に書ける形の決まり（422）だけを DB を引く前に断る（DB の中身で決まる断りは apply の 404・409） */
export interface TicketFieldGroup {
  name: string;
  fields: readonly string[];
  /** 送った字のまま受ける欄の名前（入口の NFKC と前後の空白の揃えを当てない・K-1456 の題名）。送られたら update.ts が体を読み直して字を渡す */
  asSent?: readonly string[];
  inputIssues?: (raw: Row) => HookReply | null;
  apply: (cl: pg.PoolClient, ticketId: string, input: Row) => Promise<GroupResult>;
}

/** 欄の組の並び（この順に apply を呼ぶ）。K-387：段・実績・保留（F6/progress）／K-440：優先度・親（F4/ticket-sort）／
 *  K-1457：種別とグループ（F4/ticket-kind-scope・追加項目の値より先：種別と値を 1 回で送ると、値は新しい種別で確かめる）／
 *  K-564：追加項目の値（F4/ticket-fields）／K-583：予定時間（F4/ticket-estimate）／K-483：期限・開始日（F7/due）／
 *  K-1492：マイルストーン（F4/ticket-milestone）／K-1456：題名（F4/ticket-title） */
export const TICKET_FIELD_GROUPS: readonly TicketFieldGroup[] = [
  progressFields,
  ticketSortFields,
  ticketKindScopeFields,
  ticketFieldsFields,
  ticketEstimateFields,
  dueFields,
  ticketMilestoneFields,
  ticketTitleFields,
];
