// 一覧の追加項目の値の見せ方（K-1596）。表のセル・電話の幅の行が同じ部品で描く（見せ方を替えるのはここだけ）。
//   選ぶ型の選択肢は、設定で選んだ色のタグ ColorTag（色が無ければ灰・K-1626）。
//   値が無いときは何も描かない（空のセル）
import "./custom-field-cell.css";
import { ColorTag } from "@/components/k/color-tag";
import { colorOf } from "@/components/k/color-of";
import { customCellOf, customOptionsOf, customValueOf, type CustomFieldDef } from "./custom-fields";

export interface CustomFieldCellProps {
  field: CustomFieldDef;
  /** 行の custom の値（口の答えのまま） */
  value: unknown;
}

export function CustomFieldCell({ field, value }: CustomFieldCellProps) {
  const cell = customCellOf(field, value);
  if (cell === null) return null;
  if (cell.kind === "text")
    return (
      <span className="k-list-cf" data-cf-type={field.type}>
        {cell.text}
      </span>
    );
  return (
    <span className="k-list-cf" data-cf-type={field.type}>
      {customOptionsOf(field, value).map((o, i) => (
        <ColorTag key={`${o.name}-${i}`} color={colorOf(o)}>
          {o.name}
        </ColorTag>
      ))}
    </span>
  );
}

/** 一覧の行（口の答えの 1 件）から、その追加項目のセルを描く */
export function CustomFieldRowCell({ field, row }: { field: CustomFieldDef; row: unknown }) {
  return <CustomFieldCell field={field} value={customValueOf(row, field.id)} />;
}
