"use client";
// 詳細の属性の「開始日」の行の値（K-1455・K-483 の決まり）。getTicket の can.due が真のときだけ日付の欄 DateField（K-1436・なくせる・範囲のもう片方は期限）。
//   日を選ぶとすぐ updateTicket に { start_on, expected_start_on } を 1 回（理由は要らない）、なくすと { start_on: null, expected_start_on }。
//   断り（use-prop-save.ts の振り分け）：422 E-VAL-028 はその番号の正本の文・ほかの 422 は E-FLD-003 の正本の文を欄の下に／403・503 は知らせ。
//   値は詳細の答えのまま（送った後の読み直しで替わる・断れば元の日のまま）。偽・無しなら今の字（children）のまま。頁と右の窓の両方で同じ
import { useState, type ReactNode } from "react";
import { DateField, notify } from "@/components/k";
import type { SlotTicket } from "@/features/F4/create-ticket/detail-slots";
import { usePropSave } from "@/features/F4/items/use-prop-save";
import { jstToday } from "./due-dates";

export interface StartSlotProps {
  ticket: SlotTicket;
  children: ReactNode;
}

interface StartDetail {
  ticket?: { due_on?: string | null; start_on?: string | null };
  can?: { due?: boolean };
}

export function StartSlot({ ticket, children }: StartSlotProps): ReactNode {
  const d = ticket.detail as StartDetail;
  if (d.can?.due !== true) return children;
  return (
    <StartField
      id={ticket.id}
      start={d.ticket?.start_on ?? null}
      due={d.ticket?.due_on ?? null}
      reload={ticket.reload}
    />
  );
}

interface StartFieldProps {
  id: string;
  start: string | null;
  due: string | null;
  reload: () => Promise<void>;
}

function StartField(p: StartFieldProps) {
  const { save, busy } = usePropSave(p.id, p.reload);
  const [error, setError] = useState<string | null>(null);
  const pick = async (ymd: string | null) => {
    if (busy || ymd === p.start) return;
    setError(null);
    const r = await save({ start_on: ymd, expected_start_on: p.start });
    if (r.kind === "field") setError(r.text);
    if (r.kind === "toast" || r.kind === "gone") notify(r.text, { type: "error" });
  };
  return (
    <DateField
      label="開始日"
      name="prop-start"
      value={p.start}
      today={jstToday(new Date())}
      other={p.due ? { ymd: p.due, role: "due" } : null}
      clearable
      error={error}
      onChange={(ymd) => void pick(ymd)}
    />
  );
}
