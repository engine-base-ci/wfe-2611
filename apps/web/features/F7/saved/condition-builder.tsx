"use client";
// 条件を組む（キャンバス LsFilter・一覧の検索条件「詳しく」・K-478）。
//   上から：題（件数は出さない：口が総数を返さない）／ことばで探す（AI・まだ使えないので押せない形・D-145.9）／条件の行（かつ）／＋ 条件・＋ まとまり（押せない形）／足の行。
//   行は 項目・言い方・値の選ぶ欄（共通の KSelect・帯の形・項目名は読み上げだけ・K-1444）と × で外す。口が AND と 1 つの値だけなので、項目は 担当者・状態・種別・期限（分類は押せない）。
//   会社の追加項目（選ぶ型・K-1596）は choices.customFields に在る分だけ項目の選びに足す（無い会社では何も足さない）。言い方は「が」・値は選択肢。
//   「この条件で見る」で行を欄に直して（filter-params.ts の paramsOf）呼ぶ側へ渡す。誤りのある行は行の下に文を出し、渡さない。
//   items（見本の行）だけを渡すと、見本の値をそのまま描く（モック）
import { useState, type ReactNode } from "react";
import { Button, KSelect, type KOption } from "@/components/k";
import {
  CF_FIELD_MAX,
  CF_FIELD_MAX_NOTE,
  isFilterable,
  type CustomFieldDef,
} from "@/features/F4/ticket-list/custom-fields";
import {
  CF_COND_PREFIX,
  COND_FIELDS,
  DUE_VALUES,
  NOT_DONE,
  cfFieldOf,
  condOpsOf,
  paramsOf,
  rowError,
  todayJst,
  type CondFieldKey,
  type CondRow,
} from "./filter-params";

export interface ConditionRow {
  field: string;
  /** 「が」「でない」「に含む」 */
  op: string;
  /** 値の札（鈴木・鈴木のAI など） */
  values?: readonly string[];
  /** 値が 1 つの字（今週（11/02〜11/08）・見積） */
  text?: string;
}

export type ConditionItem =
  { kind: "row"; row: ConditionRow } | { kind: "group"; join: string; rows: readonly ConditionRow[] };

export interface ConditionChoices {
  people: readonly { id: string; name: string }[];
  kinds: readonly { id: string; name: string }[];
  /** 段（読む前は null） */
  stages: readonly { id: string; name: string }[] | null;
  /** 会社の追加項目のマスタ（絞り込める選ぶ型だけを項目の選びに出す・無ければ足さない・K-1596） */
  customFields?: readonly CustomFieldDef[];
}

export interface ConditionBuilderProps {
  /** ことばで探すの見本の文（AI がまだ使えない間は押せない形） */
  aiSample: string;
  /** 見本の行（モック）。choices を渡したときは使わない */
  items?: readonly ConditionItem[];
  /** 選びに出す名前。渡したら行を組める */
  choices?: ConditionChoices;
  /** 状態の値を選ぶのに段の名前が要るとき（1 回だけ読む） */
  onNeedStages?: () => void;
  /** 「この条件で見る」：行を直した欄 */
  onApply?: (params: Record<string, string>) => void;
  /** 「かんたんに戻す」 */
  onBack?: () => void;
  /** 足の「検索条件を保存」（一覧では K-479 の SaveViewButton を渡す。無ければ見本の押せない形のボタン） */
  saveAction?: ReactNode;
}

interface Opt {
  value: string;
  label: string;
  /** 押せない項目（追加項目は 8 つまで・K-1596） */
  disabled?: boolean;
}

const PENDING_PROPS = { "aria-disabled": "true" as const, tabIndex: -1 };
/** 項目の選びに足す追加項目（絞り込める選ぶ型だけ・マスタの並び） */
const cfFieldsOf = (c: ConditionChoices): CustomFieldDef[] => (c.customFields ?? []).filter(isFilterable);
/** 項目の選び：決まった 4 つ＋会社の追加項目 */
const fieldOptions = (c: ConditionChoices): Opt[] => [
  ...COND_FIELDS,
  ...cfFieldsOf(c).map((f) => ({ value: `${CF_COND_PREFIX}${f.id}`, label: f.name })),
];
/** 行が使っている追加項目（重なりなく） */
const cfUsedOf = (rows: readonly CondRow[]): string[] => [
  ...new Set(rows.map((r) => r.field).filter((f) => cfFieldOf(f) !== null)),
];
/** 追加項目を 8 つ使っているか（口の cf の上限。超える分は足せない形にする） */
const cfFull = (rows: readonly CondRow[]): boolean => cfUsedOf(rows).length >= CF_FIELD_MAX;
/** 1 つの行の項目の選び：追加項目を 8 つ使っていたら、まだ使っていない追加項目は押せない形（この行が選んでいる物は押せる） */
function rowFieldOptions(c: ConditionChoices, rows: readonly CondRow[], row: CondRow): Opt[] {
  const used = cfUsedOf(rows);
  if (used.length < CF_FIELD_MAX) return fieldOptions(c);
  return fieldOptions(c).map((o) =>
    cfFieldOf(o.value) !== null && !used.includes(o.value) && o.value !== row.field ? { ...o, disabled: true } : o,
  );
}
const fieldLabel = (f: CondFieldKey | "", c: ConditionChoices): string =>
  fieldOptions(c).find((x) => x.value === f)?.label ?? "条件";

function valueOptions(r: CondRow, c: ConditionChoices): Opt[] {
  const named = (xs: readonly { id: string; name: string }[]) => xs.map((x) => ({ value: x.id, label: x.name }));
  const cfField = cfFieldOf(r.field);
  if (cfField !== null) return named(cfFieldsOf(c).find((f) => f.id === cfField)?.options ?? []);
  if (r.field === "assignee") return named(c.people);
  if (r.field === "kind") return named(c.kinds);
  if (r.field === "stage" && r.op === "でない") return [{ value: NOT_DONE, label: "完了" }];
  if (r.field === "stage") return named(c.stages ?? []);
  if (r.field === "due") return DUE_VALUES.map((d) => ({ value: d.value, label: d.label }));
  return [];
}

interface RowViewProps {
  /** 選ぶ欄の名前の印（行ごとに違う） */
  nameKey: string;
  lead: string;
  field: { value: string; options: readonly Opt[]; onChange?: (v: string) => void };
  op: { value: string; options: readonly Opt[]; onChange?: (v: string) => void };
  val: { value: string; options: readonly Opt[]; onChange?: (v: string) => void };
  range?: { from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void } | undefined;
  removeLabel: string;
  onRemove?: () => void;
  error?: string | null;
}

/** 選び肢 → KSelect の項目（顔は字だけ） */
const kOpt = (o: Opt, disabled = false): KOption => ({
  value: o.value,
  label: o.label,
  look: { kind: "plain", name: o.label },
  ...(disabled ? { disabled } : {}),
});
/** 項目の「分類」は口が受けないので押せない形で最後に置く（D-145.9） */
const CLASS_OPT = kOpt({ value: "class", label: "分類" }, true);

function Pick({
  label,
  name,
  value,
  options,
  onChange,
  placeholder,
  extra = [],
}: { label: string; name: string; placeholder?: string; extra?: readonly KOption[] } & RowViewProps["field"]) {
  return (
    <KSelect
      size="bar"
      labelHidden
      label={label}
      name={name}
      options={[...options.map((o) => kOpt(o, o.disabled ?? false)), ...extra]}
      value={value === "" ? null : value}
      {...(onChange ? { onChange: (v: string | null) => onChange(v ?? "") } : {})}
      {...(placeholder !== undefined ? { placeholder } : {})}
      disabled={onChange === undefined && options.length === 0}
    />
  );
}

function RowView({ nameKey, lead, field, op, val, range, removeLabel, onRemove, error }: RowViewProps) {
  return (
    <li className="k-f7-saved-cond-row">
      <span className="k-f7-saved-cond-lead">{lead}</span>
      <Pick label="項目" name={`cond-${nameKey}-field`} placeholder="項目を選ぶ" extra={[CLASS_OPT]} {...field} />
      <Pick label="言い方" name={`cond-${nameKey}-op`} {...op} />
      <span className="k-f7-saved-cond-values">
        <Pick label="値" name={`cond-${nameKey}-value`} placeholder="値を選ぶ" {...val} />
        {range ? (
          <>
            <input
              className="k-f7-saved-pick"
              type="date"
              aria-label="から"
              value={range.from}
              onChange={(e) => range.onFrom(e.target.value)}
            />
            <input
              className="k-f7-saved-pick"
              type="date"
              aria-label="まで"
              value={range.to}
              onChange={(e) => range.onTo(e.target.value)}
            />
          </>
        ) : null}
      </span>
      <button type="button" className="k-f7-saved-cond-x" aria-label={`外す：${removeLabel}`} onClick={onRemove}>
        ×
      </button>
      {error ? <p className="k-f7-saved-cond-error">{error}</p> : null}
    </li>
  );
}

/** 見本の行（モック）を同じ形で描く */
function SampleRow({ nameKey, lead, row }: { nameKey: string; lead: string; row: ConditionRow }) {
  const value = row.values?.join("・") ?? row.text ?? "";
  return (
    <RowView
      nameKey={nameKey}
      lead={lead}
      field={{ value: "sample", options: [{ value: "sample", label: row.field }] }}
      op={{ value: row.op, options: [{ value: row.op, label: row.op }] }}
      val={{ value: "sample", options: [{ value: "sample", label: value }] }}
      removeLabel={row.field}
    />
  );
}

function SampleItems({ items }: { items: readonly ConditionItem[] }) {
  return (
    <>
      {items.map((it, i) =>
        it.kind === "row" ? (
          <SampleRow key={`${it.row.field}-${i}`} nameKey={`s${i}`} lead={i === 0 ? "条件" : "かつ"} row={it.row} />
        ) : (
          <li key={`group-${i}`} className="k-f7-saved-cond-group">
            <p className="k-f7-saved-cond-lead">まとまり：{it.join}</p>
            <ul className="k-f7-saved-cond-list" aria-label="まとまりの条件">
              {it.rows.map((r, j) => (
                <SampleRow key={`${r.field}-${j}`} nameKey={`s${i}-${j}`} lead={j === 0 ? "" : "または"} row={r} />
              ))}
            </ul>
          </li>
        ),
      )}
    </>
  );
}

const blank = (id: number): CondRow => ({ id, field: "", op: "", value: "", from: "", to: "" });

function useRows(onNeedStages: (() => void) | undefined, fieldValues: readonly string[]) {
  const [rows, setRows] = useState<readonly CondRow[]>([]);
  const [seq, setSeq] = useState(1);
  const [shown, setShown] = useState(false);
  const add = () => {
    setRows((cur) => [...cur, blank(seq)]);
    setSeq((n) => n + 1);
  };
  const patch = (id: number, next: Partial<CondRow>) =>
    setRows((cur) => cur.map((r) => (r.id === id ? { ...r, ...next } : r)));
  const setField = (id: number, v: string) => {
    const field = (fieldValues.includes(v) ? v : "") as CondFieldKey | "";
    if (field === "stage") onNeedStages?.();
    patch(id, { field, op: condOpsOf(field)[0] ?? "", value: "", from: "", to: "" });
  };
  const remove = (id: number) => setRows((cur) => cur.filter((r) => r.id !== id));
  return { rows, shown, setShown, add, patch, setField, remove };
}

function EditRows({ s, choices }: { s: ReturnType<typeof useRows>; choices: ConditionChoices }) {
  return (
    <>
      {s.rows.map((r, i) => (
        <RowView
          key={r.id}
          nameKey={String(r.id)}
          lead={i === 0 ? "条件" : "かつ"}
          field={{ value: r.field, options: rowFieldOptions(choices, s.rows, r), onChange: (v) => s.setField(r.id, v) }}
          op={{
            value: r.op,
            options: condOpsOf(r.field).map((o) => ({ value: o, label: o })),
            onChange: (v) => s.patch(r.id, { op: v, value: "" }),
          }}
          val={{ value: r.value, options: valueOptions(r, choices), onChange: (v) => s.patch(r.id, { value: v }) }}
          range={
            r.field === "due" && r.value === "range"
              ? {
                  from: r.from,
                  to: r.to,
                  onFrom: (v) => s.patch(r.id, { from: v }),
                  onTo: (v) => s.patch(r.id, { to: v }),
                }
              : undefined
          }
          removeLabel={fieldLabel(r.field, choices)}
          onRemove={() => s.remove(r.id)}
          error={s.shown ? rowError(r) : null}
        />
      ))}
    </>
  );
}

export function ConditionBuilder({
  aiSample,
  items = [],
  choices,
  onNeedStages,
  onApply,
  onBack,
  saveAction,
}: ConditionBuilderProps) {
  const s = useRows(onNeedStages, choices ? fieldOptions(choices).map((o) => o.value) : []);
  const apply = () => {
    if (s.rows.some((r) => rowError(r) !== null)) return s.setShown(true);
    s.setShown(false);
    onApply?.(paramsOf(s.rows, todayJst()));
  };
  return (
    <section className="k-f7-saved-cond" aria-label="条件を組む">
      <div className="k-f7-saved-cond-head">
        <b>条件を組む</b>
      </div>
      <div className="k-f7-saved-ai" aria-disabled="true" title="ことばで探す（準備中）">
        <span className="k-f7-saved-ai-mark" aria-hidden="true">
          AI
        </span>
        <span className="k-f7-saved-ai-text">ことばで探す：「{aiSample}」</span>
        <Button size="sm" variant="outlined" {...PENDING_PROPS} title="条件にする（準備中）">
          条件にする
        </Button>
      </div>
      <ul className="k-f7-saved-cond-list" aria-label="条件">
        {choices ? <EditRows s={s} choices={choices} /> : <SampleItems items={items} />}
      </ul>
      {choices && cfFull(s.rows) ? (
        <p className="k-f7-saved-note" role="status">
          {CF_FIELD_MAX_NOTE}
        </p>
      ) : null}
      <div className="k-f7-saved-cond-add">
        <Button size="sm" variant="outlined" onClick={choices ? s.add : undefined}>
          ＋ 条件
        </Button>
        <Button size="sm" variant="outlined" {...PENDING_PROPS} title="まとまり（準備中）">
          ＋ まとまり
        </Button>
      </div>
      <div className="k-f7-saved-cond-foot">
        <Button variant="ghost" size="sm" onClick={onBack}>
          かんたんに戻す
        </Button>
        <span className="k-f7-saved-cond-foot-acts">
          {saveAction ?? (
            <Button variant="outlined" size="sm" {...PENDING_PROPS} title="検索条件を保存（準備中）">
              検索条件を保存
            </Button>
          )}
          <Button size="sm" onClick={apply}>
            この条件で見る
          </Button>
        </span>
      </div>
    </section>
  );
}
