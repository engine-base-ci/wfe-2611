// 色のタグ（K-1622・D-192.13）。状態・種別・優先度・グループ・マイルストーン・追加項目の選択肢を、どこでも同じ 1 つの形で出す。
//   形：高さ 20（小 18）・角は丸・地は淡い色・字は濃い字・縁なし・左に濃い色の丸（優先度は向きの矢印・マイルストーンは旗）。長い名前は 1 行で切る。
//   色は鍵（ColorKey）だけで受け、data-color で CSS に渡す（色の値・名前から色を決める表をここに持たない）。鍵は colorOf(参照) で決める。
//   字を必ず持ち、色だけで伝えない。口を呼ばない
import { ArrowDown, ArrowUp, ChevronsUp, Flag, Minus } from "lucide-react";
import type { ReactNode } from "react";
import "./color-tag.css";
import type { ColorKey } from "./color-of";

export type ColorTagSize = "md" | "sm";
/** 優先度の向き（マスタの dir） */
export type ColorTagDir = "up2" | "up" | "flat" | "down";
/** 左の印：丸（既定）・優先度の矢印・マイルストーンの旗・無し */
export type ColorTagMark = "dot" | "flag" | "none" | ColorTagDir;

const ARROW = { up2: ChevronsUp, up: ArrowUp, flat: Minus, down: ArrowDown } as const;

export interface ColorTagProps {
  /** 色の鍵（選べる色 16）。colorOf(参照) の答えを渡す */
  color: ColorKey;
  children: ReactNode;
  size?: ColorTagSize;
  mark?: ColorTagMark;
  /** 切れた名前を全部読むための字（children が字でないときに渡す） */
  title?: string;
}

function Mark({ mark }: { mark: ColorTagMark }) {
  if (mark === "none") return null;
  if (mark === "dot") return <span className="k-color-tag-dot" aria-hidden="true" />;
  const Icon = mark === "flag" ? Flag : ARROW[mark];
  return <Icon className="k-color-tag-icon" aria-hidden="true" />;
}

/** 色の鍵を CSS に渡す所はここだけ（data-color → --k-tag-solid・--k-tag-soft・--k-tag-ink） */
function Painted({
  className,
  color,
  children,
  ...rest
}: {
  color: ColorKey;
  children: ReactNode;
  className: string;
  title?: string | undefined;
  "data-size"?: "sm" | undefined;
  "aria-hidden"?: "true" | undefined;
}) {
  return (
    <span className={className} data-color={color} {...rest}>
      {children}
    </span>
  );
}

export function ColorTag({ color, children, size = "md", mark = "dot", title }: ColorTagProps) {
  const full = title ?? (typeof children === "string" ? children : undefined);
  return (
    <Painted className="k-color-tag" color={color} data-size={size === "sm" ? "sm" : undefined} title={full}>
      <Mark mark={mark} />
      <span className="k-color-tag-text">{children}</span>
    </Painted>
  );
}

/** 色の選びの丸（K-1625）：濃い色の丸に、選んだ印（children）を暗い字の色で載せる。字を持たないので、色の名前は使う所（color-pick.tsx の Radio）が付ける */
export function ColorSwatch({ color, children }: { color: ColorKey; children?: ReactNode }) {
  return (
    <Painted className="k-color-swatch" color={color}>
      {children}
    </Painted>
  );
}

/** グループの印（K-1626）：形は使う所の今の四角のまま（className）で、地はグループの色の濃い面・字は暗い字。タグではない。
 *  色は colorOf(グループの参照) の答えだけを渡す（名前・頭文字・並びの順から決めない）。隣にグループの名前があるので読み上げない */
export function GroupMark({
  color,
  className,
  children,
}: {
  color: ColorKey;
  className: string;
  children?: ReactNode;
}) {
  return (
    <Painted className={`k-color-mark ${className}`} color={color} aria-hidden="true">
      {children}
    </Painted>
  );
}

/**
 * 色を持つ物の見え方（型で止める：color が無いと tsc が落ちる）。
 * 前の Look（chip.tsx の stage・kind・priority：名前や key から色を決める）の置き換え。K-1623〜K-1626 が呼ぶ所を 1 つずつこちらへ替える
 */
export type ColorLook =
  | { kind: "stage"; name: string; color: ColorKey }
  | { kind: "kind"; name: string; color: ColorKey }
  | { kind: "priority"; name: string; color: ColorKey; dir: ColorTagDir }
  | { kind: "group"; name: string; color: ColorKey }
  | { kind: "milestone"; name: string; color: ColorKey }
  | { kind: "option"; name: string; color: ColorKey };

const markOf = (look: ColorLook): ColorTagMark =>
  look.kind === "priority" ? look.dir : look.kind === "milestone" ? "flag" : "dot";

/** 色を持つ物 1 つの顔（選ぶ欄の行・選んだ形・一覧の札で同じ物） */
export function ColorFace({ look, size }: { look: ColorLook; size?: ColorTagSize }) {
  return (
    <ColorTag color={look.color} mark={markOf(look)} size={size}>
      {look.name}
    </ColorTag>
  );
}
