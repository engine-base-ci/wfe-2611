"use client";
// 段 6 core の下絵の外枠：チケットの詳細（題名の下の帯の並び）と承認待ちの頁。本番と同じ部品（Shell・StagePill・Notion の詳細の部品・approve.css の表）で並べる。
//   詳細の並びは K-1454 の詳細の列（./notion-frame.tsx・段 7 のモック mock/f6/mocks.tsx と同じ器）。帯の中身・小窓は features/F5/more/ の部品。
import type { ReactNode } from "react";
import { Button, Shell, Toaster } from "@/components/k";
import { kindTone } from "@/components/k/tone";
import { BodyText, TICKET_BODY } from "./room-pages";
import { NextBottom } from "@/features/F5/more/queue";
import { StagePill } from "@/features/F4/create-ticket/detail-head";
import { NotionPanel } from "@/features/F4/doc/notion/notion-parts";
import { NotionBody, NotionColumn } from "./notion-frame";
import "@/features/F4/create-ticket/ticket-detail.css";
import "@/features/F5/approve-complete/approve.css";
import "@/features/F5/more/more.css";
import type { Theme } from "@/lib/theme";
import type { ProductState } from "../types";

export const ME = "高本";
export const TITLE = "セイコー様へ 11 月分の請求書を送る";

export type StageKey = "doing" | "awaiting_approval" | "done";
const STAGES: Record<StageKey, string> = { doing: "作業中", awaiting_approval: "承認待ち", done: "完了" };

interface TicketPageProps {
  theme: Theme;
  ps: ProductState;
  stage: StageKey;
  /** 題名の下の帯の region の中身（承認と実行・AI に任せる） */
  band: ReactNode;
  /** 帯の下（成果物のカード・確認の表・やり取りの 1 行） */
  below?: ReactNode;
  dialog?: ReactNode;
}

export function TicketPage({ theme, ps, stage, band, below, dialog }: TicketPageProps) {
  return (
    <Toaster>
      <Shell
        role="R1"
        screen="tickets"
        crumbs={[{ label: "チケット", href: "/tickets" }, { label: "EG-128" }]}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={{ name: ME, initial: "高" }}
        bridgeConnected={ps !== "PS3"}
        theme={theme}
      >
        {/* K-1454 の詳細の列（Notion の頁の作法）：上の行・題名・属性の並びの下に帯、その下に本文（固定の道具の帯は無い・K-1451） */}
        <div className="k-detail k-nsplit">
          <NotionColumn
            title={TITLE}
            stage={<StagePill stage={{ key: stage, name: STAGES[stage] }} />}
            kind={
              <span data-part="kind" className="k-detail-kind" data-f7-tone={kindTone("タスク")}>
                タスク
              </span>
            }
            assignee="高本 聖斗"
            start="10/30（金）"
            due="11/01（日）"
          >
            <div className="k-detail-bands">
              <section
                aria-label="承認と実行"
                className="k62-band k-section"
                data-busy={stage === "done" ? undefined : ""}
              >
                <div className="k-more-stack">{band}</div>
              </section>
              {below ? <div className="k-more-stack">{below}</div> : null}
            </div>
            <NotionBody>
              <BodyText text={TICKET_BODY} />
            </NotionBody>
          </NotionColumn>
          {/* 右のパネルはやり取りと AI だけ（属性は題名の下へ移した・answer=995d11b3a16a） */}
          <NotionPanel />
        </div>
      </Shell>
      {dialog}
    </Toaster>
  );
}

interface QueuePageProps {
  theme: Theme;
  total: number;
  /** 頭の「続けて裁く」を押せる形にするか（0 件のときは出さない） */
  next?: boolean;
  /** 頁の下の入口（NextBottom）を置くか。置くとスマホでは見出しのボタンが隠れる（more.css）。既定は next と同じ */
  bottom?: boolean;
  children: ReactNode;
  dialog?: ReactNode;
}

export function QueuePage({ theme, total, next = true, bottom = next, children, dialog }: QueuePageProps) {
  return (
    <Toaster>
      <Shell
        role="R1"
        screen="approvals"
        crumbs={[{ label: "承認待ち" }]}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={{ name: ME, initial: "高" }}
        badges={{ approvals: total }}
        bridgeConnected
        theme={theme}
      >
        <section className="k-root k-page" aria-labelledby="approvals-title">
          <header className="k-page-head k-ap-head">
            <h1 id="approvals-title">承認待ち</h1>
            <p className="k-page-sub">
              あなたが決めるもの <span className="k63-count">{total} 件</span>
            </p>
            {next ? <Button className="k-ap-next">{`続けて裁く（${total} 件）`}</Button> : null}
          </header>
          <div className="k-ap-body">
            {children}
            {next && bottom ? <NextBottom total={total} /> : null}
          </div>
        </section>
      </Shell>
      {dialog}
    </Toaster>
  );
}
