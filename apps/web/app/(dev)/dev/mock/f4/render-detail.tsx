"use client";
// 詳細の下絵の描き分け（K-431・K-447〜K-452）。持っていない id は null を返す。
//   部品は features/F4/<区画>/views.tsx。ここは決めた値を渡して並べるだけ（口は呼ばない）。
//   MOCKS にまだ無い id（f4-add-section-name・f4-remove-section・f4-spec-delete・f4-links-empty・f4-link-remove）も描ける（足すかはまとめ役が決める。f4-edit-session-lost＝ログイン切れ・f4-versions-more＝長い版の一覧・f4-specs-readonly＝書けない人の表・f4-links-variants＝派生先と見えない相手）
import type { ReactNode } from "react";
import type { Theme } from "@/lib/theme";
import {
  AddSectionMenu,
  ArrangeSection,
  FreeSectionNameDialog,
  RemoveSectionConfirm,
} from "@/features/F4/sections/add-views";
import { LinkAddDialog, LinksSection, UnlinkConfirm } from "@/features/F4/links/views";
import { LintDialog } from "@/features/F4/test-spec/lint-views";
import {
  SpecEditDialog,
  SpecOffDialog,
  SpecRemoveConfirm,
  SpecSection,
  type SpecRow,
} from "@/features/F4/test-spec/views";
import { MoreMenu } from "@/features/F4/detail-more/views";
import { RestoreConfirm, VersionsBody, VersionsButton } from "@/features/F4/versions/views";
import { Prose } from "@/components/k";
import { DetailFrame, Frame, SECTIONS, TICKET } from "./frame";
import {
  CANDIDATES,
  CHILDREN,
  DIFF,
  EDIT_DRAFT,
  EditDemo,
  EMPTY_DRAFT,
  LINKS,
  LINT_FOUND,
  ReadDoc,
  LINKS_VARIANTS,
  LONG_VERSIONS,
  SPEC_GAP_ROWS,
  SPEC_TARGET,
  SPEC_ROWS,
  VERSIONS,
} from "./detail-samples";

const BACK = "/dev/mock/f4/f4-links";
const OFF_ROW: SpecRow | undefined = SPEC_ROWS[2];
const noop = (): void => undefined;

/** 区画を並べ替え・消す形で並べた本文（見出しを足す） */
function ArrangeDoc({ open }: { open: boolean }) {
  return (
    <>
      {SECTIONS.map((s) => (
        <ArrangeSection key={s.key} label={s.label} required>
          <Prose>{s.text}</Prose>
        </ArrangeSection>
      ))}
      <ArrangeSection label="実施事項">
        <Prose>{"☐ 山田様の問い合わせを読む\n☑ 保守の範囲を確かめる\n☐ 返信の文面を書く"}</Prose>
      </ArrangeSection>
      <ArrangeSection label="決定ログ" writable={false}>
        <Prose>11/20 高本：回答は今日中に一次返信する</Prose>
      </ArrangeSection>
      <AddSectionMenu count={SECTIONS.length + 2} defaultOpen={open} />
    </>
  );
}

function specDetail(
  theme: Theme,
  rows: readonly SpecRow[],
  dialog?: ReactNode,
  readOnly = false,
  collapsed = false,
): ReactNode {
  return (
    <DetailFrame
      theme={theme}
      tools={<VersionsButton />}
      doc={
        <ReadDoc>
          <SpecSection rows={rows} readOnly={readOnly} collapsed={collapsed} count={rows.length} />
        </ReadDoc>
      }
      dialog={dialog}
    />
  );
}

function versionsPage(theme: Theme, dialog?: ReactNode, long = false): ReactNode {
  return (
    <Frame
      theme={theme}
      crumbs={[{ label: "チケット", href: "/tickets" }, { label: TICKET.number, href: BACK }, { label: "版と差分" }]}
      dialog={dialog}
    >
      <VersionsBody
        versions={long ? LONG_VERSIONS : VERSIONS}
        currentNumber={long ? 230 : 3}
        fromNumber={long ? 205 : 2}
        toNumber={long ? 230 : 3}
        hasMore={long}
        mode="changes"
        blocks={DIFF}
        staleChecks={3}
        backHref={BACK}
      />
    </Frame>
  );
}

function linksDetail(theme: Theme, empty: boolean, dialog?: ReactNode, variants = false, collapsed = false): ReactNode {
  return (
    <DetailFrame
      theme={theme}
      tools={<VersionsButton />}
      links={
        <LinksSection
          collapsed={collapsed}
          counts={{ children: 2, links: 3 }}
          childTickets={empty ? [] : CHILDREN}
          links={empty ? [] : variants ? LINKS_VARIANTS : LINKS}
        />
      }
      dialog={dialog}
    />
  );
}

const linkDialog = (
  <LinkAddDialog
    open
    ticket={{ number: TICKET.number, title: TICKET.title }}
    kind="related"
    query="保守"
    candidates={CANDIDATES}
    selected="EG-097"
  />
);

export function renderDetail(id: string, theme: Theme): ReactNode | null {
  switch (id) {
    case "f4-more-menu":
      return <DetailFrame theme={theme} tools={<VersionsButton />} more={<MoreMenu defaultOpen />} />;
    case "f4-edit-section":
      return <DetailFrame theme={theme} tools={<VersionsButton />} doc={<EditDemo />} />;
    case "f4-edit-conflict":
      return <DetailFrame theme={theme} tools={<VersionsButton />} doc={<EditDemo variant="conflict" />} />;
    case "f4-edit-session-lost":
      return <DetailFrame theme={theme} tools={<VersionsButton />} doc={<EditDemo variant="session" />} />;
    case "f4-add-section":
      return <DetailFrame theme={theme} tools={<VersionsButton />} doc={<ArrangeDoc open />} />;
    case "f4-add-section-name":
      return (
        <DetailFrame
          theme={theme}
          tools={<VersionsButton />}
          doc={<ArrangeDoc open={false} />}
          dialog={<FreeSectionNameDialog open name="お客様への説明" />}
        />
      );
    case "f4-remove-section":
      return (
        <DetailFrame
          theme={theme}
          tools={<VersionsButton />}
          doc={<ArrangeDoc open={false} />}
          dialog={<RemoveSectionConfirm open label="実施事項" />}
        />
      );
    case "f4-versions":
      return versionsPage(theme);
    case "f4-versions-more":
      return versionsPage(theme, undefined, true);
    case "f4-versions-restore":
      return versionsPage(theme, <RestoreConfirm open restoreNumber={2} currentNumber={3} />);
    case "f4-specs":
      return specDetail(theme, SPEC_ROWS);
    case "f4-specs-collapsed":
      return specDetail(theme, SPEC_ROWS.slice(0, 5), undefined, false, true);
    case "f4-links-collapsed":
      return linksDetail(theme, false, undefined, false, true);
    case "f4-specs-readonly":
      return specDetail(theme, SPEC_ROWS, undefined, true);
    case "f4-specs-empty":
      return specDetail(theme, []);
    case "f4-spec-off":
      return specDetail(
        theme,
        SPEC_ROWS,
        <SpecOffDialog open target={SPEC_TARGET} title={OFF_ROW?.title ?? ""} reason="今回は期日を口頭で伝えるため" />,
      );
    case "f4-spec-edit":
      return specDetail(theme, SPEC_ROWS, <SpecEditDialog open mode="edit" target={SPEC_TARGET} draft={EDIT_DRAFT} />);
    case "f4-spec-add":
      return specDetail(
        theme,
        SPEC_ROWS,
        <SpecEditDialog
          open
          mode="add"
          target={SPEC_TARGET}
          draft={EMPTY_DRAFT}
          errors={{ title: "確認することを書いてください" }}
        />,
      );
    case "f4-spec-delete":
      return specDetail(theme, SPEC_ROWS, <SpecRemoveConfirm open title="添付に保守契約書が付いている" />);
    case "f4-spec-lint":
      return specDetail(
        theme,
        SPEC_GAP_ROWS,
        <LintDialog open found={LINT_FOUND} ok={["no-required"]} draft={EMPTY_DRAFT} />,
      );
    case "f4-links":
      return linksDetail(theme, false);
    case "f4-links-variants":
      return linksDetail(theme, false, undefined, true);
    case "f4-links-empty":
      return linksDetail(theme, true);
    case "f4-link-add":
      return linksDetail(theme, false, linkDialog);
    case "f4-link-remove": {
      const link = LINKS[1];
      return link ? linksDetail(theme, false, <UnlinkConfirm open link={link} onOpenChange={noop} />) : null;
    }
    default:
      return null;
  }
}
