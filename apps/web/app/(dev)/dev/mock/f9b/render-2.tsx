"use client";
// 段 10b のモックの描き手（その 2）：チケット一覧（繰り返しの気づき・探す欄）と消す確かめ。本番の一覧の部品（features/F4/ticket-list の表・見え方のタブ）を、見本の行で並べる。
//   口は呼ばない。字は全部仮。
import type { ReactNode } from "react";
import { Confirm, Prose } from "@/components/k";
import { DetailTitle } from "@/features/F4/create-ticket/detail-head";
import "@/features/F4/create-ticket/ticket-detail.css";
import type { ColumnKey } from "@/features/F4/ticket-list/list-columns";
import { ListTable } from "@/features/F4/ticket-list/list-table";
import { ListViews } from "@/features/F4/ticket-list/list-views";
import "@/features/F4/ticket-list/ticket-list.css";
import { HITS, LIST_ROWS, ME, REPEAT_ONE, REPEAT_TWO } from "@/features/F9b/organize/sample";
import { DeleteNote, RepeatList, SearchPanel, SoftToast, type RepeatView } from "@/features/F9b/organize/views-2";
import type { Theme } from "@/lib/theme";
import { Frame } from "./render";

const noop = () => undefined;
const COLUMNS: ColumnKey[] = ["kind", "number", "title", "stage", "assignee", "due", "updated"];
const LIST_CRUMBS = [{ label: "チケット", href: "/tickets" }, { label: "一覧" }];

interface ListProps {
  theme: Theme;
  /** 表の上（繰り返しの気づき） */
  top?: ReactNode;
  extra?: ReactNode;
  /** 探す欄の小さな板（開いた形） */
  search?: ReactNode;
}

function ListScreen({ theme, top, extra, search }: ListProps) {
  const page = (
    <div className="k-root k-list-page">
      <header className="k-page-head k-list-head">
        <div className="k-list-head-row">
          <h1 id="tickets-title">チケット</h1>
          <span className="k-list-dim">すべてのグループ</span>
        </div>
        <ListViews view="all" />
      </header>
      <div className="k-list-body">
        <section className="k-list-main" aria-labelledby="tickets-title">
          {top}
          <div className="k-list-panel">
            <ListTable
              rows={LIST_ROWS}
              columns={COLUMNS}
              sections={false}
              hasMore={false}
              loadingMore={false}
              moreError={null}
              onMore={noop}
            />
          </div>
        </section>
      </div>
    </div>
  );
  return (
    <Frame theme={theme} ps="PS2" screen="tickets" crumbs={LIST_CRUMBS} extra={extra} search={Boolean(search)}>
      {search ? (
        <div className="k-f9b-search-wrap">
          {search}
          {page}
        </div>
      ) : (
        page
      )}
    </Frame>
  );
}

/** 消す確かめの下の、チケットの詳細（見本）。本番の詳細の部品の頭の題名の行と、本文の 2 区画 */
function DeleteBackdrop({ theme, extra }: { theme: Theme; extra: ReactNode }) {
  return (
    <Frame
      theme={theme}
      ps="PS2"
      screen="tickets"
      crumbs={[{ label: "チケット", href: "/tickets" }, { label: "K-128" }]}
      extra={extra}
    >
      <div className="k-detail">
        <section className="k-root k-page" aria-labelledby="ticket-title">
          <article className="k-detail-card">
            <div className="k-detail-meta">
              <span data-part="kind" className="k-detail-kind" data-tone="primary">
                タスク
              </span>
              <span data-part="number" className="k-detail-number">
                K-128
              </span>
              <span data-part="created" className="k-detail-created">
                作成 11/18 10:05
              </span>
            </div>
            <DetailTitle title="新しい取引先の登録の手順を直す" me={ME} />
            <div className="k-detail-doc">
              <section className="k-section" aria-label="目的">
                <h2>目的</h2>
                <Prose>新しい取引先（京蟻システム株式会社 など）を登録する手順を、前の手順より短くする。</Prose>
              </section>
              <section className="k-section" aria-label="完了の条件">
                <h2>完了の条件</h2>
                <Prose>手順の書き直しを営業のグループに見せ、佐藤 花子 が確かめたこと。</Prose>
              </section>
            </div>
          </article>
        </section>
      </div>
    </Frame>
  );
}

const ONE: RepeatView[] = [REPEAT_ONE];

/** チケット一覧・消す確かめ・探す欄の状態 */
export function renderTickets(id: string, theme: Theme): ReactNode {
  switch (id) {
    case "rp-one":
      return <ListScreen theme={theme} top={<RepeatList items={ONE} />} />;
    case "rp-two":
      return <ListScreen theme={theme} top={<RepeatList items={[REPEAT_ONE, REPEAT_TWO]} />} />;
    case "rp-skip":
      return (
        <ListScreen
          theme={theme}
          extra={<SoftToast text="今回は切りません。次は 12 月の末にまた出します" undo="元に戻す" />}
        />
      );
    case "rp-never":
      return (
        <ListScreen
          theme={theme}
          top={<RepeatList items={ONE} />}
          extra={
            <Confirm
              open
              title="この気づきを今後は出しませんか？"
              description="『毎月月末の請求書』の気づきを、これからはあなたに出しません。"
              confirmLabel="出さない"
              tone="primary"
              onOpenChange={noop}
              onConfirm={noop}
            />
          }
        />
      );
    case "rp-failed":
      return <ListScreen theme={theme} top={<RepeatList items={[{ ...REPEAT_ONE, failed: true }]} />} />;
    case "del-confirm":
      return (
        <DeleteBackdrop
          theme={theme}
          extra={
            <Confirm
              open
              title="このチケットを消しますか？"
              description="30 日以内なら元に戻せます。"
              confirmLabel="消す"
              onOpenChange={noop}
              onConfirm={noop}
            >
              <DeleteNote />
            </Confirm>
          }
        />
      );
    case "sr-body":
      return <ListScreen theme={theme} search={<SearchPanel q="山田様" hits={HITS} />} />;
    default:
      // sr-none：題名・番号・本文で探して見つからなかった
      return <ListScreen theme={theme} search={<SearchPanel q="年末調整" hits={[]} />} />;
  }
}
