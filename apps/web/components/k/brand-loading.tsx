// 読み込み中の積み石（K-1337・正本の部品 brand-loading）。下から順に石がふっと持ち上がって戻る（1.4 秒で 1 巡・繰り返し）
//   形は作り手（04_design/logo/gen_kit.py）が書く brand-shapes.generated の STONES と VIEWBOX.symbol。色と動きは brand-loading.css
//   大きさは 24 の 1 段だけ（画面の読み込み中と入口の箱の中）。ボタンの中と会話の作業している行には使わない（回る輪 .k-spin のまま）
//   読むのは react・形の表・CSS だけ（Loading を使う規約の頁などが口に届かない・K-245）
import type { ReactElement } from "react";
import { STONES, VIEWBOX } from "./brand-shapes.generated";
import "./brand-loading.css";

export function KanameLoading({ size = 24 }: { size?: 24 }): ReactElement {
  const top = STONES.length - 1;
  return (
    <svg className="k-brand-loading" data-size={size} viewBox={VIEWBOX.symbol} aria-hidden="true" focusable="false">
      {STONES.map((s, i) => (
        // 動き（CSS の transform）は外の g に当て、傾きは中の楕円の transform に持たせる（動きが傾きを消さない）
        <g key={i} className="k-brand-loading-stone" data-top={i === top ? "" : undefined}>
          <ellipse cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} transform={`rotate(${s.rotate} ${s.cx} ${s.cy})`} />
        </g>
      ))}
    </svg>
  );
}
