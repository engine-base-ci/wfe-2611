"use client";
// 一覧の差し込み口：ガント（K-600 が入れた・本物にしたのは K-482）。一覧の画面（list-page.tsx）が ?view=gantt のとき、一覧の本体の代わりにこれを描く。
//   中身は gantt-view.tsx（棒の口・動かす確かめ・開始・期限が無いもの・保留の出し方・スマホは出さない）
import type { ReactNode } from "react";
import type { PeekTarget } from "@/features/F4/ticket-peek/use-peek";
import { GanttView } from "./gantt-view";

/** この区画が本物になったか（K-482） */
export const READY: boolean = true;

export interface GanttSlotProps {
  /** 今のグループ（?scope=<id>）。無ければ null（すべてのグループ） */
  scopeId: string | null;
  /** チケットを窓で開く（list-page の usePeek().open・K-1412） */
  onOpen?: (t: PeekTarget) => void;
  /** 見えるグループかを確かめている間（外枠の答えの前）だけ渡す：口は始め、答えも失敗も出さずにこれを描く（K-1672） */
  waiting?: ReactNode;
}

export function GanttSlot({ scopeId, onOpen, waiting }: GanttSlotProps) {
  return <GanttView scopeId={scopeId} waiting={waiting} {...(onOpen ? { onOpen } : {})} />;
}
