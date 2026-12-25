// 優先度のマスタの口（K-1426・読む口は K-1422・書く口 4 本は K-1423）。
//   読む useTicketPriorities(screenId) は設定の画面（"masters"）と作る面・詳細（K-1427・"tickets"）で同じ鍵 PRIORITIES_KEY を使う（鍵を 2 つ持たない）。
//   読むのは 1 画面 1 回（窓に戻っても読み直さない）。書いて通ったら 1 回読み直す（404 は断られても読み直す：開いている間に消された）。
//   並べ替えは押した直後に並びを替えて見せ、失敗したら元に戻す（409・503・404 は読み直す）。
//   書く口の答えは「通った／断られた（CallErr）／網が切れた（null）」で返し、出し分けは画面が決める
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { Ops } from "@kaname/contracts";
import { call, type CallErr } from "@/lib/api/call";
import { PRIORITIES_KEY, rereadMaster } from "@/lib/api/master-keys";
import type { PriorityAnswer, PriorityDraft, PriorityPatch } from "./priorities-shape";
import { reorderedAnswer } from "./stages-shape";
import type { KindsLoadError, WriteOutcome } from "./use-kinds";

export { PRIORITIES_KEY };
/** 設定の画面の印（書く口はこの画面だけが呼ぶ） */
const MASTERS = "masters";

type Sent<T> = { ok: true; data: T } | CallErr;

/** 口を呼ぶ（網が切れたら null） */
async function reach<T>(run: () => Promise<Sent<T>>): Promise<Sent<T> | null> {
  try {
    return await run();
  } catch {
    return null;
  }
}

const reread = (qc: QueryClient): Promise<void> => rereadMaster(qc, PRIORITIES_KEY);

/** 優先度の一覧（消していない段・position の順）。screenId は呼ぶ画面（設定 "masters"・作る面と詳細 "tickets"） */
export function useTicketPriorities(screenId: string) {
  return useQuery<PriorityAnswer[], KindsLoadError>({
    queryKey: PRIORITIES_KEY,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<PriorityAnswer[]> => {
      const r = await reach(() => call("listTicketPriorities", { screenId }));
      if (r === null) throw Object.assign(new Error("network"), { result: null });
      if (!r.ok) throw Object.assign(new Error(r.code), { result: r });
      return (r.data ?? []) as unknown as PriorityAnswer[];
    },
  });
}

/** 書く口を 1 回呼び、答えで読み直す */
function usePriorityWrite<A extends unknown[], T>(run: (...a: A) => Promise<Sent<T>>) {
  const qc = useQueryClient();
  return useCallback(
    async (...a: A): Promise<WriteOutcome<T>> => {
      const r = await reach(() => run(...a));
      if (r?.ok) {
        await reread(qc);
        return { ok: true, data: r.data };
      }
      if (r?.status === 404) await reread(qc);
      return { ok: false, err: r };
    },
    // run は下の決まった関数（呼ぶたびに作り直さない）
    [qc],
  );
}

export const useSavePriority = () =>
  usePriorityWrite(async (id: string, body: PriorityPatch) =>
    call("updateTicketPriority", {
      params: { id },
      body: body as Ops["updateTicketPriority"]["body"],
      screenId: MASTERS,
    }),
  );

export const useCreatePriority = () =>
  usePriorityWrite(async (d: PriorityDraft) =>
    call("createTicketPriority", {
      body: { name: d.name, color_key: d.tone, dir: d.dir, reason_required: d.reasonRequired },
      screenId: MASTERS,
    }),
  );

/** 消す（使っている段は移す先の id を ?move_to= に） */
export const useDeletePriority = () =>
  usePriorityWrite(async (id: string, moveTo: string | null) =>
    call("deleteTicketPriority", {
      params: { id },
      ...(moveTo ? { query: { move_to: moveTo } as Ops["deleteTicketPriority"]["query"] } : {}),
      screenId: MASTERS,
    }),
  );

/** 並べ替え：押した直後に並びを替えて見せ、口を 1 回。失敗したら元の並びに戻す */
export function useReorderPriorities() {
  const qc = useQueryClient();
  return useCallback(
    async (ids: readonly string[]): Promise<WriteOutcome<unknown>> => {
      const before = qc.getQueryData<PriorityAnswer[]>(PRIORITIES_KEY);
      if (before) qc.setQueryData<PriorityAnswer[]>(PRIORITIES_KEY, reorderedAnswer(before, ids));
      const r = await reach(() =>
        call("reorderTicketPriorities", { body: { priority_ids: [...ids] }, screenId: MASTERS }),
      );
      if (r?.ok) {
        await reread(qc);
        return { ok: true, data: r.data };
      }
      if (before) qc.setQueryData<PriorityAnswer[]>(PRIORITIES_KEY, before);
      // 並びが古い・止まっている・もう無い（409・503・404）は読み直す。網の切れ・403 は戻すだけ
      if (r && [409, 503, 404].includes(r.status)) await reread(qc);
      return { ok: false, err: r };
    },
    [qc],
  );
}
