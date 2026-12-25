"use client";
// 絞りの選びに出す名前（K-478）：人（listMembers）・種別（listTicketKinds）・段（listTicketStages）。
//   人と種別は /tickets の呼んでよい口（速さの台帳）で、問い合わせの鍵を分け合って 1 回だけ読む（口を増やさない）。
//   会社の追加項目のマスタ（K-1596）も種別の口の答え（各種別の fields）から読む（useListFields・同じ鍵＝口を足さない）。
//   段は作る面（create-masters.ts）とも同じ鍵で分け合い、enabled が真のとき（検索条件の帯・K-1623：状態の札をマスタの並びと色で出す）か load() を呼んだときに 1 回だけ読み、以後は覚える
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { fieldsOfKinds, type CustomFieldDef } from "@/features/F4/ticket-list/custom-fields";
import { call } from "@/lib/api/call";
import { LIST_KINDS_KEY, LIST_STAGES_KEY } from "@/lib/api/master-keys";
import { LIST_MEMBER_NAMES_KEY, MEMBER_NAMES_FRESH_MS } from "@/lib/api/member-names";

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
  /** 並び（作る面はこの順に並べる） */
  position: number;
  /** 仕組みの段の印（作る面が選べない段を見分ける） */
  lock: string | null;
}

const ONCE = { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;
export const MEMBERS_KEY = LIST_MEMBER_NAMES_KEY;
export const KINDS_KEY = LIST_KINDS_KEY;
export const STAGES_KEY = LIST_STAGES_KEY;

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

/** 状態のマスタを読む（鍵 STAGES_KEY の読み手はこれ 1 つ・作る面 create-masters.ts の先読みも同じ） */
export async function readStages(): Promise<StageItem[]> {
  const r = await call("listTicketStages", { screenId: "tickets" });
  if (!r.ok) throw new Error(r.code);
  return rowsOf(r.data).map((s) => ({
    id: String(s["id"]),
    name: String(s["name"] ?? ""),
    key: typeof s["key"] === "string" ? s["key"] : null,
    color_key: colorKeyOf(s),
    position: typeof s["position"] === "number" ? s["position"] : 0,
    lock: typeof s["lock"] === "string" ? s["lock"] : null,
  }));
}

/** 人と種別の名前。読めないあいだ・読めなかったときは空（選びは「すべて」だけ）。enabled を省くと読む（K-479 の保存の小窓の呼び方） */
export function useListNames(enabled = true): { people: readonly NameItem[]; kinds: readonly ColorItem[] } {
  const people = useQuery({
    queryKey: MEMBERS_KEY,
    queryFn: readMembers,
    enabled,
    ...ONCE,
    staleTime: MEMBER_NAMES_FRESH_MS,
  });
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

export interface StageNames {
  /** 読む前・読めないときは null */
  stages: readonly StageItem[] | null;
  /** error は、読み直しの答えを待つ間も error のまま（知らせとボタンが消えたり出たりしない） */
  state: ListFieldsState;
  /** 要るようになったときに呼ぶ：まだなら読み始め、前に読めなかったなら読み直す */
  load: () => void;
  /** 読めなかったときの「もう一度読む」 */
  retry: () => void;
}

/** 段の名前（状態のマスタ） */
export function useStageNames(enabled: boolean): StageNames {
  const qc = useQueryClient();
  const [asked, setAsked] = useState(false);
  const q = useQuery({ queryKey: STAGES_KEY, queryFn: readStages, enabled: enabled || asked, ...ONCE });
  const { refetch } = q;
  const retry = useCallback(() => void refetch(), [refetch]);
  // 今の状態は覚え（qc）から引く：load の中身を毎回替えない（効果の依存に置く呼び手が、失敗のたびに読み直し続けない）
  const load = useCallback(() => {
    setAsked(true);
    if (qc.getQueryState(STAGES_KEY)?.status === "error") retry();
  }, [qc, retry]);
  return {
    stages: q.data ?? null,
    state: q.data ? "ok" : q.errorUpdateCount > 0 ? "error" : "loading",
    load,
    retry,
  };
}

/** 凡例の答えを使い回す長さ（ミリ秒）。棒の答え（use-gantt-data の BARS_STALE_MS）と同じ：設定で色を変えて戻ると、棒も凡例も新しくなる */
const LEGEND_STALE_MS = 30_000;

/** ガントの凡例に並べる会社の状態（マスタの順・色の鍵つき・K-1624）。上の段の名前と同じ鍵で読む（口を二重にしない）。読む前・読めないときは null */
export function useStageLegend(enabled: boolean): readonly StageItem[] | null {
  const q = useQuery({ queryKey: STAGES_KEY, queryFn: readStages, enabled, ...ONCE, staleTime: LEGEND_STALE_MS });
  return q.data ?? null;
}
