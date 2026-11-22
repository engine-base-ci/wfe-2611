"use client";
// 取引先（一覧・ページ・人と見せ方・小窓）の下絵の描き手。描き手 B が書く。値は features/F11/clients/ の部品へ渡すだけ
import type { ReactNode } from "react";
import { ErrorState, NoAccess, PAGE_ERROR, type Crumb } from "@/components/k";
import { CONTACTS } from "@/features/F11/clients/data";
import { AddClientDialog, ContactConfirm, InviteDialog } from "@/features/F11/clients/dialogs";
import { ClientsList, type ClientsListProps } from "@/features/F11/clients/list";
import { BlankNow, ClientHead, NowTab, RulesTab, TicketsTab, type ClientTab } from "@/features/F11/clients/page-parts";
import { ClientsSub } from "@/features/F11/clients/parts";
import { ShareBody } from "@/features/F11/clients/share";
import type { Theme } from "@/lib/theme";
import { CuFrame } from "./render-cu-frame";
import type { ProductState } from "./types";

const SEIKO: Crumb[] = [{ label: "取引先", href: "/clients" }, { label: "セイコー株式会社" }];

function ListScreen({
  theme,
  ps,
  dialog,
  ...list
}: { theme: Theme; ps: ProductState; dialog?: ReactNode } & ClientsListProps) {
  return (
    <CuFrame theme={theme} ps={ps} screen="clients" crumbs={[{ label: "取引先" }]} {...(dialog ? { dialog } : {})}>
      <div className="k-f11c-wrap">
        <ClientsSub active="all" empty={list.view === "empty"} />
        <ClientsList {...list} />
      </div>
    </CuFrame>
  );
}

function PageScreen({
  theme,
  ps,
  tab,
  body,
  dialog,
  crumbs = SEIKO,
  head,
}: {
  theme: Theme;
  ps: ProductState;
  tab: ClientTab;
  body: ReactNode;
  dialog?: ReactNode;
  crumbs?: Crumb[];
  head?: ReactNode;
}) {
  return (
    <CuFrame theme={theme} ps={ps} screen="clients" crumbs={crumbs} {...(dialog ? { dialog } : {})}>
      <section className="k-root k-f11c-page" aria-labelledby="f11c-page-title">
        {head ?? <ClientHead tab={tab} />}
        {body}
      </section>
    </CuFrame>
  );
}

function Message({ theme, ps, children }: { theme: Theme; ps: ProductState; children: ReactNode }) {
  return (
    <CuFrame theme={theme} ps={ps} screen="clients" crumbs={SEIKO}>
      <section className="k-root k-f11c-page k-f11c-msg-page">{children}</section>
    </CuFrame>
  );
}

export function renderCl(id: string, theme: Theme): ReactNode | null {
  const L = (ps: ProductState, p: ClientsListProps = {}, dialog?: ReactNode) => (
    <ListScreen theme={theme} ps={ps} {...p} {...(dialog ? { dialog } : {})} />
  );
  switch (id) {
    case "cl-list-all":
      return L("PS2");
    case "cl-list-mine":
      return L("PS2", { filter: "mine" });
    case "cl-list-empty":
      return L("PS0", { view: "empty" });
    case "cl-list-filter-empty":
      // 札の数は 1-1 と同じ 6 社のまま。重ねた絞り込み（自分が担当 × 受託開発）に合う取引先が 0 社
      return L("PS2", { view: "filter-empty", filters: ["mine", "jd"] });
    case "cl-list-loading":
      return L("PS2", { view: "loading" });
    case "cl-list-failed":
      return L("PS2", { view: "failed" });
    case "cl-list-noaccess":
      return L("PS2", { view: "noaccess" });
    case "cl-mobile":
      return L("PS2");
    case "cl-add":
      return L("PS2", {}, <AddClientDialog />);
    case "cl-add-ps0":
      return L("PS0", {}, <AddClientDialog ps="PS0" />);
    case "cl-add-error":
      return L("PS2", {}, <AddClientDialog phase="error" />);
    case "cl-add-dup":
      return L("PS2", {}, <AddClientDialog phase="dup" />);
    case "cl-add-saving":
      return L("PS2", {}, <AddClientDialog phase="saving" />);
    case "cl-added":
      return L("PS2", {
        notice: "株式会社ハルカを取引先に足しました。先方の人を招くと、クライアントの場所に入れます。",
      });
    case "cl-page-now":
      return <PageScreen theme={theme} ps="PS2" tab="now" body={<NowTab ps="PS2" />} />;
    case "cl-page-now-ps0":
      return <PageScreen theme={theme} ps="PS0" tab="now" body={<NowTab ps="PS0" />} />;
    case "cl-page-tickets":
      return (
        <PageScreen
          theme={theme}
          ps="PS2"
          tab="tickets"
          body={
            <div className="k-f11c-cols">
              <div className="k-f11c-main">
                <TicketsTab />
              </div>
            </div>
          }
        />
      );
    case "cl-page-rules":
      return <PageScreen theme={theme} ps="PS2" tab="rules" body={<RulesTab />} />;
    case "cl-page-blank":
      return (
        <PageScreen
          theme={theme}
          ps="PS0"
          tab="now"
          crumbs={[{ label: "取引先", href: "/clients" }, { label: "株式会社ハルカ" }]}
          head={
            <ClientHead
              tab="now"
              name="株式会社ハルカ"
              initial="ハ"
              groups={[{ code: "EG", name: "営業", tone: "teal" }]}
              meta="足したばかり"
              blank
            />
          }
          body={<BlankNow />}
        />
      );
    case "cl-page-failed":
      return (
        <Message theme={theme} ps="PS2">
          <ErrorState code={PAGE_ERROR.loadFailed} acts={[() => undefined]} />
        </Message>
      );
    case "cl-page-noaccess":
      return (
        <Message theme={theme} ps="PS2">
          <NoAccess acts={["/clients"]} />
        </Message>
      );
    default:
      return renderShare(id, theme);
  }
}

function ShareScreen({
  theme,
  ps = "PS2",
  dialog,
  ...share
}: { theme: Theme; ps?: ProductState; dialog?: ReactNode } & Parameters<typeof ShareBody>[0]) {
  return (
    <PageScreen
      theme={theme}
      ps={ps}
      tab="share"
      crumbs={[
        { label: "取引先", href: "/clients" },
        { label: "セイコー株式会社", href: "/clients/seiko" },
        { label: "人と見せ方" },
      ]}
      body={<ShareBody {...share} />}
      {...(dialog ? { dialog } : {})}
    />
  );
}

function renderShare(id: string, theme: Theme): ReactNode | null {
  switch (id) {
    case "cl-share":
      return <ShareScreen theme={theme} />;
    case "cl-share-none":
      return <ShareScreen theme={theme} ps="PS0" contacts={[]} />;
    case "cl-share-role":
      return <ShareScreen theme={theme} menuOpenFor={CONTACTS[1]?.mail ?? ""} />;
    case "cl-share-to-view":
      return <ShareScreen theme={theme} dialog={<ContactConfirm kind="to-view" />} />;
    case "cl-share-remove":
      return <ShareScreen theme={theme} dialog={<ContactConfirm kind="remove" />} />;
    case "cl-share-failed":
      return <ShareScreen theme={theme} failed />;
    case "cl-share-readonly":
      return <ShareScreen theme={theme} canChange={false} />;
    case "cl-invite":
      return <ShareScreen theme={theme} dialog={<InviteDialog />} />;
    case "cl-invite-bad":
      return <ShareScreen theme={theme} dialog={<InviteDialog phase="bad-mail" />} />;
    case "cl-invite-dup":
      return <ShareScreen theme={theme} dialog={<InviteDialog phase="dup" />} />;
    case "cl-invite-sent":
      return <ShareScreen theme={theme} dialog={<InviteDialog phase="sent" />} />;
    default:
      return null;
  }
}
