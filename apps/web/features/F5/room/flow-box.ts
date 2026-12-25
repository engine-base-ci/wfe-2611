// 会話が流れる箱（K-1880・T-55）。広い幅は会話の箱だけが流れ、スマホと背の低い窓は頁全体が流れる
/** いちばん近い、縦に流れる箱。無ければ null（頁全体が流れる） */
export function flowBoxOf(el: Element): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

/** 「話す」の会話が流れる箱（会話がまだ無い間は頁全体） */
export function talkBox(): Element {
  const end = document.querySelector(".k-room-flow > *");
  return (end && flowBoxOf(end)) ?? document.documentElement;
}
