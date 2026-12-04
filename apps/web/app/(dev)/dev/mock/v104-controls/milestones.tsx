"use client";
// v1.0.4 のチケットの設定 › 節目のマスタの下絵（D2・answer=64c4dc682019・置き場の登録と一緒に K-1493 が運ぶ）。外枠と見出しとタブは今のチケットの設定の頁（WsFrame・TicketSettings）
import { MilestoneDeleteDialog, MilestonesPanel, type MilestoneRow } from "@/features/F9/settings/milestone-panel";
import { TicketSettings } from "@/features/F9/settings/views";
import type { Theme } from "@/lib/theme";
import { WsFrame } from "../f9/ws-frame";
import { TODAY } from "./data";

const ROWS: readonly MilestoneRow[] = [
  { id: "ms-1", name: "12 月の締め", due: "2026-12-25", used: 14 },
  { id: "ms-2", name: "保守契約の更新", due: "2027-01-15", used: 6 },
  { id: "ms-3", name: "新年度の準備", due: "2027-03-31", used: 0 },
];

export function MilestonesMock({ theme, editing, deleting }: { theme: Theme; editing?: string; deleting?: string }) {
  const target = ROWS.find((r) => r.id === deleting);
  return (
    <WsFrame
      theme={theme}
      active="rules"
      {...(target ? { dialog: <MilestoneDeleteDialog target={target} rows={ROWS} to="ms-2" /> } : {})}
    >
      <TicketSettings tab="milestones">
        <MilestonesPanel rows={ROWS} today={TODAY} {...(editing ? { editing } : {})} />
      </TicketSettings>
    </WsFrame>
  );
}
