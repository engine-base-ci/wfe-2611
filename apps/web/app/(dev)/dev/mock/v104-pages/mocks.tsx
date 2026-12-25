"use client";
// v1.0.4 の下絵（代表の要望 R13 の残りの頁・決める人の答え answer=202d095f085f・D-144.9）。部品先行（design-system §8）：本番の部品だけを並べる。
//   どの頁も、外枠・会社の帯・第 2 ナビ・見出し・タブ・道具の帯は読み終わった後と同じに出したまま、データの所だけ LoadingBody（K-1401）。
//   K-1405：ワークスペースの管理（記録・設定・メンバーの 1 人）と自分の設定（お知らせ・プロフィール）
//   K-1406：請求書・設定のプランの 1 行・預けたログイン情報・AI の部屋のやったこと・カレンダー・ガント・承認待ち
//   K-1409：運営の外枠（答えを一度も持っていない＝メニューの所に棒／この PC に運営の印がある＝メニューを出し、数は答えから）
//   K-1404 の置き場 /dev/mock/v104-loading とは別。1 つの id ＝ 1 つの状態。状態の並びは { id, screen, label, ticket, leaf } の順と引用符を崩さない（機械が読む）
import type { ReactNode } from "react";
import { LoadingBody, MeSub, PageBody, Shell, SkelBar, Toaster, type Crumb, type ShellProps } from "@/components/k";
import { GroupMark } from "@/components/k/color-tag";
import { WsHead, WsSub } from "@/features/F10/invite/views";
import { LogPage } from "@/features/F10/ws/log";
import { SettingsLoading, SettingsPage } from "@/features/F10/ws/settings";
import { MemberLoading } from "@/features/F10/member/views";
import { NotifyBody } from "@/features/F10/account/notify";
import { ProfileLoading } from "@/features/F10/account/profile";
import { BillsLoading, PriceChange } from "@/features/F12/billing/views";
import { OPS_HREFS } from "@/features/F12/ops/ops-frame";
import { OpsShell } from "@/features/F12/ops/ops-shell";
import { CredentialsBody, CredentialsHead } from "@/features/F3/credentials/views";
import { ApprovalsHead } from "@/features/F5/approve-complete/queue";
import { DoneLoading } from "@/features/F5/room/done";
import { RoomHead } from "@/features/F5/room/head";
import { ROOM_LINKS } from "@/features/F5/room/room-frame";
import { ListViews } from "@/features/F4/ticket-list/list-views";
import "@/features/F4/ticket-list/ticket-list.css";
import { CalendarGrid } from "@/features/F7/calendar/calendar-grid";
import { GanttChart } from "@/features/F7/gantt/gantt-chart";
import { GROUPS, NOOP } from "@/features/F7/saved/sample";
import type { Theme } from "@/lib/theme";

export interface MockEntry {
  id: string;
  screen:
    | "audit"
    | "company-settings"
    | "member-detail"
    | "account"
    | "billing"
    | "credentials"
    | "ai-activity"
    | "tickets"
    | "approvals"
    | "ops-home";
  label: string;
  ticket: string;
  leaf: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "v104-pages-audit", screen: "audit", label: "記録：管理者で記録の答えを待つ間（会社の帯・第 2 ナビ・見出し・言葉の欄・札は出したまま）", ticket: "K-1405", leaf: "K-1405" },
  { id: "v104-pages-audit-first", screen: "audit", label: "記録：役がまだ分からない間（見出し「記録」だけ・補足は棒・道具と会社の帯は出さない）", ticket: "K-1405", leaf: "K-1405" },
  { id: "v104-pages-settings", screen: "company-settings", label: "設定：設定の答えを待つ間（会社の帯・第 2 ナビ・見出しは出したまま）", ticket: "K-1405", leaf: "K-1405" },
  { id: "v104-pages-member", screen: "member-detail", label: "メンバーの 1 人：人の答えを待つ間（名前は棒・2 つのボタンは押せない形）", ticket: "K-1405", leaf: "K-1405" },
  { id: "v104-pages-notify", screen: "account", label: "お知らせ：自分の答えを待つ間（見出し・説明・写すボタン（押せない形）は出したまま）", ticket: "K-1405", leaf: "K-1405" },
  { id: "v104-pages-profile", screen: "account", label: "プロフィール：自分の答えを待つ間（見出しと説明は出したまま）", ticket: "K-1405", leaf: "K-1405" },
  { id: "v104-pages-billing", screen: "billing", label: "請求書：請求の答えを待つ間（見出し・設定に戻るは出したまま・補足は棒）", ticket: "K-1406", leaf: "K-1406" },
  { id: "v104-pages-plan", screen: "company-settings", label: "設定のプランと支払い：プランの答えを待つ間（1 行は棒・ボタンは押せない形）", ticket: "K-1406", leaf: "K-1406" },
  { id: "v104-pages-credentials", screen: "credentials", label: "預けたログイン情報：一覧の答えを待つ間（タブは出したまま）", ticket: "K-1406", leaf: "K-1406" },
  { id: "v104-pages-ai-done", screen: "ai-activity", label: "AI の部屋のやったこと：答えを待つ間（札と期間は出したまま）", ticket: "K-1406", leaf: "K-1406" },
  { id: "v104-pages-calendar", screen: "tickets", label: "カレンダー：チケットの答えを待つ間（月の道具の帯は出したまま）", ticket: "K-1406", leaf: "K-1406" },
  { id: "v104-pages-gantt", screen: "tickets", label: "ガント：チケットの答えを待つ間（目盛りの道具の帯は出したまま・期限の無い数は出さない）", ticket: "K-1406", leaf: "K-1406" },
  { id: "v104-pages-approvals", screen: "approvals", label: "承認待ち：承認待ちの答えを待つ間（見出しと補足「あなたが決めるもの」は出したまま・数の所は棒）", ticket: "K-1406", leaf: "K-1406" },
  { id: "v104-pages-ops-first", screen: "ops-home", label: "運営の外枠：答えを一度も持っていないとき（メニューの所に棒・本文に棒）", ticket: "K-1409", leaf: "K-1409" },
  { id: "v104-pages-ops-kept", screen: "ops-home", label: "運営の外枠：この PC に運営の印があり答えを待つ間（メニューは出す・数は答えから・本文に棒）", ticket: "K-1409", leaf: "K-1409" },
];

const WS_NAME = "ENGINE BASE";
const ADMIN_CRUMB: Crumb = { label: "ワークスペースの管理", disabled: true };
const ME_CRUMB: Crumb = { label: "自分の設定", disabled: true };
const OPERATOR = { name: "高本 聖斗", initial: "高" };

function Frame({
  theme,
  crumbs,
  children,
  screen = "tickets",
}: {
  theme: Theme;
  crumbs: Crumb[];
  children: ReactNode;
  screen?: ShellProps["screen"];
}) {
  return (
    <Toaster>
      <Shell
        role="R1"
        workspace={{ name: WS_NAME, initial: "E" }}
        member={{ name: "高本", initial: "高" }}
        groups={GROUPS}
        badges={{ approvals: 2 }}
        notices={3}
        onCreate={NOOP}
        screen={screen}
        crumbs={crumbs}
        bridgeConnected
        theme={theme}
      >
        {children}
      </Shell>
    </Toaster>
  );
}

/** ワークスペースの管理の頭と第 2 ナビ（本番の audit・settings・member の組み立てと同じ） */
function Admin({ active, children }: { active: "log" | "settings" | "members"; children: ReactNode }) {
  return (
    <>
      <WsHead name={WS_NAME} initial="E" />
      <div className="k-me-wrap">
        <WsSub active={active} items={{ members: { href: "/members" } }} />
        {children}
      </div>
    </>
  );
}

/** 自分の設定の第 2 ナビ（本番の MeShell と同じ組み立て） */
function Me({ current, children }: { current: "notices" | "profile" | "credentials"; children: ReactNode }) {
  return (
    <div className="k-me-wrap">
      <MeSub current={current} />
      {children}
    </div>
  );
}

/** 一覧の頭（list-page.tsx の ListHead のグループの形と同じクラスと並び） */
function ListHead({ view }: { view: "calendar" | "gantt" }) {
  return (
    <header className="k-page-head k-list-head">
      <div className="k-list-head-row">
        <GroupMark color="teal" className="k-list-scope-mark">
          EG
        </GroupMark>
        <h1 id="tickets-title">営業</h1>
        <span className="k-list-dim">（EG）</span>
      </div>
      <ListViews view={view} scope="eg" />
    </header>
  );
}

const DAY = 24 * 60 * 60 * 1000;
const GANTT_START = new Date(Date.UTC(2026, 10, 2));

function Customer({ id, theme }: { id: string; theme: Theme }): ReactNode {
  switch (id) {
    case "v104-pages-audit":
      return (
        <Frame theme={theme} screen="audit" crumbs={[ADMIN_CRUMB, { label: "記録" }]}>
          <Admin active="log">
            <LogPage
              entries={[]}
              manager={false}
              onSearch={NOOP}
              onTab={NOOP}
              content={<LoadingBody shape="table" />}
            />
          </Admin>
        </Frame>
      );
    case "v104-pages-audit-first":
      return (
        <Frame theme={theme} screen="audit" crumbs={[{ label: "記録" }]}>
          <LogPage entries={[]} manager={null} content={<LoadingBody shape="table" />} />
        </Frame>
      );
    case "v104-pages-settings":
      return (
        <Frame theme={theme} screen="company-settings" crumbs={[ADMIN_CRUMB, { label: "設定" }]}>
          <Admin active="settings">
            <SettingsLoading />
          </Admin>
        </Frame>
      );
    case "v104-pages-member":
      return (
        <Frame theme={theme} screen="member-detail" crumbs={[ADMIN_CRUMB, { label: "メンバー", href: "/members" }]}>
          <Admin active="members">
            <MemberLoading />
          </Admin>
        </Frame>
      );
    case "v104-pages-notify":
      return (
        <Frame theme={theme} screen="account" crumbs={[ME_CRUMB, { label: "お知らせ" }]}>
          <Me current="notices">
            <NotifyBody content={<LoadingBody shape="table" />} />
          </Me>
        </Frame>
      );
    case "v104-pages-profile":
      return (
        <Frame theme={theme} screen="account" crumbs={[ME_CRUMB, { label: "プロフィール" }]}>
          <Me current="profile">
            <ProfileLoading />
          </Me>
        </Frame>
      );
    default:
      return null;
  }
}

function MorePages({ id, theme }: { id: string; theme: Theme }): ReactNode {
  switch (id) {
    case "v104-pages-billing":
      return (
        <Frame
          theme={theme}
          screen="billing"
          crumbs={[
            { label: "ワークスペースの管理" },
            { label: "設定", href: "/settings/company" },
            { label: "請求書" },
          ]}
        >
          <BillsLoading backHref="/settings/company" />
        </Frame>
      );
    case "v104-pages-plan":
      return (
        <Frame theme={theme} screen="company-settings" crumbs={[ADMIN_CRUMB, { label: "設定" }]}>
          <Admin active="settings">
            <SettingsPage
              s={{ name: WS_NAME, initial: "E", logo: "text" }}
              planRow={<PriceChange bare line={<SkelBar w="short" />} billingHref="/billing" disabled />}
            />
          </Admin>
        </Frame>
      );
    case "v104-pages-credentials":
      return (
        <Frame theme={theme} screen="credentials" crumbs={[ME_CRUMB, { label: "預けたログイン情報" }]}>
          <Me current="credentials">
            <section className="k-page k-me-page" aria-labelledby="credentials-title">
              <CredentialsHead addReady />
              <CredentialsBody
                workspaceName=""
                personalName=""
                tab="workspace"
                items={[]}
                content={<LoadingBody shape="table" />}
              />
            </section>
          </Me>
        </Frame>
      );
    case "v104-pages-ai-done":
      return (
        <Frame theme={theme} screen="ai-activity" crumbs={[{ label: "高本のAI" }, { label: "やったこと" }]}>
          <PageBody labelledBy="room-title">
            <RoomHead name="高本のAI" initial="高" sub="" active="done" links={ROOM_LINKS} />
            <div className="k-room-body">
              <DoneLoading />
            </div>
          </PageBody>
        </Frame>
      );
    case "v104-pages-calendar":
      return (
        <Frame theme={theme} crumbs={[{ label: "営業", href: "/tickets?scope=eg" }, { label: "カレンダー" }]}>
          <div className="k-root k-list-page">
            <ListHead view="calendar" />
            <CalendarGrid
              monthLabel="2026年 11月"
              span="月"
              basis="期限"
              cells={[]}
              content={<LoadingBody shape="table" place="box" />}
            />
          </div>
        </Frame>
      );
    case "v104-pages-gantt":
      return (
        <Frame theme={theme} crumbs={[{ label: "営業", href: "/tickets?scope=eg" }, { label: "ガント" }]}>
          <div className="k-root k-list-page">
            <ListHead view="gantt" />
            <GanttChart
              rows={[]}
              scale="day"
              range={{ start: GANTT_START, end: new Date(GANTT_START.getTime() + 27 * DAY) }}
              today={GANTT_START}
              groupBy="親子"
              noDateCount={0}
              content={<LoadingBody shape="table" place="box" />}
            />
          </div>
        </Frame>
      );
    case "v104-pages-approvals":
      return (
        <Frame theme={theme} screen="approvals" crumbs={[{ label: "承認待ち" }]}>
          <section className="k-root k-page" aria-labelledby="approvals-title">
            <ApprovalsHead total={null} />
            <div className="k-ap-body">
              <LoadingBody shape="table" />
            </div>
          </section>
        </Frame>
      );
    default:
      return null;
  }
}

function Ops({ id }: { id: string }): ReactNode {
  switch (id) {
    case "v104-pages-ops-first":
      return (
        <OpsShell pending screen="ops-home" crumbs={[]} operator={OPERATOR} hrefs={OPS_HREFS}>
          <LoadingBody />
        </OpsShell>
      );
    case "v104-pages-ops-kept":
      return (
        <OpsShell
          screen="ops-home"
          crumbs={[{ label: "ワークスペース" }]}
          badges={{}}
          operator={OPERATOR}
          hrefs={OPS_HREFS}
        >
          <LoadingBody />
        </OpsShell>
      );
    default:
      return null;
  }
}

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  const entry = MOCKS.find((m) => m.id === id);
  if (!entry) return <p>この状態はまだありません：{id}</p>;
  if (entry.ticket === "K-1405") return <Customer id={id} theme={theme} />;
  if (entry.ticket === "K-1406") return <MorePages id={id} theme={theme} />;
  return <Ops id={id} />;
}
