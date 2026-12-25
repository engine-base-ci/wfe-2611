// 一覧の口が gantt=true のときに返す答え（K-1678）の作り物。list-mock.ts の mockList が、木の欄の無い平らな答えをこの形に替える（asGantt）。
//   行は木の並び（親 → 子 → 孫）で、行に tree = { depth, parent_id, child_count, context } と span = { start, end }、
//   meta に tree = { total, context_total }・period = { from, to }（0 件は null）・next_cursor。
//   並び：完了でない行が期限の早い順に先・完了の行が期限の新しい順に後ろ（同じ期限は渡した順）。家族は「自分と出ている子孫の中で一番先の行」の位置。
//   出る行：期限のある行と、その親（4 つ上まで）。期限の無い行は、出る行の親のときだけ。hits に在れば普通の親・visible だけに在れば絞り込みの外の親。
//   期限のある行の範囲は 開始（無ければ期限）〜期限、期限の無い親は直の子の範囲を合わせた物。件数・期間・子の数は、まだ返していない分も入れた全部の値。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import type { Reply } from "./list-mock";

export type Flat = Record<string, unknown>;
interface Span {
  start: string;
  end: string;
}
export interface GanttAnswer {
  rows: (Flat & {
    id: string;
    tree: { depth: number; parent_id: string | null; child_count: number; context: boolean };
    span: Span;
  })[];
  tree: { total: number; context_total: number };
  period: { from: string; to: string } | null;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const idIn = (r: Flat): string => str(r["id"]);
const parentIn = (r: Flat | undefined): string => str(r?.["parent_ticket_id"]);
const dueIn = (r: Flat): string => str(r["due_on"]);
const isDone = (r: Flat): boolean => (r["stage"] as { key?: unknown } | null | undefined)?.key === "done";
const spanIn = (r: Flat): Span => ({ start: str(r["start_on"]) || dueIn(r), end: dueIn(r) });
const join = (a: Span, b: Span): Span => ({
  start: a.start < b.start ? a.start : b.start,
  end: a.end > b.end ? a.end : b.end,
});

/** 口の並び：完了でない行（期限の早い順）→ 完了の行（期限の新しい順）。同じ期限は渡した順 */
const byApi = (a: Flat, b: Flat): number => {
  if (isDone(a) !== isDone(b)) return isDone(a) ? 1 : -1;
  const [x, y] = [dueIn(a), dueIn(b)];
  if (x === y) return 0;
  return x < y === isDone(a) ? 1 : -1;
};

/** 絞り込みに合う行（hits）と、見える行（visible）から、口の答えの全部を作る */
export function ganttFor(hits: readonly Flat[], visible: readonly Flat[] = hits): GanttAnswer {
  const own = new Map(hits.map((r) => [idIn(r), r]));
  const seen = new Map([...visible, ...hits].map((r) => [idIn(r), r]));
  const dated = [...own.values()].filter((r) => dueIn(r) !== "").sort(byApi);
  const shown = new Map(dated.map((r) => [idIn(r), r]));
  for (const r of dated) {
    let p = parentIn(r);
    for (let up = 0; up < 4; up += 1) {
      const row = seen.get(p);
      if (!row) break;
      shown.set(p, row);
      p = parentIn(row);
    }
  }
  const above = (r: Flat): string | null => (shown.has(parentIn(r)) ? parentIn(r) : null);
  const kids = new Map<string | null, Flat[]>();
  for (const r of shown.values()) kids.set(above(r), [...(kids.get(above(r)) ?? []), r]);
  const kidsOf = (id: string | null): Flat[] => kids.get(id) ?? [];
  const rank = new Map(dated.map((r, i) => [idIn(r), i]));
  const best = new Map<string, number>();
  const bestOf = (id: string): number => {
    const known = best.get(id);
    if (known !== undefined) return known;
    const v = Math.min(rank.get(id) ?? Infinity, ...kidsOf(id).map((k) => bestOf(idIn(k))));
    best.set(id, v);
    return v;
  };
  const spanOf = (r: Flat): Span =>
    dueIn(r) !== ""
      ? spanIn(r)
      : kidsOf(idIn(r))
          .map(spanOf)
          .reduce((a, b) => join(a, b));
  const rows: GanttAnswer["rows"] = [];
  const walk = (parent: string | null, depth: number): void => {
    for (const r of [...kidsOf(parent)].sort((a, b) => bestOf(idIn(a)) - bestOf(idIn(b)))) {
      const id = idIn(r);
      const tree = { depth, parent_id: parent, child_count: kidsOf(id).length, context: !own.has(id) };
      rows.push({ ...r, id, tree, span: spanOf(r) });
      walk(id, depth + 1);
    }
  };
  walk(null, 0);
  const all = dated.map(spanIn).map((s) => (s.start <= s.end ? s : { start: s.end, end: s.start }));
  const whole = all.length > 0 ? all.reduce((a, b) => join(a, b)) : null;
  const context_total = rows.filter((r) => r.tree.context).length;
  return {
    rows,
    tree: { total: rows.length - context_total, context_total },
    period: whole ? { from: whole.start, to: whole.end } : null,
  };
}

/** 口と同じに、limit の行数ずつ返す（続きの鍵は「何行目から」。本物の鍵の形は画面は読まない） */
export function ganttPage(q: URLSearchParams, a: GanttAnswer): Reply {
  const from = Number((q.get("cursor") ?? "g0").slice(1));
  const to = from + Number(q.get("limit") ?? "50");
  return {
    status: 200,
    body: {
      data: a.rows.slice(from, to),
      meta: { next_cursor: to < a.rows.length ? `g${to}` : null, tree: a.tree, period: a.period },
    },
  };
}
export const ganttReply = (q: URLSearchParams, hits: readonly Flat[], visible: readonly Flat[] = hits): Reply =>
  ganttPage(q, ganttFor(hits, visible));

export const isGantt = (q: URLSearchParams): boolean => q.get("gantt") === "true";

/** 試験が平らな行だけを返したとき、ガントの口の答えの形に替える（失敗の答え・もう木の形の答え・ほかの問い合わせはそのまま） */
export function asGantt(q: URLSearchParams, r: Reply): Reply {
  const body = r.body as { data?: unknown; meta?: Record<string, unknown> } | null;
  if (!isGantt(q) || r.status !== 200 || !Array.isArray(body?.data) || body.meta?.["tree"] !== undefined) return r;
  return ganttReply(q, body.data as Flat[]);
}
