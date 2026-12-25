// ガントの棒の名前（K-1677）：何と書くか・棒の中か横か。どれも純な計算（画面の大きさを測り直さない）。
//   棒の位置と幅は svar が持つ数（$x・$w）を使い、字の幅は 1 つの字につき 1 回だけ測って覚える（cachedMeasure）。
//   目盛りを替えた・棒を動かした時は $x・$w が替わるので、置き場も一緒に替わる。
//   置き場の順：全部入る棒の中 → 右横 → 左横（期間の右の端で切れる棒）→ どこにも全部は入らなければ一番広い所に「…」で切って出す
//   （頭の番号は残り、全部の名前は title に出る）。切った端（矢印）の側には出さない

/** 棒の字：親は「番号 題名」（左の表の字の頭の【親】は付けない）・子は件名の字（「番号 題名」）のまま */
export function barLabelOf(r: { kind: "task" | "parent" | "milestone"; number?: string; title: string }): string {
  if (r.kind !== "parent") return r.title;
  const title = r.title.replace(/^【親】/, "");
  return r.number ? `${r.number} ${title}` : title;
}

export type LabelClip = "" | "start" | "end" | "both";
/** 棒の置き場（本体の左の端から数えた位置と幅・切った端・本体の全部の幅） */
export interface LabelSpot {
  x: number;
  w: number;
  clip: LabelClip;
  chart: number;
}
/** 正本から読んだ長さ */
export interface LabelMetrics {
  /** 棒の中の左右の余白 */
  pad: number;
  /** 棒と、横に出す字の間 */
  gap: number;
  /** 切った端の矢印の幅 */
  mark: number;
}
export interface LabelPlace {
  side: "in" | "end" | "start";
  /** 字に使える幅 */
  room: number;
  /** 全部は入らない（「…」で切る） */
  cut: boolean;
}

/** 棒の線の分：svar の棒の線と点線の帯の線（どちらも左右 1 ずつ） */
const LINES = 4;

export function placeLabel({ x, w, clip, chart }: LabelSpot, text: number, m: LabelMetrics): LabelPlace {
  const cutStart = clip === "start" || clip === "both";
  const cutEnd = clip === "end" || clip === "both";
  // 見えている帯：矢印の分だけ端から引く。短い棒は帯が内側へ伸びて矢印 1 つ分の幅を保つ（gantt.css の min-width）
  let left = x + (cutStart ? m.mark : 0);
  let right = x + w - (cutEnd ? m.mark : 0);
  if (cutStart && !cutEnd) right = Math.max(right, left + m.mark);
  if (cutEnd && !cutStart) left = Math.min(left, right - m.mark);
  const rooms: readonly (readonly [LabelPlace["side"], number])[] = [
    ["in", Math.max(0, right - left - m.pad * 2 - LINES)],
    ["end", cutEnd ? 0 : Math.max(0, chart - right - m.gap)],
    ["start", cutStart ? 0 : Math.max(0, left - m.gap)],
  ];
  const fit = rooms.find(([, room]) => text <= room);
  if (fit) return { side: fit[0], room: fit[1], cut: false };
  const [side, room] = rooms.reduce((a, b) => (b[1] > a[1] ? b : a));
  return { side, room, cut: true };
}

export type Measure = (text: string) => number;

/** 同じ字は 1 回だけ測る */
export function cachedMeasure(raw: Measure): Measure {
  const seen = new Map<string, number>();
  return (text) => {
    const had = seen.get(text);
    if (had !== undefined) return had;
    const width = raw(text);
    seen.set(text, width);
    return width;
  };
}

/** 使える幅に収まる一番長い頭＋「…」（入るならそのまま） */
export function cutText(text: string, room: number, measure: Measure): string {
  if (measure(text) <= room) return text;
  const chars = Array.from(text);
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(`${chars.slice(0, mid).join("")}…`) <= room) lo = mid;
    else hi = mid - 1;
  }
  return `${chars.slice(0, lo).join("").trimEnd()}…`;
}
