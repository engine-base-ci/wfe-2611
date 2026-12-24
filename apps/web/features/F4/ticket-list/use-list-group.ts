"use client";
// 一覧の「まとめる」（親子／なし・K-1594）と、スマホの幅かどうか。
//   まとめる：既定は「親子」（親の下に子と孫を段で出す）。「なし」は前の平らな一覧（50 件ずつ・「もっと見る」）。
//     選んだ値は列と同じくこのブラウザ（localStorage）に覚える（口は足さない）。覚えた値が「なし」でなければ「親子」。
//     読めない・書けないときは「親子」のまま動く（エラーは出さない）。最初の描画の前に読む（覚えた「なし」で木の読みを 1 回走らせない）。
//   スマホの幅（767 以下）：木の一覧は題名の列を選ぶ印のすぐ後に出す（字下げ・子の数・絞り込みの外の札が横に送らずに見える）
import { useCallback, useEffect, useLayoutEffect, useState } from "react";

export type ListGroup = "family" | "none";
export const GROUP_STORAGE = "kaname.ticket-list.group";
const PHONE = "(max-width: 767px)";

function readGroup(): ListGroup {
  try {
    return window.localStorage.getItem(GROUP_STORAGE) === "none" ? "none" : "family";
  } catch {
    return "family";
  }
}

function writeGroup(g: ListGroup): void {
  try {
    window.localStorage.setItem(GROUP_STORAGE, g);
  } catch {
    // 覚えられない（個人用の窓など）ときは、この画面の間だけ効く
  }
}

export function useListGroup(): { group: ListGroup; setGroup: (g: ListGroup) => void } {
  const [group, setState] = useState<ListGroup>("family");
  useLayoutEffect(() => {
    setState(readGroup());
  }, []);
  const setGroup = useCallback((g: ListGroup) => {
    setState(g);
    writeGroup(g);
  }, []);
  return { group, setGroup };
}

/** スマホの幅（767 以下）か。サーバーで描くときと最初の描画は広い幅、描いた後に今の幅に替える */
export function usePhoneWidth(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}
