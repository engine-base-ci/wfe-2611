// ガントの期間と行の木（K-1592）。どれも時計を引数に取る純関数（口を呼ばない・部品も画面も時計を読まない）。日付は日本時間の YYYY-MM-DD。
//   期間：出す組（絞り込みの外の親・マイルストーンは入れない）の一番早い開始日（無ければ期限）〜一番遅い期限。今日がその外なら今日まで広げる。
//     前後に 1 目盛りの余白（日・週＝7 日・月＝1 か月）。日と週は月曜はじまり・日曜おわり、月は 1 日はじまり・月末おわりにそろえる。
//   開いたときの左の端：今日の週の月曜の 1 週前（日）・4 週前（週）・今月の 2 か月前の 1 日（月）。前の「見える範囲」の最初の日と同じ。
//   行の木：期限のある行と、その親・祖父母（5 段まで）。親が絞り込みの答えに在れば普通の親（期限が無ければ子の範囲）、
//     答えに無く ids で読んだ親は「絞り込みの外の親」（ctx・期間は動かせない）。並びは答えの順（期限の順）で、子は親の下・
//     答えに無い親（期限の無い親・絞り込みの外の親）はその下で一番早く出る子の位置に置く
//   読みの数を減らす計算（K-1592 のレビューの直し）：ids で頼む親は出す行（期限のある行）の先だけ（wantedParents）・
//     動かした 1 行だけを読んだ答えで手元の行を作り直す（patchRows）・完了以外と完了の 2 つの組を口の並びと同じ期限の順に合わせる（mergeByDue・完了以外の答えの並びは変えない）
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

/** 並びの鍵（期限の順・期限の無い行は最後＝口の並び coalesce(due_on, infinity) と同じ） */
const dueKey = (r: Row): string => str(r["due_on"]) || "9999-99-99";

/** 出す行（期限のある行）から親をたどり、手元に無い最初の親の id（重なりなし）。手元（known）に在る親はその先をたどる（5 段まで）。
 *  asked は頼み済みの id（答えに来なかった＝見えない親は二度と頼まない）。期限の無い行の親は頼まない（棒にならない行の親は出さない） */
export function wantedParents(
  rows: readonly Row[],
  known: ReadonlyMap<string, Row>,
  asked: ReadonlySet<string>,
): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    if (!str(r["due_on"])) continue;
    const seen = new Set([str(r["id"])]);
    let p = str(r["parent_ticket_id"]);
    for (let n = 1; p && n < DEPTH_MAX && !seen.has(p); n++) {
      const row = known.get(p);
      if (!row) {
        if (!asked.has(p)) out.add(p);
        break;
      }
      seen.add(p);
      p = str(row["parent_ticket_id"]);
    }
  }
  return [...out];
}

/** 1 行だけ読み直した答えで手元の行を作り直す（元の並びは変えない・新しい並びを返す）。row が null（消えた・見えなくなった）なら外す。
 *  在れば前の位置から外し、期限の順の位置（同じ期限の中では先頭＝口の並びの「更新の新しい順」）に入れる */
export function patchRows(rows: readonly Row[], id: string, row: Row | null): Row[] {
  const rest = rows.filter((r) => str(r["id"]) !== id);
  if (!row) return rest;
  const key = dueKey(row);
  const at = rest.findIndex((r) => dueKey(r) >= key);
  return at < 0 ? [...rest, row] : [...rest.slice(0, at), row, ...rest.slice(at)];
}

/** 口の並び（sort=due_on）と同じ順：期限の近い順（期限の無い行は最後）→ 更新の新しい順 → id。
 *  更新の時刻がどちらかに無ければ、その 2 行は並べ替えない（渡した順のまま＝安定な並べ替え） */
function byDue(a: Row, b: Row): number {
  const [ka, kb] = [dueKey(a), dueKey(b)];
  if (ka !== kb) return ka < kb ? -1 : 1;
  const [ua, ub] = [str(a["updated_at"]), str(b["updated_at"])];
  if (!ua || !ub) return 0;
  if (ua !== ub) return ua > ub ? -1 : 1;
  const [ia, ib] = [str(a["id"]), str(b["id"])];
  return ia === ib ? 0 : ia < ib ? -1 : 1;
}

/** 2 つの組（完了以外と完了）を、口の並びと同じ期限の順の 1 つに合わせる（同じ id は first を残す・期限の無い行は最後）。
 *  first（口が期限の順で返した答え）の並びは変えない（行の木の「答えの順」を崩さない）。second だけをここで期限の近い順に並べ直し
 *  （期限の新しい順で届いてもよい・同じ期限の中の順は届いた順＝更新の新しい順のまま）、first の行より先に来る物をその前に差し込む */
export function mergeByDue(first: readonly Row[], second: readonly Row[]): Row[] {
  const have = new Set(first.map((r) => str(r["id"])));
  const rest = second.filter((r) => !have.has(str(r["id"]))).sort(byDue);
  let at = 0;
  const head = first.flatMap((r) => {
    const from = at;
    while (at < rest.length && byDue(rest[at]!, r) < 0) at += 1;
    return [...rest.slice(from, at), r];
  });
  return [...head, ...rest.slice(at)];
}
