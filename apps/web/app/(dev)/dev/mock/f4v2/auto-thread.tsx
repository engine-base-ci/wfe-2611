"use client";
// K-1468（v1.0.4）の正のモック f4v2-detail-thread-auto：やり取りに AI（「高本のAI」）・自動の処理・足した欄（作成・複製・グループ・リンク・
//   ゲストへの共有・削除・元に戻した・仕様を書かない訳・AI に任せる印）の更新の行が並ぶ形。本番の部品（features/F6/thread の toItems と ThreadList）で並べる（design-system §8）。
//   口の答えの形は K-1462〜K-1466（actor の by・changes の欄）。字は本番の規則（features/F4/thread-lines/rules.ts）と to-items が作る（ここに字を書かない）
import type { ReactNode } from "react";
import { toItems, type TimelineItem } from "@/features/F6/thread/to-items";
import { ThreadList } from "@/features/F6/thread/views";

const TAKA = { member_id: "11111111-0000-4000-8000-000000000001", display_name: "高本 聖斗", call_name: "高本" };
const at = (hhmm: string): string => `2025-11-21T${hhmm}:00+09:00`;
let seq = 0;
const line = (
  actor: TimelineItem["actor"] | { by: "ai" | "system" } | (typeof TAKA & { by: "ai" }),
  hhmm: string,
  changes: { field: string; from: string | null; to: string | null; note?: string | null }[],
): TimelineItem => ({
  id: `0193c5a0-0000-7000-8000-${String((seq += 1)).padStart(12, "0")}`,
  kind: "change",
  at: at(hhmm),
  actor: actor as TimelineItem["actor"],
  message: null,
  changes,
  run: null,
  deleted: null,
});

/** 並べる行（古い順） */
export const AUTO_ITEMS: readonly TimelineItem[] = [
  line(TAKA, "09:00", [{ field: "created", from: null, to: "EG-129", note: "EG-128 を複製して作った" }]),
  line(TAKA, "09:05", [{ field: "scope", from: "営業", to: "受託開発" }]),
  line(TAKA, "09:10", [{ field: "link", from: null, to: "EG-130", note: "related" }]),
  line(TAKA, "09:15", [{ field: "guest_share", from: null, to: "サンプル商事の窓口" }]),
  line(TAKA, "09:30", [{ field: "no_spec_reason", from: null, to: "確かめる物が無い" }]),
  line({ ...TAKA, by: "ai" }, "10:41", [{ field: "stage", from: "実行中", to: "作業中" }]),
  line({ ...TAKA, by: "ai" }, "10:42", [{ field: "delegated_to_clone", from: "true", to: "false" }]),
  line({ by: "system" }, "11:00", [{ field: "stage", from: "実行中", to: "承認待ち" }]),
  line(TAKA, "11:20", [{ field: "deleted", from: "false", to: "true" }]),
  line(TAKA, "11:25", [{ field: "deleted", from: "true", to: "false" }]),
];

/** モックの状態の中身（Frame の中に置く） */
export function AutoThread(): ReactNode {
  return (
    <div className="k-root k-page">
      <ThreadList items={toItems(AUTO_ITEMS)} />
    </div>
  );
}
