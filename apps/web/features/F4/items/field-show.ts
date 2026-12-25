// 追加項目の値を読むときの字（K-1153・純粋な関数）。詳細の右のパネル（ItemsPanel）の値のボタンの字：
//   日付＝mmddWeek（0 で埋める「12/01（火）」）／数＝3 桁区切り（ja-JP）／金額＝3 桁区切りの後ろに「円」（「95,000 円」・answer=6280a4739b6e）／1 つ選ぶ＝選択肢の名前／
//   複数選ぶ＝選択肢の並びで名前を「、」でつなぐ／今の選択肢に無い id は出さない／長い文章は改行を字のまま／空は空白
import { mmddWeek } from "@/features/F4/due/dates";
import type { FieldOption, FieldValue, TicketField } from "./field-values";

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 金額の字：桁を区切り後ろに「円」（円は小数を持たない整数・共通の決まり） */
export const yen = (n: number): string => `${Math.trunc(n).toLocaleString("ja-JP")} 円`;

/** 選ぶ型の値 → 選んだ選択肢（選択肢の並び・今の選択肢に無い id は出さない）。選ばない型は空 */
export function chosenOptions(f: TicketField, v: FieldValue | undefined): FieldOption[] {
  if (f.field_type === "select") return typeof v === "string" ? f.options.filter((o) => o.id === v).slice(0, 1) : [];
  if (f.field_type !== "multi_select" || !Array.isArray(v)) return [];
  const chosen = new Set(v);
  return [...f.options].sort((a, b) => a.position - b.position).filter((o) => chosen.has(o.id));
}

/** 読むときの見せ方の字（値が無い・形が合わないときは空） */
export function show(f: TicketField, v: FieldValue | undefined): string {
  if (v === undefined || v === null) return "";
  switch (f.field_type) {
    case "date":
      return typeof v === "string" && YMD_RE.test(v) ? mmddWeek(v) : "";
    case "number":
      return typeof v === "number" && Number.isFinite(v) ? v.toLocaleString("ja-JP") : "";
    case "money":
      return typeof v === "number" && Number.isFinite(v) ? yen(v) : "";
    case "select":
    case "multi_select":
      return chosenOptions(f, v)
        .map((o) => o.name)
        .join("、");
    case "check":
      return "";
    default:
      return typeof v === "string" ? v : "";
  }
}
