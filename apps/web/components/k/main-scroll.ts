"use client";
// 本文（main#k-main）の流れの位置（K-1880・T-55）。外枠は道が替わっても残る（K-1341）ので、前の頁の位置が次の頁に残る。
//   移ったら一番上へ。戻る・進むのときは、その道の前の位置へ戻す（中身が届いて高さが足りるまで少し待つ）。
//   頁全体は流れないので、焦点がどこにも無いとき（開いた直後）の Space・PageDown・Home・End・上下は本文に渡す
import { useEffect, useRef, type RefObject } from "react";

/** 戻ったとき、高さが足りるのを待つ上限（ms） */
const RESTORE_LIMIT = 2000;
const LINE = 40;
/** 1 画面送るとき、前の続きが見えるように重ねる割合 */
const PAGE = 0.9;

/** キー → 動かす量。知らないキーは null */
export function scrollStep(key: string, shift: boolean, view: number, full: number): number | null {
  switch (key) {
    case " ":
      return shift ? -view * PAGE : view * PAGE;
    case "PageDown":
      return view * PAGE;
    case "PageUp":
      return -view * PAGE;
    case "End":
      return full;
    case "Home":
      return -full;
    case "ArrowDown":
      return LINE;
    case "ArrowUp":
      return -LINE;
    default:
      return null;
  }
}

const boxesOf = (main: HTMLElement): HTMLElement[] => [
  main,
  ...main.querySelectorAll<HTMLElement>(".k-fixed-scroll, .k-me-wrap, .k-me-wrap .k-tab-panel, .k-me-wrap .k-inv-body"),
];

/** いま縦に流れている箱か（幅で流れる箱が替わるので、印だけでなく実際の形を見る） */
const flows = (el: HTMLElement): boolean =>
  el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY);

/** 流れる箱：本文か、頁が持つ箱（k-fixed-scroll・第 2 ナビのある頁の k-me-wrap）のうち、いま流れている最初の物。どれも流れていなければ本文 */
const boxOf = (main: HTMLElement): HTMLElement => boxesOf(main).find(flows) ?? main;

export function useMainScroll(ref: RefObject<HTMLElement | null>, path: string): void {
  const kept = useRef(new Map<string, number>());
  const back = useRef(false);
  const now = useRef(path);

  useEffect(() => {
    const onPop = () => {
      back.current = true;
    };
    // 流れは泡にならないので、つかまえる側で聞く（中の箱の流れも同じ聞き手で受ける）
    const onScroll = (e: Event) => {
      const main = ref.current;
      if (main && e.target === boxOf(main)) kept.current.set(now.current, (e.target as HTMLElement).scrollTop);
    };
    const onKey = (e: KeyboardEvent) => {
      const main = ref.current;
      if (!main || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.activeElement !== document.body && document.activeElement !== main) return;
      const box = boxOf(main);
      const step = scrollStep(e.key, e.shiftKey, box.clientHeight, box.scrollHeight);
      if (step === null || box.scrollHeight <= box.clientHeight) return;
      e.preventDefault();
      box.scrollBy({ top: step });
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("keydown", onKey);
    };
  }, [ref]);

  useEffect(() => {
    if (now.current === path) return;
    now.current = path;
    const want = back.current ? (kept.current.get(path) ?? 0) : 0;
    back.current = false;
    if (ref.current) for (const box of boxesOf(ref.current)) box.scrollTop = 0;
    if (want === 0) return;
    const until = performance.now() + RESTORE_LIMIT;
    let frame = 0;
    const tick = () => {
      const box = ref.current ? boxOf(ref.current) : null;
      if (box && box.scrollHeight - box.clientHeight >= want) {
        box.scrollTop = want;
        return;
      }
      if (performance.now() < until) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [path, ref]);
}
