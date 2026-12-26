// 上のタブを包む箱（K-2000）。本番のタブ（components/k の Tabs）をそのまま中に入れる（タブの部品は変えない）。
//   狭い幅（767 以下）でタブが入り切らない時に、横に流せる事が分かる影を出す（tabs-scroll.css）。
//   タブを置く下絵は、同じ物を使う（画面ごとに写しを作らない）
import type { ReactNode } from "react";
import "./tabs-scroll.css";

export function TabsScroll({ children }: { children: ReactNode }) {
  return <div className="k-v2ts">{children}</div>;
}
