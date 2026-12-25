// K-1675 の試験が正しい答えとして使う、前の画面の木（K-1594 の treeOf）。画面は口の木の並びをそのまま出すようになり、画面の側からは消した。
//   apps/api/src の木（tree.ts）とは別に書かれた作りなので、比べる相手として試験の中に残す（製品のコードからは読まない）。どれも純関数。
//   行：一覧の口の答え（items・絞り込みに合う行・答えの順）と、ids で読んだ親（ctxParents・絞り込みの外の親）。
//   親：行の parent_ticket_id が答えか ids の行に在ればその下。どこにも無い親（見えない親）はたどらず、子を一番上の段に出す。
//   並び：同じ親の子どうし・一番上の段どうしを、口の並び（答えの順）で並べる。親の位置は「その親と、出ている子孫の中で一番先に来る行」の位置。
//     絞り込みの外の親は自分の位置を持たず、子孫の位置だけで置く。
//   輪になった親は、輪の中で一番先に来る行の親を切って一番上の段に出す。

/** 祖先をたどる段の上限（絞り込みの外の親は合う行から 4 つ上まで） */
const DEPTH_MAX = 5;

/** 木が読む行の欄 */
export interface ScreenRow {
  id: string;
  parent_ticket_id?: string | null;
}
/** 木の 1 行（並べた順） */
export interface ScreenTreeRow {
  id: string;
  /** 木の上の段（一番上が 0） */
  depth: number;
  /** 木の上の親の id（一番上の段は null） */
  parentId: string | null;
  /** すぐ下の子の id（並べた順） */
  kids: readonly string[];
  /** 絞り込みの外の親 */
  ctx: boolean;
}
export interface ScreenTree {
  /** 全部開いたときの行（親 → 子 → 孫の順） */
  rows: readonly ScreenTreeRow[];
  /** 絞り込みに合う行の数 */
  hits: number;
  /** 絞り込みの外の親の数 */
  ctx: number;
}

const parentIdOf = (r: ScreenRow | undefined): string => r?.parent_ticket_id ?? "";

/** 行の組（答えの行・ids で読んだ親・答えの順の位置） */
interface Pool {
  /** 答えの行（同じ id は先の行だけ） */
  own: Map<string, ScreenRow>;
  /** 答えの順（位置） */
  rank: Map<string, number>;
  rowOf: (id: string) => ScreenRow | undefined;
}

function poolOf(items: readonly ScreenRow[], ctxParents: readonly ScreenRow[]): Pool {
  const own = new Map<string, ScreenRow>();
  const rank = new Map<string, number>();
  items.forEach((r, i) => {
    if (own.has(r.id)) return;
    own.set(r.id, r);
    rank.set(r.id, i);
  });
  const ctxAll = new Map<string, ScreenRow>();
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
 */
export function treeOf(items: readonly ScreenRow[], ctxParents: readonly ScreenRow[] = []): ScreenTree {
  const pool = poolOf(items, ctxParents);
  const order = shownOf(pool);
  const parent = parentsOf(order, pool.rowOf);
  const { kids, roots } = kidsOf(order, parent);
  const byBest = orderOf(pool.rank, kids);
  const rows: ScreenTreeRow[] = [];
  const walk = (id: string, depth: number) => {
    const children = [...(kids.get(id) ?? [])].sort(byBest);
    const ctx = !pool.own.has(id);
    rows.push({ id, depth, parentId: parent.get(id) ?? null, kids: children, ctx });
    for (const k of children) walk(k, depth + 1);
  };
  for (const id of [...roots].sort(byBest)) walk(id, 0);
  return { rows, hits: pool.own.size, ctx: rows.filter((r) => r.ctx).length };
}
