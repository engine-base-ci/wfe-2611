"use client";
// 概要でグループを選んでいないとき（K-1414・R7）の読み：外枠の問い合わせ（SHELL_KEY・口を足さない）を 1 回だけ。
//   部品（overview-view.tsx）は見た目だけにし、問い合わせはここに置く（K460-MK-003：features/F7 の .tsx は口を呼ばない）
import { useQuery } from "@tanstack/react-query";
import { ONCE, SHELL_KEY, readShell } from "@/features/F4/create-ticket/ticket-shell";
import { getToken } from "@/lib/api/client";

/** 外枠の答え（グループ・役・行）を読む。入っていない間は呼ばない */
export function useShellGroups() {
  const signedIn = typeof window !== "undefined" && Boolean(getToken());
  return useQuery({
    queryKey: SHELL_KEY,
    queryFn: () => readShell("tickets"),
    enabled: signedIn,
    ...ONCE,
  });
}
