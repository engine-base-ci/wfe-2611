"use client";
// 詳細の、上に残る段（K-1880・T-55）：番号の行と題名。中身を送っている間は、その下に「状態・担当者・期限」の 1 行を出す。
//   1 行は属性の並びの写し（読むだけ）なので、属性の並びが見えている間は出さず、読み上げにも出さない。題名の下に重ねて置き、出ても本文の位置は動かない。
//   送っているかは、段の元の位置に置いた印（.k-ndetail-mark）が見えているかで決める（流れる箱が頁・本文・窓のどれでも同じ）。
//   767 以下は題名だけを残す（操作の行まで残すと、狭い画面の本文が見えなくなる・ticket-detail.css）
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ColorTag, colorOf } from "@/components/k";
import { daysOver, mmddWeek, type HeadStage } from "./detail-head";

export interface PinFacts {
  stage: HeadStage;
  assignee: string | null;
  due: string | null;
}

export function DetailPin({ facts, children }: { facts: PinFacts; children: ReactNode }) {
  const mark = useRef<HTMLSpanElement>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = mark.current;
    if (!el) return;
    // 頁全体が流れる形では、上の帯の裏に入った所で「送っている」と数える
    const bar = parseFloat(getComputedStyle(el).getPropertyValue("--shell-stick")) || 0;
    const seen = new IntersectionObserver(([e]) => e && setAway(!e.isIntersecting), {
      rootMargin: `${-bar}px 0px 0px`,
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const over = daysOver(facts.due);
  return (
    <>
      <span ref={mark} className="k-ndetail-mark" aria-hidden="true" />
      <div className="k-ndetail-pin" data-away={away || undefined}>
        {children}
        {away ? (
          <div className="k-ndetail-facts" aria-hidden="true">
            {facts.stage ? (
              <span>
                状態 <ColorTag color={colorOf(facts.stage)}>{facts.stage.name}</ColorTag>
              </span>
            ) : null}
            <span>
              担当者 <b>{facts.assignee ?? "なし"}</b>
            </span>
            <span>
              期限{" "}
              <b data-late={over > 0 || undefined}>
                {facts.due ? `${mmddWeek(facts.due)}${over > 0 ? ` ${over} 日過ぎ` : ""}` : "なし"}
              </b>
            </span>
          </div>
        ) : null}
      </div>
    </>
  );
}
