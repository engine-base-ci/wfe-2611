"use client";
// v1.0.4 の下絵（代表の要望 R1・R9・R13）。部品先行（design-system §8）：本番の部品だけを並べる。
//   R1：探す欄は打ちながら絞る。新しい答えを待つ間は前の並びを薄く出したまま（components/k/use-live-query・各画面の stale）。
//   R9：詳細の頁の読み込み中（features/F4/create-ticket/detail-skeleton）。
//   R13：どの頁も、外枠・左のメニュー・会社の帯・見出し・タブは出したまま、中身の所だけを薄い棒にする（components/k/skeleton の LoadingBody・
//     外枠の答えを一度も持っていないときは Shell の pending で会社名と項目の場所も棒）。
//   元の絵は枝 d/v104-detail-mock（v104-detail の読み込みの 5 つ）。置き場を窓（CS-B の v104-detail）と分けた（2026-12-02）。
//   1 つの id ＝ 1 つの状態。状態の並びは { id, screen, label, ticket, leaf } の順と引用符を崩さない（機械が読む）
import type { ReactNode } from "react";
import { LoadingBody, Shell, SkelBar, Toaster, type Crumb, type ShellProps } from "@/components/k";
import { GroupMark } from "@/components/k/color-tag";
import { MembersBody, WsHead, WsSub } from "@/features/F10/invite/views";
import { GUEST_SUB, GUEST_TITLE, Tabs as MemberTabs } from "@/features/F10/invite/members-page";
import { MembersPage as MembersMain } from "@/features/F10/members/views";
import { LogPage, type LogEntry } from "@/features/F10/ws/log";
import { OpsShell } from "@/features/F12/ops/ops-shell";
import { WsListPage } from "@/features/F12/ops/views-list";
import { KnowledgeLayout } from "@/features/F9/knowledge/knowledge-layout";
import { DetailSkeleton } from "@/features/F4/create-ticket/detail-skeleton";
import "@/features/F4/create-ticket/create-ticket.css";
import "@/features/F4/create-ticket/ticket-detail.css";
import { ListSearch, ListTools } from "@/features/F4/ticket-list/list-filter";
import { ListTable } from "@/features/F4/ticket-list/list-table";
import { ListViews } from "@/features/F4/ticket-list/list-views";
import { SAMPLE_STAGES } from "@/features/F4/ticket-list/sample-masters";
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
  { id: "v104-loading-first", screen: "members", label: "読み込み中：外枠の答えを一度も持っていないとき（会社名と項目と PC の場所も棒・役が分からないので第 2 ナビは出さない）", ticket: "K-1402", leaf: "K-1402" },
  { id: "v104-loading-kept", screen: "tickets", label: "再読み込み：この PC に残した値で外枠を描き、外枠の答えを待つ間（数・作るボタン・PC は答えが来てから。PC の場所は棒）", ticket: "K-1402", leaf: "K-1402" },
  { id: "v104-page-loading", screen: "tickets", label: "詳細の頁を読み込んでいる間（外枠とタブは出したまま・中身だけ棒）", ticket: "K-1403", leaf: "K-1403" },
  { id: "v104-loading-members", screen: "members", label: "読み込み中：メンバー（外枠の答えは持っている＝頁の中の移動。見出し・頭のボタン・タブは読み終わった後と同じ・中身だけ棒）", ticket: "K-1404", leaf: "K-1404" },
  { id: "v104-loading-members-guest", screen: "members", label: "読み込み中：ゲストのタブ（見出し「ゲスト」・タブ「ゲスト」が今・中身だけ棒）", ticket: "K-1404", leaf: "K-1404" },
  { id: "v104-loading-tickets", screen: "tickets", label: "読み込み中：グループの一覧（グループは分かっていて一覧の答えを待つ間。見出しと見え方のタブは出したまま）", ticket: "K-1404", leaf: "K-1404" },
  { id: "v104-loading-tickets-group", screen: "tickets", label: "読み込み中：グループの一覧でグループの答えを待つ間（見出しの名前の所は棒）", ticket: "K-1404", leaf: "K-1404" },
  { id: "v104-loading-knowledge", screen: "knowledge", label: "読み込み中：ナレッジ", ticket: "K-1401", leaf: "K-1401" },
];

function Frame({
  theme,
  crumbs,
  children,
  screen = "tickets",
  pending = false,
  kept = false,
}: {
  theme: Theme;
  crumbs: Crumb[];
  children: ReactNode;
  screen?: ShellProps["screen"];
  /** 外枠の答えを一度も持っていない（R13）：役・会社・グループは無く、場所に棒 */
  pending?: boolean;
  /** この PC に残した値で描き、外枠の答えを待つ間（K-1402）：役・会社・名前・グループ（件数なし）だけ。数・作るボタンは無く、PC の場所は棒 */
  kept?: boolean;
}) {
  const known = kept
    ? {
        role: "R1" as const,
        workspace: { name: "ENGINE BASE", initial: "E" },
        member: { name: "高本", initial: "高" },
        groups: GROUPS.map((g) => ({
          code: g.code,
          name: g.name,
          href: g.href,
          tone: g.tone,
          ...(g.pending ? { pending: true } : {}),
        })),
        badges: {},
      }
    : pending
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
      <Shell
        {...known}
        pending={pending || kept}
        screen={screen}
        crumbs={crumbs}
        bridgeConnected={!pending && !kept}
        theme={theme}
      >
        {children}
      </Shell>
    </Toaster>
  );
}

/** 一覧の頭（list-page.tsx の ListHead と同じクラスと並び）。group：グループが分かっている・pending：グループの答えを待つ（名前の所は棒）・mine：自分に関わるもの */
function ListHead({ scope = "group" }: { scope?: "group" | "pending" | "mine" }) {
  return (
    <header className="k-page-head k-list-head">
      <div className="k-list-head-row">
        {scope === "group" ? (
          <GroupMark color="teal" className="k-list-scope-mark">
            EG
          </GroupMark>
        ) : null}
        {scope === "pending" ? (
          <h1 id="tickets-title" aria-label="読み込んでいます">
            <SkelBar w="short" />
          </h1>
        ) : (
          <h1 id="tickets-title">{scope === "group" ? "営業" : "チケット"}</h1>
        )}
        {scope === "group" ? (
          <span className="k-list-dim">（EG）</span>
        ) : scope === "mine" ? (
          <span className="k-list-dim">すべてのグループ</span>
        ) : null}
      </div>
      <ListViews view={scope === "mine" ? "mine" : "all"} />
    </header>
  );
}

/** メンバーの頁の読み込み中（members-page.tsx の読み込みの形と同じ）：会社の帯・見出し・頭のボタン・タブ（数なし）は出したまま、並びの所だけ棒（R13）。
 *  first：外枠の答えも役もまだ分からない（会社名は棒・補足は「ワークスペースの管理」だけ・第 2 ナビは出さない）。guest：ゲストのタブ */
function MembersLoading({ theme, first = false, guest = false }: { theme: Theme; first?: boolean; guest?: boolean }) {
  const tabs = <MemberTabs guest={guest} />;
  const body = <LoadingBody shape="table" />;
  return (
    <Frame
      theme={theme}
      screen="members"
      pending={first}
      crumbs={[{ label: "ワークスペースの管理", disabled: true }, { label: "メンバー" }]}
    >
      <WsHead name={first ? "" : "ENGINE BASE"} initial={first ? "" : "E"} known={!first} />
      <div className="k-me-wrap">
        {first ? null : <WsSub />}
        {guest ? (
          <MembersBody
            groups={[]}
            guest
            title={GUEST_TITLE}
            sub={GUEST_SUB}
            tabs={tabs}
            inviteDisabled
            content={body}
          />
        ) : (
          <MembersMain groups={[]} open={[]} tabs={tabs} inviteDisabled content={body} />
        )}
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
          {/* 本番の管理者の /audit（audit-screen.tsx）と同じく、会社の頭と第 2 ナビ「記録」の中に本文を置く */}
          <WsHead name="ENGINE BASE" initial="E" />
          <div className="k-me-wrap">
            <WsSub active="log" items={{ members: { href: "/members" } }} />
            <LogPage entries={LOG} query="鈴木" stale />
          </div>
        </Frame>
      );
    case "v104-list-live":
      return (
        <Frame theme={theme} crumbs={[{ label: "営業", href: "/tickets?scope=eg" }, { label: "一覧" }]}>
          <div className="k-root k-list-page">
            <ListHead />
            <div className="k-list-body">
              <section className="k-list-main" aria-labelledby="tickets-title">
                {/* 打った字（請求）が欄に見える形。薄くするのは答えの表だけで、表の上の道具は薄くしない（押せる物を使えない形に見せない） */}
                <ListSearch onQuery={NOOP} sampleStages={SAMPLE_STAGES} query="請求" />
                <div className="k-list-panel">
                  <ListTools columns={{ visible: COLUMNS, toggle: NOOP, reset: NOOP }} />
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
                    stale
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
    case "v104-loading-kept":
      return (
        <Frame theme={theme} kept crumbs={[{ label: "チケット", href: "/tickets" }, { label: "自分に関わるもの" }]}>
          <div className="k-root k-list-page">
            <ListHead scope="mine" />
            <div className="k-list-body">
              <LoadingBody shape="table" />
            </div>
          </div>
        </Frame>
      );
    case "v104-loading-members":
      return <MembersLoading theme={theme} />;
    case "v104-loading-members-guest":
      return <MembersLoading theme={theme} guest />;
    case "v104-loading-tickets-group":
      return (
        <Frame theme={theme} crumbs={[{ label: "チケット", href: "/tickets" }, { label: "一覧" }]}>
          <div className="k-root k-list-page">
            <ListHead scope="pending" />
            <div className="k-list-body">
              <section className="k-list-main" aria-labelledby="tickets-title">
                <ListSearch onQuery={NOOP} sampleStages={SAMPLE_STAGES} />
                <LoadingBody shape="table" />
              </section>
            </div>
          </div>
        </Frame>
      );
    case "v104-loading-tickets":
      return (
        <Frame theme={theme} crumbs={[{ label: "営業", href: "/tickets?scope=eg" }, { label: "一覧" }]}>
          <div className="k-root k-list-page">
            <ListHead />
            <div className="k-list-body">
              <section className="k-list-main" aria-labelledby="tickets-title">
                <ListSearch onQuery={NOOP} sampleStages={SAMPLE_STAGES} />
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
