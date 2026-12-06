"use client";
// 配るもの › プラン › Claude から使う（K-1518）：可否の口 3 本（K-1517）を読む・書く。
//   読む口は 1 つの鍵で 1 回（StrictMode でも 1 回・retry しない）。401 は顧客のログインへ送らない（keepOn401・運営のログインへ移すのは画面）
import { useQuery } from "@tanstack/react-query";
import { call } from "@/lib/api/call";
import { read } from "@/features/F12/ops2/use-ops-plans";
import { isCaps, type Closed, type McpCaps } from "./plan-mcp-shape";

const opts = { screenId: "ops-skills", keepOn401: true } as const;
export const CAPS_KEY = ["k1518", "caps"] as const;

export const fetchCaps = () => read<McpCaps>(() => call("getOpsMcpPlanCaps", opts), isCaps);
export const useMcpCaps = () =>
  useQuery({ queryKey: CAPS_KEY, queryFn: fetchCaps, retry: false, refetchOnWindowFocus: false });

/** 閉じる影響を見る（何も書かない） */
export const previewCaps = (closed: Closed) => call("previewOpsMcpPlanCaps", { ...opts, body: { closed } as never });

export interface SaveCapsBody {
  closed: Closed;
  version: number;
  reason: string;
}
/** 1 人で保存する（本人確認の取り直し・版で取り合いを止める） */
export const saveCaps = (body: SaveCapsBody) => call("updateOpsMcpPlanCaps", { ...opts, body: body as never });
