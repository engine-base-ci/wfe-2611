"use client";
// v1.0.4 の下絵（代表の要望 R1・R9・R13）。部品先行（design-system §8）：本番の部品だけを並べる。
//   R1：探す欄は打ちながら絞る。新しい答えを待つ間は前の並びを薄く出したまま（components/k/use-live-query・各画面の stale）。
//   R9：詳細の頁の読み込み中（features/F4/create-ticket/detail-skeleton）。
//   R13：どの頁も、外枠・左のメニュー・会社の帯・見出し・タブは出したまま、中身の所だけを薄い棒にする（components/k/skeleton の LoadingBody・
//     外枠の答えを一度も持っていないときは Shell の pending で会社名と項目の場所も棒）。
//   元の絵は枝 d/v104-detail-mock（v104-detail の読み込みの 5 つ）。置き場を窓（CS-B の v104-detail）と分けた（2026-12-02）。
//   1 つの id ＝ 1 つの状態。状態の並びは { id, screen, label, ticket, leaf } の順と引用符を崩さない（機械が読む）
import type { ReactNode } from "react";
import { LoadingBody, Shell, Toaster, type Crumb, type ShellProps } from "@/components/k";
import { MembersBody, WsHead, WsSub } from "@/features/F10/invite/views";
import { Tabs as MemberTabs } from "@/features/F10/invite/members-page";
import { LogPage, type LogEntry } from "@/features/F10/ws/log";
import { OpsShell } from "@/features/F12/ops/ops-shell";
import { WsListPage } from "@/features/F12/ops/views-list";
import { KnowledgeLayout } from "@/features/F9/knowledge/knowledge-layout";
import { DetailSkeleton } from "@/features/F4/create-ticket/detail-skeleton";
import "@/features/F4/create-ticket/create-ticket.css";
import "@/features/F4/create-ticket/ticket-detail.css";
import { ListSearch } from "@/features/F4/ticket-list/list-filter";
import { ListTable } from "@/features/F4/ticket-list/list-table";
import { ListViews } from "@/features/F4/ticket-list/list-views";
import "@/features/F4/ticket-list/ticket-list.css";
import { COLUMNS, GROUPS, GROUP_ROWS, NOOP } from "@/features/F7/saved/sample";
import type { Theme } from "@/lib/theme";

export interface MockEntry {
  id: string;
  screen: "tickets" | "members" | "knowledge" | "ops-home" | "audit";
  label: string;
  ticket: string;
  leaf: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "v104-ops-live", screen: "ops-home", label: "運営の一覧：打って新しい答えを待つ間（前の並びを薄く出したまま）", ticket: "K-1398", leaf: "K-1398" },
  { id: "v104-audit-live", screen: "audit", label: "記録：打って新しい答えを待つ間（前の並びを薄く出したまま）", ticket: "K-1399", leaf: "K-1399" },
  { id: "v104-list-live", screen: "tickets", label: "チケットの一覧：言葉を打って新しい答えを待つ間（前の並びを薄く出したまま）", ticket: "K-1400", leaf: "K-1400" },
  { id: "v104-loading-first", screen: "members", label: "読み込み中：外枠の答えを一度も持っていないとき（会社名と項目の場所も棒）", ticket: "K-1402", leaf: "K-1402" },
  { id: "v104-page-loading", screen: "tickets", label: "詳細の頁を読み込んでいる間（外枠とタブは出したまま・中身だけ棒）", ticket: "K-1403", leaf: "K-1403" },
  { id: "v104-loading-members", screen: "members", label: "読み込み中：メンバー（外枠は前に読んだ答えで出したまま・見出しは本物・中身だけ棒）", ticket: "K-1404", leaf: "K-1404" },
  { id: "v104-loading-tickets", screen: "tickets", label: "読み込み中：チケット一覧（見出しと見え方のタブは出したまま）", ticket: "K-1404", leaf: "K-1404" },
  { id: "v104-loading-knowledge", screen: "knowledge", label: "読み込み中：ナレッジ", ticket: "K-1404", leaf: "K-1404" },
];

function Frame({
  theme,
  crumbs,
  children,
  screen = "tickets",
  pending = false,
}: {
  theme: Theme;
  crumbs: Crumb[];
  children: ReactNode;
  screen?: ShellProps["screen"];
  /** 外枠の答えを一度も持っていない（R13）：役・会社・グループは無く、場所に棒 */
  pending?: boolean;
}) {
  const known = pending
    ? { workspace: { name: "", initial: "" }, member: { name: "", initial: "" }, groups: [], badges: {} }
    : {
        role: "R1" as const,
        workspace: { name: "ENGINE BASE", initial: "E" },
        member: { name: "高本", initial: "高" },
        groups: GROUPS,
        badges: { approvals: 2 },
        notices: 3,
        onCreate: NOOP,
      };
  return (
    <Toaster>
      <Shell {...known} pending={pending} screen={screen} crumbs={crumbs} bridgeConnected={!pending} theme={theme}>
        {children}
      </Shell>
    </Toaster>
  );
}

/** 一覧の頭（list-page.tsx の ListHead と同じクラスと並び） */
function ListHead() {
  return (
    <header className="k-page-head k-list-head">
      <div className="k-list-head-row">
        <span className="k-list-scope-mark" data-tone="teal" aria-hidden="true">
          EG
        </span>
        <h1 id="tickets-title">営業</h1>
        <span className="k-list-dim">（EG）</span>
      </div>
      <ListViews view="all" />
    </header>
  );
}

/** メンバーの頁の読み込み中：会社の帯・第 2 ナビ・見出し・タブ（数なし）は出したまま、並びの所だけ棒（R13） */
function MembersLoading({ theme, first = false }: { theme: Theme; first?: boolean }) {
  return (
    <Frame
      theme={theme}
      screen="members"
      pending={first}
      crumbs={[{ label: "ワークスペースの管理", disabled: true }, { label: "メンバー" }]}
    >
      <WsHead name={first ? "" : "ENGINE BASE"} initial={first ? "" : "E"} />
      <div className="k-me-wrap">
        <WsSub />
        <MembersBody
          groups={[]}
          tabs={<MemberTabs guest={false} />}
          inviteDisabled
          content={<LoadingBody shape="table" />}
        />
      </div>
    </Frame>
  );
}

const LOG: readonly LogEntry[] = [
  {
    id: "a",
    when: "11/20 10:12",
    who: "高本 聖斗",
    text: "鈴木 一郎さんの役割を「メンバー」から「マネージャー」に変えた",
  },
  { id: "b", when: "11/18 09:40", who: "鈴木 一郎", text: "グループ「営業」に佐藤 花子さんを足した" },
];

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  switch (id) {
    case "v104-ops-live":
      return (
        <OpsShell
          screen="ops-home"
          crumbs={[{ label: "ワークスペース" }]}
          badges={{ support: 3, billing: 2 }}
          operator={{ name: "高本 聖斗", initial: "高" }}
          notices={3}
        >
          <WsListPage query="ミナ" stale />
        </OpsShell>
      );
    case "v104-audit-live":
      return (
        <Frame
          theme={theme}
          screen="audit"
          crumbs={[{ label: "ワークスペースの管理", disabled: true }, { label: "記録" }]}
        >
          <LogPage entries={LOG} query="鈴木" stale />
        </Frame>
      );
    case "v104-list-live":
      return (
        <Frame theme={theme} crumbs={[{ label: "営業", href: "/tickets?scope=eg" }, { label: "一覧" }]}>
          <div className="k-root k-list-page">
            <ListHead />
            <div className="k-list-body">
              <section className="k-list-main" aria-labelledby="tickets-title">
                <ListSearch onQuery={NOOP} />
                <div className="k-list-panel" data-stale="" aria-busy="true">
                  <ListTable
                    rows={GROUP_ROWS}
                    columns={COLUMNS}
                    sections={false}
                    selectable
                    openId={null}
                    hasMore={false}
                    loadingMore={false}
                    moreError={null}
                    onMore={NOOP}
                  />
                </div>
              </section>
            </div>
          </div>
        </Frame>
      );
    case "v104-loading-first":
      return <MembersLoading theme={theme} first />;
    case "v104-page-loading":
      return (
        <Frame theme={theme} crumbs={[{ label: "チケット", href: "/tickets" }]}>
          <DetailSkeleton />
        </Frame>
      );
    case "v104-loading-members":
      return <MembersLoading theme={theme} />;
    case "v104-loading-tickets":
      return (
        <Frame theme={theme} crumbs={[{ label: "営業", href: "/tickets?scope=eg" }, { label: "一覧" }]}>
          <div className="k-root k-list-page">
            <ListHead />
            <div className="k-list-body">
              <section className="k-list-main" aria-labelledby="tickets-title">
                <ListSearch onQuery={NOOP} />
                <LoadingBody shape="table" />
              </section>
            </div>
          </div>
        </Frame>
      );
    case "v104-loading-knowledge":
      return (
        <Frame theme={theme} screen="knowledge" crumbs={[{ label: "ナレッジ" }]}>
          <KnowledgeLayout
            tree={{
              data: {
                company: "",
                companyNodes: [],
                groups: [],
                myNodes: [],
                canWrite: { company: false, group: [], me: false },
              },
              state: "loading",
            }}
            place="ナレッジ"
          >
            <article className="k-f9-card">
              <LoadingBody shape="lines" />
            </article>
          </KnowledgeLayout>
        </Frame>
      );
    default:
      return <p>この状態はまだありません：{id}</p>;
  }
}
