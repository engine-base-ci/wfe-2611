"use client";
// 検索条件の帯の追加項目の欄（K-1596）。絞り込める追加項目（選ぶ型）1 つにつき選ぶ欄 1 つ（複数選べる・項目名は追加項目の名前）。
//   値を受けて描くだけで、口は呼ばない（マスタと URL は容れ物 filter-band.tsx）。絞り込める追加項目が 1 つも無い会社では何も描かない。
//   選んだ id のうちマスタに無い選択肢は「見つからない」の顔で最後に足す（外せる）。8 つ選んだら残りは押せない形（口の上限）
import { KSelect, type KOption } from "@/components/k";
import { CF_OPTION_MAX, MISSING_OPTION, isFilterable, type CfValue, type CustomFieldDef } from "./custom-fields";

export interface CustomFieldFiltersProps {
  fields: readonly CustomFieldDef[];
  value: CfValue;
  /** 1 つの追加項目の選びを替えた（options が空＝その項目の絞り込みを外す） */
  onChange?: (fieldId: string, options: string[]) => void;
  /** 何も選んでいないときの字（帯のほかの欄と同じ「すべて」） */
  placeholder: string;
  /** 開いた形で描く追加項目の id（下絵） */
  openId?: string | null;
}

const plain = (value: string, name: string): KOption => ({ value, label: name, look: { kind: "plain", name } });

function optionsOf(def: CustomFieldDef, chosen: readonly string[]): KOption[] {
  const known = def.options.map((o) => plain(o.id, o.name));
  const lost = chosen.filter((id) => !def.options.some((o) => o.id === id)).map((id) => plain(id, MISSING_OPTION));
  const all = [...known, ...lost];
  return chosen.length < CF_OPTION_MAX
    ? all
    : all.map((o) => (chosen.includes(o.value) ? o : { ...o, disabled: true }));
}

export function CustomFieldFilters({ fields, value, onChange, placeholder, openId = null }: CustomFieldFiltersProps) {
  const shown = fields.filter(isFilterable);
  if (shown.length === 0) return null;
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
            options={optionsOf(f, chosen)}
            {...(onChange ? { onChange: (next: string[]) => onChange(f.id, next) } : {})}
          />
        );
      })}
    </>
  );
}
