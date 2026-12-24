// ガントの期間と行の木（K-1592）。どれも時計を引数に取る純関数（口を呼ばない・部品も画面も時計を読まない）。日付は日本時間の YYYY-MM-DD。
//   期間：出す組（絞り込みの外の親・節目は入れない）の一番早い開始日（無ければ期限）〜一番遅い期限。今日がその外なら今日まで広げる。
//     前後に 1 目盛りの余白（日・週＝7 日・月＝1 か月）。日と週は月曜はじまり・日曜おわり、月は 1 日はじまり・月末おわりにそろえる。
//   開いたときの左の端：今日の週の月曜の 1 週前（日）・4 週前（週）・今月の 2 か月前の 1 日（月）。前の「見える範囲」の最初の日と同じ。
//   行の木：期限のある行と、その親・祖父母（5 段まで）。親が絞り込みの答えに在れば普通の親（期限が無ければ子の範囲）、
//     答えに無く ids で読んだ親は「絞り込みの外の親」（ctx・期間は動かせない）。並びは答えの順（期限の順）で、子は親の下・
//     答えに無い親（期限の無い親・絞り込みの外の親）はその下で一番早く出る子の位置に置く
import type { GanttScale } from "./gantt-inner";

/** 棒の口を読む上限（K-1592・これより多ければ止めて、帯で絞るように一言） */
export const GANTT_CAP = 2000;
/** 絞り込みの外の親の名前（凡例・指を置いたときの一言の頭） */
export const CTX_LABEL = "絞り込みの外の親";
/** 絞り込みの外の親に指を置いたときの 2 行目 */
export const CTX_HINT = "押すと開きます。ここでは期間を動かせません";
/** 親をたどる段の数（一覧の口の depth と同じ 5 段） */
export const DEPTH_MAX = 5;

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
const str = (v: unknown): string => (typeof v === "string" ? v : "");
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

/** 期間（spans は出す組の棒だけ。絞り込みの外の親と節目は渡さない） */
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

/** 木の 1 行（並べた順） */
export interface TreeNode {
  row: Row;
  id: string;
  /** 木の上の親の id（最上位は空） */
  parentId: string;
  /** 下に出す子がある */
  parent: boolean;
  /** 絞り込みの外の親（ids で読んだ行） */
  ctx: boolean;
  start: string;
  end: string;
}

/** 行の木。items は棒の口の答え（期限の無い行も含む・答えの順）、ctxParents は ids で読んだ親 */
export function treeOf(items: readonly Row[], ctxParents: readonly Row[] = []): TreeNode[] {
  const own = new Map<string, Row>();
  for (const r of items) own.set(str(r["id"]), r);
  const ctx = new Map<string, Row>();
  for (const r of ctxParents) if (!own.has(str(r["id"]))) ctx.set(str(r["id"]), r);
  const rowOf = (id: string): Row | undefined => own.get(id) ?? ctx.get(id);
  // 位置：期限のある行は答えの順の位置。位置を持たない親（期限の無い親・絞り込みの外の親）は、その下で一番早く出る子の位置
  const rank = new Map<string, number>();
  const shown = new Set<string>();
  const dated = items.filter((r) => str(r["due_on"]) !== "");
  dated.forEach((r, i) => {
    const id = str(r["id"]);
    if (rank.has(id)) return;
    rank.set(id, i);
    shown.add(id);
  });
  dated.forEach((r, i) => {
    let p = str(r["parent_ticket_id"]);
    for (let n = 1; p && n < DEPTH_MAX && rowOf(p); n++) {
      shown.add(p);
      if (!rank.has(p)) rank.set(p, i);
      p = str(rowOf(p)!["parent_ticket_id"]);
    }
  });
  const parentOf = (id: string): string => {
    const p = str(rowOf(id)?.["parent_ticket_id"]);
    return p && shown.has(p) && p !== id ? p : "";
  };
  const kids = new Map<string, string[]>();
  const roots: string[] = [];
  for (const id of shown) {
    const p = parentOf(id);
    if (!p) roots.push(id);
    else if (kids.has(p)) kids.get(p)!.push(id);
    else kids.set(p, [id]);
  }
  const byRank = (a: string, b: string) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0);
  const spanOf = new Map<string, Span>();
  const span = (id: string, seen: Set<string>): Span | null => {
    const r = rowOf(id)!;
    const due = str(r["due_on"]);
    if (due) return { start: str(r["start_on"]) || due, end: due };
    if (seen.has(id)) return null;
    seen.add(id);
    let out: Span | null = null;
    for (const k of kids.get(id) ?? []) {
      const s = span(k, seen);
      if (s) out = out ? { start: min(out.start, s.start), end: max(out.end, s.end) } : s;
    }
    return out;
  };
  for (const id of shown) {
    const s = span(id, new Set());
    if (s) spanOf.set(id, s);
  }
  const out: TreeNode[] = [];
  const done = new Set<string>();
  const walk = (id: string) => {
    if (done.has(id)) return;
    done.add(id);
    const s = spanOf.get(id);
    const children = [...(kids.get(id) ?? [])].sort(byRank);
    if (s)
      out.push({
        row: rowOf(id)!,
        id,
        parentId: parentOf(id),
        parent: children.length > 0,
        ctx: ctx.has(id),
        start: s.start,
        end: s.end,
      });
    for (const k of children) walk(k);
  };
  for (const id of roots.sort(byRank)) walk(id);
  return out;
}

/** 棒の口の答えの親のうち、答えに無い物（ids で読む親の id・重なりなし） */
export function missingParents(rows: readonly Row[], have: ReadonlySet<string>): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    const p = str(r["parent_ticket_id"]);
    if (p && !have.has(p)) out.add(p);
  }
  return [...out];
}
