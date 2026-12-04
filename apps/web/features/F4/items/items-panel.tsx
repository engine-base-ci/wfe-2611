"use client";
// 詳細の属性の並び（K-1153 → K-1454 で Notion の頁の作法の 1 本の並びに組み直した）。
//   section.k-props（region「属性」）の中に notion-parts の PropRow を並べる（行の作りは写さない）。区（担当・日付と時間・関連）の見出しは無い。
//   並び：状態・担当者・承認する人・優先度・種別・期限・開始日・予定時間・実績時間・節目・グループ・親・会社の項目（並びの順 position・型で分けない・D-150.36・D-150.37）。
//   用意してある項目の中身は差し込み口（slots）で受ける。無ければ値は空。状態・種別・実績時間・グループは渡したときだけ行を出す
//   （開発用の頁は渡さない・本物の詳細は detail-props.tsx が全部渡す）。会社の項目は必須なら印、長い文章なら全幅の行。
//   確認項目は詳細の本文の下へ移った（K-1454・ここでは出さない）
import {
  Building2,
  CalendarDays,
  CircleDot,
  Clock,
  CornerLeftUp,
  Flag,
  Milestone,
  Tag,
  User,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { PropRow } from "@/features/F4/doc/notion/notion-parts";
import "@/features/F4/doc/doc.css";
import "@/features/F4/doc/extra.css";
import { PanelValue, type PanelField } from "./panel-value";
import { useFieldSave } from "./use-field-save";

export type PanelSlot =
  | "stage"
  | "assignee"
  | "approver"
  | "priority"
  | "kind"
  | "due"
  | "start"
  | "estimate"
  | "actual"
  | "milestone"
  | "group"
  | "parent";

export interface ItemsPanelProps {
  ticketId: string;
  fields: readonly PanelField[];
  slots?: Partial<Record<PanelSlot, ReactNode>>;
  /** 並びに足す class（段 8 の期限の小窓を重ねる印 k-f7-due-anchor・K-599） */
  className?: string;
  onReload: () => void;
}

interface RowDef {
  key: PanelSlot;
  name: string;
  icon: LucideIcon;
  /** 差し込みを渡したときだけ行を出す */
  optional?: boolean;
}

/** 用意してある項目の並び（試験とほかの葉が data-prop で当てる・K-1454 の当て所の表） */
const ROWS: readonly RowDef[] = [
  { key: "stage", name: "状態", icon: CircleDot, optional: true },
  { key: "assignee", name: "担当者", icon: User },
  { key: "approver", name: "承認する人", icon: UserCheck },
  { key: "priority", name: "優先度", icon: Flag },
  { key: "kind", name: "種別", icon: Tag, optional: true },
  { key: "due", name: "期限", icon: CalendarDays },
  { key: "start", name: "開始日", icon: CalendarDays },
  { key: "estimate", name: "予定時間", icon: Clock },
  { key: "actual", name: "実績時間", icon: Clock, optional: true },
  { key: "milestone", name: "節目", icon: Milestone },
  { key: "group", name: "グループ", icon: Users, optional: true },
  { key: "parent", name: "親", icon: CornerLeftUp },
];

export function ItemsPanel({ ticketId, fields, slots = {}, className, onReload }: ItemsPanelProps) {
  const saver = useFieldSave(ticketId);
  const sorted = [...fields].sort((a, b) => a.position - b.position);
  return (
    <section aria-label="属性" className={className ? `k-props ${className}` : "k-props"}>
      {ROWS.filter((r) => !r.optional || slots[r.key] !== undefined).map((r) => (
        <PropRow key={r.key} icon={r.icon} name={r.name} propKey={r.key}>
          {slots[r.key]}
        </PropRow>
      ))}
      {sorted.map((f) => (
        <PropRow
          key={f.id}
          icon={Building2}
          name={f.name}
          propKey={`field:${f.id}`}
          required={f.required}
          full={f.field_type === "long_text"}
        >
          <PanelValue field={f} saver={saver} onReload={onReload} />
        </PropRow>
      ))}
    </section>
  );
}
