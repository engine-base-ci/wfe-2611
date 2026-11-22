"use client";
// 分身の部屋と、チケットの詳細（右のパネルに「〈名〉のAI」を開いた形）を組む枠（段 6 の下絵・room の束）。
//   部屋：外枠（Shell）→ 頭（顔・名前・タブ）→ 本文。チケット：段 7 の下絵（mock/f6）と同じクラスで詳細を組む（本番の差し込み口は K-380・K-382）
import { PanelRight } from "lucide-react";
import type { ReactNode } from "react";
import { DocTools, PageBody, Prose, Shell, Toaster } from "@/components/k";
import { DetailTitle, InertButton, StagePill } from "@/features/F4/create-ticket/detail-head";
import "@/features/F4/create-ticket/ticket-detail.css";
import { RoomHead, type RoomTab } from "@/features/F5/room/head";
import { AiPanelTabs } from "@/features/F5/room/ticket-talk";
import type { Theme } from "@/lib/theme";
import type { ProductState } from "../types";

export const ME = "高本";
const WORKSPACE = { name: "ENGINE BASE", initial: "E" } as const;
const MEMBER = { name: ME, initial: "高" } as const;
const TAB_LABEL: Record<RoomTab, string> = { now: "ようす", talk: "話す", done: "やったこと" };

/** PC のつながり（PS2 だけつながっている。PS0 は未つなぎ・PS3 は閉じている） */
const connected = (ps: ProductState) => ps === "PS2";

export function roomSub({ ps }: { ps: ProductState }): string {
  if (ps === "PS0") return "高本 聖斗 の分身 ・ 今日から ・ PC がまだ";
  if (ps === "PS3") return "高本 聖斗 の分身 ・ 高本の MacBook は閉じています ・ 2026/09/12 から一緒に働いている";
  return "高本 聖斗 の分身 ・ 高本の MacBook で働く ・ 2026/09/12 から一緒に働いている";
}

export function RoomPage({ theme, ps, tab, children }: { theme: Theme; ps: ProductState; tab: RoomTab; children: ReactNode }) {
  return (
    <Toaster>
      <Shell
        role="R1"
        screen={tab === "talk" ? "clone-chat" : "ai-activity"}
        crumbs={[{ label: `${ME}のAI` }, { label: TAB_LABEL[tab] }]}
        workspace={WORKSPACE}
        member={MEMBER}
        bridgeConnected={connected(ps)}
        theme={theme}
      >
        <PageBody labelledBy="room-title">
          <RoomHead name={`${ME}のAI`} initial="高" sub={roomSub({ ps })} active={tab} />
          <div className="k-room-body">{children}</div>
        </PageBody>
      </Shell>
    </Toaster>
  );
}

/** スマホの部屋（キャンバス MbAI）は見出しの帯だけ（タブは出さず、中身が縦に積む） */
export function RoomMobilePage({ theme, children }: { theme: Theme; children: ReactNode }) {
  return (
    <Toaster>
      <Shell
        role="R1"
        screen="ai-activity"
        crumbs={[{ label: `${ME}のAI` }]}
        workspace={WORKSPACE}
        member={MEMBER}
        bridgeConnected
        theme={theme}
      >
        <PageBody labelledBy="room-title">
          <header className="k-page-head">
            <h1 id="room-title">{`${ME}のAI`}</h1>
            <p className="k-page-sub">高本の MacBook で動いている</p>
          </header>
          {children}
        </PageBody>
      </Shell>
    </Toaster>
  );
}

export function TicketFrame({
  theme,
  ps,
  band,
  panel,
  count,
}: {
  theme: Theme;
  ps: ProductState;
  band?: ReactNode;
  panel: ReactNode;
  count?: number;
}) {
  return (
    <Toaster>
      <Shell
        role="R1"
        screen="tickets"
        crumbs={[{ label: "チケット", href: "/tickets" }, { label: "EG-128" }]}
        workspace={WORKSPACE}
        member={MEMBER}
        bridgeConnected={connected(ps)}
        theme={theme}
      >
        <div className="k-detail">
          <section className="k-root k-page" aria-labelledby="ticket-title">
            <article className="k-detail-card">
              <div className="k-detail-meta">
                <span data-part="kind" className="k-detail-kind" data-tone="primary">
                  タスク
                </span>
                <span data-part="number" className="k-detail-number">
                  EG-128
                </span>
                <span className="k-detail-meta-side">
                  <StagePill stage={{ key: "doing", name: "作業中" }} />
                </span>
              </div>
              <DetailTitle title="セイコー様へ 11 月分の請求書を送る" me={ME} />
              <div className="k-detail-bands">{band}</div>
              <DocTools label="本文の道具" note="「/」で部品を入れる ・ 本文の版 3">
                <InertButton size="sm" className="k-detail-versions">
                  版と差分
                </InertButton>
              </DocTools>
              <div className="k-detail-doc">
                <section className="k-section" aria-label="目的">
                  <h2>目的</h2>
                  <Prose>セイコー様に 11 月分の請求書を、期日までに PDF で送る。</Prose>
                </section>
                <section className="k-section" aria-label="完了の条件">
                  <h2>完了の条件</h2>
                  <Prose>請求書の PDF を作り、先方の担当（山田様）にメールで送ったこと。</Prose>
                </section>
              </div>
            </article>
          </section>
          <aside aria-label="チケットのパネル" className="k-detail-panel" id="ticket-talk">
            <button type="button" className="k-detail-panel-close" aria-label="パネルを閉じる" title="パネルを閉じる">
              <PanelRight size={16} aria-hidden="true" />
            </button>
            <AiPanelTabs me={ME} {...(count ? { count } : {})} />
            {panel}
          </aside>
        </div>
      </Shell>
    </Toaster>
  );
}
