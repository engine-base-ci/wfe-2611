"use client";
// 絞りの選びに出す名前（K-478）：人（listMembers）・種別（listTicketKinds）・段（listTicketStages）。
//   人と種別は /tickets の呼んでよい口（速さの台帳）で、問い合わせの鍵を分け合って 1 回だけ読む（口を増やさない）。
//   会社の追加項目のマスタ（K-1596）も種別の口の答え（各種別の fields）から読む（useListFields・同じ鍵＝口を足さない）。
//   段は enabled が真のとき（検索条件の帯・K-1623：状態の札をマスタの並びと色で出す）か load() を呼んだときに 1 回だけ読み、以後は覚える
import { useQuery } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { fieldsOfKinds, type CustomFieldDef } from "@/features/F4/ticket-list/custom-fields";
import { call } from "@/lib/api/call";

export interface NameItem {
  id: string;
  name: string;
}
/** 色を持つ物（種別・状態）。color_key はマスタの色の鍵（画面は colorOf で読む・K-1623） */
export interface ColorItem extends NameItem {
  color_key?: string | null;
}
export interface StageItem extends ColorItem {
  key: string | null;
  /** 選べる色の鍵（colorOf に渡す・K-1624） */
  color_key: string | null;
}

const ONCE = { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;
export const MEMBERS_KEY = ["list-names", "members"] as const;
export const KINDS_KEY = ["list-names", "kinds"] as const;
export const STAGES_KEY = ["list-names", "stages"] as const;

const colorKeyOf = (r: Record<string, unknown>): string | null =>
  typeof r["color_key"] === "string" ? r["color_key"] : null;
const rowsOf = (data: unknown): Record<string, unknown>[] =>
  Array.isArray(data) ? (data as Record<string, unknown>[]) : [];

async function readMembers(): Promise<NameItem[]> {
  const r = await call("listMembers", { query: { limit: 200 }, screenId: "tickets" });
  if (!r.ok) throw new Error(r.code);
  // 担当者に選べるのは、抜けていない・止められていない人だけ（作る面と同じ）
  return rowsOf(r.data)
    .filter((m) => !m["deleted_at"] && !m["suspended_at"] && (m["kind_id"] ?? "human") === "human")
    .map((m) => ({ id: String(m["id"]), name: String(m["display_name"] ?? "") }));
}

/** 種別の名前と、その種別で出す追加項目（口の答えのまま・K-1596） */
interface KindItem extends ColorItem {
  fields: unknown;
}

async function readKinds(): Promise<KindItem[]> {
  const r = await call("listTicketKinds", { screenId: "tickets" });
  if (!r.ok) throw new Error(r.code);
  return rowsOf(r.data).map((k) => ({
    id: String(k["id"]),
    name: String(k["name"] ?? ""),
    color_key: colorKeyOf(k),
    fields: k["fields"],
  }));
}

async function readStages(): Promise<StageItem[]> {
  const r = await call("listTicketStages", { screenId: "tickets" });
  if (!r.ok) throw new Error(r.code);
  return rowsOf(r.data).map((s) => ({
    id: String(s["id"]),
    name: String(s["name"] ?? ""),
    key: typeof s["key"] === "string" ? s["key"] : null,
    color_key: colorKeyOf(s),
  }));
}

/** 人と種別の名前。読めないあいだ・読めなかったときは空（選びは「すべて」だけ）。enabled を省くと読む（K-479 の保存の小窓の呼び方） */
export function useListNames(enabled = true): { people: readonly NameItem[]; kinds: readonly ColorItem[] } {
  const people = useQuery({ queryKey: MEMBERS_KEY, queryFn: readMembers, enabled, ...ONCE });
  const kinds = useQuery({ queryKey: KINDS_KEY, queryFn: readKinds, enabled, ...ONCE });
  return { people: people.data ?? [], kinds: kinds.data ?? [] };
}

export type ListFieldsState = "loading" | "ok" | "error";
const NO_FIELDS: readonly CustomFieldDef[] = [];

/** 会社の追加項目のマスタ（種別の口の答えから・K-1596）。読む前・読めないときは空（state で見分ける） */
export function useListFields(enabled = true): { fields: readonly CustomFieldDef[]; state: ListFieldsState } {
  const kinds = useQuery({ queryKey: KINDS_KEY, queryFn: readKinds, enabled, ...ONCE, select: fieldsOfKinds });
  return {
    fields: kinds.data ?? NO_FIELDS,
    state: kinds.isSuccess ? "ok" : kinds.isError ? "error" : "loading",
  };
}

/** 段の名前。読む前・読んでいる間は null */
export function useStageNames(enabled: boolean): { stages: readonly StageItem[] | null; load: () => void } {
  const [asked, setAsked] = useState(false);
  const q = useQuery({ queryKey: STAGES_KEY, queryFn: readStages, enabled: enabled || asked, ...ONCE });
  const load = useCallback(() => setAsked(true), []);
  return { stages: q.data ?? null, load };
}

/** 凡例の答えを使い回す長さ（ミリ秒）。棒の答え（use-gantt-data の BARS_STALE_MS）と同じ：設定で色を変えて戻ると、棒も凡例も新しくなる */
const LEGEND_STALE_MS = 30_000;

/** ガントの凡例に並べる会社の状態（マスタの順・色の鍵つき・K-1624）。上の段の名前と同じ鍵で読む（口を二重にしない）。読む前・読めないときは null */
export function useStageLegend(enabled: boolean): readonly StageItem[] | null {
  const q = useQuery({ queryKey: STAGES_KEY, queryFn: readStages, enabled, ...ONCE, staleTime: LEGEND_STALE_MS });
  return q.data ?? null;
}
