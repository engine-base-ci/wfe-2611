"use client";
// v1.0.4 の下絵：Notion の作法の詳細（K-1454 の並び）の題名・属性の並びの下に、帯の 7 状態を置いた形（K-1485・案 A・D-128.200）。
//   帯は本番の部品そのまま（F5 の ApproveBand・DelegateBand。写さない）。頁の並びは features/F4/doc/notion の部品（PageTop・InlineTitle・
//   PropList・NotionDoc・NotionPanel）。帯が読む口は band-stub.tsx が置き場の中だけで差し替える（網に出ない）。
//   持ち主：承認待ち K-227・完了の案内 K-1377・ほかの 5 つ K-228（前のキャンバスの組の持ち主のまま）。
//   1 つの id ＝ 1 つの状態。状態の並びは { id, screen, label, ticket, leaf } の順と引用符を崩さない（機械が読む）
import type { ReactNode } from "react";
import { Shell, Toaster } from "@/components/k";
import { InlineTitle, NotionDoc, NotionPanel, PageTop, PropList, TITLE } from "@/features/F4/doc/notion/notion-parts";
import type { SlotDetail, SlotTicket } from "@/features/F4/create-ticket/detail-slots";
import { ApproveBand, canCompleteNow, type BandTicket } from "@/features/F5/approve-complete/band";
import { DelegateBand } from "@/features/F5/delegate/delegate-band";
import { GROUPS, NOOP } from "@/features/F7/saved/sample";
import type { Theme } from "@/lib/theme";
import { detailOf, STATES, TICKET_ID, type BandStateKey } from "./band-data";
import { BandStub } from "./band-stub";

export interface MockEntry {
  id: string;
  screen: "tickets";
  label: string;
  ticket: string;
  leaf: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "v104-band-approval", screen: "tickets", label: "承認待ち（決められる人・成果物のカード）", ticket: "K-227", leaf: "K-1485" },
  { id: "v104-band-running", screen: "tickets", label: "AI が作っている", ticket: "K-228", leaf: "K-1485" },
  { id: "v104-band-failed", screen: "tickets", label: "AI が止まった（理由の全文・確認の結果）", ticket: "K-228", leaf: "K-1485" },
  { id: "v104-band-before", screen: "tickets", label: "任せる前（AI に任せる）", ticket: "K-228", leaf: "K-1485" },
  { id: "v104-band-confirm-done", screen: "tickets", label: "完了の案内（完了の条件を確かめて完了に）", ticket: "K-1377", leaf: "K-1485" },
  { id: "v104-band-done", screen: "tickets", label: "完了した", ticket: "K-228", leaf: "K-1485" },
  { id: "v104-band-delegated", screen: "tickets", label: "任せた（PC が受け取るのを待つ）", ticket: "K-228", leaf: "K-1485" },
];

const KEY_OF: Record<string, BandStateKey> = {
  "v104-band-approval": "approval",
  "v104-band-running": "running",
  "v104-band-failed": "failed",
  "v104-band-before": "before",
  "v104-band-confirm-done": "confirm-done",
  "v104-band-done": "done",
  "v104-band-delegated": "delegated",
};

const noChange = async (): Promise<void> => undefined;

function Frame({ theme, children }: { theme: Theme; children: ReactNode }) {
  return (
    <Toaster>
      <Shell
        role="R1"
        screen="tickets"
        crumbs={[{ label: "チケット", href: "/tickets" }, { label: "EG-128" }]}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={{ name: "高本", initial: "高" }}
        groups={GROUPS}
        badges={{ approvals: 2 }}
        notices={3}
        bridgeConnected
        theme={theme}
        onCreate={NOOP}
      >
        {children}
      </Shell>
    </Toaster>
  );
}

/** 題名の下の帯（本番の詳細と同じ順：承認と実行 → AI に任せる） */
function Bands({ stateKey }: { stateKey: BandStateKey }) {
  const s = STATES[stateKey];
  const d = detailOf(stateKey) as unknown as BandTicket;
  const slot: SlotTicket = {
    id: TICKET_ID,
    layout: "page",
    me: "高本",
    detail: d as unknown as SlotDetail,
    bands: new Set(),
    reload: noChange,
  };
  return (
    <div className="k-detail-bands">
      <ApproveBand ticketId={TICKET_ID} ticket={d} run={s.run} runKnown onTicket={NOOP} onChanged={noChange} />
      <DelegateBand
        ticket={{
          id: TICKET_ID,
          stageKey: s.stage.key,
          canDelegate: s.canDelegate,
          canDecide: s.approval?.["can_decide"] === true,
          approvalId: (s.approval?.["id"] as string | undefined) ?? null,
          hasAssignee: true,
          completeShown: canCompleteNow(d, s.run, true),
        }}
        run={s.run}
        onRun={noChange}
        onChanged={noChange}
        slot={slot}
      />
    </div>
  );
}

/** 詳細の頁（K-1454 の並び：番号と操作 → 題名 → 属性の並び → 帯 → 本文。右にやり取りと AI のパネル） */
function BandPage({ theme, stateKey }: { theme: Theme; stateKey: BandStateKey }) {
  return (
    <Frame theme={theme}>
      <BandStub stateKey={stateKey}>
        <div className="k-detail k-nsplit">
          <section className="k-root k-nsplit-main" aria-label="チケットの本文">
            <article className="k-nticket">
              <PageTop />
              <InlineTitle value={TITLE} />
              <PropList />
              <Bands stateKey={stateKey} />
              <NotionDoc />
            </article>
          </section>
          <NotionPanel />
        </div>
      </BandStub>
    </Frame>
  );
}

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  const key = KEY_OF[id];
  if (!key) return <p>この状態はまだありません：{id}</p>;
  return <BandPage theme={theme} stateKey={key} />;
}
