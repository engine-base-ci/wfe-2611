"use client";
// チケットの設定「追加項目」の選ぶ物の欄（K-709 の views.tsx から分けた・K-1626 で色を足した）：直す欄の OptionsEditor と、
//   足す小窓（field-dialogs.tsx）と分け合う色の部品 OptionColorButton・OptionColorPick。
//   色は 1 つの選ぶ物ずつ 16 色から選ぶ（ColorPick）。ボタンの中のタグは今の色（選んでいなければ灰）。口は呼ばない
import { ChevronDown, GripVertical, Plus } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { COLOR_NAMES } from "@kaname/contracts/colors";
import { Button } from "@/components/k";
import { ColorPick } from "@/components/k/color-pick";
import { ColorTag } from "@/components/k/color-tag";
import { colorOf, type ColorKey } from "@/components/k/color-of";
import { addOption, moveOption, removeOption, setOptionColor, type FieldOption } from "./fields-shape";

/** 選ぶ物の色を開け閉めするボタン（今の色のタグつき）。名前がまだ空なら「選ぶ物 2」のように番号で呼ぶ */
export function OptionColorButton({
  option,
  index,
  open,
  onToggle,
}: {
  option: Pick<FieldOption, "name" | "color_key">;
  index: number;
  open: boolean;
  onToggle?: (() => void) | undefined;
}) {
  const color = colorOf(option);
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`${option.name.trim() || `選ぶ物 ${index + 1}`}の色を選ぶ`}
      aria-expanded={open}
      onClick={onToggle}
    >
      <ColorTag color={color}>{COLOR_NAMES[color]}</ColorTag>
      <ChevronDown size={14} aria-hidden="true" />
    </Button>
  );
}

/** 選ぶ物 1 つの色の選び（行の下に開く） */
export function OptionColorPick({
  name,
  option,
  onChange,
}: {
  /** ラジオの名前（画面の中で一意） */
  name: string;
  option: Pick<FieldOption, "name" | "color_key">;
  onChange: (color: ColorKey) => void;
}) {
  const shown = option.name.trim();
  return (
    <ColorPick
      legend={shown ? `${shown}の色` : "色"}
      name={name}
      value={colorOf(option)}
      onChange={onChange}
      lookOf={(color) => ({ kind: "option", name: shown, color })}
    />
  );
}

/** 選ぶ物の欄（つまみはキーボードで並べ替え：Enter でつかむ → ↑↓ → Enter で落とす・Esc で戻す） */
export function OptionsEditor({
  options,
  error,
  onChange,
}: {
  options: readonly FieldOption[];
  error?: string | undefined;
  onChange: (next: readonly FieldOption[]) => void;
}) {
  const [grab, setGrab] = useState<{ at: number; before: readonly FieldOption[] } | null>(null);
  const grips = useRef<(HTMLButtonElement | null)[]>([]);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const focusLast = useRef(false);
  /** 色の選びを開いている選ぶ物（1 つだけ） */
  const [coloring, setColoring] = useState<number | null>(null);
  useEffect(() => {
    if (grab) grips.current[grab.at]?.focus();
  }, [grab]);
  useEffect(() => {
    if (!focusLast.current) return;
    focusLast.current = false;
    inputs.current[options.length - 1]?.focus();
  }, [options.length]);

  const onKey = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setColoring(null);
      setGrab(grab ? null : { at: i, before: options });
      return;
    }
    if (!grab) return;
    if (e.key === "Escape") {
      e.preventDefault();
      onChange(grab.before);
      setGrab(null);
      return;
    }
    const to = e.key === "ArrowUp" ? grab.at - 1 : e.key === "ArrowDown" ? grab.at + 1 : null;
    if (to === null) return;
    e.preventDefault();
    if (to < 0 || to >= options.length) return;
    onChange(moveOption(options, grab.at, to));
    setGrab({ ...grab, at: to });
  };

  return (
    <fieldset className="k-f9s-options">
      <legend className="k-label">選ぶ物</legend>
      <ul>
        {options.map((o, i) => (
          <li key={i}>
            <button
              type="button"
              className="k-f9s-grip"
              aria-label={`${o.name}を並べ替える`}
              aria-pressed={grab?.at === i ? "true" : "false"}
              ref={(el) => {
                grips.current[i] = el;
              }}
              onKeyDown={onKey(i)}
            >
              <GripVertical size={16} aria-hidden="true" />
            </button>
            <input
              className="k-input"
              value={o.name}
              aria-label={`選ぶ物：${o.name}`}
              aria-invalid={error ? true : undefined}
              ref={(el) => {
                inputs.current[i] = el;
              }}
              onChange={(e) => onChange(options.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
            />
            <OptionColorButton
              option={o}
              index={i}
              open={coloring === i}
              onToggle={() => setColoring(coloring === i ? null : i)}
            />
            <Button
              variant="ghost"
              size="sm"
              aria-label={`${o.name}を外す`}
              onClick={() => {
                setColoring(null);
                onChange(removeOption(options, i));
              }}
            >
              外す
            </Button>
            {coloring === i ? (
              <OptionColorPick
                name={`option_color_${i}`}
                option={o}
                onChange={(color_key) => onChange(setOptionColor(options, i, color_key))}
              />
            ) : null}
          </li>
        ))}
      </ul>
      <Button
        variant="outlined"
        size="sm"
        icon={<Plus size={14} />}
        onClick={() => {
          focusLast.current = true;
          onChange(addOption(options));
        }}
      >
        選ぶ物を足す
      </Button>
      {error ? <span className="k-err">{error}</span> : null}
    </fieldset>
  );
}
