"use client";
// カレンダー（キャンバス Calendar・D-125.13・K-481）：月の格子と上の道具。値を受け取って描くだけ。
//   格子は表（日〜土）。1 日に 2 件まで出し、残りは「ほか N 件」。日の数字か「ほか N 件」を押すと日の小窓（DayDialog）が開く。
//   今日は線で囲み、数字を濃く。日曜は赤・土曜は青（キャンバスのとおり）。項目は種別の色のタグ（小・K-1624）、期限切れは炎と読み上げの字。
//   スマホ（767 以下・絵無し・案）：字を出さず、種別の色の点（期限切れは炎も）だけを並べ、「ほか N 件」は「+N」。日を押すと小窓で見る
import type { DragEvent, MouseEvent, ReactNode } from "react";
import { Flame } from "lucide-react";
import { ColorTag, KSelect, type KOption } from "@/components/k";
import "../../F4/ticket-list/ticket-list.css";
import "./calendar.css";
import { WEEKDAYS, type CalCell } from "./month";

/** つかんだ物を運ぶ型（HTML5 のドラッグ＆ドロップ・番号だけを運ぶ） */
export const DRAG_TYPE = "text/plain";

/** 項目の a の押し：左ボタンで修飾キー（Ctrl・Meta・Shift・Alt）が無い押しだけ窓で開く。
 *  修飾キーつき・中ボタンは前のまま href（/tickets/<id>）で別のタブ。a なので焦点を置いた Enter も同じ click で開く（K-1412） */
export function openItemClick(number: string, onOpenItem?: (number: string) => void) {
  if (!onOpenItem) return {};
  return {
    onClick: (e: MouseEvent) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      onOpenItem(number);
    },
  };
}

export interface CalendarCellProps {
  cell: CalCell;
  onOpenDay?: (cell: CalCell) => void;
  /** 項目をつかんだ（番号） */
  onDragItem?: (number: string, e: DragEvent) => void;
  /** このセルへ落とした（運んだ番号） */
  onDropOn?: (cell: CalCell, number: string) => void;
  /** 項目を押した（番号・窓で開く・K-1412） */
  onOpenItem?: (number: string) => void;
}

export function CalendarCell({ cell, onOpenDay, onDragItem, onDropOn, onOpenItem }: CalendarCellProps) {
  const open = () => onOpenDay?.(cell);
  const drop = onDropOn
    ? {
        onDragOver: (e: DragEvent) => e.preventDefault(),
        onDrop: (e: DragEvent) => {
          e.preventDefault();
          const n = e.dataTransfer.getData(DRAG_TYPE);
          if (n) onDropOn(cell, n);
        },
      }
    : {};
  return (
    <td
      {...drop}
      className="k-f7-calendar-cell"
      data-out={!cell.inMonth || undefined}
      data-today={cell.today || undefined}
      data-selected={cell.selected || undefined}
      data-dow={cell.dow}
    >
      <button type="button" className="k-f7-calendar-date" aria-label={`${cell.ariaDate}を開く`} onClick={open}>
        {cell.label}
      </button>
      {cell.items.length ? (
        <ul className="k-f7-calendar-items">
          {cell.items.map((i) => (
            <li key={i.number}>
              <a
                className="k-f7-calendar-item"
                href={i.href ?? "#"}
                data-late={i.late || undefined}
                title={`${i.number} ${i.title}`}
                {...openItemClick(i.number, onOpenItem)}
                {...(onDragItem
                  ? {
                      draggable: true,
                      onDragStart: (e: DragEvent) => {
                        e.dataTransfer.setData(DRAG_TYPE, i.number);
                        onDragItem(i.number, e);
                      },
                    }
                  : {})}
              >
                <ColorTag color={i.kindColor} size="sm">{`${i.number} ${i.title}`}</ColorTag>
                {i.late ? (
                  <span className="k-f7-calendar-late" role="img" aria-label="期限切れ">
                    <Flame aria-hidden="true" />
                  </span>
                ) : null}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {cell.more ? (
        <button type="button" className="k-f7-calendar-more" onClick={open}>
          <span data-form="long">ほか {cell.more} 件</span>
          <span data-form="short">+{cell.more}</span>
        </button>
      ) : null}
    </td>
  );
}

/** 並べる日付の項目。開始日の棒はまだ出さない（選べない形） */
const BASIS_OPTIONS: readonly KOption[] = [
  { value: "期限", label: "期限", look: { kind: "plain", name: "期限" } },
  { value: "開始日〜期限", label: "開始日〜期限", look: { kind: "plain", name: "開始日〜期限" }, disabled: true },
];

export interface CalendarGridProps {
  /** 「2026年 11月」 */
  monthLabel: string;
  /** 月か週か */
  span: "月" | "週";
  /** 月と週を切り替える（K-1962 の下絵。渡さなければ「週」は押せない形のまま・D-145.9） */
  onSpan?: (span: "月" | "週") => void;
  /** 並べる日付 */
  basis: "期限" | "開始日〜期限";
  cells: readonly CalCell[];
  onOpenDay?: (cell: CalCell) => void;
  /** 右の列（NoDateTray） */
  tray?: ReactNode;
  onPrev?: () => void;
  onNext?: () => void;
  onToday?: () => void;
  onDragItem?: (number: string, e: DragEvent) => void;
  onDropOn?: (cell: CalCell, number: string) => void;
  /** 項目を押した（番号・窓で開く・K-1412） */
  onOpenItem?: (number: string) => void;
  /** 渡したら道具の帯は出したまま押す物を全部押せない形（ネイティブの disabled）にし、表と期限の無い物の箱の代わりにこれ（読み込み中・K-1406） */
  content?: ReactNode;
}

export function CalendarGrid({
  monthLabel,
  span,
  onSpan,
  basis,
  cells,
  onOpenDay,
  tray,
  onPrev,
  onNext,
  onToday,
  onDragItem,
  onDropOn,
  onOpenItem,
  content,
}: CalendarGridProps) {
  // 読み込み中（content）は押す物を全部押せない形にし、動きを渡さない（案 B・answer=d467f54b07d4）
  const off = content !== undefined;
  const act = (fn?: () => void) => (off ? { disabled: true } : fn ? { onClick: fn } : {});
  const cellActs = {
    ...(onOpenDay ? { onOpenDay } : {}),
    ...(onDragItem ? { onDragItem } : {}),
    ...(onDropOn ? { onDropOn } : {}),
    ...(onOpenItem ? { onOpenItem } : {}),
  };
  const unit = span === "週" ? "週" : "月";
  const weeks: CalCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return (
    <div className="k-list-body">
      <section className="k-list-main" aria-labelledby="tickets-title">
        <div className="k-f7-calendar-card">
          <div className="k-f7-calendar-tools" role="group" aria-label="カレンダーの道具">
            <span className="k-f7-calendar-nav">
              <button type="button" className="k-list-tool" aria-label={`前の${unit}`} {...act(onPrev)}>
                ‹
              </button>
              <b>{monthLabel}</b>
              <button type="button" className="k-list-tool" aria-label={`次の${unit}`} {...act(onNext)}>
                ›
              </button>
            </span>
            <button type="button" className="k-list-tool" {...act(onToday)}>
              今日
            </button>
            <span className="k-f7-calendar-seg" role="group" aria-label="月か週か">
              {/* 週はまだ作らない（押せない形・D-145.9）。onSpan を渡した下絵（K-1962）だけ押せる */}
              {(["月", "週"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={s === span}
                  {...(s === "週" && !onSpan
                    ? { className: "k-list-off", "aria-disabled": true }
                    : off
                      ? { disabled: true }
                      : onSpan
                        ? { onClick: () => onSpan(s) }
                        : {})}
                >
                  {s}
                </button>
              ))}
            </span>
            <span className="k-f7-calendar-pickers">
              {/* 担当者は上の検索条件の帯で選ぶ（K-1447）。並べる日付は選んでも今のまま期限で並べる */}
              <KSelect
                size="bar"
                label="並べる日付"
                name="calendar_basis"
                options={BASIS_OPTIONS}
                value={basis}
                disabled={off}
              />
            </span>
          </div>
          {off ? (
            content
          ) : (
            <div className="k-f7-calendar-scroll k-fixed-scroll">
              <table
                className="k-f7-calendar-table"
                aria-label={monthLabel}
                {...(span === "週" ? { "data-span": "week" } : {})}
              >
                <thead>
                  <tr>
                    {WEEKDAYS.map((w, i) => (
                      <th key={w} scope="col" data-dow={i}>
                        {w}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {weeks.map((w) => (
                    <tr key={w[0]?.key}>
                      {w.map((c) => (
                        <CalendarCell key={c.key} cell={c} {...cellActs} />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
      {off ? null : tray}
    </div>
  );
}
