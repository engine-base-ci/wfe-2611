"use client";
// チケットの詳細の属性の並び（K-1454・Notion の頁の作法・answer=995d11b3a16a）。題名の下に置く（頁も窓も同じ）。
//   前は右のパネル（detail-panel.tsx）の「項目」タブにあった差し込み口を、そのまま ItemsPanel に渡すだけ（行を描くのは items-panel.tsx）。
//   値と差し込み口の動きは今のまま：状態は段 7 の F6.StageSlot（段の札・詳細の本体が包んで渡す）・担当者は段 9 の F8.AssigneeSlot・期限は段 8 の F7.DueSlot（K-1455 の DuePropValue）
//   （小窓の重ね先 k-f7-due-anchor は属性の並びに付ける・K-599）・予定時間と実績時間は F6.EstimateSlot・F6.ActualTimeSlot・親は ParentRowSlot。
//   口が返さない値（マイルストーン）は空（嘘の値を書かない・選ぶ欄は K-1458）。グループは外枠と同じ問い合わせの答えから引き、読めなければ行を出さない（G-16）。
//   答えが届くまでは行を空の値で置いて場所を取る（届いてから行を差し込むと帯・本文・確認項目が 1 行ぶん下へずれる）
// 題名の下の属性の並び（K-1454 が section.k-props と行 PropRow を置く）のうち、その場で直せる 4 行の値（K-1455・R15・下絵 v104-notion-prop-stage・-due）。
//   状態＝F6.StageSlot（選ぶ欄 KSelect・書けない人は字の札・仕組みの段は鍵の札）／優先度＝PriorityField（マスタの顔の選ぶ欄・理由の小窓）／
//   期限＝炎（F7.DueSlot の中）→ 日付の欄 → 過ぎた日数「N 日過ぎ」（[data-over]）／開始日＝F7.StartSlot（日付の欄・なくせる）。
//   どれも頁と右の窓で同じ（layout で分けない）。担当者は F8.AssigneeSlot のまま（この葉は触らない・D-128.202・D-148.3）
//   K-1458：種別・グループ・マイルストーンの行の値を選ぶ欄に（items/kind-group-fields.tsx・書ける人だけ欄・ほかは顔の字）
//   K-1501：グループの欄に詳細の child_count（見える直接の子の数）を渡す（1 以上なら移し方の小窓を開く）
//   K-1455 の値（期限・開始日・優先度）と K-1458 の値（種別・グループ・マイルストーン）は DetailProps の行に差し込む。状態は詳細の本体が F6.StageSlot で包んで渡す（stageSlot）。
import type { ComponentProps, ReactNode } from "react";
import { ColorTag, colorOf } from "@/components/k";
import * as F6 from "@/features/F6/detail-slots";
import * as F7 from "@/features/F7/detail-slots";
import * as F8 from "@/features/F8/handover/detail-slots";
import type { PriorityChoice } from "@/features/F4/items/field-values";
import { ItemsPanel } from "@/features/F4/items/items-panel";
import { PriorityField } from "@/features/F4/items/priority-field";
import {
  GroupField,
  KindField,
  MilestoneField,
  type KindNow,
  type MilestoneNow,
} from "@/features/F4/items/kind-group-fields";
import { daysOver, mmddWeek } from "./detail-head";
import { ParentRowSlot } from "./detail-entry-slots";
import type { SlotTicket } from "./detail-slots";
import type { DetailField } from "./detail-types";
import type { ScopeRow } from "./ticket-shell";

export interface PropStage {
  key: string | null;
  name: string;
  color_key?: string | null;
}

/** 属性「状態」の値。children に渡す字の札は書けない人に出る（[data-part="stage"]） */
export function StagePropValue({ slot, stage }: { slot: SlotTicket; stage: PropStage | null }): ReactNode {
  return (
    <F6.StageSlot ticket={slot}>
      {stage ? (
        <span data-stage={stage.key ?? "custom"} data-part="stage">
          <ColorTag color={colorOf(stage)}>{stage.name}</ColorTag>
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
  return { id, name, color_key: str(k["color_key"]) };
}

/** getTicket の milestone（{id, name, due_on, color_key} | null・K-1492・K-1621） */
function milestoneNow(slot: SlotTicket): MilestoneNow | null {
  const m = slot.detail["milestone"];
  if (!isObj(m)) return null;
  const id = str(m["id"]);
  const name = str(m["name"]);
  return id && name ? { id, name, due_on: str(m["due_on"]), color_key: str(m["color_key"]) } : null;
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

/** 属性「マイルストーン」の値（選ぶ欄 combobox「マイルストーン」・K-1458） */
export function MilestonePropValue({ slot }: { slot: SlotTicket }): ReactNode {
  return (
    <MilestoneField ticketId={slot.id} milestone={milestoneNow(slot)} canEdit={canWrite(slot)} reload={slot.reload} />
  );
}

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
  /** 状態の行の中身（段 7 の F6.StageSlot で包んだ段の札。差し込み口は詳細の本体 ticket-detail.tsx が持つ・K-380） */
  stageSlot: ReactNode;
  /** 会社の優先度の段（K-1427 が詳細の入口で読む・読み中・読めないときは null） */
  priorities: readonly PriorityChoice[] | null;
  assignee: string | null;
  approver: string | null;
  scopes: ScopeRow[] | null;
  /** グループの答えがまだ届いていない（チケットにグループがあれば行を空で置いておく） */
  scopesPending: boolean;
  /** 追加項目（getTicket の fields・並びの順） */
  fields: DetailField[];
  /** 詳細を読み直す（追加項目が消されたとき・K-1153） */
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
        priority: <PriorityPropValue slot={p.slot} priority={t.priority} priorities={p.priorities} />,
        kind: <KindPropValue slot={p.slot} />,
        due: <DuePropValue slot={p.slot} due={t.due_on} />,
        start: <StartPropValue slot={p.slot} start={t.start_on} />,
        estimate: <F6.EstimateSlot ticket={p.slot}>{""}</F6.EstimateSlot>,
        // 実績時間は詳細の答えに時間（time）があるときだけ行を出す（無ければ行ごと出さない・K1454-UI-002）
        ...(p.slot.detail["time"] ? { actual: <F6.ActualTimeSlot ticket={p.slot}>{""}</F6.ActualTimeSlot> } : {}),
        milestone: <MilestonePropValue slot={p.slot} />,
        ...(groupRow !== undefined ? { group: p.scopesPending ? groupRow : <GroupPropValue slot={p.slot} /> } : {}),
        parent: <ParentRowSlot ticket={p.slot} />,
      }}
    />
  );
}
