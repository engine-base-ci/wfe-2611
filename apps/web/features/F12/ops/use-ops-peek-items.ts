"use client";
// 中を見ている間に開く、見るだけの一覧と 1 件を読む（K-1934・listOpsPeekItems・getOpsPeekItem）。
//   開いた小窓のときだけ読む（enabled）。retry しない・窓に戻っても読み直さない（読むたびに運営の記録と顧客の記録に 1 行残るため）。
//   断りの分け方：409（その会社をいま開いていない＝閉じた・期限が切れた）は closed、ほかは failed
import { useQuery } from "@tanstack/react-query";
import { call } from "@/lib/api/call";
import type { PeekItem, PeekItemRow, PeekKind } from "./peek-shape";

const SCREEN = "ops-tenant";
const NO_REFETCH = { retry: false, refetchOnWindowFocus: false, staleTime: Infinity, gcTime: 0 } as const;

export type PeekRead<T> = { kind: "ok"; data: T } | { kind: "closed" } | { kind: "failed" };

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

async function read<T>(
  run: () => Promise<{ ok: true; data: unknown } | { ok: false; status: number }>,
  ok: (d: unknown) => boolean,
): Promise<PeekRead<T>> {
  try {
    const r = await run();
    if (!r.ok) return r.status === 409 ? { kind: "closed" } : { kind: "failed" };
    return ok(r.data) ? { kind: "ok", data: r.data as T } : { kind: "failed" };
  } catch {
    return { kind: "failed" }; // 網が切れた
  }
}

export function usePeekItems(workspaceId: string, kind: PeekKind | null) {
  return useQuery({
    queryKey: ["k1934", "items", workspaceId, kind],
    queryFn: () =>
      read<PeekItemRow[]>(
        () =>
          call("listOpsPeekItems", {
            params: { id: workspaceId },
            query: { kind: kind as PeekKind },
            screenId: SCREEN,
          }),
        Array.isArray,
      ),
    enabled: kind !== null,
    ...NO_REFETCH,
  });
}

export function usePeekItem(itemId: string | null) {
  return useQuery({
    queryKey: ["k1934", "item", itemId],
    queryFn: () =>
      read<PeekItem>(() => call("getOpsPeekItem", { params: { id: itemId as string }, screenId: SCREEN }), isObj),
    enabled: itemId !== null,
    ...NO_REFETCH,
  });
}
