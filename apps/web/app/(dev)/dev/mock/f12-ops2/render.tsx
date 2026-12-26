"use client";
// 段 13・領域 ops2 の下絵の 1 つの状態を描く（id → 部品の組み合わせ）。誰も持っていない id は「まだありません」
//   運営の画面は運営の外枠 OpsShell（領域 ops）。13-9 だけは会社の側なので利用者の Shell（ワークスペースの管理 › 設定）
import type { ReactNode } from "react";
import { Shell, Toaster, type Crumb } from "@/components/k";
import { OpsShell, type OpsScreen } from "@/features/F12/ops/ops-shell";
import { InboxPage } from "@/features/F12/ops2/views-inbox";
import { NoticeNewPage, NoticePage, NoticePublishConfirm, NoticesPage } from "@/features/F12/ops2/views-notices";
import { BillsIssueConfirm, BillsPage, PayDialog } from "@/features/F12/ops2/views-bills";
import { PlanAddDialog } from "@/features/F12/ops2/views-add";
import { PlanEditPage, PlanLogPage, PlanReviewPage, PlansPage } from "@/features/F12/ops2/views-plans";
import {
  OperationVersionDialog,
  OperationsPage,
  TemplateEditPage,
  TemplateReleaseConfirm,
  TemplatesPage,
  TemplateUpdatePage,
} from "@/features/F12/ops2/views-skills";
import type { Theme } from "@/lib/theme";
import { planMcpV105 } from "./render-v105";

function Ops({ screen, crumbs, children }: { screen: OpsScreen; crumbs: Crumb[]; children: ReactNode }) {
  return (
    <OpsShell
      screen={screen}
      crumbs={crumbs}
      badges={{ support: 3, billing: 2 }}
      operator={{ name: "高本 聖斗", initial: "高" }}
      notices={3}
    >
      {children}
    </OpsShell>
  );
}

const NOTICES: Crumb[] = [{ label: "お知らせ", href: "/dev/mock/f12-ops2/oq-notices" }];
const BILLS: Crumb[] = [{ label: "請求" }];
const PLANS: Crumb[] = [
  { label: "配るもの", href: "/dev/mock/f12-ops2/oq-plans" },
  { label: "プラン", href: "/dev/mock/f12-ops2/oq-plans" },
];

/** 新しいプランの案（K-1935）の見本：プランの頁の箱と、決める頁の中身 */
const ADD_CARD = {
  id: "add-1",
  name: "スタート",
  facts: "¥8,000 ／月・税別 ・ 5 人まで ・ お試し 14 日 ・ 使えるものはチームと同じ",
  by: "佐野 が 12/26 10:40 に出した ・ 決める人を待っている",
  href: "/dev/mock/f12-ops2/oq-plan-add-review",
};
const ADD_ROWS = [
  ["名前", "スタート"],
  ["値段（月・税別）", "¥8,000"],
  ["人数", "5 人まで"],
  ["無料期間", "14 日"],
  ["使えるもの", "チームと同じ"],
] as const;
const ADD_REVIEW = {
  title: "新しいプラン「スタート」の案",
  head: "決める人を待っている ・ 佐野 ・ 12/26 10:40 に回した",
  price: null,
  members: null,
  trial: "14 日",
  existing: "",
  newcomer: "",
  reason: "5 人までの小さな会社が、チームの値段では入りにくいため",
  steps: [
    "プラン「スタート」v1 ができる（¥8,000 ／月・税別・5 人まで）",
    "いまの顧客は居ないので、お知らせは出ない",
    "決めたらすぐ、運営のプランの一覧と、顧客の「プランを変える」にスタートが出る",
  ],
};

export function MockView({ id, theme }: { id: string; theme: Theme }): ReactNode {
  switch (id) {
    case "oq-inbox":
      return (
        <Ops screen="ops-support" crumbs={[{ label: "問い合わせ" }, { label: "自分" }]}>
          <InboxPage />
        </Ops>
      );
    case "oq-inbox-thread":
      return (
        <Ops
          screen="ops-support"
          crumbs={[{ label: "問い合わせ", href: "/dev/mock/f12-ops2/oq-inbox" }, { label: "承認したのに動かない" }]}
        >
          <InboxPage open />
        </Ops>
      );
    case "oq-inbox-empty":
      return (
        <Ops screen="ops-support" crumbs={[{ label: "問い合わせ" }, { label: "後で" }]}>
          <InboxPage empty />
        </Ops>
      );
    case "oq-inbox-taken":
      return (
        <Ops
          screen="ops-support"
          crumbs={[{ label: "問い合わせ", href: "/dev/mock/f12-ops2/oq-inbox" }, { label: "承認したのに動かない" }]}
        >
          <InboxPage open taken />
        </Ops>
      );
    case "oq-notices":
      return (
        <Ops screen="ops-notices" crumbs={[{ label: "お知らせ" }]}>
          <NoticesPage />
        </Ops>
      );
    case "oq-notice-new":
      return (
        <Ops screen="ops-notices" crumbs={[...NOTICES, { label: "お知らせを書く" }]}>
          <NoticeNewPage />
        </Ops>
      );
    case "oq-notice":
      return (
        <Ops screen="ops-notices" crumbs={[...NOTICES, { label: "分身の実行が遅れています" }]}>
          <NoticePage />
        </Ops>
      );
    case "oq-notice-edit":
      return (
        <Ops
          screen="ops-notices"
          crumbs={[
            ...NOTICES,
            { label: "11/10（月）2:00〜3:00 メンテナンス", href: "/dev/mock/f12-ops2/oq-notice" },
            { label: "書き直す" },
          ]}
        >
          <NoticeNewPage edit />
        </Ops>
      );
    case "oq-notice-publish":
      return (
        <Ops screen="ops-notices" crumbs={[...NOTICES, { label: "お知らせを書く" }]}>
          <NoticeNewPage />
          <NoticePublishConfirm />
        </Ops>
      );
    case "oq-bills":
      return (
        <Ops screen="ops-billing" crumbs={BILLS}>
          <BillsPage />
        </Ops>
      );
    case "oq-bills-issue":
      return (
        <Ops screen="ops-billing" crumbs={BILLS}>
          <BillsPage />
          <BillsIssueConfirm />
        </Ops>
      );
    case "oq-pay":
      return (
        <Ops screen="ops-billing" crumbs={BILLS}>
          <BillsPage />
          <PayDialog />
        </Ops>
      );
    case "oq-pay-diff":
      return (
        <Ops screen="ops-billing" crumbs={BILLS}>
          <BillsPage />
          <PayDialog diff />
        </Ops>
      );
    case "oq-plans":
      return (
        <Ops screen="ops-skills" crumbs={PLANS.slice(0, 1).concat({ label: "プラン" })}>
          <PlansPage />
        </Ops>
      );
    case "oq-plan-edit":
      return (
        <Ops screen="ops-skills" crumbs={[...PLANS, { label: "チームの値段を変える案" }]}>
          <PlanEditPage />
        </Ops>
      );
    case "oq-plan-review":
      return (
        <Ops screen="ops-skills" crumbs={[...PLANS, { label: "変える案" }]}>
          <PlanReviewPage />
        </Ops>
      );
    case "oq-plan-self":
      return (
        <Ops screen="ops-skills" crumbs={[...PLANS, { label: "変える案" }]}>
          <PlanReviewPage self />
        </Ops>
      );
    case "oq-plan-log":
      return (
        <Ops screen="ops-skills" crumbs={[...PLANS, { label: "記録" }]}>
          <PlanLogPage />
        </Ops>
      );
    case "oq-templates":
      return (
        <Ops
          screen="ops-skills"
          crumbs={[{ label: "配るもの", href: "/dev/mock/f12-ops2/oq-plans" }, { label: "ひな形" }]}
        >
          <TemplatesPage newHref={() => "/dev/mock/f12-ops2/op-template-edit"} />
        </Ops>
      );
    case "oq-template-release":
      return (
        <Ops
          screen="ops-skills"
          crumbs={[
            { label: "配るもの", href: "/dev/mock/f12-ops2/oq-plans" },
            { label: "ひな形", href: "/dev/mock/f12-ops2/oq-templates" },
            { label: "種別の新しい版" },
          ]}
        >
          <TemplateEditPage />
          <TemplateReleaseConfirm />
        </Ops>
      );
    case "op-template-edit":
      return (
        <Ops
          screen="ops-skills"
          crumbs={[
            { label: "配るもの", href: "/dev/mock/f12-ops2/oq-plans" },
            { label: "ひな形", href: "/dev/mock/f12-ops2/oq-templates" },
            { label: "種別の新しい版" },
          ]}
        >
          <TemplateEditPage />
        </Ops>
      );
    case "oq-operation-version":
      return (
        <Ops
          screen="ops-skills"
          crumbs={[{ label: "配るもの", href: "/dev/mock/f12-ops2/oq-plans" }, { label: "操作" }]}
        >
          <OperationsPage onVersion={() => undefined} />
          <OperationVersionDialog />
        </Ops>
      );
    case "oq-plan-add":
      return (
        <Ops screen="ops-skills" crumbs={[{ label: "配るもの" }]}>
          <PlansPage />
          <PlanAddDialog />
        </Ops>
      );
    case "oq-plans-add-waiting":
      return (
        <Ops screen="ops-skills" crumbs={PLANS.slice(0, 1).concat({ label: "プラン" })}>
          <PlansPage
            adds={[ADD_CARD]}
            status="新しいプランの案を出しました。「値段を決める」ができる別の人が決めると増えます"
          />
        </Ops>
      );
    case "oq-plan-add-review":
      return (
        <Ops screen="ops-skills" crumbs={[...PLANS, { label: "新しいプランの案" }]}>
          <PlanReviewPage proposal={ADD_REVIEW} added={ADD_ROWS} />
        </Ops>
      );
    case "oq-operations":
      return (
        <Ops
          screen="ops-skills"
          crumbs={[{ label: "配るもの", href: "/dev/mock/f12-ops2/oq-plans" }, { label: "操作" }]}
        >
          <OperationsPage />
        </Ops>
      );
    case "oq-template-update":
      return (
        <Toaster>
          <Shell
            role="R1"
            screen="settings"
            crumbs={[
              { label: "ワークスペースの管理", href: "/company" },
              { label: "設定", href: "/settings" },
              { label: "ひな形" },
            ]}
            workspace={{ name: "ENGINE BASE", initial: "E" }}
            member={{ name: "高本 聖斗", initial: "高" }}
            bridgeConnected
            theme={theme}
          >
            <TemplateUpdatePage />
          </Shell>
        </Toaster>
      );
    default: {
      // v1.0.5 T9：札「Claude から使う」の状態は同じ外枠と道しるべ（配るもの › プラン）で描く
      const v105 = planMcpV105(id);
      return v105 ? (
        <Ops screen="ops-skills" crumbs={[...PLANS, { label: v105.crumb }]}>
          {v105.body}
        </Ops>
      ) : (
        <p>この状態はまだありません：{id}</p>
      );
    }
  }
}
