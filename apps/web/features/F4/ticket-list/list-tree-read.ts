// 木の一覧の続きの読み（K-1675）。口は一覧の listTickets（tree=true）だけ。最初の 1 回（askTree・50 行）は use-ticket-list.ts の reload が呼ぶ。
//   続き（readTreeMore）：「もっと見る」を押したときだけ、50 行。閉じた親の子ばかりで見える行が 1 つも増えなければ、増えるか終わりまで
//     100 行ずつ続ける（1 回の押しで口は MORE_CALLS 回まで。止まっても続きの鍵は残る）。届いた分はその都度 onPage で渡す（途中で失敗しても読めた分は残る）。
//   読み直し（readTreeAgain）：窓から消した・元に戻した後。手元にあった行数に届くまで 1 頁目から 100 行ずつ読み、揃ってから返す（途中の失敗は読んだ分を捨てる）。
//   止める：signal（AbortSignal）を口まで渡す。止めた読みは "stopped"（失敗にしない・呼ぶ側は何も描かない）
import { call, type CallErr, type CallResult } from "@/lib/api/call";
import { TREE_PAGE_SIZE, mergeRows, totalsOf, type TreeTotals } from "./list-tree";
import type { ListItem } from "./use-ticket-list";

/** 最初の頁と、「もっと見る」の最初の 1 回の行数 */
export const TREE_FIRST_SIZE = 50;
/** 「もっと見る」1 回の押しで口を呼ぶ回数の上限 */
export const MORE_CALLS = 10;

export type TreeQuery = Record<string, string | number> & { view: "mine" | "all" };
/** 手元の行と続きの鍵と件数 */
export interface TreeRead {
  rows: ListItem[];
  next: string | null;
  totals: TreeTotals;
}
/** 失敗した口の答え（届かなかったら null） */
export interface ReadFail {
  failed: CallErr | null;
}

const rowsOf = (data: unknown): ListItem[] => (Array.isArray(data) ? (data as ListItem[]) : []);
const cursorOf = (meta: Record<string, unknown>): string | null =>
  typeof meta["next_cursor"] === "string" && meta["next_cursor"] ? meta["next_cursor"] : null;

/** 口を 1 回呼ぶ。届かなかった・止めたときは null（止めたかは signal.aborted で見分ける） */
export async function askTree(
  query: TreeQuery,
  limit: number,
  cursor: string | null,
  signal: AbortSignal,
): Promise<CallResult<"listTickets"> | null> {
  try {
    return await call("listTickets", {
      query: { ...query, tree: "true", limit, ...(cursor ? { cursor } : {}) },
      screenId: "tickets",
      signal,
    });
  } catch {
    return null;
  }
}

export interface ReadMore {
  query: TreeQuery;
  /** 押した時の手元の行 */
  rows: readonly ListItem[];
  next: string;
  signal: AbortSignal;
  /** その行の組のうち、今の開け閉めで見える行の数 */
  visible: (rows: readonly ListItem[]) => number;
  /** 1 回読めるたびに、続きを足した後の組を渡す */
  onPage: (now: TreeRead) => void;
}

/** 続きを読む。見える行が増えるか、終わるか、MORE_CALLS 回で止まる */
export async function readTreeMore(o: ReadMore): Promise<"done" | "stopped" | ReadFail> {
  let rows: readonly ListItem[] = o.rows;
  let cursor: string | null = o.next;
  for (let n = 0; n < MORE_CALLS && cursor !== null; n += 1) {
    const r: CallResult<"listTickets"> | null = await askTree(
      o.query,
      n === 0 ? TREE_FIRST_SIZE : TREE_PAGE_SIZE,
      cursor,
      o.signal,
    );
    if (o.signal.aborted) return "stopped";
    if (!r?.ok) return { failed: r };
    const merged = mergeRows(rows, rowsOf(r.data));
    cursor = cursorOf(r.meta);
    rows = merged;
    o.onPage({ rows: merged, next: cursor, totals: totalsOf(r.meta) });
    // 押した後に開け閉めしても比べられるよう、押した時の行も今の開け閉めで数え直す
    if (o.visible(merged) > o.visible(o.rows)) break;
  }
  return "done";
}

/** 手元にあった行数（want）に届くまで、1 頁目から読み直す */
export async function readTreeAgain(
  query: TreeQuery,
  want: number,
  signal: AbortSignal,
): Promise<TreeRead | "stopped" | ReadFail> {
  let rows: ListItem[] = [];
  let cursor: string | null = null;
  for (;;) {
    const r: CallResult<"listTickets"> | null = await askTree(query, TREE_PAGE_SIZE, cursor, signal);
    if (signal.aborted) return "stopped";
    if (!r?.ok) return { failed: r };
    const before = rows.length;
    rows = mergeRows(rows, rowsOf(r.data));
    cursor = cursorOf(r.meta);
    // 新しい行の無い答えに続きの鍵が付いていても続けない（同じ所を回り続けない）
    if (cursor === null || rows.length === before || rows.length >= want)
      return { rows, next: cursor, totals: totalsOf(r.meta) };
  }
}
