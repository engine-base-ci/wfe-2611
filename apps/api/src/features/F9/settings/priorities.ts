// 優先度のマスタの設定の口（v1.0.4 K-1422 読む口 listTicketPriorities・D-150.62。書く 4 本は K-1423 が同じ答えの形 toPrioritySetting で足す）。
//   読む口は 1 取引・文は 2：①消していない段の行（行の守りの中・position・id の順） ②段の key ごとの使っている数（ticket_priorities の edit を持つ人にだけ。
//   数は行の守りの外で会社の全部を数える security definer の app.ticket_priority_counts()）。edit を持たない人の ticket_count は null。
//   is_default は key が mid の段だけ true（既定の段は中で固定・消せない・列は持たない）。
//   cursor・limit・sort は形だけ受けて動きを変えない（段は 8 つまで）。ログに段の名前を出さない（口の名前と例外の種類だけ）
//
// 優先度の段を書く口（K-1423・契約の口 createTicketPriority・updateTicketPriority・deleteTicketPriority・reorderTicketPriorities）。
//   決めは D-150.62・answer=202d095f085f。読む口 listTicketPriorities と答えの形 toPrioritySetting は K-1422（同じファイル）。
//   仕事は DB の関数 app.ticket_priority_* が持ち（権限 → 確かめ → 書く → 証跡を 1 つの取引）、口は「入力の確かめ → 関数を呼ぶ → 答えの形」だけ。
//   断りの言葉 → 番号：name_taken＝409 E-PRI-001／limit＝002／default_delete＝003／order_mismatch＝004／in_use＝005（detail.ticket_count）／
//     bad_move_to＝006／default_reason＝007／not_found＝404 E-PAGE-001（欄・details なし）／forbidden＝403／invalid＝422（欄つき）。
//   想定外の例外は 503 E-PAGE-003（1 つの取引なので何も残らない）。ログに段の名前と理由を出さない（口の名前と例外の種類だけ）
import type pg from "pg";
import type { TicketPrioritySetting as PrioritySettingContract } from "@kaname/contracts";
import { withTenant } from "@kaname/db/context";
import { isUuid, toColorKey } from "@kaname/contracts";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

/** 既定の段の key（作る関数の coalesce(…, 'mid') と同じ・D-150.62） */
export const DEFAULT_PRIORITY_KEY = "mid";

/** 答えの 1 行（鍵ちょうど 9）。形は契約の生成型 TicketPrioritySetting を 1 か所の正本にし、web の形（priorities-shape.ts・field-values.ts）も同じ型を使う。
 *  ticket_count は edit の人にだけ数（持たない人は null） */
export type TicketPrioritySetting = Required<PrioritySettingContract>;

/** 表の 1 行（答えの形から、行に無い is_default と ticket_count を除いた 7 鍵） */
export type PriorityRow = Omit<TicketPrioritySetting, "is_default" | "ticket_count">;

/** 行 → 答えの形。counts が null（edit を持たない人）なら数は null、在れば使っていない段は 0 */
export const toPrioritySetting = (
  r: PriorityRow,
  counts: ReadonlyMap<string, number> | null,
): TicketPrioritySetting => ({
  id: r.id,
  key: r.key,
  name: r.name,
  color_key: r.color_key,
  dir: r.dir,
  reason_required: r.reason_required,
  is_default: r.key === DEFAULT_PRIORITY_KEY,
  position: r.position,
  ticket_count: counts === null ? null : (counts.get(r.key) ?? 0),
});

const LIST_SQL =
  "select id, key, name, color_key, dir, reason_required, position from ticket_priorities where deleted_at is null order by position, id";

const COUNTS_SQL = `select has_permission(app.user_id(), 'ticket_priorities', null, 'edit') as allowed,
       coalesce((select json_agg(json_build_array(c.priority, c.ticket_count)) from app.ticket_priority_counts() c), '[]'::json) as counts`;

interface CountsRow {
  allowed: boolean | null;
  counts: [string, string | number][];
}

function unavailable(): HookReply {
  return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
}
function kindOf(e: unknown): string {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
}

type Outcome = { data: unknown } | { error: string; field?: string; ticket_count?: number };

const PRIORITY_CONFLICT: Readonly<Record<string, string>> = {
  name_taken: "E-PRI-001",
  limit: "E-PRI-002",
  default_delete: "E-PRI-003",
  order_mismatch: "E-PRI-004",
  in_use: "E-PRI-005",
  bad_move_to: "E-PRI-006",
  default_reason: "E-PRI-007",
};

const NAME_MAX = 20;

/** 色の鍵：前の名前（danger・neutral）は今の版だけ受けて今の鍵（red・gray）にして書く（K-1620・D-192.13）。
 *  色の鍵でない値はそのまま DB の関数へ渡す（関数が invalid＝422 の欄 color_key を返す） */
const nowColorKey = (v: unknown): unknown => toColorKey(v) ?? v;

function priorityInvalid(field: string): HookReply {
  const details = [{ field, message: "入力内容を確認してください" }];
  return { status: 422, body: { error: "validation_failed", code: "VALIDATION_ERROR", details } };
}
function priorityConflict(code: string, detail?: Record<string, unknown>): HookReply {
  const e = kanameError(code);
  return { status: e.status, body: { error: e.entry.cls, code: e.code, ...(detail ? { detail } : {}) } };
}

/** 数の行 → 段の key ごとの数（edit を持たない人は null） */
function toCounts(row: CountsRow | undefined): ReadonlyMap<string, number> | null {
  if (!row?.allowed) return null;
  return new Map(row.counts.map(([key, n]) => [key, Number(n)] as const));
}

export function createListTicketPriorities(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a: HookArgs): Promise<HookReply> => {
    try {
      const { rows, counts } = await withTenant(appPool, a.ctx, async (cl) => ({
        rows: (await cl.query<PriorityRow>(LIST_SQL)).rows,
        counts: toCounts((await cl.query<CountsRow>(COUNTS_SQL)).rows[0]),
      }));
      const q = Number(a.c.req.query("limit"));
      return {
        status: 200,
        body: {
          data: rows.map((r) => toPrioritySetting(r, counts)),
          meta: { limit: Number.isInteger(q) && q > 0 ? q : 50 },
        },
      };
    } catch (e) {
      console.error(`[ticket-priorities] 読めなかった（${kindOf(e)}）`);
      return unavailable();
    }
  };
}

/** 関数の答え → 口の答え（足す・並べる。:id を指さないので 404 は無い） */
function settlePriority(v: Outcome | undefined, okStatus: number): HookReply {
  if (!v) return unavailable();
  if ("data" in v) return { status: okStatus, body: { data: v.data } };
  if (v.error === "forbidden") return { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
  if (v.error === "invalid") return priorityInvalid(v.field ?? "body");
  const code = PRIORITY_CONFLICT[v.error];
  if (!code) return unavailable();
  return v.error === "in_use" ? priorityConflict(code, { ticket_count: v.ticket_count ?? 0 }) : priorityConflict(code);
}
/** :id を指す口（直す・消す）用：無い・見えない段は 404（欄・details なし） */
function settlePriorityTarget(v: Outcome | undefined, okStatus: number): HookReply {
  if (v && "error" in v && v.error === "not_found")
    return { status: 404, body: { error: "not_found", code: "E-PAGE-001" } };
  return settlePriority(v, okStatus);
}

/** 名前の形（送った字のまま 20 字まで・NUL なし・前後の空白を落として空でない）。外れは欄 name の 422 */
function badName(v: unknown): boolean {
  if (typeof v !== "string") return true;
  // 字数は字（コードポイント）で数える（契約の maxLength・DB の char_length と同じ。サロゲートの対は 1 字）
  if ([...v].length > NAME_MAX || v.includes("\u0000")) return true;
  return v.replace(/^[\s\u3000]+|[\s\u3000]+$/g, "") === "";
}

/** 確かめた値で関数を 1 つの取引で呼び、答えの形にする。例外は 503（何も残らない） */
async function runPriorityFn(
  appPool: pg.Pool,
  ctx: HookArgs["ctx"],
  where: string,
  sql: string,
  values: unknown[],
  settle: (v: Outcome | undefined) => HookReply,
): Promise<HookReply> {
  try {
    const res = await withTenant(appPool, ctx, (cl) => cl.query<{ v: Outcome }>(sql, values));
    return settle(res.rows[0]?.v);
  } catch (e) {
    console.error(`[ticket-priorities] ${where}できなかった（${kindOf(e)}）`);
    return unavailable();
  }
}

/** 口の形：入力を確かめ（外れは 422 の答えをそのまま返す）、通れば関数を呼ぶ */
function callPriorityFn(
  appPool: pg.Pool,
  where: string,
  sql: string,
  params: (a: HookArgs) => unknown[] | HookReply,
  settle: (v: Outcome | undefined) => HookReply,
): (a: HookArgs) => Promise<HookReply> {
  return async (a: HookArgs): Promise<HookReply> => {
    const values = params(a);
    return Array.isArray(values) ? runPriorityFn(appPool, a.ctx, where, sql, values, settle) : values;
  };
}

export const createCreateTicketPriority = (appPool: pg.Pool) =>
  callPriorityFn(
    appPool,
    "足す",
    "select app.ticket_priority_create($1, $2, $3, $4) as v",
    (a) => {
      const i = a.input;
      if (badName(i["name"])) return priorityInvalid("name");
      if (typeof i["color_key"] !== "string") return priorityInvalid("color_key");
      if (typeof i["dir"] !== "string") return priorityInvalid("dir");
      if (i["reason_required"] !== undefined && typeof i["reason_required"] !== "boolean") {
        return priorityInvalid("reason_required");
      }
      return [i["name"], nowColorKey(i["color_key"]), i["dir"], i["reason_required"] ?? false];
    },
    (v) => settlePriority(v, 201),
  );

const PATCH_KEYS = ["name", "color_key", "dir", "reason_required"] as const;

export const createUpdateTicketPriority = (appPool: pg.Pool) =>
  callPriorityFn(
    appPool,
    "直す",
    "select app.ticket_priority_update($1, $2::jsonb) as v",
    (a) => {
      const patch = Object.fromEntries(
        PATCH_KEYS.filter((k) => a.input[k] !== undefined).map(
          (k) => [k, k === "color_key" ? nowColorKey(a.input[k]) : a.input[k]] as const,
        ),
      );
      if (!Object.keys(patch).length) return priorityInvalid("body");
      if (patch["name"] !== undefined && badName(patch["name"])) return priorityInvalid("name");
      if (patch["reason_required"] !== undefined && typeof patch["reason_required"] !== "boolean") {
        return priorityInvalid("reason_required");
      }
      return [a.id, JSON.stringify(patch)];
    },
    (v) => settlePriorityTarget(v, 200),
  );

export const createDeleteTicketPriority = (appPool: pg.Pool) =>
  callPriorityFn(
    appPool,
    "消す",
    "select app.ticket_priority_delete($1, $2::uuid) as v",
    (a) => {
      const moveTo = a.c.req.query("move_to");
      if (moveTo !== undefined && !isUuid(moveTo)) return priorityInvalid("move_to");
      return [a.id, moveTo ?? null];
    },
    (v) => settlePriorityTarget(v, 200),
  );

export const createReorderTicketPriorities = (appPool: pg.Pool) =>
  callPriorityFn(
    appPool,
    "並べる",
    "select app.ticket_priority_reorder($1::uuid[]) as v",
    (a) => {
      const ids = a.input["priority_ids"];
      if (!Array.isArray(ids) || !ids.length || ids.some((x) => typeof x !== "string" || !isUuid(x))) {
        return priorityInvalid("priority_ids");
      }
      return [ids];
    },
    (v) => settlePriority(v, 200),
  );
