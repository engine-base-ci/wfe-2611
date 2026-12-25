"use client";
// 別の画面へ移ったら頁の頭から見せる（K-1690・根の ShellHost だけが使う）。
//   Next も移ったときに頭へ戻すが、頁の一番外の箱の大きさが 0 だと飛ばして何もしない。GatedSuspense の門（.k-gate）は display: contents で
//   大きさが 0 なので、門で始まる頁（記録・つないだ AI・ナレッジ・承認待ち ほか）では前の画面で下げた分が残り、頁の頭が上の帯の裏に隠れていた。
//   戻る・進む（popstate）はブラウザが前の位置へ戻すので触らない。# の付いた道はその場所へ行くので触らない
import { useEffect, useLayoutEffect, useRef } from "react";

export interface Move {
  /** 前に描いていた道 */
  from: string;
  /** いまの道 */
  to: string;
  /** 直前の戻る・進むで着いた道（無ければ null） */
  popped: string | null;
  hash: string;
}

/** 頭へ戻すか：道が替わり、戻る・進むで着いたのでなく、# も無いとき */
export function goesTop({ from, to, popped, hash }: Move): boolean {
  return from !== to && popped !== to && hash === "";
}

export function useScrollTop(pathname: string): void {
  const seen = useRef(pathname);
  const popped = useRef<string | null>(null);
  useEffect(() => {
    const onPop = () => {
      popped.current = window.location.pathname;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useLayoutEffect(() => {
    const from = seen.current;
    if (from === pathname) return;
    const top = goesTop({ from, to: pathname, popped: popped.current, hash: window.location.hash });
    seen.current = pathname;
    popped.current = null;
    if (top) window.scrollTo(0, 0);
  }, [pathname]);
}
