"use client";
// 一覧の表に足す追加項目の列の覚え（K-1596）。このブラウザ（localStorage）に、会社ごとの鍵（customColumnsKey）で項目の id の並びを覚える。既定は無し。
//   第 1 段ではどこからも呼ばない（表示設定の組を出さない・cf_fields を送らない）。第 2 段（表に列を描く）で list-page.tsx が呼ぶ。
//   頁（口に cf_fields を送る）と表示設定の箱（入り切り）が同じ値を見るので、覚えは 1 つの置き場（この module）に置き、替えたら聞いている部品に知らせる。
//   サーバーで描くときと最初の描画、会社が分からない間（tenantId が null）は無し（別の会社の覚えを読まない）。
//   マスタ（追加項目の名前と型）は種別の口の答えから（useListFields・口を足さない）。一覧（帯が種別の口を読む見え方）か、列を 1 つでも選んでいるか、
//   表示設定の箱を開いたとき（load）だけ読む。マスタを読めたら、マスタに無い id（消した追加項目）を覚えから外す
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useListFields, type ListFieldsState } from "@/features/F7/saved/use-list-names";
import {
  customColumnsKey,
  customColumnsOf,
  keepKnownColumns,
  parseCustomColumns,
  toggleCustomColumn,
  type CustomFieldDef,
} from "./custom-fields";

const listeners = new Set<() => void>();
/** 覚えられない窓（容量・プライベート）では、この画面の間だけ効く値（鍵ごと） */
const memory = new Map<string, string>();

function read(key: string | null): string | null {
  if (key === null) return null;
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}
function write(key: string | null, ids: readonly string[]): void {
  if (key === null) return;
  const text = JSON.stringify(ids);
  memory.set(key, text);
  try {
    window.localStorage.setItem(key, text);
  } catch {
    // 覚えられないときは memory の値でこの画面の間だけ効く
  }
  for (const l of listeners) l();
}
function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
const serverSnapshot = (): string | null => null;

export interface CustomColumns {
  /** 会社の追加項目のマスタ（読む前・読めないときは空） */
  fields: readonly CustomFieldDef[];
  /** idle＝まだ読まない（列を選んでいない・箱を開いていない） */
  state: ListFieldsState | "idle";
  /** 選んだ追加項目の id（覚えた並び） */
  visible: readonly string[];
  /** 表に出す追加項目（マスタの並び・選んだ物だけ） */
  shown: readonly CustomFieldDef[];
  toggle: (id: string, on: boolean) => void;
  /** はじめに戻す（1 つも出さない） */
  reset: () => void;
  /** マスタを読む（表示設定の箱を開いたとき） */
  load: () => void;
}

/** tenantId：今の会社（分からない間は null）。always：マスタをいつも読む見え方（一覧）。false のときは列を選んでいるか load() の後だけ読む */
export function useCustomColumns(enabled: boolean, always: boolean, tenantId: string | null): CustomColumns {
  const key = customColumnsKey(tenantId);
  const snapshot = useCallback(() => read(key), [key]);
  const raw = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const visible = useMemo(() => parseCustomColumns(raw), [raw]);
  const [asked, setAsked] = useState(false);
  const reading = enabled && (always || asked || visible.length > 0);
  const { fields, state } = useListFields(reading);
  // マスタを読めたら、マスタに無い id（消した追加項目）を覚えから外す
  useEffect(() => {
    if (!reading || state !== "ok") return;
    const kept = keepKnownColumns(visible, fields);
    if (kept !== visible) write(key, kept);
  }, [reading, state, visible, fields, key]);
  const toggle = useCallback(
    (id: string, on: boolean) => write(key, toggleCustomColumn(parseCustomColumns(read(key)), id, on)),
    [key],
  );
  const reset = useCallback(() => write(key, []), [key]);
  const load = useCallback(() => setAsked(true), []);
  const shown = useMemo(() => customColumnsOf(visible, fields), [visible, fields]);
  return { fields, state: reading ? state : "idle", visible, shown, toggle, reset, load };
}
