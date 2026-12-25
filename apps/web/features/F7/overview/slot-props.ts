// 一覧の差し込み口（カレンダー・ガント）が、一覧の画面（list-page.tsx）から受け取る物
import type { ReactNode } from "react";
import type { PeekTarget } from "@/features/F4/ticket-peek/use-peek";

export interface ViewSlotProps {
  /** 今のグループ（?scope=<id>）。無ければ null（すべてのグループ） */
  scopeId: string | null;
  /** チケットを窓で開く（list-page の usePeek().open・K-1412） */
  onOpen?: (t: PeekTarget) => void;
  /** 見えるグループかを確かめている間（外枠の答えの前）だけ渡す：口は始め、答えも失敗も出さずにこれを描く（K-1672） */
  waiting?: ReactNode;
}
