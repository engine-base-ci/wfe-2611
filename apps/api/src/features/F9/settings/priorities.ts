// 優先度のマスタの設定の口（v1.0.4 K-1422 読む口 listTicketPriorities・D-150.62。書く 4 本は K-1423 が同じ答えの形 toPrioritySetting で足す）。
//   読む口は 1 取引・文は 2：①消していない段の行（行の守りの中・position・id の順） ②段の key ごとの使っている数（ticket_priorities の edit を持つ人にだけ。
//   数は行の守りの外で会社の全部を数える security definer の app.ticket_priority_counts()）。edit を持たない人の ticket_count は null。
//   is_default は key が mid の段だけ true（既定の段は中で固定・消せない・列は持たない）。
//   cursor・limit・sort は形だけ受けて動きを変えない（段は 8 つまで）。ログに段の名前を出さない（口の名前と例外の種類だけ）
import type pg from "pg";
import type { TicketPrioritySetting as PrioritySettingContract } from "@kaname/contracts";
import { withTenant } from "@kaname/db/context";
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
