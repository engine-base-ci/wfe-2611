// 口が返す種別の色の値（ticket_kinds.color・#RRGGBB）→ 色の段の名前（v1.0.4・K-1434・D-128.190）。
//   色の値は塗る値でなく、口の答えを段に引く鍵（塗りは正本のトークン --k-f7-tone* だけ）。components/k は生の色を持たない（K-24）ので、
//   鍵の表は口の側（ここ）に置き、components/k/tone.ts の kindTone がこれを引く。前の detail-head.tsx の表と同じ組（#22345C も indigo）
export const KIND_COLOR_KEY = {
  "#186F69": "teal",
  "#B45309": "warning",
  "#6B5B99": "lavender",
  "#22345C": "indigo",
  "#2F4B7C": "indigo",
  "#7E570D": "amber",
  "#A34A3E": "coral",
  "#516F46": "sage",
  "#6B3F5E": "plum",
  "#537E7B": "teal-light",
  "#6D4AA6": "tertiary",
  // K-1620：DB の app.tone_hex が返す今の 16 の値（選べる色の明るいテーマの濃い値）→ 色の鍵。
  //   口が color_key を返すようになった（K-1621）ので、詳細の頭をタグに替える K-1623 がこの表ごと消す
  "#888E97": "gray",
  "#A38A73": "brown",
  "#EF5E61": "red",
  "#D17563": "coral",
  "#D27908": "orange",
  "#B0890E": "amber",
  "#84954C": "sage",
  "#3AA167": "green",
  "#329E8D": "teal",
  "#3A99BA": "teal-light",
  "#0B94E7": "blue",
  "#7D8ACC": "indigo",
  "#997FDE": "violet",
  "#9A86B4": "lavender",
  "#C276A2": "plum",
  "#DB6890": "pink",
} as const;
