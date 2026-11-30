"use client";
// 丸い選択・四角い選択の 1 行（段 6 core）。中は共通の部品（K-642 の Radio・Checkbox）で描き、印と字のそろえ方は部品が持つ（K-1311）。
//   差し戻す小窓・確認項目・まとめて承認の四角など、領域の中の選択は全部これを使う。値は props で受け取り、描くだけ（readOnly）。
import type { ReactNode } from "react";
import { Checkbox, Radio } from "@/components/k";
import "./more.css";

interface Props {
  kind: "radio" | "checkbox";
  checked: boolean;
  /** 丸は同じ組の名前 */
  name?: string;
  children: ReactNode;
  className?: string;
}

export function Choice({ kind, checked, name, children, className }: Props) {
  return kind === "radio" ? (
    <Radio
      size="sm"
      className={className ? `k-more-choice ${className}` : "k-more-choice"}
      data-choice="f5-more-choice"
      {...(name ? { name } : {})}
      checked={checked}
      readOnly
    >
      {children}
    </Radio>
  ) : (
    <Checkbox
      size="sm"
      className={className ? `k-more-choice ${className}` : "k-more-choice"}
      data-choice="f5-more-choice"
      {...(name ? { name } : {})}
      checked={checked}
      readOnly
    >
      {children}
    </Checkbox>
  );
}

/** 表の行の選ぶ四角（字の無い四角）。見出しの行は「すべて選ぶ」 */
export function PickBox({ checked, label }: { checked: boolean; label: string }) {
  return (
    <Checkbox className="k-more-pick" data-choice="f5-more-choice" aria-label={label} checked={checked} readOnly />
  );
}
