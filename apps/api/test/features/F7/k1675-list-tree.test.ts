// K-1675「チケットの木の一覧を、API が木の並びで少しずつ返す」の純粋な関数の試験（DB なし）。
// テストの名前の頭の行 ID（K1675-UN-…）は 11_tickets/K-1675.md の表の行に 1 対 1 で結ぶ。
//
// 見ること：features/F4/ticket-list/tree.ts の木（buildTree）が、画面の木（apps/web の treeOf・K-1594）と同じ並び・段・子の数・件数になる。
//   続きの鍵（encodeTreeCursor・decodeTreeCursor・pageOf）で、どこで切っても抜けも重なりも無い。途中で動いた時の決まり。
import { describe, expect, it } from "vitest";
import {
  buildTree,
  decodeTreeCursor,
  encodeTreeCursor,
  pageOf,
  type Bone,
  type Tree,
} from "../../../src/features/F4/ticket-list/tree.js";
import { treeOf } from "../../../../web/features/F4/ticket-list/list-tree.js";

type WebItem = Parameters<typeof treeOf>[0][number];

/** 番号から uuid（番号の順と id の順が同じ） */
const uid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
/** 絞り込みに合う行（k0 は並びの主の値・小さいほど先・null は日の無い物） */
const own = (n: number, k0: number | null, parent: number | null = null, k1 = 0): Bone => ({
  id: uid(n),
  parentId: parent === null ? null : uid(parent),
  context: false,
  k0,
  k1,
});
/** 絞り込みの外の親 */
const ctx = (n: number, parent: number | null = null): Bone => ({
  id: uid(n),
  parentId: parent === null ? null : uid(parent),
  context: true,
  k0: null,
  k1: 0,
});
const num = (id: string) => parseInt(id.slice(-12), 16);
const shape = (t: Tree) => t.rows.map((r) => `${num(r.id)}:${r.depth}${r.context ? "*" : ""}`);

/** 口の並び（主の値の近い順・無い物は最後 → 更新の新しい順 → id） */
const inOrder = (bones: readonly Bone[]): Bone[] =>
  bones
    .filter((b) => !b.context)
    .sort((a, b) => (a.k0 ?? Infinity) - (b.k0 ?? Infinity) || b.k1 - a.k1 || (a.id < b.id ? -1 : 1));
const item = (b: Bone): WebItem => ({ id: b.id, parent_ticket_id: b.parentId }) as unknown as WebItem;
/** 画面の木（treeOf）の答えを、口の行の形にそろえる */
function webTree(bones: readonly Bone[]) {
  const t = treeOf(inOrder(bones).map(item), bones.filter((b) => b.context).map(item));
  return {
    rows: t.rows.map((r) => ({
      id: r.id,
      parentId: r.parentId,
      depth: r.depth,
      childCount: r.kids.length,
      context: r.ctx,
    })),
    total: t.hits,
    contextTotal: t.ctx,
  };
}
const apiTree = (t: Tree) => ({
  rows: t.rows.map(({ id, parentId, depth, childCount, context }) => ({ id, parentId, depth, childCount, context })),
  total: t.total,
  contextTotal: t.contextTotal,
});

/** 種つきの乱数（同じ種なら同じ組） */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}
/** 組を 1 つ作る：n 行・親は手前の行か無し（loops なら後ろの行も＝輪になる）・主の値は重なる・見えない親も混ぜる・一部を絞り込みの外の親に */
function family(seed: number, n: number, loops: boolean): Bone[] {
  const rnd = random(seed);
  const all = Array.from({ length: n }, (_, i): Bone => {
    const r = rnd();
    const to = Math.floor(rnd() * (loops ? n : i));
    const parent = r < 0.3 || to === i ? null : r > 0.95 ? 9000 + i : to; // 9000 からは見えない親
    return own(i, rnd() < 0.2 ? null : Math.floor(rnd() * 6), parent, Math.floor(rnd() * 3));
  });
  const hit = new Set(all.filter(() => rnd() < 0.6).map((b) => b.id));
  const byId = new Map(all.map((b) => [b.id, b]));
  // 絞り込みの外の親：合う行から 4 つ上まで（画面の DEPTH_MAX と同じ）
  const up = new Set<string>();
  for (const id of hit) {
    let p = byId.get(id)!.parentId;
    for (let k = 1; p !== null && k < 5 && byId.has(p) && !hit.has(p); k += 1) {
      up.add(p);
      p = byId.get(p)!.parentId;
    }
  }
  return all.flatMap((b) => (hit.has(b.id) ? [b] : up.has(b.id) ? [{ ...b, context: true, k0: null, k1: 0 }] : []));
}
/** 切り目ごとに鍵を文字にして続きを読む */
function readAll(t: Tree, limit: number): string[] {
  const out: string[] = [];
  let cursor: string | null = null;
  for (let i = 0; i <= t.rows.length; i += 1) {
    const c = cursor === null ? null : decodeTreeCursor(cursor, "all", "due_on");
    if (cursor !== null) expect(c, "自分の出した鍵が読めない").not.toBeNull();
    const p = pageOf(t, c, limit);
    out.push(...p.rows.map((r) => r.id));
    if (!p.more) return out;
    cursor = encodeTreeCursor(t, p.rows[p.rows.length - 1]!, "all", "due_on");
  }
  throw new Error("続きが終わらない");
}
/** その行まで読んだ鍵 */
const cursorAt = (t: Tree, n: number) =>
  decodeTreeCursor(
    encodeTreeCursor(
      t,
      t.rows.find((r) => r.id === uid(n))!,
      "all",
      "due_on",
    ),
    "all",
    "due_on",
  )!;
const rest = (t: Tree, c: ReturnType<typeof cursorAt>) => pageOf(t, c, 100).rows.map((r) => num(r.id));

describe("K-1675 木の並び（画面の treeOf と同じ）", () => {
  it("K1675-UN-001 親 → 子 → 孫・親の位置は自分と子孫の中で一番先の行・絞り込みの外の親は自分の位置を持たない・見えない親の子は一番上・子の数と件数", () => {
    const t = buildTree([own(1, 5), own(2, 1, 1), own(3, 3), own(4, 2, 7), ctx(7), own(5, 4, 8), own(6, 9, 2)], "asc");
    expect(shape(t)).toEqual(["1:0", "2:1", "6:2", "7:0*", "4:1", "3:0", "5:0"]);
    expect(t.rows.map((r) => r.childCount)).toEqual([1, 1, 0, 1, 0, 0, 0]);
    expect(t.rows[6]!.parentId).toBeNull(); // 8 は見えない親
    expect([t.total, t.contextTotal]).toEqual([6, 1]);
  });

  it("K1675-UN-002 種を変えた 300 組（同じ値・日の無い行・見えない親・絞り込みの外の親・輪）で、並び・段・親・子の数・件数が画面の treeOf と同じ", () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const bones = family(seed, 40, seed % 3 === 0);
      expect(apiTree(buildTree(bones, "asc")), `種 ${seed}`).toEqual(webTree(bones));
    }
  });

  it("K1675-UN-003 輪：一番先の行の親を切る。輪がぜんぶ絞り込みの外の親でも止まり、treeOf と同じ", () => {
    const loop = [own(1, 3, 2), own(2, 1, 3), own(3, 2, 1)];
    expect(shape(buildTree(loop, "asc"))).toEqual(["2:0", "1:1", "3:2"]);
    const outside = [own(5, 1, 7), ctx(6, 7), ctx(7, 6)];
    expect(apiTree(buildTree(outside, "asc"))).toEqual(webTree(outside));
  });

  it("K1675-UN-004 深い段（7 段の並び）でも段と並びが treeOf と同じ。新しい順（desc）では大きい値が先・日の無い行は最後", () => {
    const deep = Array.from({ length: 7 }, (_, i) => own(i + 1, 9 - i, i === 0 ? null : i));
    expect(apiTree(buildTree(deep, "asc"))).toEqual(webTree(deep));
    expect(buildTree(deep, "asc").rows.map((r) => r.depth)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(shape(buildTree([own(1, 1), own(2, 8), own(3, null)], "desc"))).toEqual(["2:0", "1:0", "3:0"]);
  });
});

describe("K-1675 続きの鍵", () => {
  it("K1675-UN-005 どこで切っても（1・2・3・7 行ずつ）、続けて読むと全部の行が 1 回ずつ同じ順で出る（60 組・輪と深い段も）", () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const t = buildTree(family(seed, 40, seed % 3 === 0), "asc");
      for (const limit of [1, 2, 3, 7]) {
        expect(readAll(t, limit), `種 ${seed}・${limit} 行ずつ`).toEqual(t.rows.map((r) => r.id));
      }
    }
  });

  it("K1675-UN-006 鍵の形：深い段でも base64url の 200 字まで。壊れた鍵・切れた鍵・別の view や並びの鍵・平らな一覧の鍵は null", () => {
    const deep = buildTree(
      Array.from({ length: 7 }, (_, i) => own(i + 1, 1_800_000_000_000_000 + i, i === 0 ? null : i)),
      "asc",
    );
    const key = encodeTreeCursor(deep, deep.rows[6]!, "all", "created_at");
    expect(key).toMatch(/^[A-Za-z0-9_-]{1,200}$/);
    expect(decodeTreeCursor(key, "all", "created_at")).not.toBeNull();
    expect(decodeTreeCursor(key, "mine", "created_at")).toBeNull();
    expect(decodeTreeCursor(key, "all", "updated_at")).toBeNull();
    expect(decodeTreeCursor(key.slice(0, -4), "all", "created_at")).toBeNull();
    const flat = Buffer.from(JSON.stringify(["all", "created_at", "2026-12-01T00:00:00Z", uid(1)])).toString(
      "base64url",
    );
    for (const bad of ["abc", "0", flat]) expect(decodeTreeCursor(bad, "all", "created_at"), bad).toBeNull();
  });

  it("K1675-UN-007 途中で足された・ほかの組が動いた：まだ返していない所に入った行は 1 回出る・返した所に入った行は出ない・ほかの行は抜けも重なりも無い", () => {
    const base = [own(1, 1), own(2, 2, 1), own(3, 3, 1), own(4, 5), own(5, 7)];
    const c = cursorAt(buildTree(base, "asc"), 2);
    expect(rest(buildTree([...base, own(9, 6)], "asc"), c)).toEqual([3, 4, 9, 5]);
    expect(rest(buildTree([...base, own(9, 0)], "asc"), c)).toEqual([3, 4, 5]);
    expect(
      rest(
        buildTree(
          base.map((b) => (b.id === uid(5) ? { ...b, k0: 4 } : b)),
          "asc",
        ),
        c,
      ),
    ).toEqual([3, 5, 4]);
  });

  it("K1675-UN-008 読んでいる組の位置が替わっても（組の一番先の行の値が動いた）、組の残りは抜けず、返した行は 2 回出ない", () => {
    const base = [own(1, 3), own(2, 4, 1), own(3, 5, 1), own(4, 6), own(5, 8)];
    const c = cursorAt(buildTree(base, "asc"), 2);
    const later = base.map((b) => (b.id === uid(1) ? { ...b, k0: 7 } : b));
    expect(rest(buildTree(later, "asc"), c)).toEqual([3, 4, 5]);
    const earlier = base.map((b) => (b.id === uid(3) ? { ...b, k0: 1 } : b)); // 3 は返した所（2 より前）へ動いた
    expect(rest(buildTree(earlier, "asc"), c)).toEqual([4, 5]);
  });

  it("K1675-UN-009 最後に返した行が消えた・動いた：残りから続く（最後に返した行は 2 回出ない・組の残りも次の組も抜けない）", () => {
    const base = [own(1, 1), own(2, 2, 1), own(3, 3, 1), own(6, 4, 1), own(4, 5), own(5, 7)];
    const c = cursorAt(buildTree(base, "asc"), 3);
    expect(
      rest(
        buildTree(
          base.filter((b) => b.id !== uid(3)),
          "asc",
        ),
        c,
      ),
    ).toEqual([6, 4, 5]);
    // 同じ組の後ろへ動いた：3 は出直さない
    expect(
      rest(
        buildTree(
          base.map((b) => (b.id === uid(3) ? { ...b, k0: 9 } : b)),
          "asc",
        ),
        c,
      ),
    ).toEqual([6, 4, 5]);
    // 組の外（一番上）へ出た：3 は出直さない
    expect(
      rest(
        buildTree(
          base.map((b) => (b.id === uid(3) ? { ...b, parentId: null } : b)),
          "asc",
        ),
        c,
      ),
    ).toEqual([6, 4, 5]);
    // 親だけを返した所で親が消えた：子は一番上の行として全部出る
    const top = cursorAt(buildTree(base, "asc"), 1);
    expect(
      rest(
        buildTree(
          base.filter((b) => b.id !== uid(1)),
          "asc",
        ),
        top,
      ),
    ).toEqual([2, 3, 6, 4, 5]);
  });
});
