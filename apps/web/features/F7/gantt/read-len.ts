// 正本のトークン（CSS 変数・px の長さ）を JS の数で読む。svar-gantt は行の高さ・目盛りの高さ・セルの幅を数（px）で受けるので、
//   gantt-inner.tsx がこれで --k-c-gantt-* を読む（数を直書きしない・K-460）。読めなければ undefined（svar の既定にまかせる）。
//   ブラウザで描いた後に呼ぶ（SSR では描かない部品・gantt-chart.tsx が next/dynamic で読む）
export function readLen(name: string): number | undefined {
  if (typeof window === "undefined") return undefined;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** セルの幅の正本の名前（日・週・月）。本体（gantt-inner）が svar に渡す幅と、キーで横に送る 1 目盛り（gantt-chart）が同じ名前を読む */
export const CELL_WIDTH_TOKEN = {
  day: "--k-c-gantt-cell-day-width",
  week: "--k-c-gantt-cell-week-width",
  month: "--k-c-gantt-cell-month-width",
} as const;
