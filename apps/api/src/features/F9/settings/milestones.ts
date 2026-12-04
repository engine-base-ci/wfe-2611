// 節目のマスタの設定の口（v1.0.4 K-1490 読む口 listTicketMilestones・D-128.210。書く 4 本は K-1491 が同じ答えの形 toMilestoneSetting で足す）。
//   読む口は 1 取引・文は 2：①消していない節目の行（行の守りの中・position・id の順） ②節目ごとの使っている数（ticket_milestones の edit を持つ人にだけ。
//   数は行の守りの外で会社の全部を数える security definer の app.ticket_milestone_counts()）。edit を持たない人の ticket_count は null。
//   cursor・limit・sort は形だけ受けて動きを変えない（全部で 200 まで＝K-1491 の上限）。ログに節目の名前を出さない（口の名前と例外の種類だけ）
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

function unavailable(): HookReply {
  return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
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
