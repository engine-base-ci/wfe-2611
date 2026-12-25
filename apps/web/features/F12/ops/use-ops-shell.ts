"use client";
// 運営の外枠の口を 1 回読む（K-946・TanStack Query の 1 つの鍵）。読み直しは画面を開き直したとき
//   K-1580：運営のログインが入れた直後に読んだ答えは handOffOpsShell で渡す。渡した答えは、渡してから HANDOFF_MS の間に入れ物が開いても読み直さない
//   （同じ印の同じ答えを 2 回読まない・開いた外枠は答えのまま描く）。それより後に開き直したとき・答えが入れ替わった後は今までどおり読み直す
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { fetchOpsShell, type OpsShellResult } from "@/lib/ops-shell-api";

/** 運営の場所の問いの鍵の頭（ログインし直したらこの頭ごと捨てる） */
export const OPS_QUERY_ROOT = "ops" as const;
export const OPS_SHELL_KEY = [OPS_QUERY_ROOT, "shell"] as const;

/** ログインから渡した答えを、開いた入れ物が読み直さない間（ログインの画面から移るまでの間だけ） */
const HANDOFF_MS = 10_000;
/** ログインから渡した答えの時刻（0 は渡していない） */
let handedAt = 0;

/** 運営のログインで入れた直後に読んだ外枠の答えを渡す（K-1580）。前の印で読んだ運営の場所の答えは全部捨てる */
export function handOffOpsShell(qc: QueryClient, result: OpsShellResult): void {
  qc.removeQueries({ queryKey: [OPS_QUERY_ROOT] });
  qc.setQueryData(OPS_SHELL_KEY, result);
  handedAt = qc.getQueryState(OPS_SHELL_KEY)?.dataUpdatedAt ?? 0;
}

const freshHandOff = (dataUpdatedAt: number): boolean =>
  handedAt !== 0 && dataUpdatedAt === handedAt && Date.now() - handedAt < HANDOFF_MS;

export function useOpsShell() {
  return useQuery({
    queryKey: OPS_SHELL_KEY,
    queryFn: fetchOpsShell,
    retry: false,
    staleTime: 0,
    refetchOnMount: (q) => !freshHandOff(q.state.dataUpdatedAt),
  });
}
