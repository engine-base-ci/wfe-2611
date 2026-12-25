"use client";
// カレンダーの画面（K-481・D-125.13）：月の格子・日の小窓・期限が決まっていない右の列・日を動かす（理由が必須・D-151.11）。
//   部品（CalendarGrid・DayDialog・NoDateTray・buildMonthCells）に、一覧の口の答えと動きを渡すだけ。見た目の規則は部品の CSS のまま。
//   日を動かすのは 2 つの道：日の小窓の「日を動かす」（キーボード・スマホも同じ道）と、項目をつかんで日のセルへ落とす。どちらも同じ editor が開く。
//   落とした時点では口に何も送らない（理由を入れて「動かす」を押すと送る）
//   月は日ごとの先の 2 件と件数だけを読み（K-1679）、日の小窓の一覧は開いた時に day-panel.tsx が読む
//   上に一覧と同じ検索条件の帯（FilterBand・K-1446）を置き、帯の欄（URL）と言葉（この見え方の状態・URL に載せない）を月と期限なしの両方の読みに付ける（K-1447・D-128.195）
//   見えるグループかを確かめている間（waiting・K-1672）：月と期限なしの口は始めるが、答えも失敗も出さず渡された形だけを描く（帯のマスタは今までどおり帯を出してから読む）
import { useMemo, useState, type ReactNode } from "react";
import { ErrorState, LoadingBody, colorOf, errorText, PAGE_ERROR } from "@/components/k";
import { BAND_KEYS } from "@/features/F4/ticket-list/band-params";
import { FilterBand, useUrlExtra } from "@/features/F4/ticket-list/filter-band";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import type { PeekTarget } from "@/features/F4/ticket-peek/use-peek";
import { jstToday, monthOf, shiftMonth, type MonthView } from "../due/due-dates";
import { ViewEmpty } from "../overview/view-empty";
import { CalendarGrid } from "./calendar-grid";
import type { DayItem } from "./day-dialog";
import { DayPanel } from "./day-panel";
import { buildMonthCells, ymdOfKey, type CalCell, type CalItem } from "./month";
import { NoDateTray } from "./no-date-tray";
import { useCalendarData } from "./use-calendar-data";
import { useMoveDue } from "./use-move-due";

export interface CalendarViewProps {
  scopeId: string | null;
  /** チケットを窓で開く（一覧と同じ ① 右の窓・K-1412）。無ければ項目は href で移る */
  onOpen?: (t: PeekTarget) => void;
  /** 見えるグループかを確かめている間だけ、本体の代わりに描く物（K-1672） */
  waiting?: ReactNode;
}

const hrefOf = (r: ListItem) => `/tickets/${encodeURIComponent(r.id)}`;
/** 行 → 格子の項目。色は口の color_key だけで決まる（colorOf・K-1624） */
export const calItem = (r: ListItem): CalItem => ({
  number: r.number,
  title: r.title,
  kindColor: colorOf(r.kind),
  late: r.overdue,
  href: hrefOf(r),
});
/** 行 → 日の小窓の 1 行（種別と状態のタグ） */
export const dayItem = (r: ListItem): DayItem => ({
  number: r.number,
  title: r.title,
  kind: r.kind?.name ?? "",
  kindColor: colorOf(r.kind),
  stage: r.stage?.name ?? "",
  stageColor: colorOf(r.stage),
  owner: r.assignee?.display_name ?? "",
  href: hrefOf(r),
});
const dateOf = (ymd: string): Date =>
  new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));

/** 月の行と件数を、その月の日（1〜）ごとに分ける。行のある日には必ず件数がある */
function byDayOf(
  rows: readonly ListItem[],
  counts: Readonly<Record<string, number>>,
  m: MonthView,
): { byDay: Record<number, CalItem[]>; countByDay: Record<number, number> } {
  const byDay: Record<number, CalItem[]> = {};
  const countByDay: Record<number, number> = {};
  const head = `${m.year}-${String(m.month).padStart(2, "0")}-`;
  for (const r of rows) {
    if (!r.due_on?.startsWith(head)) continue;
    const d = Number(r.due_on.slice(8, 10));
    byDay[d] = [...(byDay[d] ?? []), calItem(r)];
    const n = counts[r.due_on];
    if (n !== undefined) countByDay[d] = n;
  }
  return { byDay, countByDay };
}

export function CalendarView({ scopeId, onOpen, waiting }: CalendarViewProps) {
  const today = jstToday(new Date());
  const [month, setMonth] = useState<MonthView>(() => monthOf(today));
  // 一度格子を出したら、空になっても格子を出したまま（空の画面は最初に開いたときだけ。
  //   月・帯を替えた後も、日を動かしてその月が 0 件になった後も、格子と月の移動を残す）
  const [gridShown, setGridShown] = useState(false);
  /** 帯の欄（URL の問い合わせ・BAND_KEYS だけ） */
  const [band, setBand] = useUrlExtra(BAND_KEYS);
  /** 帯の言葉（この見え方の状態・URL に載せない） */
  const [q, setQ] = useState("");
  /** 開いている日の小窓（YYYY-MM-DD） */
  const [day, setDay] = useState<string | null>(null);
  /** つかんで落とした行（日の小窓の一覧を読み終える前から editor を出す） */
  const [dropped, setDropped] = useState<ListItem | null>(null);
  const query = { scopeId, year: month.year, month: month.month, band, q };
  const data = useCalendarData(query);
  /** 帯か言葉で絞っている（絞って 0 件なら空の画面にせず格子を出す＝帯をほどけば戻れる） */
  const narrowed = Object.keys(band).length > 0 || q.trim() !== "";

  const monthRows = useMemo(() => (data.month.state === "ok" ? data.month.rows : []), [data.month]);
  const noneRows = useMemo(() => (data.none.state === "ok" ? data.none.rows : []), [data.none]);
  const find = (number: string) =>
    monthRows.find((r) => r.number === number) ?? noneRows.find((r) => r.number === number) ?? null;

  const move = useMoveDue({
    onMoved: (m) => {
      // 期限の無かった行は、読み直しの答えが届くまで新しい期限で出しておく。日のあった行は前の日の小窓から外す
      setDropped((r) => (r && r.id === m.id && m.from === null ? { ...r, due_on: m.to } : null));
      void data.moved(m);
    },
    onStale: ({ from, gone }) => {
      if (gone) setDropped(null);
      data.stale(from);
    },
  });

  const go = (m: MonthView) => setMonth(m);
  const openDay = (ymd: string) => {
    setDropped(null);
    move.cancel();
    setDay(ymd);
  };
  const closeDay = () => {
    move.cancel();
    setDropped(null);
    setDay(null);
  };
  const onMoveOpen = (r: ListItem) => move.open({ id: r.id, number: r.number, due: r.due_on });
  // つかんだ番号は運ぶ物（dataTransfer）に入る。画面で覚える物は無い
  const onDragItem = () => undefined;
  const onDropOn = (cell: CalCell, number: string) => {
    const r = find(number);
    if (!r) return;
    const to = ymdOfKey(cell.key);
    if (r.due_on === to) return;
    move.cancel();
    setDropped(r);
    setDay(r.due_on ?? to);
    move.open({ id: r.id, number: r.number, due: r.due_on }, to);
  };

  // 項目を押したら、番号から読んだ行を引いて窓で開く。日の小窓から開くときは先に日の小窓を閉じる（小窓を 2 つ重ねない・K-1412）
  const openRow = onOpen
    ? (r: ListItem) => {
        closeDay();
        onOpen({ id: r.id, number: r.number, title: r.title });
      }
    : undefined;
  const openItem = openRow
    ? (number: string) => {
        const r = find(number);
        if (r) openRow(r);
      }
    : undefined;

  // 道具の帯の props（読み込み中も読み終わった後も同じ物を渡す・K-1406）
  const tools = {
    monthLabel: `${month.year}年 ${month.month}月`,
    span: "月",
    basis: "期限",
    onPrev: () => go(shiftMonth(month, -1)),
    onNext: () => go(shiftMonth(month, 1)),
    onToday: () => go(monthOf(today)),
    ...(openItem ? { onOpenItem: openItem } : {}),
  } as const;

  // 全部の形（読み込み中・失敗・空・格子）を同じ包みに入れ、帯を上に出したままにする（下絵 calendar-filter の入れ子）。
  //   どの形も同じ木の形（包み＋小窓の置き場）で返す＝形が替わっても帯を作り直さない（打っている言葉の欄の焦点を失わない）
  const framed = (body: ReactNode, dialog: ReactNode = null) => (
    <>
      <div className="k-list-body k-fixed-scroll" data-panes="wide">
        <section className="k-list-main" aria-label="カレンダー">
          <FilterBand where="カレンダー" extra={band} onExtra={setBand} query={q} onQuery={setQ} />
          {body}
        </section>
      </div>
      {dialog}
    </>
  );

  // 待つ間は答えも失敗も出さない（hook を全部呼んだ後に返す＝答えの後も同じ部品のまま・口を読み直さない）
  if (waiting) return waiting;
  if (data.month.state === "error") {
    return framed(<ErrorState code={data.month.code} acts={[data.reloadMonth]} />);
  }
  if (data.month.state === "loading" || (!gridShown && monthRows.length === 0 && data.none.state === "loading")) {
    return framed(<CalendarGrid {...tools} cells={[]} content={<LoadingBody shape="table" place="box" />} />);
  }
  if (!gridShown && !narrowed && monthRows.length === 0 && data.none.state === "ok" && noneRows.length === 0) {
    return framed(<ViewEmpty view="calendar" />);
  }
  // 格子を出した印（前の描画の情報を持つ形・次の描画から空の画面に戻さない）
  if (!gridShown) setGridShown(true);

  const cells = buildMonthCells({
    year: month.year,
    month: month.month,
    today: dateOf(today),
    ...byDayOf(monthRows, data.month.counts, month),
  }).map((c) => (day && ymdOfKey(c.key) === day ? { ...c, selected: true } : c));

  return framed(
    <CalendarGrid
      {...tools}
      cells={cells}
      onOpenDay={(c) => openDay(ymdOfKey(c.key))}
      onDragItem={onDragItem}
      onDropOn={onDropOn}
      tray={
        <NoDateTray
          variant="calendar"
          items={noneRows.map((r) => ({ number: r.number, title: r.title }))}
          more={data.none.state === "ok" && data.none.more}
          onMore={
            data.none.state === "ok" && (data.none.more || data.none.moreError)
              ? { loading: data.none.loadingMore, error: data.none.moreError, onMore: data.moreNone }
              : undefined
          }
          failed={
            data.none.state === "error"
              ? { text: errorText(PAGE_ERROR.loadFailed).title, onRetry: data.reloadNone }
              : undefined
          }
          onDragItem={onDragItem}
        />
      }
    />,
    day ? (
      <DayPanel
        key={day}
        query={query}
        day={day}
        extra={dropped}
        toItem={dayItem}
        move={move}
        onClose={closeDay}
        onMoveOpen={onMoveOpen}
        onOpen={openRow}
      />
    ) : null,
  );
}
