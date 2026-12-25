// 下に開く箱（表示設定・期限なしの小窓）の高さの上限（K-1903・決める人 2026-12-25「出てくるところだけがスクロールするべきなのに、全部スクロールしちゃってる」）。
//   箱の上の端から画面の下の端までの高さを、箱の --k-pop-room に置く。CSS（fixed.css の「下に開く箱」）がそこまでを上限にして、箱の中だけを流す。
//   置けない間（描く前・この関数を付けていない箱）は、CSS が画面の高さを上限にする
/** 箱の ref に付ける（開いた時に 1 回測る）。開いたままで窓の大きさが替わる時は、呼ぶ側が測り直す */
export function popRoom(el: HTMLElement | null): void {
  if (!el) return;
  const room = Math.max(0, window.innerHeight - el.getBoundingClientRect().top);
  el.style.setProperty("--k-pop-room", `${room}px`);
}
