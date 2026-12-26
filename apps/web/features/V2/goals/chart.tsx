// 実績のグラフ（目標 /goals・K-2002）。見た目だけ（口を呼ばない）。線と棒は SVG、字（目盛り・月・凡例）は HTML で出す（字の大きさを正本の段のまま保つ）。
//   部品の決まり：
//   - いつ出すか：目標の画面の「配分と実績」の下。選んだ目標 1 本ぶん。
//   - どの形で出すか：左＝期の頭からの累計（実績の線と面・目標のペースの破線・このままの着地の点線・今日の縦線）。右＝月ごとの棒（目標値の灰の棒の前に実績の棒）。
//   - 押した後：何も起きない（見るための図）。目標を替えるのは上の選ぶ欄。
import "./flow.css";

export interface TrendData {
  /** 何の数か（「受注（件）」） */
  title: string;
  unit: string;
  /** 縦の上の端の数（目標値以上） */
  max: number;
  target: number;
  /** 期の頭から今日までの累計（等しい間の点。最初は 0） */
  actual: readonly number[];
  /** 期の全体を等しい間に分けた点の数（actual の長さ以上） */
  steps: number;
  /** このままの着地（期の終わりの見込み） */
  landing: number;
  /** 横の字（月の名前） */
  months: readonly string[];
}

export interface MonthBar {
  label: string;
  target: number;
  actual: number;
  /** 棒の下に出す字（「2 ／ 3 件」） */
  text: string;
  tone?: "success" | "danger";
}

const W = 100;
const H = 100;
const yOf = (v: number, max: number): number => H - (max > 0 ? (v / max) * H : 0);

/** 期の頭からの累計：実績・目標のペース・このままの着地 */
export function TrendChart({ d }: { d: TrendData }) {
  const last = d.steps > 1 ? d.steps - 1 : 1;
  const xOf = (i: number): number => (i / last) * W;
  const points = d.actual.map((v, i) => `${xOf(i)},${yOf(v, d.max)}`);
  const nowI = d.actual.length - 1;
  const nowV = d.actual[nowI] ?? 0;
  const area = `0,${H} ${points.join(" ")} ${xOf(nowI)},${H}`;
  return (
    <div className="k-v2chart">
      <div className="k-v2chart-legend">
        <span className="k-v2chart-key">実績（累計）</span>
        <span className="k-v2chart-key" data-line="pace">
          目標のペース
        </span>
        <span className="k-v2chart-key" data-line="landing">{`このままの着地 ${d.landing} ${d.unit}`}</span>
      </div>
      <div className="k-v2chart-plot">
        <div className="k-v2chart-y" aria-hidden="true">
          <span>{`${d.max} ${d.unit}`}</span>
          <span>{`${d.max / 2}`}</span>
          <span>0</span>
        </div>
        <svg
          className="k-v2chart-svg"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${d.title}の累計。目標値 ${d.target} ${d.unit}、いま ${nowV} ${d.unit}、このままの着地 ${d.landing} ${d.unit}`}
        >
          <line className="k-v2chart-grid" x1={0} x2={W} y1={H / 2} y2={H / 2} />
          <line className="k-v2chart-grid" x1={0} x2={W} y1={yOf(d.target, d.max)} y2={yOf(d.target, d.max)} />
          <polygon className="k-v2chart-area" points={area} />
          <line className="k-v2chart-pace" x1={0} y1={H} x2={W} y2={yOf(d.target, d.max)} />
          <line className="k-v2chart-landing" x1={xOf(nowI)} y1={yOf(nowV, d.max)} x2={W} y2={yOf(d.landing, d.max)} />
          <polyline className="k-v2chart-actual" points={points.join(" ")} />
          <line className="k-v2chart-now" x1={xOf(nowI)} x2={xOf(nowI)} y1={0} y2={H} />
        </svg>
        <div className="k-v2chart-x" aria-hidden="true">
          {d.months.map((m) => (
            <span key={m}>{m}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 月ごとの棒：目標値（灰）の前に実績 */
export function MonthBars({
  title,
  unit,
  max,
  bars,
}: {
  title: string;
  unit: string;
  max: number;
  bars: readonly MonthBar[];
}) {
  const slot = W / (bars.length > 0 ? bars.length : 1);
  const bw = slot / 4;
  return (
    <div className="k-v2chart">
      <div className="k-v2chart-legend">
        <span className="k-v2chart-key" data-line="target">
          目標値
        </span>
        <span className="k-v2chart-key" data-line="bar">
          実績
        </span>
      </div>
      <div className="k-v2chart-plot">
        <div className="k-v2chart-y" aria-hidden="true">
          <span>{`${max} ${unit}`}</span>
          <span>{`${max / 2}`}</span>
          <span>0</span>
        </div>
        <svg
          className="k-v2chart-svg"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${title}の月ごとの目標値と実績。${bars.map((b) => `${b.label} ${b.text}`).join("、")}`}
        >
          <line className="k-v2chart-grid" x1={0} x2={W} y1={H / 2} y2={H / 2} />
          {bars.map((b, i) => {
            const x = slot * i + slot / 2;
            return (
              <g key={b.label}>
                <rect
                  className="k-v2chart-bar-target"
                  x={x - bw}
                  width={bw}
                  y={yOf(b.target, max)}
                  height={H - yOf(b.target, max)}
                />
                <rect
                  className="k-v2chart-bar-actual"
                  data-tone={b.tone}
                  x={x}
                  width={bw}
                  y={yOf(b.actual, max)}
                  height={H - yOf(b.actual, max)}
                />
              </g>
            );
          })}
        </svg>
        <div className="k-v2chart-x">
          {bars.map((b) => (
            <span key={b.label}>
              {b.label}
              <strong>{b.text}</strong>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
