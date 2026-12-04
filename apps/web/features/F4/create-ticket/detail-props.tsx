"use client";
// 題名の下の属性の並び（K-1454 が section.k-props と行 PropRow を置く）のうち、その場で直せる 4 行の値（K-1455・R15・下絵 v104-notion-prop-stage・-due）。
//   状態＝F6.StageSlot（選ぶ欄 KSelect・書けない人は字の札・仕組みの段は鍵の札）／優先度＝PriorityField（マスタの顔の選ぶ欄・理由の小窓）／
//   期限＝炎（F7.DueSlot の中）→ 日付の欄 → 過ぎた日数「N 日過ぎ」（[data-over]）／開始日＝F7.StartSlot（日付の欄・なくせる）。
//   どれも頁と右の窓で同じ（layout で分けない）。担当者は F8.AssigneeSlot のまま（この葉は触らない・D-128.202・D-148.3）
import type { ReactNode } from "react";
import * as F6 from "@/features/F6/detail-slots";
import * as F7 from "@/features/F7/detail-slots";
import type { PriorityChoice } from "@/features/F4/items/field-values";
import { PriorityField } from "@/features/F4/items/priority-field";
import { daysOver, mmddWeek } from "./detail-head";
import type { SlotTicket } from "./detail-slots";

export interface PropStage {
  key: string | null;
  name: string;
}

/** 属性「状態」の値。children に渡す字の札は書けない人に出る（[data-part="stage"]） */
export function StagePropValue({ slot, stage }: { slot: SlotTicket; stage: PropStage | null }): ReactNode {
  return (
    <F6.StageSlot ticket={slot}>
      {stage ? (
        <span className="k-detail-stage" data-stage={stage.key ?? "custom"} data-part="stage">
          {stage.name}
        </span>
      ) : (
        ""
      )}
    </F6.StageSlot>
  );
}

interface PriorityPropProps {
  slot: SlotTicket;
  /** getTicket の ticket.priority */
  priority: string;
  /** 会社の優先度の段（K-1427 が詳細の入口で読む・読み中・読めないときは null） */
  priorities: readonly PriorityChoice[] | null;
}

/** 属性「優先度」の値（書けるのは can.actual が真の人） */
export function PriorityPropValue({ slot, priority, priorities }: PriorityPropProps): ReactNode {
  const can = slot.detail["can"] as { actual?: boolean } | undefined;
  return (
    <PriorityField
      ticketId={slot.id}
      value={priority}
      rows={priorities}
      canEdit={can?.actual === true}
      reload={slot.reload}
    />
  );
}

/** 属性「期限」の値：炎 → 日付の欄（書けない人は字）→ 過ぎた日数 */
export function DuePropValue({ slot, due }: { slot: SlotTicket; due: string | null }): ReactNode {
  const over = daysOver(due);
  return (
    <>
      <F7.DueSlot ticket={slot}>{due ? mmddWeek(due) : ""}</F7.DueSlot>
      {over > 0 ? <span data-over>{`${over} 日過ぎ`}</span> : null}
    </>
  );
}

/** 属性「開始日」の値（書けない人は字） */
export function StartPropValue({ slot, start }: { slot: SlotTicket; start: string | null }): ReactNode {
  return <F7.StartSlot ticket={slot}>{start ? mmddWeek(start) : ""}</F7.StartSlot>;
}
