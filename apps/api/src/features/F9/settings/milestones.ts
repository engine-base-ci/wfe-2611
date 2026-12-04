// 節目の設定の書く口（v1.0.4 K-1491・契約の口 createTicketMilestone・updateTicketMilestone・deleteTicketMilestone・reorderTicketMilestones）。
//   読む口 listTicketMilestones と答えの形 TicketMilestoneSetting（鍵 6）は K-1490（同じファイルに置く）。
//   仕事は DB の関数 app.ticket_milestone_* が持ち（権限 → 会社ごとの錠 → 確かめ → 書く → 証跡を 1 つの取引）、
//   口は「入力の確かめ → 関数を呼ぶ → 答えの形にする」だけ。断りの言葉 → 番号：
//     name_taken＝409 E-MIL-001／limit＝E-MIL-002／order_mismatch＝E-MIL-003／in_use＝E-MIL-004（detail.ticket_count）／
//     bad_move_to＝E-MIL-005／not_found＝404 E-PAGE-001（欄・details なし）／forbidden＝403／invalid＝422（欄つき）。
//   想定外の例外（取引の終わりの引き金の失敗を含む）は 503 E-PAGE-003（1 つの取引なので何も残らない）。
//   ログに節目の名前と説明を出さない（口の名前と例外の種類だけ）
import type pg from "pg";
import { isUuid } from "@kaname/contracts";
import { fnCaller, invalidField, settlers } from "./fn-reply.js";

const CONFLICT: Record<string, string> = {
  name_taken: "E-MIL-001",
  limit: "E-MIL-002",
  order_mismatch: "E-MIL-003",
  in_use: "E-MIL-004",
  bad_move_to: "E-MIL-005",
};

const NAME_MAX = 40;
const DESCRIPTION_MAX = 500;
/** 前後で落とす空白（半角・全角・タブ・改行）。DB の check と関数の btrim と同じ字 */
const EDGE_SPACE = /^[ \t\r\n\f\v\u3000]+|[ \t\r\n\f\v\u3000]+$/g;
const DATE_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

const len = (s: string): number => [...s].length;
const trimEdges = (s: string): string => s.replace(EDGE_SPACE, "");

/** 名前：字で、NUL が無く、送った字のまま 40 字まで、前後の空白を落として空でない。落とした名前か null */
function cleanName(v: unknown): string | null {
  if (typeof v !== "string" || v.includes("\u0000") || len(v) > NAME_MAX) return null;
  const t = trimEdges(v);
  return t === "" ? null : t;
}
/** 期日：YYYY-MM-DD の実在の日付（2026-02-30 は外れ）。0001〜0099 年も契約の date のとおり通す
 *  （Date.UTC は 0〜99 年を 1900 年代と読むので、年は setUTCFullYear で置く・G36 ST202） */
function isRealDate(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = DATE_SHAPE.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1) return false; // 0000 年は暦に無い（DB の date も断る）
  const t = new Date(0);
  t.setUTCFullYear(y, mo - 1, d);
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}
/** 説明：null か字（NUL なし・500 字まで）。前後の空白を落として空なら null。外れは undefined */
function cleanDescription(v: unknown): string | null | undefined {
  if (v === null) return null;
  if (typeof v !== "string" || v.includes("\u0000") || len(v) > DESCRIPTION_MAX) return undefined;
  const t = trimEdges(v);
  return t === "" ? null : t;
}

const { settle, settleTarget } = settlers(CONFLICT);

const callFn = fnCaller("ticket-milestones");

export const createCreateTicketMilestone = (appPool: pg.Pool) =>
  callFn(
    appPool,
    "足す",
    "select app.ticket_milestone_create($1, $2::date, $3) as v",
    (a) => {
      const name = cleanName(a.input["name"]);
      if (name === null) return invalidField("name");
      const due = a.input["due_on"];
      if (!isRealDate(due)) return invalidField("due_on");
      const description = a.input["description"] === undefined ? null : cleanDescription(a.input["description"]);
      if (description === undefined) return invalidField("description");
      return [name, due, description];
    },
    (v) => settle(v, 201),
  );

export const createUpdateTicketMilestone = (appPool: pg.Pool) =>
  callFn(
    appPool,
    "直す",
    "select app.ticket_milestone_update($1, $2::jsonb) as v",
    (a) => {
      const patch: Record<string, unknown> = {};
      if (a.input["name"] !== undefined) {
        const name = cleanName(a.input["name"]);
        if (name === null) return invalidField("name");
        patch["name"] = name;
      }
      if (a.input["due_on"] !== undefined) {
        if (!isRealDate(a.input["due_on"])) return invalidField("due_on");
        patch["due_on"] = a.input["due_on"];
      }
      if (a.input["description"] !== undefined) {
        const description = cleanDescription(a.input["description"]);
        if (description === undefined) return invalidField("description");
        patch["description"] = description;
      }
      if (!Object.keys(patch).length) return invalidField("body");
      return [a.id, JSON.stringify(patch)];
    },
    (v) => settleTarget(v, 200),
  );

export const createDeleteTicketMilestone = (appPool: pg.Pool) =>
  callFn(
    appPool,
    "消す",
    "select app.ticket_milestone_delete($1, $2::uuid, $3) as v",
    (a) => {
      // 空の値（?clear=・?move_to=）は指定なしと同じ（契約は allowEmptyValue・入口 op.ts と同じ・K-35）
      const moveTo = a.c.req.query("move_to") || undefined;
      const clear = a.c.req.query("clear") || undefined;
      if (clear !== undefined && clear !== "true") return invalidField("clear");
      if (moveTo !== undefined && !isUuid(moveTo)) return invalidField("move_to");
      if (moveTo !== undefined && clear !== undefined) return invalidField("move_to");
      return [a.id, moveTo ?? null, clear === "true"];
    },
    (v) => settleTarget(v, 200),
  );

export const createReorderTicketMilestones = (appPool: pg.Pool) =>
  callFn(
    appPool,
    "並べる",
    "select app.ticket_milestone_reorder($1::uuid[]) as v",
    (a) => {
      const ids = a.input["milestone_ids"];
      if (!Array.isArray(ids) || !ids.length) return invalidField("milestone_ids");
      return [ids];
    },
    (v) => settle(v, 200),
  );
