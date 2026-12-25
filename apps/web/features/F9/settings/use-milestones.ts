// マイルストーンの口（K-1493・読む口 K-1490・書く口 K-1491）：読む useTicketMilestones と、書く 4 つ（足す・直す・消す・並べる）。
//   読むのは 1 画面 1 回（窓に戻っても読み直さない）。鍵 MILESTONES_KEY はほかの画面（作る面・詳細・検索の帯・ガント）も同じ物を読む（2 つの鍵を持たない）。
//   書いて通ったら rereadMaster で 1 回読み直す（作る面の覚えも古い印にする・lib/api/master-keys.ts）。並べ替えは押した直後に答えを書き換え（見える変化）、失敗したら元に戻す。
//   書く口の答えは「通った／断られた（CallErr）／網が切れた（null）」の 3 つで返し、出し分けは画面が決める
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { ColorKey, Ops } from "@kaname/contracts";
import { call, type CallErr } from "@/lib/api/call";
import { MILESTONES_KEY, rereadMaster } from "@/lib/api/master-keys";
import type { MilestoneAnswer, MilestonePatch } from "./milestones-shape";
import { SCREEN, readList, useWriteThen, type KindsLoadError, type WriteOutcome } from "./use-kinds";

export { MILESTONES_KEY };

/** マイルストーンを読む（設定の画面は "masters"・作る面・詳細などは "tickets"） */
export function useTicketMilestones(screenId: string) {
  return useQuery<MilestoneAnswer[], KindsLoadError>({
    queryKey: MILESTONES_KEY,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    queryFn: () => readList<MilestoneAnswer>(() => call("listTicketMilestones", { screenId })),
  });
}

/** 読み直す断り（もう無い・並びが古い・使われた・移す先が消された）：404・409 */
const rereadAfter = (err: CallErr | null): boolean => err !== null && (err.status === 404 || err.status === 409);

export interface MilestoneCreate {
  name: string;
  due_on: string;
  description?: string;
  color_key?: ColorKey;
}

export const useCreateMilestone = () =>
  useWriteThen(MILESTONES_KEY, rereadAfter, async (body: MilestoneCreate) =>
    call("createTicketMilestone", {
      body: body as Ops["createTicketMilestone"]["body"],
      screenId: SCREEN,
    }),
  );

export const useSaveMilestone = () =>
  useWriteThen(MILESTONES_KEY, rereadAfter, async (id: string, body: MilestonePatch) =>
    call("updateTicketMilestone", {
      params: { id },
      body: body as Ops["updateTicketMilestone"]["body"],
      screenId: SCREEN,
    }),
  );

/** 消す：使っていなければ問い合わせなし・移すは ?move_to=<id>・外すは ?clear=true */
export type MilestoneRemoval = { moveTo: string } | { clear: true } | null;

export const useDeleteMilestone = () =>
  useWriteThen(MILESTONES_KEY, rereadAfter, async (id: string, how: MilestoneRemoval) =>
    call("deleteTicketMilestone", {
      params: { id },
      ...(how
        ? {
            query: ("moveTo" in how ? { move_to: how.moveTo } : { clear: "true" }) as unknown as NonNullable<
              Ops["deleteTicketMilestone"]["query"]
            >,
          }
        : {}),
      screenId: SCREEN,
    }),
  );

/** 並べ替えた全部の id のとおりに position を付け直した答え（押した直後に見せる） */
const reordered = (answer: readonly MilestoneAnswer[], ids: readonly string[]): MilestoneAnswer[] => {
  const at = new Map(ids.map((id, i) => [id, (i + 1) * 10]));
  return answer.map((m) => ({ ...m, position: at.get(m.id) ?? m.position }));
};

/** 並べ替え：押した直後に並びを替えて見せ、口を 1 回。失敗したら元の並びに戻す（409 は読み直す） */
export function useReorderMilestones() {
  const qc = useQueryClient();
  return useCallback(
    async (ids: readonly string[]): Promise<WriteOutcome<unknown>> => {
      const before = qc.getQueryData<MilestoneAnswer[]>(MILESTONES_KEY);
      if (before) qc.setQueryData<MilestoneAnswer[]>(MILESTONES_KEY, reordered(before, ids));
      let r;
      try {
        r = await call("reorderTicketMilestones", {
          body: { milestone_ids: [...ids] } as Ops["reorderTicketMilestones"]["body"],
          screenId: SCREEN,
        });
      } catch {
        r = null;
      }
      if (r && r.ok) {
        await rereadMaster(qc, MILESTONES_KEY);
        return { ok: true, data: r.data };
      }
      if (before) qc.setQueryData<MilestoneAnswer[]>(MILESTONES_KEY, before);
      if (r && (rereadAfter(r) || r.status === 503)) await rereadMaster(qc, MILESTONES_KEY);
      return { ok: false, err: r };
    },
    [qc],
  );
}
