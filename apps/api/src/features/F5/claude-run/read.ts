// 実行の進みを読む口 getTicketClaudeRun（K-1532・GET /api/v1/tickets/:id/claude-run）。
//   1 つの取引で、10 分記録の無い Claude の実行を片付け（app.claude_run_sweep）→ 読む（app.claude_run_view）。
//   見えない・無い・消した → 404 E-PAGE-001。関数が使えない・落ちた → 503 E-PAGE-003（片付けも同じ取引で戻る）
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { down, notFound } from "./errors.js";

/** 同じ取引の接続で、チケットの今の形（ClaudeRunView）を読む。無ければ null */
export async function readView(cl: pg.PoolClient, ticketId: string): Promise<unknown> {
  return (await cl.query<{ v: unknown }>("select app.claude_run_view($1) as v", [ticketId])).rows[0]?.v ?? null;
}

export function createGetClaudeRun(pool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a: HookArgs): Promise<HookReply> => {
    let v: unknown;
    try {
      v = await withTenant(pool, a.ctx, async (cl) => {
        await cl.query("select app.claude_run_sweep($1)", [a.id]);
        return readView(cl, a.id ?? "");
      });
    } catch (e) {
      return down("読む", e);
    }
    if (v === null || v === undefined) return notFound();
    return { status: 200, body: { data: v } };
  };
}
