"use client";
// 自分に関わるもの（キャンバス Main・MobileList）の部品：数の札・絞りの行・スマホの 1 行。値を受け取って描くだけ（K-478）。
//   表（ListTable）・右の列（MainSide）・表示設定（ColumnSettings）は前からの部品（features/F4/ticket-list）をそのまま使う。
//   「渡されたもの」の札は押せない形（D-151.19）。本当の値が無い数は出さない（D-144.3）
import { Flame } from "lucide-react";
import type { ReactNode } from "react";
import { STAGE_TONE, type Tone } from "./head";

export interface MineCardData {
  label: string;
  value: number;
  tone?: "danger" | "warning" | "neutral";
  /** 押して絞っている */
  pressed?: boolean;
}

/** 数の札（期限切れ・今日まで・自分が承認・AI が動いている）。押すとその条件で絞る */
export function MineCountCards({ cards }: { cards: readonly MineCardData[] }) {
  return (
    <div className="k-f7-overview-cards" role="group" aria-label="数の札">
      {cards.map((c) => (
        <button
          key={c.label}
          type="button"
          className="k-f7-overview-card"
          data-tone={c.tone ?? "neutral"}
          aria-pressed={c.pressed ?? false}
        >
          <span className="k-f7-overview-card-label">{c.label}</span>
          <span className="k-f7-overview-card-value">{c.value}</span>
        </button>
      ))}
    </div>
  );
}

export interface MineChipData {
  label: string;
  count?: number;
  current?: boolean;
  /** 押せない形（準備中） */
  disabled?: boolean;
}

export interface MineFilterBarProps {
  total: number;
  chips: readonly MineChipData[];
  sortLabel: string;
  /** 表示設定（本番では ColumnSettings） */
  settings: ReactNode;
}

/** 表の箱の頭：見出し・件数・絞りの札・並び・条件を保存・表示設定 */
export function MineFilterBar({ total, chips, sortLabel, settings }: MineFilterBarProps) {
  return (
    <div className="k-f7-overview-filter" role="group" aria-label="自分に関わるものの絞り込み">
      <b>自分に関わるもの</b>
      <span className="k-list-dim">{total} 件</span>
      <span className="k-f7-overview-chips">
        {chips.map((c) => (
          <MineChip key={c.label} chip={c} />
        ))}
      </span>
      <span className="k-list-tools">
        <button type="button" className="k-list-tool" aria-haspopup="menu">
          {sortLabel}
        </button>
        <button type="button" className="k-list-tool">
          条件を保存
        </button>
        {settings}
      </span>
    </div>
  );
}

function MineChip({ chip }: { chip: MineChipData }) {
  const off = chip.disabled ? ({ "aria-disabled": true, tabIndex: -1, title: `${chip.label}（準備中）` } as const) : {};
  return (
    <button
      type="button"
      className="k-f7-overview-chip"
      data-current={chip.current || undefined}
      aria-pressed={chip.disabled ? undefined : (chip.current ?? false)}
      {...off}
    >
      {chip.label}
      {chip.count !== undefined && !chip.disabled ? <span>{chip.count}</span> : null}
    </button>
  );
}

export interface MobileTicketRowProps {
  href?: string;
  number: string;
  title: string;
  stage: string;
  who: string;
  due: string;
  late?: boolean;
}

/** スマホの 1 件 1 行（キャンバス MobileList）：題名・番号・状態・担当・期限 */
export function MobileTicketRow({ href, number, title, stage, who, due, late }: MobileTicketRowProps) {
  const tone: Tone = STAGE_TONE[stage] ?? "neutral";
  return (
    <a className="k-f7-overview-mrow" href={href ?? "#"}>
      <b className="k-f7-overview-mrow-title">{title}</b>
      <span className="k-f7-overview-mrow-meta">
        <span>{number}</span>
        <span className="k-f7-overview-mrow-stage" data-f7-tone={tone}>
          {stage}
        </span>
        <span>{who}</span>
        <span className="k-f7-overview-mrow-due" data-late={late || undefined}>
          {due}
          {late ? (
            <span role="img" aria-label="期限切れ">
              <Flame aria-hidden="true" />
            </span>
          ) : null}
        </span>
      </span>
    </a>
  );
}

export interface MobileSection {
  label: string;
  rows: readonly MobileTicketRowProps[];
}

export interface MobileMineBodyProps {
  chips: readonly MineChipData[];
  sections: readonly MobileSection[];
}

/** スマホの本文：絞りの札の行と、期限で区切った 1 行ずつの並び */
export function MobileMineBody({ chips, sections }: MobileMineBodyProps) {
  return (
    <div className="k-f7-overview-phone">
      <div className="k-f7-overview-phone-chips" role="group" aria-label="自分に関わるものの絞り込み">
        {chips.map((c) => (
          <MineChip key={c.label} chip={c} />
        ))}
      </div>
      {sections.map((s) => (
        <section key={s.label} className="k-f7-overview-phone-section" aria-label={s.label}>
          <h2 className="k-f7-overview-phone-label">{s.label}</h2>
          {s.rows.map((r) => (
            <MobileTicketRow key={r.number} {...r} />
          ))}
        </section>
      ))}
    </div>
  );
}
