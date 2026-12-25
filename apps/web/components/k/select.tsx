"use client";
// 選ぶ（K-24 の前の名前のまま・K-1441）。中は共通の選ぶ欄 KSelect（K-1435・字だけの顔 plain）を 1 つ描く（D-128.191・要望 R3）。
//   呼び手（約 30 ファイル）は変えない：props の名前は前のまま。キーボードと読み上げ・見た目は KSelect に任せる
import { useState, type ReactNode } from "react";
import type { Look } from "./chip";
import { KSelect, type KOption } from "./kselect";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  /** 顔（渡さなければ字だけ）。色を持つ選択肢は ColorLook を渡す（K-1626） */
  look?: Look;
}
export interface SelectProps {
  label: ReactNode;
  name: string;
  options: SelectOption[];
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (v: string | null) => void;
  placeholder?: string;
  description?: ReactNode;
  error?: string | null | undefined;
  required?: boolean;
  disabled?: boolean;
}

const toKOption = (o: SelectOption): KOption => ({
  value: o.value,
  label: o.label,
  look: o.look ?? { kind: "plain", name: o.label },
  ...(o.disabled !== undefined ? { disabled: o.disabled } : {}),
});

export function Select({
  label,
  name,
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder = "選ぶ",
  description,
  error,
  required,
  disabled,
}: SelectProps) {
  // value を渡されたら呼び手が値を持つ。渡されなければ defaultValue を内に持つ
  const [inner, setInner] = useState<string | null>(defaultValue ?? null);
  const controlled = value !== undefined;
  const current = controlled ? value : inner;
  const change = (v: string | null) => {
    if (!controlled) setInner(v);
    onValueChange?.(v);
  };
  return (
    <KSelect
      label={label}
      name={name}
      options={options.map(toKOption)}
      value={current}
      onChange={change}
      placeholder={placeholder}
      size="field"
      {...(description !== undefined ? { description } : {})}
      {...(error !== undefined ? { error } : {})}
      {...(required !== undefined ? { required } : {})}
      {...(disabled !== undefined ? { disabled } : {})}
    />
  );
}
