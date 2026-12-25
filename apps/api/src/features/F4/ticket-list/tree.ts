// チケットの一覧を木の並びで返すときの木と続きの鍵（K-1675・listTickets の tree=true。ガントの gantt=true も同じ木と鍵を使う・K-1678・gantt.ts）。DB に触らない純粋な関数だけ。
//   入る物（Bone）：絞り込みに合う行（id・親・並びの値）と、絞り込みの外の親（id・親だけ）。hooks.ts の BONES の文が読む。
//   木の決まりは K-1594 の画面の木と同じ（前の画面の作りは試験 apps/api/test/features/F7/screen-tree.ts に在り、比べている）：
//     親：出ている行の中に在る親の下に置く。どこにも無い親（見えない親）はたどらず、子を一番上の段に出す。
//     並び：同じ親の子どうし・一番上の段どうしを「その行と出ている子孫の中で一番先に来る行」の位置で並べる。絞り込みの外の親は自分の位置を持たない。
//     輪になった親は、輪の中で一番先に来る行の親を切る。
//   続きの鍵：最後に返した行までの道（一番上・2 段目・最後の行の 3 か所）の、行の id と位置の値。続きを読むたびに今の木を作り直し、
//     道の行がまだ在れば「その中の続き」、道から分かれる行は覚えた位置より後ろかどうかで決める（何件目かは覚えないので、前の方で増えても減ってもずれない）
import type { SortKey, View } from "./query.js";

/** 絞り込みの外の親を、合う行から何段上までたどるか（画面の DEPTH_MAX 5 と同じ：5 段目の手前まで） */
export const CONTEXT_UP_MAX = 4;

/** 木を作る前の 1 行。k0 は並びの主の値（日付は日の数・時刻は 100 万分の 1 秒・日の無い物と絞り込みの外の親は null）、
 *  k1 は同じ値のときに比べる更新の時刻（更新の順のときは 0） */
export interface Bone {
  id: string;
  parentId: string | null;
  context: boolean;
  k0: number | null;
  k1: number;
}
export type Dir = "asc" | "desc";
/** 木の並びの名前（続きの鍵に入る）：一覧の sort か、ガントの決まった並び（K-1678・sort は見ない） */
export type TreeOrder = SortKey | "gantt";
/** 並びの位置：主の値（無い物は Infinity＝どちらの向きでも最後）・更新の時刻・id */
interface Key {
  k0: number;
  k1: number;
  id: string;
}
export interface TreeRow {
  id: string;
  /** 木の上の親（一番上の段は null） */
  parentId: string | null;
  /** 木の上の段（一番上が 0） */
  depth: number;
  /** 出ている直の子の数 */
  childCount: number;
  /** 絞り込みの外の親 */
  context: boolean;
  /** 組の位置：自分と出ている子孫の中で一番先に来る行の位置 */
  key: Key;
}
export interface Tree {
  dir: Dir;
  /** 全部開いたときの行（親 → 子 → 孫の順） */
  rows: readonly TreeRow[];
  byId: ReadonlyMap<string, TreeRow>;
  /** 絞り込みに合う行の数 */
  total: number;
  /** 絞り込みの外の親の数 */
  contextTotal: number;
}

const idOrder = (a: string, b: string): number => (a === b ? 0 : a < b ? -1 : 1);
/** 位置の比べ：口の並び（SORTS の order by）と同じ。主の値 → 更新の新しい順 → id */
function compareKeys(a: Key, b: Key, dir: Dir): number {
  if (a.k0 !== b.k0) {
    if (a.k0 === Infinity) return 1;
    if (b.k0 === Infinity) return -1;
    return dir === "asc" ? a.k0 - b.k0 : b.k0 - a.k0;
  }
  return a.k1 !== b.k1 ? b.k1 - a.k1 : idOrder(a.id, b.id);
}
const keyOf = (b: Bone): Key => ({ k0: b.k0 ?? Infinity, k1: b.k1, id: b.id });
/** 出ている子孫に合う行が 1 つも無い親（輪を切った残り）の位置：日の無い行よりも後ろ */
const lastKey = (id: string): Key => ({ k0: Infinity, k1: -Infinity, id });

/** 木の上の親（出ている行の中に在るときだけ）。輪は、輪の中で一番先に来る行の親を切る */
function parentsOf(order: readonly Bone[]): Map<string, string> {
  const shown = new Set(order.map((b) => b.id));
  const parent = new Map<string, string>();
  for (const { id, parentId } of order)
    if (parentId && parentId !== id && shown.has(parentId)) parent.set(id, parentId);
  for (const { id } of order) {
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

/** 組の位置：先に来る行から順に、自分と祖先に位置を付ける（もう付いている祖先は、もっと先の行が付けた物） */
function bestOf(own: readonly Bone[], parent: ReadonlyMap<string, string>): Map<string, Key> {
  const best = new Map<string, Key>();
  for (const b of own) {
    const key = keyOf(b);
    for (let id: string | undefined = b.id; id && !best.has(id); id = parent.get(id)) best.set(id, key);
  }
  return best;
}

export function buildTree(bones: readonly Bone[], dir: Dir): Tree {
  const own = bones.filter((b) => !b.context).sort((a, b) => compareKeys(keyOf(a), keyOf(b), dir));
  const context = bones.filter((b) => b.context).sort((a, b) => idOrder(a.id, b.id));
  const order = [...own, ...context];
  const parent = parentsOf(order);
  const best = bestOf(own, parent);
  const keyAt = (id: string): Key => best.get(id) ?? lastKey(id);
  const kids = new Map<string | null, Bone[]>();
  for (const b of order) {
    const p = parent.get(b.id) ?? null;
    const list = kids.get(p);
    if (list) list.push(b);
    else kids.set(p, [b]);
  }
  for (const list of kids.values()) list.sort((a, b) => compareKeys(keyAt(a.id), keyAt(b.id), dir));
  const rows: TreeRow[] = [];
  // 深さ優先（再帰にしない）：後ろの行から積み、先の行から取り出す
  const stack = (kids.get(null) ?? []).map((bone) => ({ bone, depth: 0 })).reverse();
  for (let at = stack.pop(); at; at = stack.pop()) {
    const { bone, depth } = at;
    const children = kids.get(bone.id) ?? [];
    rows.push({
      id: bone.id,
      parentId: parent.get(bone.id) ?? null,
      depth,
      childCount: children.length,
      context: bone.context,
      key: keyAt(bone.id),
    });
    for (let i = children.length - 1; i >= 0; i -= 1) stack.push({ bone: children[i]!, depth: depth + 1 });
  }
  return { dir, rows, byId: new Map(rows.map((r) => [r.id, r])), total: own.length, contextTotal: context.length };
}

/** 一番上の段からその行までの道（その行を含む） */
function pathOf(tree: Tree, row: TreeRow): TreeRow[] {
  const path: TreeRow[] = [];
  for (let r: TreeRow | undefined = row; r; r = r.parentId ? tree.byId.get(r.parentId) : undefined) path.unshift(r);
  return path;
}

/** 鍵が覚える道の 1 か所：その段に在った行と、その組の位置 */
interface Step {
  id: string;
  key: Key;
}
/** 続きの鍵の中身：最後に返した行の段と、道のうち覚えた所（段 → 行と位置。最後の段が最後に返した行） */
export interface TreeCursor {
  depth: number;
  steps: ReadonlyMap<number, Step>;
}

// ── 鍵の字：[印 1・view と並び 1・段 1・覚えた所ごとに（主の値 8・更新 8・位置の行の id 16・行の id 16）]。
//    3 か所で 147 バイト＝base64url の 196 字（契約と入口の「1〜200 字」に収まる）。JSON の鍵（平らな一覧）とは頭の字で見分ける ──
const MARK = 0x54;
const HEAD = 3;
const STEP = 48;
/** 並びの番号（鍵に入る。足すときは後ろに・前の番号は変えない） */
const SORT_CODE: Readonly<Record<TreeOrder, number>> = {
  due_on: 0,
  due_on_desc: 1,
  start_on: 2,
  updated_at: 3,
  created_at: 4,
  gantt: 5,
};
const kindCode = (view: View, sort: TreeOrder): number => (view === "mine" ? 0x10 : 0x20) + SORT_CODE[sort];
/** 覚える段：一番上・2 段目・最後の行（チケットの親子は 3 段までなので、ふつうは道の全部） */
const stepLevels = (depth: number): number[] => [...new Set([0, Math.min(1, depth), depth])];
const idBytes = (id: string): Buffer => Buffer.from(id.replaceAll("-", ""), "hex");
const idText = (b: Buffer): string => b.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");

export function encodeTreeCursor(tree: Tree, last: TreeRow, view: View, sort: TreeOrder): string {
  const path = pathOf(tree, last);
  const parts = stepLevels(last.depth).map((level) => {
    const { id, key } = path[level]!;
    const values = Buffer.alloc(16);
    values.writeDoubleBE(key.k0, 0);
    values.writeDoubleBE(key.k1, 8);
    return Buffer.concat([values, idBytes(key.id), idBytes(id)]);
  });
  // 段は 1 バイト。DB が 3 段までに守るので 255 を超える段は起きない（超えたら writeUInt8 が投げる＝黙って違う鍵を出さない）
  const head = Buffer.alloc(HEAD);
  head.writeUInt8(MARK, 0);
  head.writeUInt8(kindCode(view, sort), 1);
  head.writeUInt8(last.depth, 2);
  return Buffer.concat([head, ...parts]).toString("base64url");
}

/** 中身を読む。壊れた物・長さの違う物・別の view や別の並びの鍵・平らな一覧の鍵は null（呼ぶ側が 409・E-LST-001） */
export function decodeTreeCursor(s: string, view: View, sort: TreeOrder): TreeCursor | null {
  const b = Buffer.from(s, "base64url");
  if (b.length < HEAD || b.toString("base64url") !== s || b[0] !== MARK || b[1] !== kindCode(view, sort)) return null;
  const depth = b[2]!;
  const levels = stepLevels(depth);
  if (b.length !== HEAD + STEP * levels.length) return null;
  const steps = new Map<number, Step>();
  for (const [i, level] of levels.entries()) {
    const at = HEAD + STEP * i;
    const k0 = b.readDoubleBE(at);
    const k1 = b.readDoubleBE(at + 8);
    if (Number.isNaN(k0) || Number.isNaN(k1)) return null;
    const key = { k0, k1, id: idText(b.subarray(at + 16, at + 32)) };
    steps.set(level, { id: idText(b.subarray(at + 32, at + 48)), key });
  }
  return { depth, steps };
}

/** 今の木の行が、鍵より後ろ（まだ返していない）か */
function afterCursor(tree: Tree, c: TreeCursor): (row: TreeRow, index: number) => boolean {
  const lastId = c.steps.get(c.depth)!.id;
  const last = tree.byId.get(lastId);
  const lastIndex = last ? tree.rows.indexOf(last) : -1;
  const now = last ? pathOf(tree, last) : [];
  // 最後に返した行が、覚えた道のとおりの所にまだ在るか（在れば、覚えていない途中の段は今の道で補える）
  const inPlace = now.length === c.depth + 1 && [...c.steps].every(([level, s]) => now[level]!.id === s.id);
  const stepAt = (level: number): Step | undefined => c.steps.get(level) ?? (inPlace ? now[level] : undefined);
  // 最後に返した行の親が替わり、返した所より前の組に入った：その組は、今の並びで最後に返した行の後ろだけ
  const movedInto =
    last && !inPlace && compareKeys(now[0]!.key, c.steps.get(0)!.key, tree.dir) <= 0 ? now[0]!.id : null;
  return (row, index) => {
    const path = pathOf(tree, row);
    if (path.some((r) => r.id === lastId)) return row.id !== lastId; // 最後に返した行の子孫は、まだ返していない
    if (path[0]!.id === movedInto) return index > lastIndex;
    for (const [level, r] of path.entries()) {
      const step = stepAt(level);
      if (!step) return true; // 比べる物が無い（4 段より深く、最後に返した行も消えた）：抜かすより 2 回出す
      if (r.id === step.id) continue;
      const diff = compareKeys(r.key, step.key, tree.dir);
      // 同じ位置＝消えた行の子（一番先の行が同じ）。最後に返したのが消えた行そのものなら、子はまだ返していない
      return diff > 0 || (diff === 0 && level === c.depth);
    }
    return false; // 道の途中の行（最後に返した行の祖先）：返し終えている
  };
}

/** 鍵の続きの limit 行と、まだ後ろに在るか */
export function pageOf(tree: Tree, cursor: TreeCursor | null, limit: number): { rows: TreeRow[]; more: boolean } {
  const rest = cursor ? tree.rows.filter(afterCursor(tree, cursor)) : tree.rows;
  return { rows: rest.slice(0, limit), more: rest.length > limit };
}
