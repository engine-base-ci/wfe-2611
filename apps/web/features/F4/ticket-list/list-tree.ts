// チケットの一覧の親子の木（K-1594・K-1675・下絵 tickets-list-tree）。どれも純関数（口を呼ばない・時計を読まない）。
//   行の順・段・親・子の数・絞り込みの外の親かは、口（listTickets の tree=true）の答えの tree の欄をそのまま使う（画面で並べ直さない・K-1675）。
//     子の数（kids）は、まだ届いていない子も含む数。親がまだ手元に無い行も落とさず、答えの段のまま出す。
//     tree の欄の無い行（画面が先に新しくなり、口がまだ前の物のとき）は、一番上の段の行として出す。
//   重なり：続きを読む間に動いた行は 2 回来ることがある。同じ id は 1 行にし、後から来た値を後から来た所に置く（mergeRows）。
//   段：depth は木の上の段（一番上が 0）。字下げは 2 段で止め（INDENT_MAX）、それより深い行は 2 段の位置に置いて「n 段目」と書く。
//   開け閉め（Fold）：基本（全部開く／全部閉じる）と、そこから 1 つずつ替えた親。「すべて閉じる」の後に届いた親も閉じたまま。
//     閉じた親の子孫は描かない（visibleRows）。手元に無い親は閉じたことにしない（開けるつまみが無い）
import type { ListItem } from "./use-ticket-list";

/** 続けて読むとき・読み直すときの 1 回の件数（口の上限） */
export const TREE_PAGE_SIZE = 100;
/** 字下げを止める段（0 はじまり・親 0 → 子 1 → 孫 2） */
export const INDENT_MAX = 2;
/** 絞り込みの外の親の札の字と、指を置いたときの一言 */
export const LIST_CTX_LABEL = "絞り込みの外";
export const LIST_CTX_HINT = "絞り込みの外の親。条件に合う子があるので出しています";

/** 木の 1 行（口の答えの順） */
export interface TreeRow {
  row: ListItem;
  id: string;
  /** 木の上の段（一番上が 0） */
  depth: number;
  /** 木の上の親の id（一番上の段は null。まだ手元に無いこともある） */
  parentId: string | null;
  /** すぐ下の子の数（まだ届いていない子も含む） */
  kids: number;
  /** 手元に在る最初の子の id（無ければ null・つまみの aria-controls が指す） */
  firstKid: string | null;
  /** 絞り込みの外の親 */
  ctx: boolean;
}

export interface ListTree {
  /** 全部開いたときの行（親 → 子 → 孫の順） */
  rows: readonly TreeRow[];
  /** 手元の行のうち、絞り込みに合う数（絞り込みの外の親は数えない） */
  hits: number;
  /** 子のある行の id（開け閉めできる行） */
  parents: readonly string[];
}

/** 口の答えの件数（meta.tree）。まだ返していない分も数えた数 */
export interface TreeTotals {
  /** 絞り込みに合う全部の数。答えに無ければ null */
  total: number | null;
  /** 絞り込みの外の親の数 */
  contextTotal: number;
}

const countOf = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

/** 答えの meta から件数を読む */
export function totalsOf(meta: Readonly<Record<string, unknown>>): TreeTotals {
  const t = meta["tree"];
  if (typeof t !== "object" || t === null) return { total: null, contextTotal: 0 };
  const rec = t as Record<string, unknown>;
  return { total: countOf(rec["total"]), contextTotal: countOf(rec["context_total"]) ?? 0 };
}

/** 手元の行に続きの行を足す。同じ id は 1 行にし、後から来た値を後から来た所に置く */
export function mergeRows<T extends { id: string }>(have: readonly T[], more: readonly T[]): T[] {
  const out = new Map<string, T>();
  for (const r of [...have, ...more]) {
    out.delete(r.id);
    out.set(r.id, r);
  }
  return [...out.values()];
}

/** 口の答えの行（木の並び）から、描く行の組を作る。並べ直さない */
export function treeFrom(items: readonly ListItem[]): ListTree {
  const firstKid = new Map<string, string>();
  for (const r of items) {
    const p = r.tree?.parent_id;
    if (p && !firstKid.has(p)) firstKid.set(p, r.id);
  }
  const rows = items.map((row): TreeRow => ({
    row,
    id: row.id,
    depth: row.tree?.depth ?? 0,
    parentId: row.tree?.parent_id ?? null,
    kids: row.tree?.child_count ?? 0,
    firstKid: firstKid.get(row.id) ?? null,
    ctx: row.tree?.context === true,
  }));
  return {
    rows,
    hits: rows.filter((r) => !r.ctx).length,
    parents: rows.filter((r) => r.kids > 0).map((r) => r.id),
  };
}

/** 開け閉めの形：base は全部の親の基本・flipped は基本と逆にした親 */
export interface Fold {
  base: "open" | "closed";
  flipped: ReadonlySet<string>;
}
export const ALL_OPEN: Fold = { base: "open", flipped: new Set() };
export const ALL_CLOSED: Fold = { base: "closed", flipped: new Set() };

export const isOpenIn = (fold: Fold, id: string): boolean => (fold.base === "open") !== fold.flipped.has(id);
/** 親を開く・閉じる（もうその形なら同じ組を返す） */
export function foldWith(fold: Fold, ids: readonly string[], open: boolean): Fold {
  const change = ids.filter((id) => isOpenIn(fold, id) !== open);
  if (change.length === 0) return fold;
  const flipped = new Set(fold.flipped);
  for (const id of change) if (!flipped.delete(id)) flipped.add(id);
  return { ...fold, flipped };
}
/** 手元の行のうち、閉じている親の id */
export const closedIn = (tree: ListTree, fold: Fold): ReadonlySet<string> =>
  new Set(tree.parents.filter((id) => !isOpenIn(fold, id)));

/** 親子の印だけを見る行（一覧の行・ガントの行） */
interface Linked {
  id: string;
  /** 木の上の親の id（一番上の段は null。まだ手元に無いこともある） */
  parentId: string | null;
}
/** 見える行：閉じた親（closed）の子孫を外す。行の順に頼らず、手元に在る祖先をたどって決める（一覧とガントが使う） */
export function visibleOf<T extends Linked>(rows: readonly T[], closed: ReadonlySet<string>): T[] {
  if (closed.size === 0) return [...rows];
  const byId = new Map(rows.map((r) => [r.id, r]));
  return rows.filter((r) => !upFrom(byId, r).some((id) => closed.has(id)));
}
/** 描く行 */
export const visibleRows = (tree: ListTree, closed: ReadonlySet<string>): TreeRow[] => visibleOf(tree.rows, closed);

/** 手元に在る祖先の id（近い順）。輪は止める */
function upFrom<T extends Linked>(byId: ReadonlyMap<string, T>, row: T | undefined): string[] {
  const out: string[] = [];
  let p = row?.parentId ?? null;
  while (p !== null && p !== row?.id && byId.has(p) && !out.includes(p)) {
    out.push(p);
    p = byId.get(p)?.parentId ?? null;
  }
  return out;
}

/** その行の、手元に在る祖先の id（近い順）。行が木に無ければ空 */
export function ancestorsOf(tree: ListTree, id: string): string[] {
  const byId = new Map(tree.rows.map((r) => [r.id, r]));
  return upFrom(byId, byId.get(id));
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

const jaCount = (n: number): string => n.toLocaleString("ja-JP");

/** 表の上の件数の字。main は続きがある間「2,000 件中 50 件を表示」、全部出したら「2,000 件」。extra は絞り込みの外の親の数（無ければ空・スマホでは出さない）。
 *  hits は手元の行のうち絞り込みに合う数・more は続きがあるか。全部の数が答えに無いとき（tree の欄の無い答え）は手元の数だけを書く */
export function countTextOf(hits: number, totals: TreeTotals, more: boolean): { main: string; extra: string } {
  const { total, contextTotal } = totals;
  const extra = contextTotal > 0 ? `（ほかに絞り込みの外の親 ${jaCount(contextTotal)} 件）` : "";
  if (total === null) return { main: more ? `${jaCount(hits)} 件を表示` : `${jaCount(hits)} 件`, extra };
  return { main: more ? `${jaCount(total)} 件中 ${jaCount(hits)} 件を表示` : `${jaCount(total)} 件`, extra };
}
