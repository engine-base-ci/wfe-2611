"use client";
// 一覧の表に足す追加項目の列の覚え（K-1596）。このブラウザ（localStorage・CUSTOM_COLUMNS_STORAGE）に項目の id の並びで覚える。既定は無し（1 つも出さない）。
//   頁（口に cf_fields を送る）と表示設定の箱（入り切り）が同じ値を見るので、覚えは 1 つの置き場（この module）に置き、替えたら聞いている部品に知らせる。
//   サーバーで描くときと最初の描画は無し、描いた後に覚えた値に替える（前からの列の覚え useColumns と同じ）。
//   マスタ（追加項目の名前と型）は種別の口の答えから（useListFields・口を足さない）。一覧（帯が種別の口を読む見え方）か、列を 1 つでも選んでいるか、
//   表示設定の箱を開いたとき（load）だけ読む（自分に関わるものを開いただけでは種別の口を呼ばない）
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { useListFields, type ListFieldsState } from "@/features/F7/saved/use-list-names";
import {
  CUSTOM_COLUMNS_STORAGE,
  customColumnsOf,
  parseCustomColumns,
  toggleCustomColumn,
  type CustomFieldDef,
} from "./custom-fields";

const listeners = new Set<() => void>();
/** 覚えられない窓（容量・プライベート）では、この画面の間だけ効く値 */
let memory: string | null = null;

function read(): string | null {
  try {
    return window.localStorage.getItem(CUSTOM_COLUMNS_STORAGE) ?? memory;
  } catch {
    return memory;
  }
}
function write(ids: readonly string[]): void {
  memory = JSON.stringify(ids);
  try {
    window.localStorage.setItem(CUSTOM_COLUMNS_STORAGE, memory);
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

/** always：マスタをいつも読む見え方（帯が種別の口を読む一覧）。false のときは列を選んでいるか load() の後だけ読む */
export function useCustomColumns(enabled: boolean, always: boolean): CustomColumns {
  const raw = useSyncExternalStore(subscribe, read, serverSnapshot);
  const visible = useMemo(() => parseCustomColumns(raw), [raw]);
  const [asked, setAsked] = useState(false);
  const reading = enabled && (always || asked || visible.length > 0);
  const { fields, state } = useListFields(reading);
  const toggle = useCallback(
    (id: string, on: boolean) => write(toggleCustomColumn(parseCustomColumns(read()), id, on)),
    [],
  );
  const reset = useCallback(() => write([]), []);
  const load = useCallback(() => setAsked(true), []);
  const shown = useMemo(() => customColumnsOf(visible, fields), [visible, fields]);
  return { fields, state: reading ? state : "idle", visible, shown, toggle, reset, load };
}
