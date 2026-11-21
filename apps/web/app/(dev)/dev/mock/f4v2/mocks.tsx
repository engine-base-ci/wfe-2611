"use client";
// 段 5 の下絵の作り直し（項目＋目的＋完了の条件＋自由な本文・2026-11-21）。本番と同じ部品（components/k・features/F4/doc）で並べる。1 つの id ＝ 1 つの状態。
//   状態の並びは { id, screen, label, ticket, leaf } の順と引用符を崩さない（機械が読む）
import type { ReactNode } from "react";
import type { Theme } from "@/lib/theme";
import { Frame } from "../f4/frame";
import { SpecSection, type SpecRow } from "@/features/F4/test-spec/views";
import { SPEC_ROWS } from "../f4/detail-samples";
import { CreateForm, BodyView, FieldView, FreeDoc, Results } from "@/features/F4/doc/views";
import { CompleteDialog, DetailPage, EditBand, VersionsView } from "@/features/F4/doc/detail-views";
import "@/features/F4/create-ticket/create-ticket.css";

export interface MockEntry {
  id: string;
  screen: "tickets";
  label: string;
  ticket: string;
  leaf: string;
}

export const MOCKS: readonly MockEntry[] = [
  { id: "f4v2-create-template", screen: "tickets", label: "作る面：種別を選んだ直後（ひな形・ほかの項目は畳んだ形）", ticket: "段5", leaf: "段5" },
  { id: "f4v2-create-free", screen: "tickets", label: "作る面：本文を自由に書いた", ticket: "段5", leaf: "段5" },
  { id: "f4v2-create-more", screen: "tickets", label: "作る面：「ほかの項目」を開いた", ticket: "段5", leaf: "段5" },
  { id: "f4v2-create-custom", screen: "tickets", label: "作る面：会社が足した項目（7 つの型）", ticket: "段5", leaf: "段5" },
  { id: "f4v2-create-missing", screen: "tickets", label: "作る面：必須が足りない", ticket: "段5", leaf: "段5" },
  { id: "f4v2-detail-new", screen: "tickets", label: "詳細：作った直後（結果の場所は出ていない）", ticket: "段5", leaf: "段5" },
  { id: "f4v2-detail-worked", screen: "tickets", label: "詳細：AI や人が進めた後（成果物・決定ログ・申し送り）", ticket: "段5", leaf: "段5" },
  { id: "f4v2-detail-editing", screen: "tickets", label: "詳細：本文を直している", ticket: "段5", leaf: "段5" },
  { id: "f4v2-specs", screen: "tickets", label: "詳細：確認項目（テスト仕様）", ticket: "段5", leaf: "段5" },
  { id: "f4v2-complete", screen: "tickets", label: "完了にする小窓（未チェックが残っている）", ticket: "段5", leaf: "段5" },
  { id: "f4v2-versions", screen: "tickets", label: "版と差分（目的・完了の条件・本文）", ticket: "段5", leaf: "段5" },
];

const TITLE = "セイコー商事の 11 月分の請求書を送る";
const CRUMBS = [{ label: "チケット", href: "/tickets" }, { label: "チケットを作る" }];

function Create({ theme, children }: { theme: Theme; children: ReactNode }) {
  return (
    <Frame theme={theme} crumbs={CRUMBS}>
      <div className="k-root k-create-page">
        <header className="k-page-head k-create-head">
          <h1 id="create-ticket-title">チケットを作る</h1>
          <span className="k-create-saved" role="status">
            下書きを自動で保存しました（10:42）
          </span>
        </header>
        <section className="k-create-body" aria-label="チケットを作る">
          <div className="k-create-cards">{children}</div>
        </section>
      </div>
    </Frame>
  );
}

const rows: readonly SpecRow[] = SPEC_ROWS.slice(0, 5);

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  switch (id) {
    case "f4v2-create-template":
      return (
        <Create theme={theme}>
          <CreateForm titleValue={TITLE} body="template" />
        </Create>
      );
    case "f4v2-create-free":
      return (
        <Create theme={theme}>
          <CreateForm titleValue={TITLE} body="free" filled />
        </Create>
      );
    case "f4v2-create-more":
      return (
        <Create theme={theme}>
          <CreateForm titleValue={TITLE} body="template" open filled />
        </Create>
      );
    case "f4v2-create-custom":
      return (
        <Create theme={theme}>
          <CreateForm titleValue={TITLE} body="template" open customAll filled />
        </Create>
      );
    case "f4v2-create-missing":
      return (
        <Create theme={theme}>
          <CreateForm
            titleValue={TITLE}
            body="template"
            errors={{
              purpose: "目的を書いてください",
              done: "完了の条件を書いてください",
              pj: "PJコードを選んでください",
            }}
          />
        </Create>
      );
    case "f4v2-detail-new":
      return (
        <DetailPage theme={theme}>
          <FieldView label="目的" text="セイコー商事に 11 月分の請求を間違いなく届ける" />
          <FieldView label="完了の条件" text={"請求書が送られ、宛先が登録した連絡先と合っている\n支払期日が 12/15 になっている"} />
          <BodyView>
            <FreeDoc />
          </BodyView>
        </DetailPage>
      );
    case "f4v2-detail-worked":
      return (
        <DetailPage theme={theme}>
          <FieldView label="目的" text="セイコー商事に 11 月分の請求を間違いなく届ける" />
          <FieldView label="完了の条件" text={"請求書が送られ、宛先が登録した連絡先と合っている\n支払期日が 12/15 になっている"} />
          <BodyView>
            <FreeDoc />
          </BodyView>
          <Results />
        </DetailPage>
      );
    case "f4v2-detail-editing":
      return (
        <DetailPage
          theme={theme}
          acts={<></>}
        >
          <FieldView label="目的" text="セイコー商事に 11 月分の請求を間違いなく届ける" />
          <FieldView label="完了の条件" text={"請求書が送られ、宛先が登録した連絡先と合っている\n支払期日が 12/15 になっている"} />
          <EditBand />
          <BodyView writing>
            <FreeDoc writing />
          </BodyView>
        </DetailPage>
      );
    case "f4v2-specs":
      return (
        <DetailPage theme={theme}>
          <FieldView label="完了の条件" text={"請求書が送られ、宛先が登録した連絡先と合っている\n支払期日が 12/15 になっている"} />
          <div className="k-f4d-body-wrap">
            <SpecSection rows={rows} />
          </div>
        </DetailPage>
      );
    case "f4v2-complete":
      return (
        <DetailPage theme={theme} dialog={<CompleteDialog />}>
          <FieldView label="完了の条件" text="請求書が送られ、宛先が登録した連絡先と合っている" />
          <BodyView>
            <FreeDoc />
          </BodyView>
        </DetailPage>
      );
    case "f4v2-versions":
      return (
        <Frame theme={theme} crumbs={[{ label: "チケット", href: "/tickets" }, { label: "EG-119" }, { label: "版と差分" }]}>
          <div className="k-root k-page">
            <header className="k-page-head">
              <h1>版と差分</h1>
            </header>
            <VersionsView field="本文" />
          </div>
        </Frame>
      );
    default:
      return <p>この状態はまだありません：{id}</p>;
  }
}
