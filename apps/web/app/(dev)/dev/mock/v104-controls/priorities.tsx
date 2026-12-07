"use client";
// v1.0.4 のチケットの設定 › 優先度のマスタの下絵（D2）。外枠と見出しとタブは今のチケットの設定の頁（段 10 の下絵の WsFrame・TicketSettings）
import { PrioritiesPanel, PriorityDeleteDialog, type PriorityRow } from "@/features/F9/settings/priority-panel";
import { TicketSettings } from "@/features/F9/settings/views";
import type { Theme } from "@/lib/theme";
import { WsFrame } from "../f9/ws-frame";

const ROWS: readonly PriorityRow[] = [
  { id: "p-high", name: "高", tone: "danger", dir: "up", reasonRequired: true, used: 8 },
  { id: "p-mid", name: "中", tone: "amber", dir: "flat", reasonRequired: false, isDefault: true, used: 41 },
  { id: "p-low", name: "低", tone: "neutral", dir: "down", reasonRequired: false, used: 12 },
];

export function PrioritiesMock({ theme, editing, deleting }: { theme: Theme; editing?: string; deleting?: string }) {
  const target = ROWS.find((r) => r.id === deleting);
  return (
    <WsFrame
      theme={theme}
      active="rules"
      {...(target ? { dialog: <PriorityDeleteDialog target={target} rows={ROWS} to="p-mid" /> } : {})}
    >
      <TicketSettings tab="priorities">
        <PrioritiesPanel rows={ROWS} {...(editing ? { editing } : {})} />
      </TicketSettings>
    </WsFrame>
  );
}
