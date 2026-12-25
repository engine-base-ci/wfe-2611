"use client";
// 一覧の木の開け閉め（K-1594）。はじめは全部開く。閉じた親はこの画面にいる間だけ覚える（ブラウザには覚えない）。
//   帯・言葉・並べ方・グループが替わったら（resetKey が替わったら）全部開き直す（当たった行が閉じた中に隠れない）。
//   続きの行が届いても・読み直しても、開け閉めは保つ。「すべて閉じる」の後に届いた親も閉じたまま（K-1675）。
//   窓で開いている行（openId）が閉じた親の下にあれば、その親を開く（まだ手元に無い行は openId が null＝何もしない。届いたら開く）。
//   「すべて閉じる／開く」：開いている親が 1 つでもあれば「すべて閉じる」、無ければ「すべて開く」（絞り込みの外の親も同じ）
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ALL_CLOSED,
  ALL_OPEN,
  ancestorsOf,
  closedIn,
  foldWith,
  isOpenIn,
  treeFrom,
  visibleRows,
  type Fold,
  type ListTree,
  type TreeRow,
} from "./list-tree";
import type { ListItem } from "./use-ticket-list";

export interface TreeView {
  tree: ListTree;
  /** 描く行（閉じた親の子孫を外した並び） */
  rows: readonly TreeRow[];
  /** 行とつまみの id の頭（aria-controls が指す） */
  uid: string;
  isOpen: (id: string) => boolean;
  /** 親を開く（open=true）・閉じる */
  setOpen: (id: string, open: boolean) => void;
  /** 開いている親が 1 つでもある */
  anyOpen: boolean;
  /** 全部の親を開く・閉じる（まだ届いていない親も） */
  setAll: (open: boolean) => void;
  /** 行の組のうち、今の開け閉めで見える行の数（続きを読む側が、見える行が増えたかを見る） */
  visibleCount: (rows: readonly ListItem[]) => number;
}

export function useListTree(items: readonly ListItem[], resetKey: string, openId: string | null): TreeView {
  const uid = useId();
  const tree = useMemo(() => treeFrom(items), [items]);
  const [state, setState] = useState<{ key: string; fold: Fold }>({ key: resetKey, fold: ALL_OPEN });
  // 絞りが替わった後は、前の絞りで閉じた印を使わない（全部開く）
  const fold = state.key === resetKey ? state.fold : ALL_OPEN;
  const change = useCallback(
    (fn: (cur: Fold) => Fold) =>
      setState((cur) => ({ key: resetKey, fold: fn(cur.key === resetKey ? cur.fold : ALL_OPEN) })),
    [resetKey],
  );
  const setOpen = useCallback((id: string, open: boolean) => change((cur) => foldWith(cur, [id], open)), [change]);
  const setAll = useCallback((open: boolean) => change(() => (open ? ALL_OPEN : ALL_CLOSED)), [change]);
  // 窓で開いている行が閉じた親の下にあれば、その親（祖先）を開く。窓の行が替わった・手元に届いたときの 1 回だけ
  //   （後から閉じ直すのは妨げない。続きの行が届いて木が替わっても開き直さない）
  const revealed = useRef<string | null>(null);
  useEffect(() => {
    if (revealed.current === openId) return;
    revealed.current = openId;
    if (openId === null) return;
    const up = ancestorsOf(tree, openId);
    if (up.length > 0) change((cur) => foldWith(cur, up, true));
  }, [openId, tree, change]);
  const rows = useMemo(() => visibleRows(tree, closedIn(tree, fold)), [tree, fold]);
  const isOpen = useCallback((id: string) => isOpenIn(fold, id), [fold]);
  const anyOpen = tree.parents.some((id) => isOpenIn(fold, id));
  /** 今の開け閉め（続きを読んでいる間に開け閉めしても、今の形で数える） */
  const foldNow = useRef<Fold>(fold);
  useEffect(() => {
    foldNow.current = fold;
  }, [fold]);
  const visibleCount = useCallback((list: readonly ListItem[]) => {
    const t = treeFrom(list);
    return visibleRows(t, closedIn(t, foldNow.current)).length;
  }, []);
  return { tree, rows, uid, isOpen, setOpen, anyOpen, setAll, visibleCount };
}
