"use client";
// 検索条件の帯の追加項目の欄（K-1596）。絞り込める追加項目（選ぶ型）1 つにつき選ぶ欄 1 つ（複数選べる・項目名は追加項目の名前）。
//   値を受けて描くだけで、口は呼ばない（マスタと URL は容れ物 filter-band.tsx）。絞り込める追加項目が 1 つも無い会社では何も描かない。
//   選んだ id のうちマスタに無い選択肢は「見つからない」の顔で最後に足す（外せる）。8 つ選んだら残りは押せない形（口の上限）。
//   絞れる追加項目は 8 つまで（口の上限）：8 つ選んだら、まだ選んでいない追加項目の欄は押せない形にして、見える字で一言（黙って切り落とさない）。
//   欄を描けない追加項目の絞り込み（マスタを読んでいる間・読めなかったとき・マスタに無い）は「追加項目：指定あり」と［外す］（何で絞っているか見え、外せる）
import { KSelect, colorOf, type KOption } from "@/components/k";
import {
  CF_FIELD_MAX,
  CF_FIELD_MAX_NOTE,
  CF_OPTION_MAX,
  CF_UNSHOWN_LABEL,
  CUSTOM_FIELDS_LABEL,
  MISSING_OPTION,
  isFilterable,
  type CfValue,
  type CustomFieldDef,
  type CustomOption,
} from "./custom-fields";

export interface CustomFieldFiltersProps {
  fields: readonly CustomFieldDef[];
  value: CfValue;
  /** 1 つの追加項目の選びを替えた（options が空＝その項目の絞り込みを外す） */
  onChange?: (fieldId: string, options: string[]) => void;
  /** 何も選んでいないときの字（帯のほかの欄と同じ「すべて」） */
  placeholder: string;
  /** 開いた形で描く追加項目の id（下絵） */
  openId?: string | null;
  /** 欄を描けない追加項目の絞り込みを全部外す */
  onClearUnshown?: (fieldIds: string[]) => void;
}

/** 選択肢の行：設定で選んだ色のタグ（色が無い・見つからない選択肢は灰・K-1626） */
const optionRow = (value: string, o: Pick<CustomOption, "name" | "color_key">): KOption => ({
  value,
  label: o.name,
  look: { kind: "option", name: o.name, color: colorOf(o) },
});

function optionsOf(def: CustomFieldDef, chosen: readonly string[]): KOption[] {
  const known = def.options.map((o) => optionRow(o.id, o));
  const lost = chosen
    .filter((id) => !def.options.some((o) => o.id === id))
    .map((id) => optionRow(id, { name: MISSING_OPTION }));
  const all = [...known, ...lost];
  return chosen.length < CF_OPTION_MAX
    ? all
    : all.map((o) => (chosen.includes(o.value) ? o : { ...o, disabled: true }));
}

export function CustomFieldFilters({
  fields,
  value,
  onChange,
  placeholder,
  openId = null,
  onClearUnshown,
}: CustomFieldFiltersProps) {
  const shown = fields.filter(isFilterable);
  const chosenIds = Object.keys(value).filter((id) => (value[id] ?? []).length > 0);
  const unshown = chosenIds.filter((id) => !shown.some((f) => f.id === id));
  const full = chosenIds.length >= CF_FIELD_MAX;
  if (shown.length === 0 && unshown.length === 0) return null;
  return (
    <>
      {shown.map((f) => {
        const chosen = value[f.id] ?? [];
        return (
          <KSelect
            key={f.id}
            size="bar"
            label={f.name}
            name={`cf-${f.id}`}
            multiple
            placeholder={placeholder}
            value={chosen}
            defaultOpen={openId === f.id}
            disabled={full && chosen.length === 0}
            options={optionsOf(f, chosen)}
            {...(onChange ? { onChange: (next: string[]) => onChange(f.id, next) } : {})}
          />
        );
      })}
      {unshown.length > 0 ? (
        <div className="k-filter-cf-unshown" role="group" aria-label={CUSTOM_FIELDS_LABEL}>
          <span>{CF_UNSHOWN_LABEL}</span>
          <button type="button" className="k-filter-mine" onClick={() => onClearUnshown?.(unshown)}>
            外す
          </button>
        </div>
      ) : null}
      {full && shown.some((f) => (value[f.id] ?? []).length === 0) ? (
        <p className="k-filter-cf-note" role="status">
          {CF_FIELD_MAX_NOTE}
        </p>
      ) : null}
    </>
  );
}
