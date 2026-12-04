"use client";
// 詳細の頁を読み込んでいる間の形（v1.0.4 の下絵・R9）。外枠（左のメニュー・上の帯・いまの場所）は出したまま、
//   中身の所だけを詳細と同じ並び（頭の行・題名の行・本文・右のパネル）の薄い棒で埋める。まっさらな画面にしない。
//   読み上げには「読み込んでいます」を 1 回だけ伝える（棒は読ませない）。動きは透けの明滅だけ（動きを減らす設定では止める）
import { SkelBar as Bar } from "@/components/k/skeleton";
import "./ticket-detail.css";
import "./detail-skeleton.css";

export function DetailSkeleton() {
  return (
    <div className="k-detail" aria-busy="true">
      <section className="k-root k-page" aria-label="チケットの詳細">
        <p className="sr-only" role="status">
          読み込んでいます…
        </p>
        <article className="k-detail-card k-skel-card">
          <div className="k-skel-row">
            <Bar w="chip" />
            <Bar w="short" />
            <span className="k-skel-push">
              <Bar w="short" />
              <Bar w="chip" />
            </span>
          </div>
          <div className="k-skel-row k-skel-title">
            <Bar w="wide" />
          </div>
          <div className="k-skel-block">
            <Bar w="short" />
            <Bar w="full" />
            <Bar w="wide" />
          </div>
          <div className="k-skel-block">
            <Bar w="short" />
            <Bar w="full" />
            <Bar w="half" />
          </div>
        </article>
      </section>
      <aside className="k-detail-panel k-skel-panel" aria-hidden="true">
        <div className="k-skel-row">
          <Bar w="chip" />
          <Bar w="chip" />
        </div>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="k-skel-row">
            <Bar w="short" />
            <Bar w="half" />
          </div>
        ))}
      </aside>
    </div>
  );
}
