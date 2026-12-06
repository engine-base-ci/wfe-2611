"use client";
// つないだ AI（K-1524）：一覧を 1 回読む（StrictMode でも 1 回・取り消した後だけ読み直す）・1 つ取り消す。
//   本人（mine）＝listMyAiConnections・revokeMyAiConnection／管理者（all）＝listAiConnections・revokeAiConnection。
//   取り消しの答えは種類にして返す（200＝ok・404＝gone・403＝forbidden・ほか＝failed）。出し分けは呼ぶ側
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { call, type CallErr } from "@/lib/api/call";
import type { AiConnAnswer } from "./ai-shape";

export type AiMode = "mine" | "all";
export interface AiList {
  connections: AiConnAnswer[];
  capped: boolean;
}
export type AiRevokeResult = "ok" | "gone" | "forbidden" | "failed";
export type AiLoad = { state: "loading" } | { state: "error"; forbidden: boolean } | { state: "ready"; list: AiList };

const SCREEN: Record<AiMode, string> = { mine: "account", all: "members" };
const keyOf = (mode: AiMode) => ["k1524", "ai-connections", mode] as const;

/** 読めなかった（口の断り・網の切れ＝err が null） */
export class AiReadError extends Error {
  constructor(readonly err: CallErr | null) {
    super(err?.code ?? "network");
  }
}

async function readList(mode: AiMode): Promise<AiList> {
  let r;
  try {
    r =
      mode === "mine"
        ? await call("listMyAiConnections", { screenId: SCREEN.mine })
        : await call("listAiConnections", { screenId: SCREEN.all });
  } catch {
    throw new AiReadError(null);
  }
  if (!r.ok) throw new AiReadError(r);
  const data = r.data as unknown as { connections?: AiConnAnswer[]; capped?: boolean } | null;
  return { connections: data?.connections ?? [], capped: data?.capped === true };
}

/** 一覧を読む。enabled が偽の間は呼ばない（管理者でない人は口を呼ばない） */
export function useAiConnections(mode: AiMode, enabled = true): { load: AiLoad; reload: () => Promise<void> } {
  const qc = useQueryClient();
  const q = useQuery<AiList, AiReadError>({
    queryKey: keyOf(mode),
    queryFn: () => readList(mode),
    enabled,
    retry: false,
    retryOnMount: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const reload = useCallback(() => qc.invalidateQueries({ queryKey: keyOf(mode) }), [qc, mode]);
  const load: AiLoad = q.data
    ? { state: "ready", list: q.data }
    : q.isError
      ? { state: "error", forbidden: q.error.err?.status === 403 }
      : { state: "loading" };
  return { load, reload };
}

/** 1 つ取り消す */
export async function revokeConnection(mode: AiMode, id: string): Promise<AiRevokeResult> {
  try {
    const r =
      mode === "mine"
        ? await call("revokeMyAiConnection", { params: { id }, screenId: SCREEN.mine })
        : await call("revokeAiConnection", { params: { id }, screenId: SCREEN.all });
    if (r.ok) return "ok";
    if (r.status === 404) return "gone";
    if (r.status === 403) return "forbidden";
    return "failed";
  } catch {
    return "failed";
  }
}
