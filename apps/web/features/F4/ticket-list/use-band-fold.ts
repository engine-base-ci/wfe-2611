"use client";
// 検索条件の帯の開け閉め（K-1880・T-55）。一覧・カレンダー・ガントで 1 つの覚えを使う。
//   最初は閉じた形。開いた人は、このブラウザ（localStorage）に覚えて次も開いた形。読めない・書けないときは、この画面の間だけ効く（エラーは出さない）
import { useCallback, useLayoutEffect, useState } from "react";

export const BAND_FOLD_STORAGE = "kaname.ticket-list.band";
const OPEN = "open";

function readFolded(): boolean {
  try {
    return window.localStorage.getItem(BAND_FOLD_STORAGE) !== OPEN;
  } catch {
    return true;
  }
}

function writeFolded(folded: boolean): void {
  try {
    if (folded) window.localStorage.removeItem(BAND_FOLD_STORAGE);
    else window.localStorage.setItem(BAND_FOLD_STORAGE, OPEN);
  } catch {
    // 覚えられない（個人用の窓など）ときは、この画面の間だけ効く
  }
}

/** live＝false（下絵）は開いた形から始め、覚えを読み書きしない */
export function useBandFold(live: boolean): { folded: boolean; setFolded: (folded: boolean) => void } {
  const [folded, setState] = useState(live);
  // 最初の描画の前に覚えた値を読む（開いた形で使う人に、閉じた形を一瞬見せない）
  useLayoutEffect(() => {
    if (live) setState(readFolded());
  }, [live]);
  const setFolded = useCallback(
    (next: boolean) => {
      setState(next);
      if (live) writeFolded(next);
    },
    [live],
  );
  return { folded, setFolded };
}
