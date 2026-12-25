// チケットの設定「種別」の口（K-707・口は K-704）：読む useKinds と、書く 3 つ（直す・足す・消す）。
//   読むのは 1 画面 1 回（StrictMode でも 1 回・窓に戻っても読み直さない）。書いて通ったら rereadMaster で 1 回読み直す（一覧の帯・詳細・作る面の覚えも古い印にする・別 GET で画面と答えを合わせる）。
//   書く口の答えは「通った／断られた（CallErr）／網が切れた（null）」の 3 つで返し、出し分けは画面が決める
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { Ops } from "@kaname/contracts";
import { call, type CallErr } from "@/lib/api/call";
import { SETTINGS_KINDS_KEY, rereadMaster, type MasterKey } from "@/lib/api/master-keys";
import type { ColorKey } from "@/components/k";
import type { KindAnswer, KindPatch } from "./kinds-shape";

export const KINDS_KEY = SETTINGS_KINDS_KEY;
export const SCREEN = "masters";

/** 読めなかったときの Error（result は口の断り・網の切れは null） */
export type KindsLoadError = Error & { result: CallErr | null };

export function useKinds() {
  return useQuery<KindAnswer[], KindsLoadError>({
    queryKey: KINDS_KEY,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    queryFn: () => readList<KindAnswer>(() => call("listTicketKinds", { screenId: SCREEN })),
  });
}

/** 一覧を読む口を呼ぶ：断りは result に口の答え・網の切れは result null の KindsLoadError を投げる（種別・状態・マイルストーンの読む口で 1 か所） */
export async function readList<T>(run: () => Promise<{ ok: true; data: unknown } | CallErr>): Promise<T[]> {
  let r;
  try {
    r = await run();
  } catch {
    throw Object.assign(new Error("network"), { result: null });
  }
  if (!r.ok) throw Object.assign(new Error(r.code), { result: r });
  return (r.data ?? []) as unknown as T[];
}

const notFound = (e: CallErr): boolean => e.status === 404;

export type WriteOutcome<T> = { ok: true; data: T } | { ok: false; err: CallErr | null };

/** 書く口を呼び、通ったら key のマスタを、ほかの画面の覚えも含めて読み直す（断られても rereadOn に当たれば読み直す：開いている間に替わった）。
 *  答えは「通った／断られた（CallErr）／網が切れた（null）」の 3 つ（種別・状態・マイルストーンの書く口で 1 か所） */
export function useWriteThen<A extends unknown[], T>(
  key: MasterKey,
  rereadOn: (err: CallErr) => boolean,
  run: (...a: A) => Promise<{ ok: true; data: T } | CallErr>,
) {
  const qc = useQueryClient();
  return useCallback(
    async (...a: A): Promise<WriteOutcome<T>> => {
      let r;
      try {
        r = await run(...a);
      } catch {
        return { ok: false, err: null };
      }
      if (!r.ok) {
        if (rereadOn(r)) await rereadMaster(qc, key);
        return { ok: false, err: r };
      }
      await rereadMaster(qc, key);
      return { ok: true, data: r.data };
    },
    // run は呼び手の決まった関数（呼ぶたびに作り直さない）・key は決まった鍵
    [qc, key],
  );
}

export const useSaveKind = () =>
  useWriteThen(KINDS_KEY, notFound, async (id: string, body: KindPatch) =>
    call("updateTicketKind", { params: { id }, body: body as Ops["updateTicketKind"]["body"], screenId: SCREEN }),
  );

export const useCreateKind = () =>
  useWriteThen(KINDS_KEY, notFound, async (name: string, colorKey: ColorKey) =>
    call("createTicketKind", { body: { name, color_key: colorKey }, screenId: SCREEN }),
  );

export const useDeleteKind = () =>
  useWriteThen(KINDS_KEY, notFound, async (id: string) =>
    call("deleteTicketKind", { params: { id }, screenId: SCREEN }),
  );
