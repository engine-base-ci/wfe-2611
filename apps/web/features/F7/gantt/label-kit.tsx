"use client";
// ガントの棒の名前の置き場を決める道具（K-1677）：字の幅の測り方と、正本から読んだ長さを、棒（gantt-bar.tsx）に渡す。
//   字の幅は canvas で測る（棒の箱を測り直さない）。書体は gantt.css の .k-f7-gantt-name と同じ名前（--k-font・--k-text-label-md）を読み、
//   太さは棒の中の字の太字（--k-fw-section-title・K-1903）で測る（横に出す普通の太さの字はそれより狭いので、測った幅に必ず収まる）。
//   書体が後から届いたら測り直す。持つのはこの部品だけで、中身（svar の本体）は描き直さない（棒だけが新しい道具を受け取る）
import { createContext, useEffect, useState, type ReactNode } from "react";
import { cachedMeasure, type LabelMetrics, type Measure } from "./gantt-label";
import { readLen } from "./read-len";

/** 棒の中に「…」で切って出す時に、少なくとも入る字の数 */
const MIN_IN_CHARS = 8;

export interface LabelKit extends LabelMetrics {
  measure: Measure;
}
/** 無い間（道具の外で描いた棒）は、名前を棒の中に出す */
export const LabelKitContext = createContext<LabelKit | null>(null);

function rawMeasure(): Measure {
  const css = getComputedStyle(document.documentElement);
  const read = (name: string) => css.getPropertyValue(name).trim();
  const ctx = document.createElement("canvas").getContext("2d");
  // canvas が使えない環境：1 字を字の大きさの幅と数える（広めに見て、入らない棒の中に押し込まない）
  if (!ctx) {
    const size = readLen("--k-text-label-md") ?? 0;
    return (text) => Array.from(text).length * size;
  }
  ctx.font = `${read("--k-fw-section-title")} ${read("--k-text-label-md")} ${read("--k-font")}`;
  return (text) => Math.ceil(ctx.measureText(text).width);
}

const makeKit = (): LabelKit => ({
  pad: readLen("--k-s-sm") ?? 0,
  gap: readLen("--k-s-sm") ?? 0,
  mark: readLen("--k-s-md") ?? 0,
  icon: (readLen("--k-c-color-tag-icon-width") ?? 0) + (readLen("--k-s-xs") ?? 0) * 2,
  // 頭が読める幅：字 8 つ分（番号と題名の頭）
  minIn: (readLen("--k-text-label-md") ?? 0) * MIN_IN_CHARS,
  measure: cachedMeasure(rawMeasure()),
});

/** ブラウザだけで描く（gantt-inner.tsx の中）ので、最初の描きから道具を持つ */
export function LabelKitProvider({ children }: { children: ReactNode }) {
  const [kit, setKit] = useState<LabelKit>(makeKit);
  useEffect(() => {
    const again = () => setKit(makeKit());
    document.fonts.addEventListener("loadingdone", again);
    return () => document.fonts.removeEventListener("loadingdone", again);
  }, []);
  return <LabelKitContext.Provider value={kit}>{children}</LabelKitContext.Provider>;
}
