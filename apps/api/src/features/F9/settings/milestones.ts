// 節目のマスタの設定の口（v1.0.4）。
//   読む口 listTicketMilestones と答えの形 TicketMilestoneSetting（鍵 6）は K-1490・D-128.210。
//     読む口は 1 取引・文は 2：①消していない節目の行（行の守りの中・position・id の順） ②節目ごとの使っている数（ticket_milestones の edit を持つ人にだけ。
//     数は行の守りの外で会社の全部を数える security definer の app.ticket_milestone_counts()）。edit を持たない人の ticket_count は null。
//     cursor・limit・sort は形だけ受けて動きを変えない（全部で 200 まで＝K-1491 の上限）。
//   書く口（K-1491・契約の口 createTicketMilestone・updateTicketMilestone・deleteTicketMilestone・reorderTicketMilestones）。
//     仕事は DB の関数 app.ticket_milestone_* が持ち（権限 → 会社ごとの錠 → 確かめ → 書く → 証跡を 1 つの取引）、
//     口は「入力の確かめ → 関数を呼ぶ → 答えの形にする」だけ。断りの言葉 → 番号：
//       name_taken＝409 E-MIL-001／limit＝E-MIL-002／order_mismatch＝E-MIL-003／in_use＝E-MIL-004（detail.ticket_count）／
//       bad_move_to＝E-MIL-005／not_found＝404 E-PAGE-001（欄・details なし）／forbidden＝403／invalid＝422（欄つき）。
//     想定外の例外（取引の終わりの引き金の失敗を含む）は 503 E-PAGE-003（1 つの取引なので何も残らない）。
//   ログに節目の名前と説明を出さない（口の名前と例外の種類だけ）
import type pg from "pg";
import type { TicketMilestoneSetting as MilestoneSettingContract } from "@kaname/contracts";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

/** 答えの 1 行（鍵ちょうど 6）。形は契約の生成型 TicketMilestoneSetting を 1 か所の正本にし、web の形（milestones-shape.ts）も同じ型を使う。
 *  due_on は YYYY-MM-DD の字・description は字か null・ticket_count は edit の人にだけ数 */
export type TicketMilestoneSetting = Required<MilestoneSettingContract>;

/** 表の 1 行（答えの形から、行に無い ticket_count を除いた 5 鍵） */
export type MilestoneRow = Omit<TicketMilestoneSetting, "ticket_count">;

/** 行 → 答えの形。counts が null（edit を持たない人）なら数は null、在れば無い節目は 0 */
export const toMilestoneSetting = (
  r: MilestoneRow,
  counts: ReadonlyMap<string, number> | null,
): TicketMilestoneSetting => ({
  id: r.id,
  name: r.name,
  due_on: r.due_on,
  description: r.description,
  position: r.position,
  ticket_count: counts === null ? null : (counts.get(r.id) ?? 0),
});

const LIST_SQL =
  "select id, name, due_on::text as due_on, description, position from ticket_milestones where deleted_at is null order by position, id";

const COUNTS_SQL = `select has_permission(app.user_id(), 'ticket_milestones', null, 'edit') as allowed,
       coalesce((select json_agg(json_build_array(c.milestone_id, c.ticket_count)) from app.ticket_milestone_counts() c), '[]'::json) as counts`;

interface CountsRow {
  allowed: boolean | null;
  counts: [string, string | number][];
}

type Outcome = { data: unknown } | { error: string; field?: string; ticket_count?: number };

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
const EDGE_SPACE = /^[ \t\r\n\f\v　]+|[ \t\r\n\f\v　]+$/g;
const DATE_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

const len = (s: string): number => [...s].length;
const trimEdges = (s: string): string => s.replace(EDGE_SPACE, "");

function invalid(field: string): HookReply {
  const details = [{ field, message: "入力内容を確認してください" }];
  return { status: 422, body: { error: "validation_failed", code: "VALIDATION_ERROR", details } };
}
function notFound(): HookReply {
  return { status: 404, body: { error: "not_found", code: "E-PAGE-001" } };
}
function forbidden(): HookReply {
  return { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
}
function unavailable(): HookReply {
  return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
}
function conflict(code: string, detail?: Record<string, unknown>): HookReply {
  const e = kanameError(code);
  return { status: e.status, body: { error: e.entry.cls, code: e.code, ...(detail ? { detail } : {}) } };
}
function kindOf(e: unknown): string {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
}

/** 数の行 → 節目の id ごとの数（edit を持たない人は null） */
function toCounts(row: CountsRow | undefined): ReadonlyMap<string, number> | null {
  if (!row?.allowed) return null;
  return new Map(row.counts.map(([id, n]) => [id, Number(n)] as const));
}

export function createListTicketMilestones(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a: HookArgs): Promise<HookReply> => {
    try {
      const { rows, counts } = await withTenant(appPool, a.ctx, async (cl) => ({
        rows: (await cl.query<MilestoneRow>(LIST_SQL)).rows,
        counts: toCounts((await cl.query<CountsRow>(COUNTS_SQL)).rows[0]),
      }));
      const q = Number(a.c.req.query("limit"));
      return {
        status: 200,
        body: {
          data: rows.map((r) => toMilestoneSetting(r, counts)),
          meta: { limit: Number.isInteger(q) && q > 0 ? q : 50 },
        },
      };
    } catch (e) {
      console.error(`[ticket-milestones] 読めなかった（${kindOf(e)}）`);
      return unavailable();
    }
  };
}

/** 名前：字で、NUL が無く、送った字のまま 40 字まで、前後の空白を落として空でない。落とした名前か null */
function cleanName(v: unknown): string | null {
  if (typeof v !== "string" || v.includes("\u0000") || len(v) > NAME_MAX) return null;
  const t = trimEdges(v);
  return t === "" ? null : t;
}
/** 期日：YYYY-MM-DD の実在の日付（2026-02-30 は外れ） */
function isRealDate(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = DATE_SHAPE.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}
/** 説明：null か字（NUL なし・500 字まで）。前後の空白を落として空なら null。外れは undefined */
function cleanDescription(v: unknown): string | null | undefined {
  if (v === null) return null;
  if (typeof v !== "string" || v.includes("\u0000") || len(v) > DESCRIPTION_MAX) return undefined;
  const t = trimEdges(v);
  return t === "" ? null : t;
}

/** 関数の答え → 口の答え（ok は okStatus）。対象を指さない口（足す・並べる）用：404 は返さない */
function settle(v: Outcome | undefined, okStatus: number): HookReply {
  if (!v) return unavailable();
  if ("data" in v) return { status: okStatus, body: { data: v.data } };
  if (v.error === "forbidden") return forbidden();
  if (v.error === "invalid") return invalid(v.field ?? "body");
  const code = CONFLICT[v.error];
  if (!code) return unavailable();
  return v.error === "in_use" ? conflict(code, { ticket_count: v.ticket_count ?? 0 }) : conflict(code);
}
/** 対象（:id）を指す口（直す・消す）用：無い・消した・別の会社の節目は 404 */
function settleTarget(v: Outcome | undefined, okStatus: number): HookReply {
  if (v && "error" in v && v.error === "not_found") return notFound();
  return settle(v, okStatus);
}

/** 関数を 1 つの取引で呼ぶ。例外（commit の例外も）は 503（何も残らない）。答えの形は口ごとに answer が決める */
function callFn(
  appPool: pg.Pool,
  where: string,
  sql: string,
  params: (a: HookArgs) => unknown[] | HookReply,
  answer: (v: Outcome | undefined) => HookReply,
): (a: HookArgs) => Promise<HookReply> {
  return async (a: HookArgs): Promise<HookReply> => {
    const p = params(a);
    if (!Array.isArray(p)) return p;
    try {
      const v = await withTenant(appPool, a.ctx, async (cl) => (await cl.query<{ v: Outcome }>(sql, p)).rows[0]?.v);
      return answer(v);
    } catch (e) {
      console.error(`[ticket-milestones] ${where}できなかった（${kindOf(e)}）`);
      return unavailable();
    }
  };
}

export const createCreateTicketMilestone = (appPool: pg.Pool) =>
  callFn(
    appPool,
    "足す",
    "select app.ticket_milestone_create($1, $2::date, $3) as v",
    (a) => {
      const name = cleanName(a.input["name"]);
      if (name === null) return invalid("name");
      const due = a.input["due_on"];
      if (!isRealDate(due)) return invalid("due_on");
      const description = a.input["description"] === undefined ? null : cleanDescription(a.input["description"]);
      if (description === undefined) return invalid("description");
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
        if (name === null) return invalid("name");
        patch["name"] = name;
      }
      if (a.input["due_on"] !== undefined) {
        if (!isRealDate(a.input["due_on"])) return invalid("due_on");
        patch["due_on"] = a.input["due_on"];
      }
      if (a.input["description"] !== undefined) {
        const description = cleanDescription(a.input["description"]);
        if (description === undefined) return invalid("description");
        patch["description"] = description;
      }
      if (!Object.keys(patch).length) return invalid("body");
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
      const moveTo = a.c.req.query("move_to");
      const clear = a.c.req.query("clear");
      if (clear !== undefined && clear !== "true") return invalid("clear");
      if (moveTo !== undefined && clear !== undefined) return invalid("move_to");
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
      if (!Array.isArray(ids) || !ids.length) return invalid("milestone_ids");
      return [ids];
    },
    (v) => settle(v, 200),
  );
