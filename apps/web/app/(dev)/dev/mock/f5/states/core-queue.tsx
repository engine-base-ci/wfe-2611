"use client";
// 段 6 core の下絵（承認待ちの側）：確認の列・札と並べ替え・決めた履歴・続けて裁く・まとめて承認（押せない形）。
import type { ReactNode } from "react";
import { Callout, Toaster } from "@/components/k";
import { ApproveConfirmMore, UndoConfirm } from "@/features/F5/more/dialogs";
import {
  CHIPS_ALL,
  FilteredEmpty,
  FocusDone,
  FocusView,
  HIST_DAYS,
  HistorySheet,
  QROWS,
  QUEUE_NOTE,
  BulkInert,
  QueueTable,
  QueueTools,
  type ChipView,
  type QRow,
} from "@/features/F5/more/queue";
import type { Theme } from "@/lib/theme";
import type { MockEntry } from "../types";
import { QueuePage } from "./core-page";

export const QUEUE_ENTRIES: readonly MockEntry[] = [
  { id: "queue-filter-all", screen: "approvals", ps: "PS2", label: "札：すべて・AI の成果物・渡された（上位の承認・判断を仰がれたは押せない形）", ticket: "K-749" },
  { id: "queue-filter-sort", screen: "approvals", ps: "PS2", label: "並べ替えの箱を開いた", ticket: "K-749" },
  { id: "queue-filter-picked", screen: "approvals", ps: "PS2", label: "「渡された」の札を押した（道に残る）", ticket: "K-749" },
  { id: "queue-filter-empty", screen: "approvals", ps: "PS2", label: "絞った札で 0 件", ticket: "K-749" },
  { id: "history-list", screen: "approvals", ps: "PS2", label: "決めた履歴の板（札・期間・行・［取り消す］）", ticket: "K-751" },
  { id: "history-empty", screen: "approvals", ps: "PS2", label: "決めた履歴：この期間に決めたものが無い", ticket: "K-751" },
  { id: "history-undo-confirm", screen: "approvals", ps: "PS2", label: "［取り消す］の確かめ（承認の取り下げ）", ticket: "K-751" },
  { id: "history-undo-late", screen: "approvals", ps: "PS2", label: "取り消せなかった：実行が始まっていた（409）", ticket: "K-751" },
  { id: "focus-card", screen: "approvals", ps: "PS2", label: "続けて裁く：1 件ずつ全画面（キー J/K/A/R/E/S）", ticket: "K-752" },
  { id: "focus-confirm", screen: "approvals", ps: "PS2", label: "続けて裁く：承認の確かめの小窓を通る", ticket: "K-752" },
  { id: "focus-done", screen: "approvals", ps: "PS2", label: "続けて裁く：終わりの面（承認・差し戻し・飛ばした数）", ticket: "K-752" },
  { id: "focus-bulk-inert", screen: "approvals", ps: "PS2", label: "まとめて承認は押せない形のまま（聞くこと 9）", ticket: "K-752" },
];

const on = (label: string): readonly ChipView[] => CHIPS_ALL.map((c) => ({ ...c, on: c.label === label }));
const handed: readonly QRow[] = QROWS.filter((r) => r.kind === "渡された");

function Card({ rows = QROWS, chips = CHIPS_ALL, sortOpen = false }: { rows?: readonly QRow[]; chips?: readonly ChipView[]; sortOpen?: boolean }) {
  return (
    <section className="k-ap-card" aria-label="承認待ちの一覧">
      <QueueTools chips={chips} sortOpen={sortOpen} />
      <QueueTable rows={rows} />
      <p className="k-ap-note">{QUEUE_NOTE}</p>
    </section>
  );
}

export function queueView(id: string, theme: Theme): ReactNode | null {
  const page = (body: ReactNode, dialog?: ReactNode, total = 9) => (
    <QueuePage theme={theme} total={total} dialog={dialog}>
      {body}
    </QueuePage>
  );
  switch (id) {
    case "checks-queue-column":
    case "queue-filter-all":
      return page(<Card />);
    case "queue-filter-sort":
      return page(<Card sortOpen />);
    case "queue-filter-picked":
      return page(<Card rows={handed} chips={on("渡された")} />, undefined, 3);
    case "queue-filter-empty":
      return page(<FilteredEmpty label="渡された" />);
    case "history-list":
      return page(<Card />, <HistorySheet days={HIST_DAYS} />);
    case "history-empty":
      return page(<Card />, <HistorySheet days={[]} empty />);
    case "history-undo-confirm":
      return page(
        <Card />,
        <>
          <HistorySheet days={HIST_DAYS} />
          <UndoConfirm />
        </>,
      );
    case "history-undo-late":
      return page(
        <>
          <Callout tone="danger">もう実行が始まっているので、取り消せません。差し戻しの書き込みで知らせてください</Callout>
          <Card />
        </>,
        <HistorySheet days={HIST_DAYS} />,
      );
    case "focus-card":
      return (
        <Toaster>
          <FocusView />
        </Toaster>
      );
    case "focus-confirm":
      return (
        <Toaster>
          <FocusView />
          <ApproveConfirmMore pending={["送る前に PDF を目で見る"]} picked={[false]} />
        </Toaster>
      );
    case "focus-done":
      return (
        <Toaster>
          <FocusDone />
        </Toaster>
      );
    case "focus-bulk-inert":
      return page(
        <>
          <Card />
          <BulkInert />
        </>,
      );
    default:
      return null;
  }
}
