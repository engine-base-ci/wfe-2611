"use client";
// チケットの詳細の属性の並び（K-1454・Notion の頁の作法・answer=995d11b3a16a）。題名の下に置く（頁も窓も同じ）。
//   前は右のパネル（detail-panel.tsx）の「項目」タブにあった差し込み口を、そのまま ItemsPanel に渡すだけ（行を描くのは items-panel.tsx）。
//   値と差し込み口の動きは今のまま：状態は段 7 の F6.StageSlot（段の札・詳細の本体が包んで渡す）・担当者は段 9 の F8.AssigneeSlot・期限の ▾ は段 8 の F7.DueSlot
//   （小窓の重ね先 k-f7-due-anchor は属性の並びに付ける・K-599）・予定時間と実績時間は F6.EstimateSlot・F6.ActualTimeSlot・親は ParentRowSlot。
//   口が返さない値（節目）は空（嘘の値を書かない・選ぶ欄は K-1458）。グループは外枠と同じ問い合わせの答えから引き、読めなければ行を出さない（G-16）。
//   答えが届くまでは行を空の値で置いて場所を取る（届いてから行を差し込むと帯・本文・確認項目が 1 行ぶん下へずれる）
import type { ComponentProps, ReactNode } from "react";
import * as F6 from "@/features/F6/detail-slots";
import * as F7 from "@/features/F7/detail-slots";
import * as F8 from "@/features/F8/handover/detail-slots";
import { ItemsPanel } from "@/features/F4/items/items-panel";
import { InertButton, KindPill, daysOver, mmddWeek } from "./detail-head";
import { ParentRowSlot } from "./detail-entry-slots";
import type { SlotTicket } from "./detail-slots";
import type { DetailField } from "./detail-types";
import type { ScopeRow } from "./ticket-shell";

export interface PropsTicket {
  scope_id?: string | null;
  start_on: string | null;
  due_on: string | null;
  priority: string;
}

type PanelFields = ComponentProps<typeof ItemsPanel>["fields"];

export interface DetailPropsProps {
  ticketId: string;
  ticket: PropsTicket;
  kind: { name: string; color?: string | null } | null;
  /** 状態の行の中身（段 7 の F6.StageSlot で包んだ段の札。差し込み口は詳細の本体 ticket-detail.tsx が持つ・K-380） */
  stageSlot: ReactNode;
  assignee: string | null;
  approver: string | null;
  scopes: ScopeRow[] | null;
  /** グループの答えがまだ届いていない（チケットにグループがあれば行を空で置いておく） */
  scopesPending: boolean;
  /** 会社の項目（getTicket の fields・並びの順） */
  fields: DetailField[];
  /** 詳細を読み直す（会社の項目が消されたとき・K-1153） */
  onReload: () => void;
  /** 差し込み口に渡す値（K-380） */
  slot: SlotTicket;
}

const groupOf = (scopes: ScopeRow[] | null, id: string | null | undefined): string => {
  const s = scopes?.find((x) => x.id === id) ?? null;
  if (!s) return "";
  return s.ticket_prefix ? `${s.name}（${s.ticket_prefix}）` : s.name;
};

export function DetailProps(p: DetailPropsProps) {
  const t = p.ticket;
  const over = daysOver(t.due_on);
  const group = groupOf(p.scopes, t.scope_id);
  // 届く前は空の値で行を置く（グループの無いチケットは置かない）。届いて読めない・合うグループが無いと分かったら行を外す
  const groupRow = p.scopesPending ? (t.scope_id ? "" : undefined) : group || undefined;
  return (
    <ItemsPanel
      ticketId={p.ticketId}
      fields={p.fields as unknown as PanelFields}
      onReload={p.onReload}
      className="k-f7-due-anchor"
      slots={{
        stage: p.stageSlot,
        assignee: (
          <F8.AssigneeSlot ticket={p.slot}>
            {p.assignee ? (
              <span className="k-detail-who">
                <span className="k-detail-avatar" aria-hidden="true">
                  {p.assignee.slice(0, 1)}
                </span>
                {p.assignee}
              </span>
            ) : (
              ""
            )}
          </F8.AssigneeSlot>
        ),
        approver: p.approver ?? "",
        priority: t.priority === "high" ? "高" : "中",
        kind: <KindPill kind={p.kind} />,
        due: (
          <span data-over={over > 0 || undefined}>
            {t.due_on ? mmddWeek(t.due_on) : ""}
            {over > 0 ? `${over} 日過ぎ` : ""}
            <F7.DueSlot ticket={p.slot}>
              <InertButton label="期限を変える" size="sm" className="k-detail-due-btn">
                ▾
              </InertButton>
            </F7.DueSlot>
          </span>
        ),
        start: t.start_on ? mmddWeek(t.start_on) : "",
        estimate: <F6.EstimateSlot ticket={p.slot}>{""}</F6.EstimateSlot>,
        // 実績時間は詳細の答えに時間（time）があるときだけ行を出す（無ければ行ごと出さない・K1454-UI-002）
        ...(p.slot.detail["time"] ? { actual: <F6.ActualTimeSlot ticket={p.slot}>{""}</F6.ActualTimeSlot> } : {}),
        milestone: "",
        ...(groupRow !== undefined ? { group: groupRow } : {}),
        parent: <ParentRowSlot ticket={p.slot} />,
      }}
    />
  );
}
