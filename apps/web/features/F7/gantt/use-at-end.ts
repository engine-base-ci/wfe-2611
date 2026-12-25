"use client";
// ガントの本体（svar の箱）を縦に最後まで送ったかを見る（K-1900）。「もっと見る」を、行を最後まで送った時だけ本体のすぐ下に出すために使う。
//   前は「もっと見る」が本体の下にいつも出ていて（固定）、行を送らなくても見えていた。
//   縦に送る箱は svar の中の物なので、送りの知らせ（scroll）を本体の入口で受け、箱の残りの高さで決める。
//   出した後は本体が「もっと見る」の分だけ低くなり残りが増えるので、出す境と消す境を分ける（出たり消えたりを繰り返さない）
import { useEffect, useState, type RefObject } from "react";

/** 残りがこの高さ（px）以下になったら「最後まで送った」 */
const SHOW_REST = 8;
/** 出した後は、残りがこの高さ（px）を超えるまで出したまま */
const HIDE_REST = 120;

const scrollsDown = (el: HTMLElement): boolean =>
  el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY);

/** 本体の中の、縦に送る箱（無ければ null＝行が全部見えている） */
function scrollerOf(root: HTMLElement): HTMLElement | null {
  return [...root.querySelectorAll<HTMLElement>("*")].find(scrollsDown) ?? null;
}

/** root の中の縦に送る箱を最後まで送ったか。箱が無い（行が全部見えている）ときも true。stamp が替わったら見直す（行が増えた） */
export function useAtEnd(root: RefObject<HTMLElement | null>, stamp: unknown): boolean {
  const [atEnd, setAtEnd] = useState(false);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let box: HTMLElement | null = null;
    let frame = 0;
    const judge = () => {
      frame = 0;
      if (!box || !box.isConnected || !scrollsDown(box)) box = scrollerOf(el);
      const rest = box ? box.scrollHeight - box.clientHeight - box.scrollTop : 0;
      setAtEnd((was) => rest <= (was ? HIDE_REST : SHOW_REST));
    };
    const later = () => {
      if (!frame) frame = requestAnimationFrame(judge);
    };
    // 本体は後から載る（svar は遅れて読む）・行は送るたびに描き直されるので、中身が替わるたびに見直す
    const seen = new MutationObserver(later);
    seen.observe(el, { childList: true, subtree: true });
    el.addEventListener("scroll", later, true);
    later();
    return () => {
      seen.disconnect();
      el.removeEventListener("scroll", later, true);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [root, stamp]);
  return atEnd;
}
