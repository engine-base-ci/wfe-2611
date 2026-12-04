"use client";
// 題名の下の属性の並び（K-1454 が section.k-props と行 PropRow を置く）のうち、その場で直せる 4 行の値（K-1455・R15・下絵 v104-notion-prop-stage・-due）。
//   状態＝F6.StageSlot（選ぶ欄 KSelect・書けない人は字の札・仕組みの段は鍵の札）／優先度＝PriorityField（マスタの顔の選ぶ欄・理由の小窓）／
//   期限＝炎（F7.DueSlot の中）→ 日付の欄 → 過ぎた日数「N 日過ぎ」（[data-over]）／開始日＝F7.StartSlot（日付の欄・なくせる）。
//   どれも頁と右の窓で同じ（layout で分けない）。担当者は F8.AssigneeSlot のまま（この葉は触らない・D-128.202・D-148.3）
//   K-1458：種別・グループ・節目の行の値を選ぶ欄に（items/kind-group-fields.tsx・書ける人だけ欄・ほかは顔の字）
//   K-1501：グループの欄に詳細の child_count（見える直接の子の数）を渡す（1 以上なら移し方の小窓を開く）
import type { ReactNode } from "react";
import * as F6 from "@/features/F6/detail-slots";
import * as F7 from "@/features/F7/detail-slots";
import type { PriorityChoice } from "@/features/F4/items/field-values";
import { PriorityField } from "@/features/F4/items/priority-field";
import {
  GroupField,
  KindField,
  MilestoneField,
  type KindNow,
  type MilestoneNow,
} from "@/features/F4/items/kind-group-fields";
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

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
/** 詳細の child_count（数でなければ 0） */
const childCountOf = (slot: SlotTicket): number => {
  const n = Number(slot.detail["child_count"] ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
/** 書けるか（getTicket の can.actual・app.ticket_writable と同じ） */
const canWrite = (slot: SlotTicket): boolean => {
  const can = slot.detail["can"];
  return isObj(can) && can["actual"] === true;
};
const ticketOf = (slot: SlotTicket): Record<string, unknown> => {
  const t = slot.detail["ticket"];
  return isObj(t) ? t : {};
};

/** getTicket の kind と ticket.kind_id → 今の種別 */
function kindNow(slot: SlotTicket): KindNow | null {
  const k = slot.detail["kind"];
  const id = str(ticketOf(slot)["kind_id"]) ?? (isObj(k) ? str(k["id"]) : null);
  const name = isObj(k) ? str(k["name"]) : null;
  if (!id || !name || !isObj(k)) return null;
  return { id, name, color: str(k["color"]) };
}

/** getTicket の milestone（{id, name, due_on} | null・K-1492） */
function milestoneNow(slot: SlotTicket): MilestoneNow | null {
  const m = slot.detail["milestone"];
  if (!isObj(m)) return null;
  const id = str(m["id"]);
  const name = str(m["name"]);
  return id && name ? { id, name, due_on: str(m["due_on"]) } : null;
}

/** 属性「種別」の値（選ぶ欄 combobox「種別」・K-1458） */
export function KindPropValue({ slot }: { slot: SlotTicket }): ReactNode {
  return <KindField ticketId={slot.id} kind={kindNow(slot)} canEdit={canWrite(slot)} reload={slot.reload} />;
}

/** 属性「グループ」の値（選ぶ欄 combobox「グループ」・選び肢は外枠の書けるグループ・K-1458） */
export function GroupPropValue({ slot }: { slot: SlotTicket }): ReactNode {
  return (
    <GroupField
      ticketId={slot.id}
      scopeId={str(ticketOf(slot)["scope_id"])}
      childCount={childCountOf(slot)}
      canEdit={canWrite(slot)}
      reload={slot.reload}
    />
  );
}

/** 属性「節目」の値（選ぶ欄 combobox「節目」・K-1458） */
export function MilestonePropValue({ slot }: { slot: SlotTicket }): ReactNode {
  return (
    <MilestoneField ticketId={slot.id} milestone={milestoneNow(slot)} canEdit={canWrite(slot)} reload={slot.reload} />
  );
}
