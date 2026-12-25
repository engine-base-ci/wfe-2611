"use client";
// 人が動かせる 4 つの段（未着手・作業中・保留・完了）の色（K-1623・D-192.13）。段の名前と並びは決まった物（views.tsx の STAGES）で、色だけを会社の状態のマスタから鍵（key）で引く。
//   マスタは状態の欄を開いたときに 1 回だけ読み、前に読めなかったなら開き直したときに読み直す（頁を開いたときは読まない・種別の欄 K-1458 と同じ決め）。検索の帯・保存した見方と同じ鍵で覚える。
//   読む前・読めないときは色なし（画面は灰で出す）。今の状態の色は詳細の答えの color_key を使う（ここでは持たない）
import { useMemo } from "react";
import { useStageNames } from "@/features/F7/saved/use-list-names";

/** 段の鍵（todo・doing …）→ 色の鍵 */
export type StageColors = Readonly<Record<string, string | null | undefined>>;

export function useStageColors(): { colors: StageColors; load: () => void } {
  const { stages, load } = useStageNames(false);
  const colors = useMemo<StageColors>(
    () => Object.fromEntries((stages ?? []).flatMap((s) => (s.key ? [[s.key, s.color_key]] : []))),
    [stages],
  );
  return { colors, load };
}
