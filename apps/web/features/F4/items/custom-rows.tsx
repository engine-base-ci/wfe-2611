"use client";
// 会社の項目の行（K-569）。用意してある項目と同じ Pair（名前と入力の 1 組）に包み、マスタの並びの順に出す。
//   包む要素を作らない（表の直の子が 用意してある 9 行 → 会社の項目 → 確認項目 の並びになる）。長い文章の行は全幅
//   look="props"（K-1460・作る面の属性の並び）は K-1454 の行の部品 PropRow（data-prop="field:<項目の id>"・必須は required・長い文章は full）
import { Building2 } from "lucide-react";
import type { ReactNode } from "react";
import { Pair } from "@/features/F4/doc/views";
import { PropRow } from "@/features/F4/doc/notion/notion-parts";
import { CustomInput } from "./custom-input";
import type { FieldValue, TicketField } from "./field-values";

export interface CustomRowsProps {
  /** 包む形：grid＝今の Pair（既定）／props＝属性の並びの行 */
  look?: "grid" | "props";
  fields: readonly TicketField[];
  values: Readonly<Record<string, FieldValue>>;
  errors?: Readonly<Record<string, string>>;
  onChange: (id: string, value: FieldValue) => void;
}

/** 会社の項目 1 つを属性の並びの行（PropRow）に包む：data-prop="field:<項目の id>"・必須は印・長い文章は全幅。
 *  作る面（CustomRows の look="props"）と詳細の並び（items-panel.tsx）が読む 1 か所 */
export function FieldPropRow({ field, children }: { field: TicketField; children: ReactNode }) {
  return (
    <PropRow
      icon={Building2}
      name={field.name}
      propKey={`field:${field.id}`}
      required={field.required}
      full={field.field_type === "long_text"}
    >
      {children}
    </PropRow>
  );
}

export function CustomRows({ look = "grid", fields, values, errors = {}, onChange }: CustomRowsProps) {
  return (
    <>
      {fields.map((f) => {
        const input = (
          <CustomInput field={f} value={values[f.id]} error={errors[f.id]} onChange={(v) => onChange(f.id, v)} />
        );
        const full = f.field_type === "long_text";
        return look === "props" ? (
          <FieldPropRow key={f.id} field={f}>
            {input}
          </FieldPropRow>
        ) : (
          <Pair key={f.id} name={f.name} required={f.required} full={full}>
            {input}
          </Pair>
        );
      })}
    </>
  );
}

/** 行の名前の字（表の行は .k-f4d-name の最初の字・属性の行は .k-prop-name の字の部分。印と必須の印は除く） */
function rowName(row: HTMLElement): string | null {
  const pair = row.querySelector(".k-f4d-name");
  if (pair) return pair.firstChild?.textContent ?? null;
  const prop = row.querySelector(".k-prop-name");
  if (!prop) return null;
  return Array.from(prop.childNodes)
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent ?? "")
    .join("")
    .trim();
}

/** 誤りのある最初の欄にキーボードの場所を移す（names は表の並びの順の行の名前。行の名前の字で行を探し、その行の最初の入力へ）。
 *  表の行（.k-f4d-pair）と属性の行（.k-prop-row・K-1460）のどちらも探す */
export function focusFirstError(root: HTMLElement | null, names: readonly string[]): void {
  if (!root) return;
  const rows = Array.from(root.querySelectorAll<HTMLElement>(":scope > .k-f4d-pair, :scope > .k-prop-row"));
  for (const n of names) {
    const row = rows.find((r) => rowName(r) === n);
    const target = row?.querySelector<HTMLElement>(
      "input:not([type=hidden]):not([disabled]), textarea, .k-select-trigger, .k-kselect-trigger, [role=combobox]",
    );
    if (target) {
      target.focus();
      return;
    }
  }
}
