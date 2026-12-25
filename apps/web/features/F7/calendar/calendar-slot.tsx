"use client";
// 一覧の差し込み口：カレンダー（K-600 が入れ、K-481 が本物にした）。一覧の画面（list-page.tsx）が ?view=calendar のとき、一覧の本体の代わりにこれを描く
import type { ReactNode } from "react";
import type { PeekTarget } from "@/features/F4/ticket-peek/use-peek";
import { CalendarView } from "./calendar-view";

/** この区画が本物になったか（K-481） */
export const READY: boolean = true;

export interface CalendarSlotProps {
  /** 今のグループ（?scope=<id>）。無ければ null（すべてのグループ） */
  scopeId: string | null;
  /** チケットを窓で開く（list-page の usePeek().open・K-1412） */
  onOpen?: (t: PeekTarget) => void;
  /** 見えるグループかを確かめている間（外枠の答えの前）だけ渡す：口は始め、答えも失敗も出さずにこれを描く（K-1672） */
  waiting?: ReactNode;
}

export function CalendarSlot({ scopeId, onOpen, waiting }: CalendarSlotProps) {
  return <CalendarView scopeId={scopeId} waiting={waiting} {...(onOpen ? { onOpen } : {})} />;
}
