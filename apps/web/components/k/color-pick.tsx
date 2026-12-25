"use client";
// 色の選び（K-1625・D-192.13・下絵 ticket-colors）。状態・種別・優先度（と K-1626 のマイルストーン・グループ・選択肢）の色を、どこでも同じ 1 つの欄で選ぶ。
//   並びと名前は契約の COLOR_KEYS（16・色相の順）と COLOR_NAMES だけ。画面は色の一覧を持たず、value（鍵）と onChange を渡す。
//   丸は 1 つずつ本物のラジオ（矢印のキーで動く・読み上げの名前は色の名前）。選んだ色は輪とチェックの 2 つで示し、色だけで伝えない。
//   下の「見え方」に、その色を使う物と同じ形のタグ（lookOf）を出す。口を呼ばない
import { Check } from "lucide-react";
import { useState } from "react";
import { COLOR_KEYS, COLOR_NAMES } from "@kaname/contracts";
import { Radio } from "./choice";
import type { ColorKey } from "./color-of";
import "./color-pick.css";
import { ColorFace, ColorSwatch, ColorTag, type ColorLook } from "./color-tag";

export interface ColorPickProps {
  /** 今の色の鍵（colorOf の答え） */
  value: ColorKey;
  /** ラジオの名前（画面の中で一意） */
  name: string;
  /** 選んだとき。渡さない呼び方（下絵）は、部品の中だけで選びが動く */
  onChange?: ((color: ColorKey) => void) | undefined;
  legend?: string;
  /** 「見え方」に出す物（使う所と同じ顔）。渡さない・名前がまだ空なら、色の名前のタグを出す */
  lookOf?: ((color: ColorKey) => ColorLook) | undefined;
  /** 読み上げの役（既定は fieldset の group） */
  role?: "radiogroup";
}

export function ColorPick({ value, name, onChange, legend = "色", lookOf, role }: ColorPickProps) {
  const [own, setOwn] = useState(value);
  const current = onChange ? value : own;
  const pick = onChange ?? setOwn;
  const look = lookOf?.(current);
  return (
    <fieldset className="k-color-pick" role={role}>
      <legend className="k-label">{legend}</legend>
      <div className="k-color-pick-list">
        {COLOR_KEYS.map((key) => (
          <label key={key} className="k-color-pick-item" title={COLOR_NAMES[key]}>
            <Radio
              name={name}
              value={key}
              aria-label={COLOR_NAMES[key]}
              data-choice="color-pick"
              checked={key === current}
              onChange={() => pick(key)}
            />
            <ColorSwatch color={key}>
              <Check size={14} aria-hidden="true" />
            </ColorSwatch>
          </label>
        ))}
      </div>
      <p className="k-color-pick-now">
        <span>見え方</span>
        {look && look.name.trim() !== "" ? (
          <>
            <ColorFace look={look} />
            <span>{COLOR_NAMES[current]}</span>
          </>
        ) : (
          <ColorTag color={current}>{COLOR_NAMES[current]}</ColorTag>
        )}
      </p>
    </fieldset>
  );
}
