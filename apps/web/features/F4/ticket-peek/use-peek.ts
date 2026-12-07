"use client";
// チケットの 3 段の窓の状態（K-1411・D-128.185）。窓の置き場と番号は URL（?open=<番号>・&peek=center）がそのまま持つ。
//   open：開いていなければ積む（push・戻る 1 回で一覧）。① が開いたまま別の番号なら積まずに替える（replace）。同じ番号なら何もしない
//     （同じ描きの間に click が 2 つ届いても 1 つ：比べるのは描き直しを待たない今の URL）。
//   expand：② へ（replace・積まない）。close：open と peek だけを外す（replace・history.back() は使わない：背で絞りを替えた後でも絞りは残る）。
//   history.state はそのまま渡さない：Next 15.5 は state に __NA があると自分の呼び出しと見なして useSearchParams を替えない
import { useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { centerUrl, closedUrl, openUrl, placeOf } from "./peek-url";

/** 窓を開く的（一覧の行・カレンダー・ガントの札が渡す） */
export interface PeekTarget {
  id: string;
  number: string;
  title?: string;
}

export interface Peek {
  /** 開いている番号（閉じていれば null） */
  number: string | null;
  place: "side" | "center" | null;
  /** 押して分かっている的（直に開いたときは null・番号が違えば古い物） */
  known: PeekTarget | null;
  open: (target: PeekTarget) => void;
  expand: () => void;
  close: () => void;
}

const peekState = (): { kPeek: boolean } => ({
  kPeek: (window.history.state as { kPeek?: unknown } | null)?.kPeek === true,
});

export function usePeek(): Peek {
  const params = useSearchParams();
  const place = placeOf(params);
  const number = place === null ? null : params.get("open");
  const [known, setKnown] = useState<PeekTarget | null>(null);
  const open = useCallback((target: PeekTarget) => {
    const now = new URLSearchParams(window.location.search).get("open");
    if (now === target.number) return;
    setKnown({ ...target });
    const next = openUrl(window.location.href, target.number);
    if (now) window.history.replaceState(peekState(), "", next);
    else window.history.pushState({ kPeek: true }, "", next);
  }, []);
  const expand = useCallback(() => {
    window.history.replaceState(peekState(), "", centerUrl(window.location.href));
  }, []);
  const close = useCallback(() => {
    window.history.replaceState(null, "", closedUrl(window.location.href));
  }, []);
  return { number, place, known, open, expand, close };
}
