"use client";
// 段 13・領域 ops の下絵の 1 つの状態を描く（id → 部品の組み合わせ）。誰も持っていない id は「まだありません」
import type { ReactNode } from "react";
import type { Crumb } from "@/components/k";
import { NoAccess } from "@/components/k";
import { OpsShell, type OpsNavItem, type OpsScreen } from "@/features/F12/ops/ops-shell";
import { PeekBand, NoticeDialog, PeekDialog, PlanChangeDialog, StopDialog } from "@/features/F12/ops/tenant-dialogs";
import { PeekItemDialog, PeekListDialog, PeekPanel } from "@/features/F12/ops/peek-views";
import { TenantFrame, type TenantTab } from "@/features/F12/ops/tenant-frame";
import { BillingTab, InquiriesTab, LogTab, MembersTab, StatusTab } from "@/features/F12/ops/tenant-tabs";
import {
  OpsLogin,
  OpsLoginCustomer,
  TeamAddDialog,
  TeamEditDialog,
  TeamPage,
  TeamRemoveConfirm,
} from "@/features/F12/ops/views-team";
import { PwnedDialog, WsListPage } from "@/features/F12/ops/views-list";
import type { Theme } from "@/lib/theme";

const LIST_HREF = "/dev/mock/f12-ops/op-list";
const TAB_LABEL: Record<TenantTab, string | null> = {
  status: null,
  members: "メンバー",
  billing: "プランと請求",
  inquiries: "問い合わせ",
  log: "記録",
};

/** 下絵は口も道も持たないので、押しても何もしない */
const noop = () => {};

function Ops({
  screen,
  crumbs,
  banner,
  show,
  children,
}: {
  screen: OpsScreen;
  crumbs: Crumb[];
  banner?: ReactNode | undefined;
  /** 左のメニューに出す項目（D-192.1）。渡したときは狭い幅で引き出しを開いた形で描く */
  show?: readonly OpsNavItem["key"][] | undefined;
  children: ReactNode;
}) {
  return (
    <OpsShell
      screen={screen}
      crumbs={crumbs}
      badges={{ support: 3, billing: 2 }}
      operator={{ name: "高本 聖斗", initial: "高" }}
      notices={3}
      {...(banner ? { banner } : {})}
      {...(show ? { show, drawerOpen: true } : {})}
    >
      {children}
    </OpsShell>
  );
}

/** 1 社の画面：パンくずは タブ名まで */
function Tenant({
  tab,
  stopped,
  banner,
  children,
  below,
}: {
  tab: TenantTab;
  stopped?: boolean;
  banner?: ReactNode | undefined;
  children: ReactNode;
  below?: ReactNode;
}) {
  const crumbs: Crumb[] = [
    { label: "ワークスペース", href: LIST_HREF },
    { label: "合同会社ミナト企画", ...(TAB_LABEL[tab] ? { href: "/dev/mock/f12-ops/op-ws" } : {}) },
  ];
  const t = TAB_LABEL[tab];
  if (t) crumbs.push({ label: t });
  return (
    <Ops screen="ops-tenant" crumbs={crumbs} banner={banner}>
      <TenantFrame tab={tab} {...(stopped ? { stopped } : {})}>
        {children}
      </TenantFrame>
      {below}
    </Ops>
  );
}

const LIST_CRUMBS: Crumb[] = [{ label: "ワークスペース" }];
/** D-192.1 の出す項目（できること → key は K-1563 が作る。下絵は決めた並びを直に渡す） */
const NAV_SIX: readonly OpsNavItem["key"][] = ["home", "support", "notices", "skills"];
const NAV_INQUIRY: readonly OpsNavItem["key"][] = ["home", "support"];
const NAV_NONE: readonly OpsNavItem["key"][] = ["home"];
const TEAM_CRUMBS: Crumb[] = [{ label: "運営の人" }];

export function MockView({ id }: { id: string; theme: Theme }): ReactNode {
  switch (id) {
    case "op-list":
      return (
        <Ops screen="ops-home" crumbs={LIST_CRUMBS}>
          <WsListPage />
        </Ops>
      );
    case "op-list-empty":
      return (
        <Ops screen="ops-home" crumbs={LIST_CRUMBS}>
          <WsListPage rows={[]} query="ほしの" />
        </Ops>
      );
    case "op-list-pwned":
      return (
        <Ops screen="ops-home" crumbs={LIST_CRUMBS}>
          <WsListPage pwned={4} />
        </Ops>
      );
    case "op-pwned":
      return (
        <Ops screen="ops-home" crumbs={LIST_CRUMBS}>
          <WsListPage pwned={4} />
          <PwnedDialog />
        </Ops>
      );
    case "op-nav-six":
      return (
        <Ops screen="ops-home" crumbs={LIST_CRUMBS} show={NAV_SIX}>
          <WsListPage />
        </Ops>
      );
    case "op-nav-inquiry":
      return (
        <Ops screen="ops-home" crumbs={LIST_CRUMBS} show={NAV_INQUIRY}>
          <WsListPage />
        </Ops>
      );
    case "op-nav-none":
      return (
        <Ops screen="ops-home" crumbs={LIST_CRUMBS} show={NAV_NONE}>
          <WsListPage />
        </Ops>
      );
    case "op-ws":
      return (
        <Tenant tab="status">
          <StatusTab />
        </Tenant>
      );
    case "op-ws-members":
      return (
        <Tenant tab="members">
          <MembersTab />
        </Tenant>
      );
    case "op-ws-billing":
      return (
        <Tenant tab="billing">
          <BillingTab onPlan={noop} payHref="/dev/mock/f12-ops2/oq-pay" />
        </Tenant>
      );
    case "op-ws-plan":
      return (
        <Tenant tab="billing" below={<PlanChangeDialog />}>
          <BillingTab onPlan={noop} payHref="/dev/mock/f12-ops2/oq-pay" />
        </Tenant>
      );
    case "op-ws-inquiries":
      return (
        <Tenant tab="inquiries">
          <InquiriesTab />
        </Tenant>
      );
    case "op-ws-log":
      return (
        <Tenant tab="log">
          <LogTab />
        </Tenant>
      );
    case "op-peek":
      return (
        <Tenant tab="status" below={<PeekDialog />}>
          <StatusTab />
        </Tenant>
      );
    case "op-peek-list":
      return (
        <Tenant tab="status" banner={<PeekBand />} below={<PeekListDialog />}>
          <PeekPanel onOpen={noop} />
          <StatusTab />
        </Tenant>
      );
    case "op-peek-item":
      return (
        <Tenant tab="status" banner={<PeekBand />} below={<PeekItemDialog />}>
          <PeekPanel onOpen={noop} />
          <StatusTab />
        </Tenant>
      );
    case "op-peek-open":
      return (
        <Tenant tab="status" banner={<PeekBand />}>
          <PeekPanel onOpen={noop} />
          <StatusTab />
        </Tenant>
      );
    case "op-stop":
      return (
        <Tenant tab="status" below={<StopDialog />}>
          <StatusTab />
        </Tenant>
      );
    case "op-stopped":
      return (
        <Tenant tab="status" stopped>
          <StatusTab />
        </Tenant>
      );
    case "op-ws-notice":
      return (
        <Tenant tab="status" below={<NoticeDialog />}>
          <StatusTab />
        </Tenant>
      );
    case "op-ws-nocap":
      return (
        <Tenant tab="billing">
          <NoAccess />
        </Tenant>
      );
    case "op-team":
      return (
        <Ops screen="ops-team" crumbs={TEAM_CRUMBS}>
          <TeamPage />
        </Ops>
      );
    case "op-team-add":
      return (
        <Ops screen="ops-team" crumbs={TEAM_CRUMBS}>
          <TeamPage />
          <TeamAddDialog />
        </Ops>
      );
    case "op-team-edit":
      return (
        <Ops screen="ops-team" crumbs={TEAM_CRUMBS}>
          <TeamPage />
          <TeamEditDialog />
        </Ops>
      );
    case "op-team-remove":
      return (
        <Ops screen="ops-team" crumbs={TEAM_CRUMBS}>
          <TeamPage />
          <TeamRemoveConfirm />
        </Ops>
      );
    case "op-login":
      return <OpsLogin />;
    case "op-login-customer":
      return <OpsLoginCustomer />;
    default:
      return <p>この状態はまだありません：{id}</p>;
  }
}
