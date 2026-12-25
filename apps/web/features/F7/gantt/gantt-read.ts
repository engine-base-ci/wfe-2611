// ガントの棒の読み手（K-1592・K-1678）。口の呼び方（list）を引数に取る純な手順（部品も時計も読まない・単体の試験が呼んだ数を数える）。
//   口は一覧の listTickets の gantt=true（木の並びで 50 行ずつ）。行の順・段・親・外の親の印（tree）と棒の範囲（span）、件数と期間（meta）は答えのまま使う。
//   最初の頁と読み直し（readFor）：手元にあった行数（want）が 50 までなら 50 行を 1 回、多ければ 100 行ずつ want に届くまで。
//   続き（readMore）：「もっと見る」を押したときだけ 50 行。閉じた親の子ばかりで見える行が 1 つも増えなければ、増えるか終わりまで 100 行ずつ続ける
//     （1 回の押しで MORE_CALLS 回まで・一覧と同じ決まり）。届いた分はその都度 onPage で渡す（途中で失敗しても読めた分は残る）。
//   棒を動かした・日を入れた後（readAgain）：1 頁目から 100 行ずつ want に届くまで読み、揃ってから返す（途中の失敗は読んだ分を捨てる）。
//     読み終わるまでは、手元の行のその 1 行だけに書いた日付を写しておく（withDue・withPlaced。棒が元の位置に跳ね戻って見えない）。
//   重なり：同じ id が 2 回来たら 1 行にし、後から来た値を後から来た所に置く（一覧の mergeRows）。親が手元に無い行も落とさない。
//   どの読みも signal を口に渡し、止めた後の答えは使わない（throwIfAborted で投げる）
import { TREE_PAGE_SIZE, mergeRows, totalsOf, type TreeTotals } from "@/features/F4/ticket-list/list-tree";
import { MORE_CALLS, TREE_FIRST_SIZE } from "@/features/F4/ticket-list/list-tree-read";
import type { Range, Row, Span } from "./gantt-period";

/** 答えの木の欄（K-1675 と同じ形） */
export interface RowTree {
  depth: number;
  parent_id: string | null;
  child_count: number;
  context: boolean;
}
export type GanttItem = Row & { id: string; tree: RowTree; span: Span };

/** 手元の行と、続きの鍵・件数・期間（件数と期間は、まだ届いていない行も入れた全部の分の値） */
export interface GanttRead {
  rows: readonly GanttItem[];
  next: string | null;
  totals: TreeTotals;
  /** 絞り込みに合う行の一番早い日〜一番遅い日。棒が 0 件なら null */
  period: Range | null;
}

type Query = Readonly<Record<string, string | number>>;
type Base = Readonly<Record<string, string>>;
/** ガントの口を 1 回呼ぶ（失敗は投げる） */
export type ListFn = (query: Query, signal: AbortSignal) => Promise<GanttRead>;

const recordOf = (v: unknown): Record<string, unknown> | null =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null;

function isItem(v: unknown): v is GanttItem {
  const row = recordOf(v);
  const tree = recordOf(row?.["tree"]);
  const span = recordOf(row?.["span"]);
  return (
    typeof row?.["id"] === "string" &&
    typeof tree?.["depth"] === "number" &&
    typeof tree?.["child_count"] === "number" &&
    typeof tree?.["context"] === "boolean" &&
    (tree?.["parent_id"] === null || typeof tree?.["parent_id"] === "string") &&
    typeof span?.["start"] === "string" &&
    typeof span?.["end"] === "string"
  );
}

function periodIn(v: unknown): Range | null {
  const p = recordOf(v);
  const [from, to] = [p?.["from"], p?.["to"]];
  return typeof from === "string" && typeof to === "string" ? { from, to } : null;
}

/** 口の答えを確かめて読む。棒を描けない形（木か範囲の欄の無い行・行があるのに期間が無い）は投げる＝読めなかった扱い（黙って行を落とさない） */
export function pageOf(data: unknown, meta: Readonly<Record<string, unknown>>): GanttRead {
  const rows: unknown[] = Array.isArray(data) ? data : [];
  if (!Array.isArray(data) || !rows.every(isItem)) throw new Error("ガントの口の答えの行に tree か span が無い");
  const period = periodIn(meta["period"]);
  if (rows.length > 0 && !period) throw new Error("ガントの口の答えに period が無い");
  const next = meta["next_cursor"];
  return { rows, next: typeof next === "string" && next ? next : null, totals: totalsOf(meta), period };
}

const ask = (list: ListFn, base: Base, limit: number, cursor: string | null, signal: AbortSignal): Promise<GanttRead> =>
  list({ ...base, gantt: "true", fields: "start_on", limit, ...(cursor ? { cursor } : {}) }, signal);

/** 1 頁目から、行が want に届くか終わりまで limit 行ずつ読む */
async function readUpTo(
  list: ListFn,
  base: Base,
  want: number,
  limit: number,
  signal: AbortSignal,
): Promise<GanttRead> {
  let rows: readonly GanttItem[] = [];
  let cursor: string | null = null;
  for (;;) {
    signal.throwIfAborted();
    const page: GanttRead = await ask(list, base, limit, cursor, signal);
    signal.throwIfAborted();
    const before = rows.length;
    rows = mergeRows(rows, page.rows);
    cursor = page.next;
    // 新しい行の無い答えに続きの鍵が付いていても続けない（同じ所を回り続けない）
    if (cursor === null || rows.length === before || rows.length >= want) return { ...page, rows };
  }
}

/** 最初の頁・帯に戻ったとき・「もう一度」。want は手元にあった行数（無ければ 0） */
export const readFor = (list: ListFn, base: Base, want: number, signal: AbortSignal): Promise<GanttRead> =>
  want <= TREE_FIRST_SIZE
    ? readUpTo(list, base, 0, TREE_FIRST_SIZE, signal)
    : readUpTo(list, base, want, TREE_PAGE_SIZE, signal);

/** 棒を動かした・日を入れた後。want は手元の行数 */
export const readAgain = (list: ListFn, base: Base, want: number, signal: AbortSignal): Promise<GanttRead> =>
  readUpTo(list, base, want, TREE_PAGE_SIZE, signal);

export interface ReadMore {
  list: ListFn;
  base: Base;
  /** 押した時の手元 */
  now: GanttRead;
  signal: AbortSignal;
  /** その行の組のうち、今の開け閉めで見える行の数 */
  visible: (rows: readonly GanttItem[]) => number;
  /** 1 回読めるたびに、続きを足した後の手元を渡す */
  onPage: (now: GanttRead) => void;
}

/** 続きを読む。見える行が増えるか、終わるか、MORE_CALLS 回で止まる */
export async function readMore({ list, base, now, signal, visible, onPage }: ReadMore): Promise<void> {
  let cur = now;
  for (let n = 0; n < MORE_CALLS && cur.next !== null; n += 1) {
    signal.throwIfAborted();
    const page = await ask(list, base, n === 0 ? TREE_FIRST_SIZE : TREE_PAGE_SIZE, cur.next, signal);
    signal.throwIfAborted();
    cur = { ...page, rows: mergeRows(cur.rows, page.rows) };
    onPage(cur);
    // 押した後に開け閉めしても比べられるよう、押した時の行も今の開け閉めで数え直す
    if (visible(cur.rows) > visible(now.rows)) return;
  }
}

/** 書いた日付（start は開始日も一緒に動かしたときだけ） */
export interface NewDates {
  due: string;
  start?: string;
}
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const spanOf = (row: Row): Span => ({ start: text(row["start_on"]) || text(row["due_on"]), end: text(row["due_on"]) });
/** 期間を棒の両端まで広げる（動かした先の棒が、読み直しを待つ間も期間の中に見える） */
function widen(period: Range | null, { start, end }: Span): Range {
  const [a, b] = start < end ? [start, end] : [end, start];
  return period ? { from: period.from < a ? period.from : a, to: period.to > b ? period.to : b } : { from: a, to: b };
}

/** 手元の 1 行に、書いた日付を写す（並び・親の範囲・件数は読み直しの答えで替わる）。手元に無い行なら同じ組を返す */
export function withDue(now: GanttRead, id: string, to: NewDates): GanttRead {
  const row = now.rows.find((r) => r.id === id);
  if (!row) return now;
  const dated = { ...row, due_on: to.due, ...(to.start ? { start_on: to.start } : {}) };
  const span = spanOf(dated);
  return {
    ...now,
    rows: now.rows.map((r) => (r.id === id ? { ...dated, span } : r)),
    period: row.tree.context ? now.period : widen(now.period, span),
  };
}

/** 期限の無かった行に日を入れた：手元に在れば（期限の無い親）日付を写し、無ければその日の棒を足す（親が手元に在ればその下・子の数も 1 つ増やす） */
export function withPlaced(now: GanttRead, row: Row, to: NewDates): GanttRead {
  const id = text(row["id"]);
  if (now.rows.some((r) => r.id === id)) return withDue(now, id, to);
  const parent = now.rows.find((r) => r.id === row["parent_ticket_id"]);
  const dated: Row = { ...row, due_on: to.due, start_on: null };
  const span = spanOf(dated);
  const added: GanttItem = {
    ...dated,
    id,
    tree: {
      depth: parent ? parent.tree.depth + 1 : 0,
      parent_id: parent?.id ?? null,
      child_count: 0,
      context: false,
    },
    span,
  };
  const { total } = now.totals;
  return {
    ...now,
    rows: [
      ...now.rows.map((r) =>
        r.id === parent?.id ? { ...r, tree: { ...r.tree, child_count: r.tree.child_count + 1 } } : r,
      ),
      added,
    ],
    totals: { ...now.totals, total: total === null ? null : total + 1 },
    period: widen(now.period, span),
  };
}
