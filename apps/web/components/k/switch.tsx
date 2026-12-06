"use client";
// 入り切り（共通の部品・K-1518）：玉が右＝入。字はトグルの右に、トグルと中心をそろえて出す。
//   lockedNote があれば押せない（訳を title と読み上げに出す・隠さない）。値の色・大きさは switch.css の --k-* だけ
import "./switch.css";

export interface SwitchProps {
  checked: boolean;
  /** 読み上げの名前（例「無料で実行」） */
  label: string;
  /** トグルの右に出す字（入・切） */
  text?: { on: string; off: string };
  /** 押せない訳。あれば押せない */
  lockedNote?: string | undefined;
  onToggle?: (() => void) | undefined;
}

export function Switch({ checked, label, text, lockedNote, onToggle }: SwitchProps) {
  const locked = lockedNote !== undefined;
  return (
    <span className="k-switch" data-on={checked ? "" : undefined}>
      <button
        type="button"
        role="switch"
        className="k-switch-btn"
        aria-checked={checked}
        {...(locked
          ? { "aria-disabled": true, tabIndex: -1, title: lockedNote, "aria-label": `${label}（${lockedNote}）` }
          : { "aria-label": label, onClick: onToggle })}
      >
        <span aria-hidden="true" />
      </button>
      {text ? (
        <span className="k-switch-text" aria-hidden="true">
          {checked ? text.on : text.off}
        </span>
      ) : null}
    </span>
  );
}
