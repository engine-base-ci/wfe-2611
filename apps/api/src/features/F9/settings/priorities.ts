// 優先度の段を書く口（K-1423・契約の口 createTicketPriority・updateTicketPriority・deleteTicketPriority・reorderTicketPriorities）。
//   決めは D-150.62・answer=202d095f085f。読む口 listTicketPriorities と答えの形 toPrioritySetting は K-1422（同じファイル）。
//   仕事は DB の関数 app.ticket_priority_* が持ち（権限 → 確かめ → 書く → 証跡を 1 つの取引）、口は「入力の確かめ → 関数を呼ぶ → 答えの形」だけ。
//   断りの言葉 → 番号：name_taken＝409 E-PRI-001／limit＝002／default_delete＝003／order_mismatch＝004／in_use＝005（detail.ticket_count）／
//     bad_move_to＝006／default_reason＝007／not_found＝404 E-PAGE-001（欄・details なし）／forbidden＝403／invalid＝422（欄つき）。
//   想定外の例外は 503 E-PAGE-003（1 つの取引なので何も残らない）。ログに段の名前と理由を出さない（口の名前と例外の種類だけ）
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { isUuid } from "@kaname/contracts";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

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

function priorityInvalid(field: string): HookReply {
  const details = [{ field, message: "入力内容を確認してください" }];
  return { status: 422, body: { error: "validation_failed", code: "VALIDATION_ERROR", details } };
}
function priorityUnavailable(): HookReply {
  return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
}
function priorityConflict(code: string, detail?: Record<string, unknown>): HookReply {
  const e = kanameError(code);
  return { status: e.status, body: { error: e.entry.cls, code: e.code, ...(detail ? { detail } : {}) } };
}
function errorKind(e: unknown): string {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
}

/** 関数の答え → 口の答え（足す・並べる。:id を指さないので 404 は無い） */
function settlePriority(v: Outcome | undefined, okStatus: number): HookReply {
  if (!v) return priorityUnavailable();
  if ("data" in v) return { status: okStatus, body: { data: v.data } };
  if (v.error === "forbidden") return { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
  if (v.error === "invalid") return priorityInvalid(v.field ?? "body");
  const code = PRIORITY_CONFLICT[v.error];
  if (!code) return priorityUnavailable();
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
    console.error(`[ticket-priorities] ${where}できなかった（${errorKind(e)}）`);
    return priorityUnavailable();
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
      return [i["name"], i["color_key"], i["dir"], i["reason_required"] ?? false];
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
        PATCH_KEYS.filter((k) => a.input[k] !== undefined).map((k) => [k, a.input[k]] as const),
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
