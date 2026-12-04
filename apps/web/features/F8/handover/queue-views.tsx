"use client";
// 承認待ちの「渡された」の行とスマホのカード（F8・段 9）。views.tsx から分けた（ファイルの大きさの上限・K-1486）。
//   呼ぶ側は views.tsx から読む（そこで書き出し直す）。値と動きは任意の props で受け、口は呼ばない。値は正本のトークン（handover.css）だけ
import type { ReactNode } from "react";
import { Button } from "@/components/k";
import "./handover.css";

/** 承認待ちの「渡された」の行（行の部品に種類を足す・本番は queue-table.tsx の Row が種類で出し分ける） */
export interface HandoverQueueRow {
  id: string;
  number: string;
  title: string;
  sub: string;
  from: string;
  due: string;
  late?: boolean;
  /** 左の従・右の主のボタン（受ける／断る・渡す／断る・人を決める／自分が持つ） */
  acts: readonly [string, string];
  highlight?: boolean;
}

export interface HandoverRowProps {
  row: HandoverQueueRow;
  /** 押したボタンの字（row.acts の左右どちらか）を知らせる。無ければ押しても何もしない */
  onAct?: (label: string) => void;
  /** 答えを待っている間（ボタンは押せない） */
  busy?: boolean;
  /** 題名と番号の行き先（既定は # のまま） */
  href?: string;
  /** 右のボタンの並び（渡すと既定の 2 つを置き換える。AI の成果物の行の「中身を見る」のリンクなど） */
  acts?: ReactNode;
  /** 行の中の赤い字（role=alert） */
  error?: string;
}

export function HandoverRow({ row, onAct, busy = false, href = "#ticket", acts, error }: HandoverRowProps) {
  return (
    <tr className="k-hnd-row" data-highlight={row.highlight || undefined}>
      <td>
        <span className="k-ap-dash" title="1 件ずつ決める">
          —
        </span>
      </td>
      <td>
        <span className="k-ap-kind">渡された</span>
      </td>
      <td />
      <td>
        <a className="k-link k-ap-num" href={href}>
          {row.number}
        </a>
      </td>
      <td className="k-ap-title">
        <a href={href}>{row.title}</a>
        <span className="k-ap-sub">{row.sub}</span>
        {error ? (
          <span className="k-err" role="alert">
            {error}
          </span>
        ) : null}
      </td>
      <td>
        <span className="k-ap-from">
          <span className="k-ap-avatar" aria-hidden="true">
            {row.from.slice(0, 1)}
          </span>
          {row.from}
        </span>
      </td>
      <td className="k-ap-check" />
      <td data-late={row.late || undefined}>{row.due}</td>
      <td className="k-ap-end">
        <span className="k-ap-acts">
          {acts ?? (
            <>
              <Button
                size="sm"
                variant="outlined"
                disabled={busy}
                {...(onAct ? { onClick: () => onAct(row.acts[0]) } : {})}
              >
                {row.acts[0]}
              </Button>
              <Button size="sm" disabled={busy} {...(onAct ? { onClick: () => onAct(row.acts[1]) } : {})}>
                {row.acts[1]}
              </Button>
            </>
          )}
        </span>
      </td>
    </tr>
  );
}

/** 承認待ちのスマホの 1 枚（キャンバス MbApprovals のカード：番号の札と誰から・題名・中身の 1 行・2 つのボタン）。
 *  幅 767 以下は表の代わりにこのカードを縦に並べる（表を横に送らない・代表の直し 2026-11-20） */
export interface QueueCardView {
  id: string;
  number: string;
  /** 番号の札の右の 1 行（「高本さんから ・ 渡された」「佐藤のAI ・ 確認 通過 3」） */
  meta: ReactNode;
  title: string;
  sub?: string;
  /** 返事の期限など（橙の字） */
  note?: string;
  acts: readonly [string, string];
}

export interface QueueCardMobileProps {
  card: QueueCardView;
  /** 押したボタンの字（card.acts の左右どちらか）を知らせる。無ければ押しても何もしない */
  onAct?: (label: string) => void;
  busy?: boolean;
  /** 題名の行き先（既定は # のまま） */
  href?: string;
  /** ボタンの並び（渡すと既定の 2 つを置き換える。AI の成果物の「中身を見る」のリンクなど） */
  acts?: ReactNode;
  /** カードの中の赤い字（role=alert） */
  error?: string;
  /** 題名・中身の 1 行の後に出す 1 行（承認待ちのカードの「確認 …」・K-730） */
  extra?: ReactNode;
  /** 番号の所（渡すと既定の番号を置き換える。承認待ちのカードは差し込み口が四角と番号を描く・番号は 1 回だけ・K-730） */
  num?: ReactNode;
}

export function QueueCardMobile({
  card,
  onAct,
  busy = false,
  href = "#ticket",
  acts,
  error,
  extra,
  num,
}: QueueCardMobileProps) {
  return (
    <li className="k-hnd-mcard">
      <div className="k-hnd-mcard-meta">
        {num ?? <span className="k-hnd-mcard-num">{card.number}</span>}
        <span className="k-hnd-mcard-from">{card.meta}</span>
      </div>
      <a className="k-hnd-mcard-title" href={href}>
        {card.title}
      </a>
      {card.sub ? <p className="k-hnd-mcard-sub">{card.sub}</p> : null}
      {extra}
      {card.note ? <p className="k-hnd-mcard-note">{card.note}</p> : null}
      {error ? (
        <p className="k-err" role="alert">
          {error}
        </p>
      ) : null}
      <div className="k-hnd-mcard-acts">
        {acts ?? (
          <>
            <Button variant="outlined" disabled={busy} {...(onAct ? { onClick: () => onAct(card.acts[0]) } : {})}>
              {card.acts[0]}
            </Button>
            <Button disabled={busy} {...(onAct ? { onClick: () => onAct(card.acts[1]) } : {})}>
              {card.acts[1]}
            </Button>
          </>
        )}
      </div>
    </li>
  );
}
