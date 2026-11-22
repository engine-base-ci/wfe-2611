"use client";
// 段 12 の下絵（取引先の人の側・クライアントの場所）の描き手。描き手 C が書く。関数の名前と引数は変えない
//   値は features/F11/portal/ の部品へ渡すだけ。社内の Shell は使わない（クライアントの場所の外枠 PortalFrame）
import type { ReactNode } from "react";
import { ErrorState, PAGE_ERROR } from "@/components/k";
import { PortalFrame, YAMADA } from "@/features/F11/portal/frame";
import { HomeBody } from "@/features/F11/portal/home";
import { NewRequestForm, RequestThread } from "@/features/F11/portal/request";
import { ReviewRead, ReviewReply } from "@/features/F11/portal/review";
import { NotVisible, SessionExpired, WorkDetail, Welcome } from "@/features/F11/portal/work";
import type { Theme } from "@/lib/theme";

const noop = () => undefined;
const Page = ({ children }: { children: ReactNode }) => <PortalFrame user={YAMADA}>{children}</PortalFrame>;
const NEW_HEAD = (
  <>
    <h1 className="k-f11p-h1">依頼を出す</h1>
    <p className="k-f11p-sub">ENGINE BASE の担当（高本さん）に届きます。セイコー株式会社の皆さんにも見えます</p>
  </>
);
const NewPage = ({ ps, phase }: { ps: "PS0" | "PS2"; phase?: Parameters<typeof NewRequestForm>[0]["phase"] }) => (
  <Page>
    {phase === "sent" ? null : NEW_HEAD}
    <NewRequestForm ps={ps} {...(phase ? { phase } : {})} />
  </Page>
);

// クライアントの場所は社内の外枠（Shell）を使わないので、色の明暗は今は使わない（引数は render.tsx と合わせる）
export function renderCp(id: string, _theme: Theme): ReactNode | null {
  void _theme;
  switch (id) {
    case "pt-home":
      return (
        <Page>
          <HomeBody />
        </Page>
      );
    case "pt-home-viewer":
      return (
        <PortalFrame user={{ label: "田村 様（経理部・見るだけ）", initial: "田" }}>
          <HomeBody viewer />
        </PortalFrame>
      );
    case "pt-home-empty":
      return (
        <Page>
          <HomeBody phase="empty" />
        </Page>
      );
    case "pt-home-loading":
      return (
        <Page>
          <HomeBody phase="loading" />
        </Page>
      );
    case "pt-home-failed":
      return (
        <Page>
          <HomeBody phase="failed" />
        </Page>
      );
    case "pt-home-notice":
      return (
        <Page>
          <HomeBody
            notice={{
              title: "メンテナンスのお知らせ",
              body: "11/10 の夜（22:00〜23:00）、この場所を一時的に使えません。依頼や返事はその後にお送りください。",
            }}
          />
        </Page>
      );
    case "pt-welcome":
      return (
        <PortalFrame user={YAMADA}>
          <Welcome />
        </PortalFrame>
      );
    case "pt-welcome-viewer":
      return (
        <PortalFrame user={YAMADA}>
          <Welcome viewer />
        </PortalFrame>
      );
    case "pt-session-expired":
      return (
        <PortalFrame noFoot>
          <SessionExpired />
        </PortalFrame>
      );
    case "pt-new":
      return <NewPage ps="PS2" />;
    case "pt-new-ps0":
      return <NewPage ps="PS0" />;
    case "pt-new-empty":
      return <NewPage ps="PS2" phase="empty" />;
    case "pt-new-attach-bad":
      return <NewPage ps="PS2" phase="attach-bad" />;
    case "pt-new-saving":
      return <NewPage ps="PS2" phase="saving" />;
    case "pt-new-failed":
      return <NewPage ps="PS2" phase="failed" />;
    case "pt-new-sent":
      return <NewPage ps="PS2" phase="sent" />;
    case "pt-new-viewer":
      return (
        <PortalFrame user={{ label: "田村 様（経理部・見るだけ）", initial: "田" }}>
          <ErrorState code={PAGE_ERROR.forbidden} acts={[noop]} />
        </PortalFrame>
      );
    case "pt-req":
      return (
        <Page>
          <RequestThread />
        </Page>
      );
    case "pt-req-accepted":
      return (
        <Page>
          <RequestThread kind="accepted" />
        </Page>
      );
    case "pt-req-declined":
      return (
        <Page>
          <RequestThread kind="declined" />
        </Page>
      );
    case "pt-req-viewer":
      return (
        <PortalFrame user={{ label: "田村 様（経理部・見るだけ）", initial: "田" }}>
          <RequestThread viewer />
        </PortalFrame>
      );
    case "pt-req-other":
      return (
        <Page>
          <NotVisible what="この依頼" />
        </Page>
      );
    case "pt-work":
      return (
        <Page>
          <WorkDetail />
        </Page>
      );
    case "pt-work-hidden":
      return (
        <Page>
          <NotVisible what="この仕事" />
        </Page>
      );
    case "pt-review":
      return (
        <Page>
          <ReviewReply phase="ok" />
        </Page>
      );
    case "pt-review-fix":
      return (
        <Page>
          <ReviewReply phase="fix" />
        </Page>
      );
    case "pt-review-fix-bad":
      return (
        <Page>
          <ReviewReply phase="fix-bad" />
        </Page>
      );
    case "pt-review-saving":
      return (
        <Page>
          <ReviewReply phase="saving" />
        </Page>
      );
    case "pt-review-failed":
      return (
        <Page>
          <ReviewReply phase="failed" />
        </Page>
      );
    case "pt-review-done-ok":
      return (
        <Page>
          <ReviewRead done="ok" />
        </Page>
      );
    case "pt-review-done-fix":
      return (
        <Page>
          <ReviewRead done="fix" />
        </Page>
      );
    case "pt-review-answered":
      return (
        <Page>
          <ReviewRead done="answered" />
        </Page>
      );
    case "pt-review-withdrawn":
      return (
        <Page>
          <ReviewRead done="withdrawn" />
        </Page>
      );
    case "pt-review-expired":
      return (
        <Page>
          <ReviewReply phase="fix" locked />
        </Page>
      );
    case "pt-review-viewer":
      return (
        <PortalFrame user={{ label: "田村 様（経理部・見るだけ）", initial: "田" }}>
          <ReviewRead viewer />
        </PortalFrame>
      );
    case "pt-review-failed-load":
      return (
        <Page>
          <ErrorState code={PAGE_ERROR.loadFailed} acts={[noop]} />
        </Page>
      );
    default:
      return null;
  }
}
