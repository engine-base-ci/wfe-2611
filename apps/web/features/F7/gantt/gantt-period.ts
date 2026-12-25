// ガントの期間（K-1592・K-1678）。どれも時計を引数に取る純関数（口を呼ばない・部品も画面も時計を読まない）。日付は日本時間の YYYY-MM-DD。
//   期間：出す組（絞り込みの外の親・マイルストーンは入れない）の一番早い開始日〜一番遅い期限。口の答えの meta.period がこの値を持つ（まだ届いていない行も入る）。
//     今日がその外なら今日まで広げ、前後に 1 目盛りの余白（日・週＝7 日・月＝1 か月）。日と週は月曜はじまり・日曜おわり、月は 1 日はじまり・月末おわりにそろえる。
//   開いたときの左の端：今日の週の月曜の 1 週前（日）・4 週前（週）・今月の 2 か月前の 1 日（月）。
//   行の木・棒の範囲は口が作る（listTickets の gantt=true の tree・span）。ここでは作らない
import type { GanttScale } from "./gantt-inner";

/** 絞り込みの外の親の名前（凡例・指を置いたときの一言の頭） */
export const CTX_LABEL = "絞り込みの外の親";
/** 絞り込みの外の親に指を置いたときの 2 行目 */
export const CTX_HINT = "押すと開きます。ここでは期間を動かせません";
export type Row = Record<string, unknown>;
export interface Range {
  /** 最初の日と最後の日（どちらも含む・YYYY-MM-DD） */
  from: string;
  to: string;
}

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const toDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const toYmd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (ymd: string, n: number): string => toYmd(new Date(toDate(ymd).getTime() + n * DAY_MS));
const weekday = (ymd: string): number => toDate(ymd).getUTCDay();
const mondayOf = (ymd: string): string => addDays(ymd, -((weekday(ymd) + 6) % 7));
const sundayOf = (ymd: string): string => addDays(ymd, (7 - weekday(ymd)) % 7);
/** その月の 1 日から n か月ずらした月の 1 日 */
const monthStart = (ymd: string, n: number): string => {
  const d = toDate(ymd);
  return toYmd(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)));
};
const min = (a: string, b: string): string => (a < b ? a : b);
const max = (a: string, b: string): string => (a > b ? a : b);

/** 開いたとき（と「今日」・帯を替えたとき）に左の端に置く日 */
export function leftStartOf(scale: GanttScale, today: string): string {
  if (scale === "month") return monthStart(today, -2);
  return addDays(mondayOf(today), scale === "week" ? -28 : -7);
}

/** 棒の日付（開始が無ければ期限・開始と期限が逆なら入れ替えない＝小さい方から大きい方） */
export interface Span {
  start: string;
  end: string;
}

/** 期間（spans は出す組の棒だけ。絞り込みの外の親とマイルストーンは渡さない） */
export function periodOf(spans: readonly Span[], today: string, scale: GanttScale): Range {
  let a = today;
  let b = today;
  for (const s of spans) {
    a = min(a, min(s.start, s.end));
    b = max(b, max(s.start, s.end));
  }
  if (scale === "month") return { from: monthStart(a, -1), to: addDays(monthStart(b, 2), -1) };
  return { from: mondayOf(addDays(a, -7)), to: sundayOf(addDays(b, 7)) };
}
