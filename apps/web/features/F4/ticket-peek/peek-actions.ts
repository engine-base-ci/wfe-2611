"use client";
// 窓（K-1411 の TicketPeekHost）の動きを中身へ渡す文脈（K-1415・D-128.187・answer=7089daddfb52）。
//   窓の中の詳細の「…」から消したとき、詳細の頁へ移らずに窓を閉じ（close）、今の見え方（一覧・カレンダー・ガント）を読み直す（reload）。
//   文脈が無い（詳細の頁）ときは前のまま。peek-host.tsx に置くと F7 の消す流れとの import が輪になるので、文脈だけをここに分ける
import { createContext, useContext } from "react";

/** 今の見え方の読み直し。target を渡さなければ全部 */
export type PeekReload = (target?: { id: string }) => void;

export interface PeekActions {
  /** 窓を閉じる（URL から open と peek だけを外す） */
  close(): void;
  /** 今の見え方を読み直す（無い見え方もある）。消した・元に戻したチケットの id を渡すと、一覧の木はその行だけを読み直す（K-1594） */
  reload?: PeekReload;
}

export const PeekActionsContext = createContext<PeekActions | null>(null);

/** 窓の中なら窓の動き。窓の外（詳細の頁）なら null */
export function usePeekActions(): PeekActions | null {
  return useContext(PeekActionsContext);
}
