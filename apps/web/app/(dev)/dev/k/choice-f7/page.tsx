"use client";
// 期限を変える小窓の四角の見本（K-1311）。置き場の f7-tidy-due は先方の締めを渡さないので四角が出ない。
//   ここは先方の締めを渡して「先方の締め」の四角を出し、印と字のずれを測る（K1311-UI-002）。口は呼ばない
import { DuePopover } from "@/features/F7/due/views";

export default function ChoiceF7Page() {
  return (
    <main className="k-root k-page" aria-labelledby="choice-f7-h">
      <h1 id="choice-f7-h">期限を変える小窓の四角（K-1311）</h1>
      <DuePopover
        today="2026-11-29"
        picked="2026-12-05"
        month={{ year: 2026, month: 12 }}
        quick={[]}
        time="18:00"
        clientDeadline="2026-12-10"
        approver="高本"
        reason=""
      />
    </main>
  );
}
