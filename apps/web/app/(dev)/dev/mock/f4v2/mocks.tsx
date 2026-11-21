"use client";
// 段 5 の下絵の作り直し（項目＋目的＋完了の条件＋自由な本文・2026-11-21）。本番と同じ部品（components/k・features/F4/doc）で並べる。1 つの id ＝ 1 つの状態。
//   状態の並びは { id, screen, label, ticket, leaf } の順と引用符を崩さない（機械が読む）
import type { ReactNode } from "react";
import type { Theme } from "@/lib/theme";
import { Frame } from "../f4/frame";
import { CreateForm, BodyView, FreeDoc, Results, SPEC_LINES, SPEC_DETAIL } from "@/features/F4/doc/views";
import type { SpecLine } from "@/features/F4/doc/views";
import { CompleteDialog, DetailPage, EditBand, NoSpecsDialog, SpecAddDialog, VersionsHead, VersionsView } from "@/features/F4/doc/detail-views";
import "@/features/F4/create-ticket/create-ticket.css";

export interface MockEntry {
  id: string;
  screen: "tickets";
  label: string;
  ticket: string;
  leaf: string;
}

export const MOCKS: readonly MockEntry[] = [
  { id: "f4v2-create-template", screen: "tickets", label: "作る面：種別を選んだ直後（ひな形）", ticket: "段5", leaf: "段5" },
  { id: "f4v2-create-free", screen: "tickets", label: "作る面：本文を自由に書いた", ticket: "段5", leaf: "段5" },
  { id: "f4v2-create-long", screen: "tickets", label: "作る面：本文を長く書いたとき", ticket: "段5", leaf: "段5" },
  { id: "f4v2-create-blank", screen: "tickets", label: "作る面：ひな形を消して白紙から自由に書いた", ticket: "段5", leaf: "段5" },
  { id: "f4v2-create-custom", screen: "tickets", label: "作る面：会社が足した項目（7 つの型）", ticket: "段5", leaf: "段5" },
  { id: "f4v2-create-missing", screen: "tickets", label: "作る面：必須が足りない", ticket: "段5", leaf: "段5" },
  { id: "f4v2-detail-new", screen: "tickets", label: "詳細：作った直後（結果の場所は出ていない）", ticket: "段5", leaf: "段5" },
  { id: "f4v2-detail-worked", screen: "tickets", label: "詳細：AI や人が進めた後（成果物・決定ログ・申し送り）", ticket: "段5", leaf: "段5" },
  { id: "f4v2-detail-editing", screen: "tickets", label: "詳細：本文を直している", ticket: "段5", leaf: "段5" },
  { id: "f4v2-specs", screen: "tickets", label: "詳細：項目の「確認項目」を開いた形", ticket: "段5", leaf: "段5" },
  { id: "f4v2-spec-add", screen: "tickets", label: "確認項目を足す小窓（誰が確かめるか）", ticket: "段5", leaf: "段5" },
  { id: "f4v2-detail-thread", screen: "tickets", label: "詳細：やり取りに更新の行が並ぶ", ticket: "段5", leaf: "段5" },
  { id: "f4v2-complete", screen: "tickets", label: "完了にする小窓（未チェックが残っている）", ticket: "段5", leaf: "段5" },
  { id: "f4v2-nospecs", screen: "tickets", label: "「AI に任せる」を押したが確認項目が 0 件", ticket: "段5", leaf: "段5" },
  { id: "f4v2-versions", screen: "tickets", label: "版と差分（本文）", ticket: "段5", leaf: "段5" },
  { id: "f4v2-versions-items", screen: "tickets", label: "版と差分（項目の変更）", ticket: "段5", leaf: "段5" },
];

const TITLE = "セイコー商事の 11 月分の請求書を送る";
const CRUMBS = [{ label: "チケット", href: "/tickets" }, { label: "チケットを作る" }];

function Create({ theme, children }: { theme: Theme; children: ReactNode }) {
  return (
    <Frame theme={theme} crumbs={CRUMBS}>
      <div className="k-root">{children}</div>
    </Frame>
  );
}


const FILLED = "セイコー商事の 11 月分の請求書を送る";

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  const detail = (extra?: ReactNode, dialog?: ReactNode, writing = false, acts?: ReactNode, specs: readonly SpecLine[] = SPEC_DETAIL, open = false, tab: "attr" | "talk" = "attr"): ReactNode => (
    <DetailPage theme={theme} specs={specs} specsOpen={open} tab={tab} {...(dialog ? { dialog } : {})} {...(acts ? { acts } : {})}>
      {writing ? <EditBand /> : null}
      <BodyView writing={writing}>
        <FreeDoc writing={writing} />
      </BodyView>
      {extra}
    </DetailPage>
  );
  switch (id) {
    case "f4v2-create-template":
      return (
        <Create theme={theme}>
          <CreateForm titleValue={FILLED} body="template" />
        </Create>
      );
    case "f4v2-create-free":
      return (
        <Create theme={theme}>
          <CreateForm titleValue={FILLED} body="free" specs={SPEC_LINES} />
        </Create>
      );
    case "f4v2-create-long":
      return (
        <Create theme={theme}>
          <CreateForm titleValue={FILLED} body="long" specs={SPEC_LINES} />
        </Create>
      );
    case "f4v2-create-blank":
      return (
        <Create theme={theme}>
          <CreateForm titleValue={FILLED} body="blank" specs={SPEC_LINES.slice(0, 2)} />
        </Create>
      );
    case "f4v2-create-custom":
      return (
        <Create theme={theme}>
          <CreateForm titleValue={FILLED} body="free" specs={SPEC_LINES} allCustom />
        </Create>
      );
    case "f4v2-create-missing":
      return (
        <Create theme={theme}>
          <CreateForm
            body="template"
            errors={{ title: "題名を書いてください", due: "支払期日を選んでください", pj: "PJコードを選んでください" }}
          />
        </Create>
      );
    case "f4v2-detail-new":
      return detail();
    case "f4v2-detail-worked":
      return detail(<Results />);
    case "f4v2-detail-editing":
      return detail(undefined, undefined, true, <></>);
    case "f4v2-specs":
      return detail(undefined, undefined, false, undefined, SPEC_DETAIL, true);
    case "f4v2-spec-add":
      return detail(undefined, <SpecAddDialog />, false, undefined, SPEC_DETAIL, true);
    case "f4v2-detail-thread":
      return detail(undefined, undefined, false, undefined, SPEC_DETAIL, true, "talk");
    case "f4v2-complete":
      return detail(undefined, <CompleteDialog />);
    case "f4v2-nospecs":
      return detail(undefined, <NoSpecsDialog />, false, undefined, [], true);
    case "f4v2-versions":
    case "f4v2-versions-items":
      return (
        <Frame theme={theme} crumbs={[{ label: "チケット", href: "/tickets" }, { label: "EG-119" }, { label: "版と差分" }]}>
          <div className="k-root k-page">
            <VersionsHead />
            <VersionsView field={id === "f4v2-versions" ? "本文" : "項目の変更"} />
          </div>
        </Frame>
      );
    default:
      return <p>この状態はまだありません：{id}</p>;
  }
}
