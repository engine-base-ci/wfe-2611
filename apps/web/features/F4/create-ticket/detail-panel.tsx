"use client";
// チケットの詳細の右のパネル（K-226・K-571 → K-1454 で Notion の頁の作法に）。広い画面の頁だけ。1023 以下は本文の下に回る（ticket-detail.css）。
//   タブ：やり取り（開いたときの今いるタブ）・〈見ている人〉のAI の 2 つ。タブの列と中身は段 7 の F6.PanelTabsSlot（F6 の TalkTabs）が描く。
//   属性（担当者・期限ほか）は題名の下の属性の並び（detail-props.tsx）へ、確認項目・ゲストに見せる・実行の記録は左の列へ移した（answer=995d11b3a16a）。
//   閉じる・開くは今のまま（閉じたら左の列が広がる）
import { Bot, PanelRight } from "lucide-react";
import type { RefObject } from "react";
import * as F6 from "@/features/F6/detail-slots";
import type { SlotTicket } from "./detail-slots";

export interface DetailPanelProps {
  me: string;
  hidden: boolean;
  /** パネルに足す class（段 8 の印など） */
  className?: string;
  /** パネルを開いたときにキーボードの場所を移す先（パネルを閉じる） */
  closeRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  /** 差し込み口に渡す値（K-380） */
  slot: SlotTicket;
}

export function DetailPanel(p: DetailPanelProps) {
  return (
    <aside
      aria-label="チケットのパネル"
      className={p.className ? `k-detail-panel ${p.className}` : "k-detail-panel"}
      hidden={p.hidden}
    >
      <button
        ref={p.closeRef}
        type="button"
        className="k-detail-panel-close"
        aria-label="パネルを閉じる"
        title="パネルを閉じる"
        onClick={p.onClose}
      >
        <PanelRight size={16} aria-hidden="true" />
      </button>
      <F6.PanelTabsSlot ticket={p.slot}>
        <nav aria-label="パネルのタブ" className="k-detail-tabs">
          <button type="button" aria-current="page">
            やり取り
          </button>
          {p.me ? (
            <button type="button" aria-disabled="true" tabIndex={-1} title="まだ使えません">
              <Bot size={14} aria-hidden="true" />
              {`${p.me}のAI`}
            </button>
          ) : null}
        </nav>
      </F6.PanelTabsSlot>
    </aside>
  );
}
