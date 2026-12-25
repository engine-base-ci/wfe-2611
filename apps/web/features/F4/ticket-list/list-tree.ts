// チケットの一覧の親子の木（K-1594・下絵 tickets-list-tree）。どれも純関数（口を呼ばない・時計を読まない）。
//   行：一覧の口の答え（items・絞り込みに合う行・答えの順）と、ids で読んだ親（ctxParents・絞り込みの外の親）。
//   親：行の parent_ticket_id が答えか ids の行に在ればその下。どこにも無い親（見えない親）はたどらず、子を一番上の段に出す。
//     ids の行のうち、答えの行の祖先でない物は出さない（当たった子の無い親だけを残さない）。答えと ids の両方に在る行は答えの行（薄くしない）。
//   並び：同じ親の子どうし・一番上の段どうしを、口の並び（答えの順）で並べる。親の位置は「その親と、出ている子孫の中で一番先に来る行」の位置。
//     絞り込みの外の親は自分の位置を持たず、子孫の位置だけで置く（口の並びが 4 種のどれでも同じ決まり）。
//   段：depth は木の上の段（一番上が 0）。字下げは 2 段で止め（INDENT_MAX）、それより深い行は 2 段の位置に置いて「n 段目」と書く。
//   輪になった親（A の親が B・B の親が A）は、輪の中で一番先に来る行の親を切って一番上の段に出す。
//   開け閉め：閉じた親の子孫は描かない（visibleRows）。閉じた印（closed）は親の id の組
//   上限で切れた先の親（絞り込みが無いのに答えに無い親＝2,000 件より後ろに在る行）は薄くせず普通の行（treeOf の plain）
import { DEPTH_MAX, GANTT_CAP } from "@/features/F7/gantt/gantt-period";
import type { ListItem } from "./use-ticket-list";

/** 木にするときに読む上限（ガントと同じ 2,000 件・これより多ければ止めて、帯で絞るように一言） */
export const LIST_CAP = GANTT_CAP;
/** 木にするときの 1 回の件数（口の上限） */
export const TREE_PAGE_SIZE = 100;
/** 字下げを止める段（0 はじまり・親 0 → 子 1 → 孫 2） */
export const INDENT_MAX = 2;
/** 絞り込みの外の親の札の字と、指を置いたときの一言 */
export const LIST_CTX_LABEL = "絞り込みの外";
export const LIST_CTX_HINT = "絞り込みの外の親。条件に合う子があるので出しています";
/** 上限で止めたときの一言（ガントと同じ字） */
export const LIST_CAP_NOTE = `多いため最初の ${LIST_CAP.toLocaleString("ja-JP")} 件だけ出しています。帯で絞ってください`;

/** 木の 1 行（並べた順） */
export interface TreeRow {
  row: ListItem;
  id: string;
  /** 木の上の段（一番上が 0） */
  depth: number;
  /** 木の上の親の id（一番上の段は null） */
  parentId: string | null;
  /** すぐ下の子の id（並べた順） */
  kids: readonly string[];
  /** 絞り込みの外の親（ids で読んだ行） */
  ctx: boolean;
}

export interface ListTree {
  /** 全部開いたときの行（親 → 子 → 孫の順） */
  rows: readonly TreeRow[];
  /** 絞り込みに合う行の数（絞り込みの外の親は数えない） */
  hits: number;
  /** 絞り込みの外の親の数 */
  ctx: number;
  /** 子のある行の id（開け閉めできる行） */
  parents: readonly string[];
}

const parentIdOf = (r: ListItem | undefined): string => r?.parent_ticket_id ?? "";

/** 行の組（答えの行・ids で読んだ親・答えの順の位置） */
interface Pool {
  /** 答えの行（同じ id は先の行だけ） */
  own: Map<string, ListItem>;
  /** 答えの順（位置） */
  rank: Map<string, number>;
  rowOf: (id: string) => ListItem | undefined;
}

function poolOf(items: readonly ListItem[], ctxParents: readonly ListItem[]): Pool {
  const own = new Map<string, ListItem>();
  const rank = new Map<string, number>();
  items.forEach((r, i) => {
    if (own.has(r.id)) return;
    own.set(r.id, r);
    rank.set(r.id, i);
  });
  const ctxAll = new Map<string, ListItem>();
  for (const r of ctxParents) if (!own.has(r.id) && !ctxAll.has(r.id)) ctxAll.set(r.id, r);
  return { own, rank, rowOf: (id) => own.get(id) ?? ctxAll.get(id) };
}

/** 出す行の id（答えの順）：答えの行と、その祖先のうち ids で読めた行（答えの行から DEPTH_MAX 段まで・輪は止める） */
function shownOf({ own, rank, rowOf }: Pool): string[] {
  const shown = new Set<string>(own.keys());
  for (const id of own.keys()) {
    const seen = new Set<string>([id]);
    let p = parentIdOf(own.get(id));
    for (let n = 1; p && n < DEPTH_MAX && !seen.has(p) && rowOf(p); n++) {
      seen.add(p);
      shown.add(p);
      p = parentIdOf(rowOf(p));
    }
  }
  return [...shown].sort((a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity) || (a < b ? -1 : 1));
}

/** 木の上の親（出す行の中に在るときだけ）。輪は、輪の中で一番先に来る行の親を切る */
function parentsOf(order: readonly string[], rowOf: Pool["rowOf"]): Map<string, string> {
  const shown = new Set(order);
  const parent = new Map<string, string>();
  for (const id of order) {
    const p = parentIdOf(rowOf(id));
    if (p && p !== id && shown.has(p)) parent.set(id, p);
  }
  for (const id of order) {
    const seen = new Set<string>([id]);
    for (let p = parent.get(id); p; p = parent.get(p)) {
      if (p === id) {
        parent.delete(id);
        break;
      }
      if (seen.has(p)) break;
      seen.add(p);
    }
  }
  return parent;
}

/** 一番上の段の行と、親ごとのすぐ下の子（どちらも答えの順） */
function kidsOf(order: readonly string[], parent: ReadonlyMap<string, string>) {
  const kids = new Map<string, string[]>();
  const roots: string[] = [];
  for (const id of order) {
    const p = parent.get(id);
    if (!p) roots.push(id);
    else if (kids.has(p)) kids.get(p)!.push(id);
    else kids.set(p, [id]);
  }
  return { kids, roots };
}

/** 並べる決まり：その行と出ている子孫の中で一番先に来る行の位置（絞り込みの外の親は自分の位置を持たない）。同じなら id */
function orderOf(rank: ReadonlyMap<string, number>, kids: ReadonlyMap<string, readonly string[]>) {
  const best = new Map<string, number>();
  const bestOf = (id: string): number => {
    const known = best.get(id);
    if (known !== undefined) return known;
    let v = rank.get(id) ?? Infinity;
    for (const k of kids.get(id) ?? []) v = Math.min(v, bestOf(k));
    best.set(id, v);
    return v;
  };
  return (a: string, b: string): number => bestOf(a) - bestOf(b) || (a < b ? -1 : 1);
}

/** 行の木。items は一覧の口の答え（答えの順）、ctxParents は ids で読んだ親。
 *  plain：ids で読んだ親を普通の行として出す（薄くしない・選べる）。絞り込みが無く上限で切れた先の親に使う。件数（hits）は答えの行のまま */
export function treeOf(items: readonly ListItem[], ctxParents: readonly ListItem[] = [], plain = false): ListTree {
  const pool = poolOf(items, ctxParents);
  const order = shownOf(pool);
  const parent = parentsOf(order, pool.rowOf);
  const { kids, roots } = kidsOf(order, parent);
  const byBest = orderOf(pool.rank, kids);
  const rows: TreeRow[] = [];
  const parents: string[] = [];
  const walk = (id: string, depth: number) => {
    const children = [...(kids.get(id) ?? [])].sort(byBest);
    if (children.length > 0) parents.push(id);
    const ctx = !plain && !pool.own.has(id);
    rows.push({ row: pool.rowOf(id)!, id, depth, parentId: parent.get(id) ?? null, kids: children, ctx });
    for (const k of children) walk(k, depth + 1);
  };
  for (const id of [...roots].sort(byBest)) walk(id, 0);
  return { rows, hits: pool.own.size, ctx: rows.filter((r) => r.ctx).length, parents };
}

/** 一覧の口の答えの親のうち、手元に無い物（ids で読む親の id・重なりなし） */
export function missingParentIds(rows: readonly ListItem[], have: ReadonlySet<string>): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    const p = parentIdOf(r);
    if (p && !have.has(p)) out.add(p);
  }
  return [...out];
}

/** 描く行：閉じた親（closed）の子孫を外す */
export function visibleRows(tree: ListTree, closed: ReadonlySet<string>): TreeRow[] {
  const hidden = new Set<string>();
  const out: TreeRow[] = [];
  for (const r of tree.rows) {
    if (r.parentId !== null && (hidden.has(r.parentId) || closed.has(r.parentId))) {
      hidden.add(r.id);
      continue;
    }
    out.push(r);
  }
  return out;
}

/** その行の祖先の id（近い順）。行が木に無ければ空 */
export function ancestorsOf(tree: ListTree, id: string): string[] {
  const byId = new Map(tree.rows.map((r) => [r.id, r]));
  const out: string[] = [];
  for (let p = byId.get(id)?.parentId ?? null; p !== null; p = byId.get(p)?.parentId ?? null) out.push(p);
  return out;
}

/** 字下げの段（INDENT_MAX で止める） */
export const indentOf = (depth: number): number => Math.min(depth, INDENT_MAX);
/** 字下げで表せない深さの行に書く字（4 段目から）。表せる段は空 */
export const deepLabelOf = (depth: number): string => (depth > INDENT_MAX ? `${depth + 1} 段目` : "");
/** 2・3 段目の行の読み上げの字（見た目は字下げが伝える。4 段目からは deepLabelOf の字が見えるので空） */
export const levelLabelOf = (depth: number): string => (depth >= 1 && depth <= INDENT_MAX ? `${depth + 1} 段目` : "");
/** つまみの名前（読み上げ） */
export const toggleLabelOf = (number: string, kids: number, open: boolean): string =>
  `${number} の子 ${kids} 件を${open ? "閉じる" : "開く"}`;

/** 表の上の件数の字。main は条件に合う数、extra は絞り込みの外の親の数（無ければ空・スマホでは出さない） */
export function countTextOf(tree: ListTree, capped: boolean): { main: string; extra: string } {
  const n = tree.hits.toLocaleString("ja-JP");
  return {
    main: capped ? `${n} 件まで（続きは出していません）` : `${n} 件`,
    extra: tree.ctx > 0 ? `（ほかに絞り込みの外の親 ${tree.ctx.toLocaleString("ja-JP")} 件）` : "",
  };
}
