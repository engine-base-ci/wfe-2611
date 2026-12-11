// Claude 自身がチケットの仕事をする書く口（K-1532・関門 C2・D-191.9）：
//   startTicketClaudeRun（POST /tickets/:id/claude-run）・reportClaudeRunProgress（POST /action_runs/:id/progress）・finishClaudeRun（POST /action_runs/:id/result）。
//   書くのは DB の関数 app.claude_run_start・progress・finish の 1 取引だけ。通れば同じ取引で app.claude_run_view を読み 201 { data: ClaudeRunView }。
//   入口の形（strict・必須・値域）は契約が持つ。進みの字・理由・成果物は入口の表記ゆらぎ（NFKC・前後の空白）を当てない送った字を DB に渡す
//   （前後の空白は DB が落とす・成果物は送った字のまま）。知らせ・外への送りは無い。ログに字を出さない
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { down, replyOf, type RunWord } from "./errors.js";
import { readView } from "./read.js";

type Call = { sql: string; args: unknown[]; where: string };

/** 入口の表記ゆらぎを当てる前の体（入口が読んで残した字）。読めなければ空 */
async function rawBody(a: HookArgs): Promise<Record<string, unknown>> {
  const raw: unknown = await a.c.req.json().catch(() => ({}));
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

/** 止められた・外された人（D-131.7）：DB の関数（app.member_ok）は止めを見ないので、書く前に口が 403 にする（K1532-API-012・029） */
const GONE: RunWord = { ok: false, code: "FORBIDDEN" };

/** 関数を呼び、通ればチケットの今の形を同じ取引で読む */
async function run(pool: pg.Pool, a: HookArgs, call: Call, ticketOf: (w: RunWord) => string): Promise<HookReply> {
  let out: { w: RunWord; view: unknown } | undefined;
  try {
    out = await withTenant(pool, a.ctx, async (cl) => {
      const gone = (await cl.query<{ g: boolean }>("select app.member_gone() as g")).rows[0]?.g;
      if (gone !== false) return gone === true ? { w: GONE, view: null } : undefined;
      const w = (await cl.query<{ v: RunWord }>(call.sql, call.args)).rows[0]?.v;
      if (!w || !w.ok) return w ? { w, view: null } : undefined;
      return { w, view: await readView(cl, ticketOf(w)) };
    });
  } catch (e) {
    return down(call.where, e);
  }
  if (!out) return down(call.where, new Error("empty"));
  if (!out.w.ok) return replyOf(out.w, call.where);
  if (out.view === null || out.view === undefined) return down(call.where, new Error("no view"));
  return { status: 201, body: { data: out.view } };
}

export function createStartClaudeRun(pool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return (a) =>
    run(pool, a, { sql: "select app.claude_run_start($1) as v", args: [a.id], where: "始める" }, () => a.id ?? "");
}

export function createReportClaudeRunProgress(pool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const raw = await rawBody(a);
    const text = typeof raw["text"] === "string" ? raw["text"] : null;
    const kind = typeof a.input["kind"] === "string" ? a.input["kind"] : null;
    return run(
      pool,
      a,
      { sql: "select app.claude_run_progress($1, $2, $3) as v", args: [a.id, kind, text], where: "進み" },
      (w) => (w.ok ? (w.ticket_id ?? "") : ""),
    );
  };
}

export function createFinishClaudeRun(pool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const raw = await rawBody(a);
    // outcome は入口がそろえた値（enum）、字の欄（artifact・reason）と checks は送った字のまま。送られた欄だけを渡す
    const body: Record<string, unknown> = { outcome: a.input["outcome"] };
    for (const k of ["artifact", "reason", "checks"] as const) if (k in raw) body[k] = raw[k];
    return run(
      pool,
      a,
      { sql: "select app.claude_run_finish($1, $2::jsonb) as v", args: [a.id, JSON.stringify(body)], where: "結果" },
      (w) => (w.ok ? (w.ticket_id ?? "") : ""),
    );
  };
}
