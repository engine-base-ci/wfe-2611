// 一覧の口（listTickets）の日ごとの読み（days_from・K-1679）。カレンダーの月の格子が 1 回で描くための形。
//   days_from=<日>：その日から 42 日（格子の最大の 6 週）の間に期限のある行だけを、日ごとに先の 2 件まで返し、日ごとの件数を meta.days に付ける。
//   行の守り・ほかの欄・言葉・グループの条件は一覧と同じ where をそのまま使う（ここに書き写さない）。件数はその where を通った行だけ＝見える行だけ。
//   日の中の並びは一覧の sort と同じ（due_on なら更新の新しい順 → id）。多くて 42 × 2 行なので 1 回で終わり、続きの鍵は無い（limit は見ない）。
//   その日の残りは、同じ欄に due_from・due_to を付けた今までの一覧の読みで続ける（並びが同じなので先の 2 件は 1 ページ目の頭と同じ）
//   query.ts から読むので、query.ts の値は読み込まない（読み込みの輪で落ちる）

/** days_from から数える日の数（6 週＝月の格子の最大） */
export const DAYS_SPAN = 42;
/** 1 日に返す行の数（格子に出す数・画面の CAL_SHOWN と同じ） */
export const DAY_ROWS = 2;
/** 日ごとの読みが返す行の上限 */
export const DAYS_ROWS_MAX = DAYS_SPAN * DAY_ROWS;

/** 期限が days_from から 42 日の間（from は値の番号 $n）。式は並び due_on の索引（tickets_list_mine_idx）と同じ coalesce にして、範囲で引ける形にする。
 *  期限の無い行は infinity なので入らない */
export const daysCond = (from: string): string =>
  `coalesce(t.due_on, 'infinity'::date) >= ${from}::date and coalesce(t.due_on, 'infinity'::date) < ${from}::date + ${DAYS_SPAN}`;

/** 一覧の from と where（別名 t）を、日ごとに先の行だけにした from と where に包む。別名は t のままなので、select の式と並びは一覧の物をそのまま使える */
export const perDay = (fromWhere: string, order: string): string => `from (
    select t.*, row_number() over (partition by t.due_on order by ${order}) as day_rank,
           (count(*) over (partition by t.due_on))::int as day_count
    ${fromWhere}
  ) t
   where t.day_rank <= ${DAY_ROWS}`;

export interface DayCount {
  due_on: string;
  count: number;
}
/** 答えの行から日ごとの件数（近い日から）。0 件の日は入らない。行のある日には必ず 1 件目の行があるので、行から漏れなく拾える */
export function dayCounts(rows: readonly { due_on: string | null; day_count?: number }[]): DayCount[] {
  const byDay = new Map<string, number>();
  for (const r of rows) {
    if (r.due_on === null || r.day_count === undefined) throw new Error("日ごとの読みの行に期限か件数が無い");
    byDay.set(r.due_on, r.day_count);
  }
  return [...byDay].map(([due_on, count]) => ({ due_on, count })).sort((a, b) => (a.due_on < b.due_on ? -1 : 1));
}
