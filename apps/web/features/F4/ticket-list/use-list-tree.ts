"use client";
// 一覧の木の開け閉め（K-1594）。はじめは全部開く。閉じた親はこの画面にいる間だけ覚える（ブラウザには覚えない）。
//   帯・言葉・並べ方・グループが替わったら（resetKey が替わったら）全部開き直す（当たった行が閉じた中に隠れない）。
//   窓で開いている行（openId）が閉じた親の下にあれば、その親を開く。
//   「すべて閉じる／開く」：開いている親が 1 つでもあれば「すべて閉じる」、無ければ「すべて開く」（絞り込みの外の親も同じ）
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { ancestorsOf, treeOf, visibleRows, type ListTree, type TreeRow } from "./list-tree";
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
  /** 全部の親を開く・閉じる */
  setAll: (open: boolean) => void;
}

const NONE: ReadonlySet<string> = new Set();

export function useListTree(
  items: readonly ListItem[],
  ctxParents: readonly ListItem[],
  resetKey: string,
  openId: string | null,
  /** ids で読んだ親を普通の行として出す（絞り込みが無く上限で切れた先の親） */
  plain = false,
): TreeView {
  const uid = useId();
  const tree = useMemo(() => treeOf(items, ctxParents, plain), [items, ctxParents, plain]);
  const [state, setState] = useState<{ key: string; closed: ReadonlySet<string> }>({ key: resetKey, closed: NONE });
  // 絞りが替わった後は、前の絞りで閉じた印を使わない（全部開く）
  const closed = state.key === resetKey ? state.closed : NONE;
  const change = useCallback(
    (fn: (cur: ReadonlySet<string>) => ReadonlySet<string>) =>
      setState((cur) => ({ key: resetKey, closed: fn(cur.key === resetKey ? cur.closed : NONE) })),
    [resetKey],
  );
  const setOpen = useCallback(
    (id: string, open: boolean) =>
      change((cur) => {
        if (open === !cur.has(id)) return cur;
        const next = new Set(cur);
        if (open) next.delete(id);
        else next.add(id);
        return next;
      }),
    [change],
  );
  const setAll = useCallback((open: boolean) => change(() => (open ? NONE : new Set(tree.parents))), [change, tree]);
  // 窓で開いている行が閉じた親の下にあれば、その親（祖先）を開く。開いた行・木が替わったときだけ（後から閉じ直すのは妨げない）
  useEffect(() => {
    if (openId === null) return;
    const up = ancestorsOf(tree, openId);
    if (up.length === 0) return;
    change((cur) => (up.some((id) => cur.has(id)) ? new Set([...cur].filter((id) => !up.includes(id))) : cur));
  }, [openId, tree, change]);
  const rows = useMemo(() => visibleRows(tree, closed), [tree, closed]);
  const isOpen = useCallback((id: string) => !closed.has(id), [closed]);
  const anyOpen = tree.parents.some((id) => !closed.has(id));
  return { tree, rows, uid, isOpen, setOpen, anyOpen, setAll };
}
