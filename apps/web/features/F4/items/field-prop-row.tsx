"use client";
// 会社の項目 1 つを属性の並びの行（K-1454 の PropRow）に包む共通の行の部品（K-1460）。
//   data-prop="field:<項目の id>"・必須は印・長い文章は全幅。作る面（custom-rows.tsx の look="props"）と詳細の並びが読む 1 か所
import { Building2 } from "lucide-react";
import type { ReactNode } from "react";
import { PropRow } from "@/features/F4/doc/notion/notion-parts";
import type { TicketField } from "./field-values";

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
