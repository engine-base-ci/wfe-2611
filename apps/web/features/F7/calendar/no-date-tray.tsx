"use client";
// 期限が決まっていないもの（キャンバス Calendar の右の列・GtNoDate の小窓）。カレンダーとガントで同じ部品を使う。
//   calendar：右の列。カレンダーの日へつかんで置くと期限が決まる。gantt：ツールバーの下に開く小窓（名前と題は本番の nodate-panel と同じ「期限なし」・K-1582）。「日を入れる」で期限を決める（つかんで落とす案内は出さない・落とす操作は作らない）。
//   つかむ・日を入れるは本番の葉が動かす。ここは並べるだけ
import { GripVertical } from "lucide-react";
import type { DragEvent } from "react";
import { Button, popRoom } from "@/components/k";
import { MoreRow, type MoreRowProps } from "./more-row";
import "../../F4/ticket-list/ticket-list.css";
import "../overview/tones.css";
import "../overview/overview.css";
import "./calendar.css";

export interface NoDateItem {
  number: string;
  title: string;
}

export interface NoDateTrayProps {
  variant: "calendar" | "gantt";
  items: readonly NoDateItem[];
  /** 読んだ分のほかにまだある（「N 件以上」・口は総数を返さない） */
  more?: boolean;
  /** 読めなかった（字と「もう一度」・calendar だけ） */
  failed?: { text: string; onRetry: () => void } | undefined;
  /** 続きを読む（「もっと見る」・読めなかったら「もう一度」・calendar だけ・K-1679） */
  onMore?: MoreRowProps | undefined;
  /** 行をつかんだ（番号・calendar だけ） */
  onDragItem?: (number: string, e: DragEvent) => void;
}

export function NoDateTray({ variant, items, more, failed, onMore, onDragItem }: NoDateTrayProps) {
  if (variant === "calendar") {
    return (
      <aside className="k-list-side" aria-label="期限が決まっていないもの">
        <section className="k-f7-overview-box">
          <h2 className="k-f7-overview-box-title">
            期限が決まっていない
            {failed ? null : (
              <span className="k-f7-overview-box-aside">
                {items.length} 件{more ? "以上" : ""}
              </span>
            )}
          </h2>
          <p className="k-f7-calendar-tray-hint">カレンダーに置くと期限が決まる</p>
          {failed ? (
            <p className="k-f7-calendar-tray-hint">
              {failed.text}{" "}
              <Button variant="outlined" size="sm" onClick={failed.onRetry}>
                もう一度
              </Button>
            </p>
          ) : null}
          <ul className="k-f7-calendar-tray-list">
            {items.map((n) => (
              <li
                key={n.number}
                className="k-f7-calendar-tray-item"
                draggable
                {...(onDragItem
                  ? {
                      onDragStart: (e: DragEvent) => {
                        e.dataTransfer.setData("text/plain", n.number);
                        onDragItem(n.number, e);
                      },
                    }
                  : {})}
              >
                <span className="k-list-dim">{n.number}</span>
                <span>{n.title}</span>
              </li>
            ))}
          </ul>
          {onMore ? <MoreRow {...onMore} /> : null}
        </section>
      </aside>
    );
  }
  return (
    <section ref={popRoom} className="k-f7-calendar-tray-panel" role="dialog" aria-label="期限なし">
      <h2 className="k-f7-calendar-tray-panel-title">期限なし {items.length} 件</h2>
      <ul className="k-f7-calendar-tray-list">
        {items.map((n) => (
          <li key={n.number} className="k-f7-calendar-tray-row">
            <span className="k-f7-calendar-grip" aria-hidden="true">
              <GripVertical size={14} />
            </span>
            <span className="k-f7-calendar-tray-row-main">
              <span className="k-list-dim">{n.number}</span> {n.title}
            </span>
            <Button variant="outlined" size="sm" aria-label={`${n.number} に日を入れる`}>
              日を入れる
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
