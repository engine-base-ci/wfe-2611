// 一覧の会社の追加項目（K-1596）の純粋な関数：マスタの並び・URL の欄 cf ⇔ 帯の値・表に足す列・値の字。画面の部品（KSelect・CSS）は読まない。
//   マスタ：種別の口 listTicketKinds の答えの各種別の fields（その種別で出す追加項目）を、重なりなく position の順に 1 本にする（口を足さない）。
//     どの種別にも出ない追加項目は種別の口に載らないので出ない（チケットに値を入れられない項目）。
//   絞り込めるのは選ぶ型（select・multi_select）だけ。文字・数・金額・日付・チェックは絞り込みに出さない（列には出せる）。
//   URL の欄 cf は口 listTickets の cf と同じ字：`<項目の id>:<選択肢の id>[:<選択肢の id>…]` を項目ごとにコンマ。項目 8 つ・選択肢 8 つまで。
//   表に足す列は項目の id の並び（端末の覚え CUSTOM_COLUMNS_STORAGE・既定は無し）。口には cf_fields=<id>,<id> で送る（20 個まで）
import { FIELD_TYPE_KEYS } from "../../F9/settings/fields-shape";
import { isUuid } from "@kaname/contracts";

export type CustomFieldType =
  "short_text" | "long_text" | "number" | "money" | "date" | "select" | "multi_select" | "check";

export interface CustomOption {
  id: string;
  name: string;
  /** 選択肢の色の鍵（口の答えに在るときだけ・K-1626） */
  color_key?: string;
}
/** 追加項目のマスタの 1 行（画面が使う鍵） */
export interface CustomFieldDef {
  id: string;
  name: string;
  type: CustomFieldType;
  options: readonly CustomOption[];
}

/** URL と口の欄の名前 */
export const CF_KEY = "cf";
export const CF_FIELDS_KEY = "cf_fields";
/** 口の上限（apps/api の custom-fields.ts と同じ値） */
export const CF_FIELD_MAX = 8;
export const CF_OPTION_MAX = 8;
export const CF_SHOW_MAX = 20;
/** 表に足す追加項目の列の端末の覚えの鍵の頭（前からの列の覚え kaname.ticket-list.columns とは別の鍵・会社ごとに分ける） */
export const CUSTOM_COLUMNS_STORAGE = "kaname.ticket-list.custom-columns";
/** 会社（tenant）ごとの覚えの鍵。会社が分からない間（uuid でない）は null＝読まない・書かない（別の会社の覚えを混ぜない） */
export const customColumnsKey = (tenantId: string | null | undefined): string | null =>
  typeof tenantId === "string" && isUuid(tenantId) ? `${CUSTOM_COLUMNS_STORAGE}.${tenantId.toLowerCase()}` : null;
/** 利用者に見せる名前（K-1595 の言い方） */
export const CUSTOM_FIELDS_LABEL = "追加項目";
export const MISSING_OPTION = "（見つからない選択肢）";
/** 追加項目を 8 つ選んだときの一言（帯と「詳しく」で同じ字） */
export const CF_FIELD_MAX_NOTE = `${CUSTOM_FIELDS_LABEL}で絞れるのは ${CF_FIELD_MAX} つまでです`;
/** 欄を描けない追加項目の絞り込みの字（マスタを読んでいる間・読めなかったとき） */
export const CF_UNSHOWN_LABEL = `${CUSTOM_FIELDS_LABEL}：指定あり`;

const TYPES: readonly string[] = FIELD_TYPE_KEYS;
const FILTER_TYPES: readonly string[] = ["select", "multi_select"];

/** 絞り込める追加項目か（選ぶ型で、選択肢が 1 つ以上） */
export const isFilterable = (f: CustomFieldDef): boolean => FILTER_TYPES.includes(f.type) && f.options.length > 0;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const posOf = (r: Rec): number => (typeof r["position"] === "number" ? r["position"] : 0);

function optionsOf(raw: unknown): CustomOption[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRec)
    .filter((o) => typeof o["id"] === "string" && typeof o["name"] === "string")
    .map((o, i) => ({ o, i }))
    .sort((a, b) => posOf(a.o) - posOf(b.o) || a.i - b.i)
    .map(({ o }) => ({
      id: String(o["id"]).toLowerCase(),
      name: String(o["name"]),
      ...(typeof o["color_key"] === "string" ? { color_key: o["color_key"] } : {}),
    }));
}

/** 種別の口の答え（data）→ 追加項目のマスタ（重なりなく・position の順・同じなら答えに出た順）。形の外の行は捨てる */
export function fieldsOfKinds(kinds: unknown): CustomFieldDef[] {
  if (!Array.isArray(kinds)) return [];
  const seen = new Map<string, { def: CustomFieldDef; pos: number; at: number }>();
  for (const k of kinds) {
    const fields = isRec(k) ? k["fields"] : null;
    if (!Array.isArray(fields)) continue;
    for (const f of fields) {
      if (!isRec(f) || typeof f["id"] !== "string" || typeof f["name"] !== "string") continue;
      const type = String(f["field_type"]);
      const id = f["id"].toLowerCase();
      if (!TYPES.includes(type) || seen.has(id)) continue;
      seen.set(id, {
        def: { id, name: f["name"], type: type as CustomFieldType, options: optionsOf(f["options"]) },
        pos: posOf(f),
        at: seen.size,
      });
    }
  }
  return [...seen.values()].sort((a, b) => a.pos - b.pos || a.at - b.at).map((x) => x.def);
}

/** 帯の値：項目の id → 選んだ選択肢の id（並びは選んだ順） */
export type CfValue = Readonly<Record<string, readonly string[]>>;

const uniq = (xs: readonly string[]): string[] => xs.filter((x, i) => xs.indexOf(x) === i);

/** URL の cf の字 → 帯の値。形の外の組（uuid でない・選択肢が無い・選択肢に uuid でない物が 1 つでもある）は組ごと捨て、同じ項目は先の組、項目 8 つ・選択肢 8 つまで */
export function parseCf(raw: string | undefined): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const group of (raw ?? "").split(",")) {
    if (Object.keys(out).length >= CF_FIELD_MAX) break;
    const [field, ...options] = group.split(":");
    if (!field || !isUuid(field)) continue;
    const id = field.toLowerCase();
    if (options.length === 0 || !options.every((o) => isUuid(o)) || id in out) continue;
    out[id] = uniq(options.map((o) => o.toLowerCase())).slice(0, CF_OPTION_MAX);
  }
  return out;
}

/** 帯の値 → URL の cf の字（選択肢が空の項目は外す・全部空なら null） */
export function formatCf(value: CfValue): string | null {
  const groups = Object.entries(value)
    .filter(([, options]) => options.length > 0)
    .slice(0, CF_FIELD_MAX)
    .map(([field, options]) => [field, ...uniq(options).slice(0, CF_OPTION_MAX)].join(":"));
  return groups.length ? groups.join(",") : null;
}

/** 手で打った URL の cf を口に送れる形に整える（1 つも残らなければ null・入口で 422 になる字を送らない） */
export const cleanCf = (raw: string): string | null => formatCf(parseCf(raw));

/** マスタに在る物だけを残した字（無くなった項目・絞り込めない型の項目・無くなった選択肢を外す。口は無い物に何も当てない＝0 件になる） */
export function keepKnownCf(raw: string | undefined, defs: readonly CustomFieldDef[]): string | null {
  const out: Record<string, string[]> = {};
  for (const [field, options] of Object.entries(parseCf(raw))) {
    const def = defs.find((d) => d.id === field);
    if (!def || !isFilterable(def)) continue;
    const known = options.filter((o) => def.options.some((x) => x.id === o));
    if (known.length) out[field] = known;
  }
  return formatCf(out);
}

// ---------------------------------------------------------------- 表に足す列
/** 覚えた値 → 項目の id の並び（壊れていれば無し・uuid だけ・重なりなく 20 個まで） */
export function parseCustomColumns(raw: string | null): string[] {
  if (raw === null) return [];
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(v)) return [];
  const ids = v.filter((x): x is string => typeof x === "string" && isUuid(x)).map((x) => x.toLowerCase());
  return uniq(ids).slice(0, CF_SHOW_MAX);
}

/** 選んだ列を口の欄 cf_fields の字に（無ければ null）。覚えた並びのまま送る（マスタを待たない・口は無い id に何も付けないだけ） */
export function cfFieldsParam(visible: readonly string[]): string | null {
  return visible.length ? visible.slice(0, CF_SHOW_MAX).join(",") : null;
}

/** 列の入り切りを替えた新しい並び（入れるのは 20 個まで・超える分は入れない） */
export function toggleCustomColumn(visible: readonly string[], id: string, on: boolean): string[] {
  const rest = visible.filter((v) => v !== id);
  return on && rest.length < CF_SHOW_MAX ? [...rest, id] : rest;
}

/** マスタに在る id だけを残した並び（消した追加項目の id を覚えから外す）。変わらなければ同じ並びを返す */
export function keepKnownColumns(visible: readonly string[], defs: readonly CustomFieldDef[]): readonly string[] {
  const kept = visible.filter((id) => defs.some((d) => d.id === id));
  return kept.length === visible.length ? visible : kept;
}

/** 表に出す追加項目の列（マスタの並び・選んだ物だけ）。表（K-1596 の第 2 段）はこの並びで th・td を足す */
export const customColumnsOf = (visible: readonly string[], defs: readonly CustomFieldDef[]): CustomFieldDef[] =>
  defs.filter((d) => visible.includes(d.id));

// ---------------------------------------------------------------- 値の字
/** セルに出す形：字（文字・数・金額・日付・チェック）か、選択肢の名前の並び（選ぶ型）。値が無ければ null */
export type CustomCell = { kind: "text"; text: string } | { kind: "options"; names: string[] } | null;

const optionOf = (def: CustomFieldDef, id: string): Pick<CustomOption, "name" | "color_key"> =>
  def.options.find((o) => o.id === id.toLowerCase()) ?? { name: MISSING_OPTION };

/** 選ぶ型の値 → 選んだ選択肢の並び（色つき・K-1626）。無い選択肢は「見つからない」の名前で色なし。選ばない型・値が無い・形が合わないときは空 */
export function customOptionsOf(def: CustomFieldDef, value: unknown): Pick<CustomOption, "name" | "color_key">[] {
  if (def.type === "select") return typeof value === "string" ? [optionOf(def, value)] : [];
  if (def.type !== "multi_select" || !Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string").map((v) => optionOf(def, v));
}

/** 行の custom の値（口の答えのまま）→ セルに出す形。型に合わない値は出さない（null） */
export function customCellOf(def: CustomFieldDef, value: unknown): CustomCell {
  if (value === null || value === undefined) return null;
  switch (def.type) {
    case "select":
    case "multi_select": {
      const names = customOptionsOf(def, value).map((o) => o.name);
      return names.length ? { kind: "options", names } : null;
    }
    case "check":
      return typeof value === "boolean" ? { kind: "text", text: value ? "チェックあり" : "チェックなし" } : null;
    case "number":
      return typeof value === "number" ? { kind: "text", text: String(value) } : null;
    case "money":
      return typeof value === "number" ? { kind: "text", text: `${value.toLocaleString("ja-JP")} 円` } : null;
    case "date":
      return typeof value === "string" ? { kind: "text", text: value.replaceAll("-", "/") } : null;
    default:
      return typeof value === "string" && value !== "" ? { kind: "text", text: value } : null;
  }
}

/** 一覧の行の custom（cf_fields を付けたときだけ在る）から 1 つの項目の値を引く */
export function customValueOf(row: unknown, fieldId: string): unknown {
  const custom = isRec(row) ? row["custom"] : null;
  return isRec(custom) ? (custom[fieldId] ?? null) : null;
}
