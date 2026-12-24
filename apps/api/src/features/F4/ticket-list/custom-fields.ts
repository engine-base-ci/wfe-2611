// チケットの一覧の口（listTickets）の、会社の追加項目（custom_fields）の絞り込みと、行に付ける値（K-1596）。
//   cf：追加項目の絞り込み。`<項目の id>:<選択肢の id>[:<選択肢の id>…]` を項目ごとにコンマでつなぐ（空白なし）。
//     1 つの項目の中は どれか（OR）・項目どうしとほかの欄は AND。項目は 8 つまで・1 つの項目の選択肢は 8 つまで（届いた要素の数で数える）。
//     同じ項目を 2 回書くのは 422。大文字小文字の違いと選択肢の重なりは小文字にして 1 つにまとめる。
//     絞り込めるのは選ぶ型（select・multi_select）だけ。項目が無い・消した・別の会社・選ぶ型でない・選択肢がその項目に無いときは、
//       422 にせず何にも当たらない（0 件。一覧の口のほかの欄 kind_id・milestone_id・ids と同じ・在るかを答えない・古い URL や保存した見方で一覧を落とさない）。
//       形の外（uuid でない・数が多い・同じ項目を 2 回）だけが 422（欄 cf）。
//     値は ticket_field_values.value（jsonb）：select は選択肢の id の文字・multi_select は選択肢の id の並び。値の行の守り（ticket_field_values_ticket_read）はそのまま効く。
//   cf_fields：行に付ける追加項目。項目の id をコンマで 20 個まで。行に custom = { "<項目の id>": 値 } を付ける（値が無い項目は鍵ごと無い）。
//     型は問わない（文字・数・金額・日付・選ぶ・チェックの全部）。無い・消した・別の会社の id は 422 にせず何も付けない（画面が覚えた列が消えても一覧を落とさない）。
//     付けないとき（空）は custom の鍵そのものを付けない（前からの答えの形のまま）。
//   SQL に入れる字は固定の字と $n だけ（問い合わせの字を入れない）
import { isUuid } from "@kaname/contracts";
import type { FilterDef } from "./query.js";

/** cf の字の長さの上限（項目 8 つ × 選択肢 8 つ＝(36＋8×37)×8＋コンマ 7。契約 05_flow/screen_api.d/K-472.py の maxLength と同じ値・保存した見方の口も同じ上限） */
export const CF_TEXT_MAX = 2663;
/** cf に並べてよい項目の数・1 つの項目に並べてよい選択肢の数（帯の種別・担当者と同じ 8） */
export const CF_FIELD_MAX = 8;
export const CF_OPTION_MAX = 8;
/** cf_fields に並べてよい項目の数（表に足す列の数の上限） */
export const CF_SHOW_MAX = 20;

/** cf の 1 つの項目の条件 */
export interface CfCond {
  fieldId: string;
  optionIds: readonly string[];
}

export const CF_MESSAGE = {
  shape: "<追加項目の id>:<選択肢の id> をコンマで（追加項目は 8 つまで・選択肢は 8 つまで）",
  duplicate: "同じ追加項目を 2 回書けない",
} as const;

/** cf の字を条件の並びに（形の外は理由の字） */
export function parseCf(raw: string): { ok: true; value: CfCond[] } | { ok: false; message: string } {
  const groups = raw.split(",");
  if (groups.length > CF_FIELD_MAX) return { ok: false, message: CF_MESSAGE.shape };
  const out: CfCond[] = [];
  for (const g of groups) {
    const [field = "", ...options] = g.split(":");
    if (!isUuid(field)) return { ok: false, message: CF_MESSAGE.shape };
    if (options.length < 1 || options.length > CF_OPTION_MAX || !options.every((o) => isUuid(o)))
      return { ok: false, message: CF_MESSAGE.shape };
    const fieldId = field.toLowerCase();
    if (out.some((c) => c.fieldId === fieldId)) return { ok: false, message: CF_MESSAGE.duplicate };
    out.push({ fieldId, optionIds: [...new Set(options.map((o) => o.toLowerCase()))] });
  }
  return { ok: true, value: out };
}

/** 絞り込みの欄 cf（FILTERS に入れる）。項目ごとに「消していない選ぶ型の項目の値の行が在って、その値が、マスタに今も在る選択肢（f.options）のうち書いた id のどれか」を AND でつなぐ。
 *  マスタから外した選択肢の id が値に残っていても当たらない（その項目に無い選択肢は 0 件・SQL で守る） */
export const cfFilter: FilterDef = {
  name: "cf",
  parse: parseCf,
  sql: (value, add) =>
    (value as readonly CfCond[])
      .map((c) => {
        const field = add(c.fieldId);
        const options = add(c.optionIds);
        return `exists (select 1 from ticket_field_values v
                 join custom_fields f on f.id = v.field_id and f.tenant_id = v.tenant_id and f.deleted_at is null
                                     and f.field_type in ('select', 'multi_select')
                 where v.ticket_id = t.id and v.tenant_id = t.tenant_id and v.field_id = ${field}::uuid and v.deleted_at is null
                   and exists (select 1
                                 from jsonb_array_elements(case when jsonb_typeof(f.options) = 'array' then f.options else '[]'::jsonb end) o
                                where lower(o ->> 'id') = any(${options}::text[])
                                  and case jsonb_typeof(v.value)
                                        when 'string' then (v.value #>> '{}') = (o ->> 'id')
                                        when 'array' then v.value ? (o ->> 'id')
                                        else false end))`;
      })
      .join("\n     and "),
};

/** 行に付ける追加項目の欄 cf_fields（where に足さない・値だけ確かめる） */
export const cfFieldsFilter: FilterDef = {
  name: "cf_fields",
  parse: (raw) => {
    const items = raw.split(",");
    if (items.length > CF_SHOW_MAX) return { ok: false, message: `uuid を ${CF_SHOW_MAX} 個まで` };
    if (!items.every((v) => isUuid(v))) return { ok: false, message: "uuid" };
    return { ok: true, value: [...new Set(items.map((v) => v.toLowerCase()))] };
  },
  sql: () => null,
};

/** 行に付ける値の式（頁の行 p ごと・消していない項目の値だけ）。ids は項目の id の並びの $n。値が 1 つも無ければ null */
export const customSelect = (ids: string): string =>
  `(select jsonb_object_agg(v.field_id, v.value)
          from ticket_field_values v
          join custom_fields cf on cf.id = v.field_id and cf.tenant_id = v.tenant_id and cf.deleted_at is null
         where v.ticket_id = p.id and v.deleted_at is null and v.field_id = any(${ids}::uuid[]))`;
