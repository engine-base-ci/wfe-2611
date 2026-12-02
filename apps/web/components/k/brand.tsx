// Kaname のロゴの部品（積み石・K-1336）。どの画面からも同じ部品で使う（決める人 2026-11-29）。
//   形（石 3 つ・名前の線）は作り手 04_design/logo/gen_kit.py が書く brand-shapes.generated.ts から読み、ここでは描くだけ。
//   色は CSS（brand.css）が正本のトークンで塗る：下と中の石と名前は primary、上の石は brand-mint（SVG に色の字を書かない）。
//   字は線（どの環境でも同じ形）。読み上げには sr-only の「Kaname」を 1 回だけ読ませ、絵は aria-hidden。
//   束（@/components/k）には足さない：入口の枠は束を読まない決まり（K-245）。使う所は @/components/k/brand を直に読む
import { STONES, VIEWBOX, WORD } from "./brand-shapes.generated";
import "./brand.css";

/** 印の大きさの段（正本 components.brand-logo）：社内の左のメニューの下 20・運営の外枠 24・大きく見せる所 36 */
export type BrandSymbolSize = 20 | 24 | 36;

/** 横組みで石を 1.1 倍に置いた見本（gen_kit.py の lockup-horizontal の scale(1.1)）。名前の線の箱を石と同じ高さの箱に広げ、石との比を見本に合わせる */
const LOCKUP_STONE_SCALE = 1.1;
/** いちばん上（cy がいちばん小さい）の石だけがミント */
const TOP = STONES.reduce((top, s, i) => (s.cy < STONES[top]!.cy ? i : top), 0);
const heightOf = (viewBox: string) => Number(viewBox.trim().split(/\s+/)[3]);
const WORD_BOX = heightOf(VIEWBOX.symbol) * LOCKUP_STONE_SCALE;
const WORD_VIEWBOX = `0 ${-(WORD_BOX - WORD.height) / 2} ${WORD.width} ${WORD_BOX}`;

export function KanameSymbol({
  size,
  className,
}: {
  size?: BrandSymbolSize | undefined;
  className?: string | undefined;
}) {
  return (
    <svg
      className={className ? `k-brand-symbol ${className}` : "k-brand-symbol"}
      viewBox={VIEWBOX.symbol}
      {...(size ? { width: size, height: size } : {})}
      aria-hidden="true"
      focusable="false"
    >
      {STONES.map((s, i) => (
        <ellipse
          key={i}
          className="k-brand-stone"
          data-top={i === TOP ? "" : undefined}
          cx={s.cx}
          cy={s.cy}
          rx={s.rx}
          ry={s.ry}
          transform={`rotate(${s.rotate} ${s.cx} ${s.cy})`}
        />
      ))}
    </svg>
  );
}

/** 印と名前の線を横に並べた形。tag を渡すと後ろに札（運営の「運営」）を並べる */
export function KanameLogo({ tag, size }: { tag?: string | undefined; size?: BrandSymbolSize | undefined }) {
  return (
    <span className="k-brand-logo">
      <KanameSymbol size={size} />
      <svg className="k-brand-wordmark" viewBox={WORD_VIEWBOX} aria-hidden="true" focusable="false">
        <path className="k-brand-word" d={WORD.d} />
      </svg>
      <span className="sr-only">Kaname</span>
      {tag ? <span className="k-op-tag">{tag}</span> : null}
    </span>
  );
}
