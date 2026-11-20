"use client";
// 区画の入力の 5 つの形（K-442・段 5 の下絵・部品先行）。値と押したときの関数を受け取って描くだけで、口は呼ばない。
//   形：文章・箇条書き・チェックリスト・表（請求の内訳：項目・数量・単価）・日付。見出し（名前・必須の印・補足）と欄と理由を 1 つの組にする
//   欄の中の薄い手がかり（placeholder）は空のときだけ見える。理由は欄のすぐ下（aria-describedby）。ブラウザ標準の検証は使わない（required は付けず aria-required）
//   関数（onChange など）が無ければ、欄は読むだけ（下絵）。見出しの見た目は置かれた先の文書の決まり（.k-create-doc h2）
import { X } from "lucide-react";
import { Fragment, useId, type ReactNode } from "react";
import { mmddWeek } from "../due/dates";
import "./input.css";

export type SectionShape = "text" | "bullets" | "checklist" | "table" | "date";
export interface ChecklistItem {
  text: string;
  done: boolean;
}
export type SectionValue =
  | { shape: "text"; text: string }
  | { shape: "bullets"; items: readonly string[] }
  | { shape: "checklist"; items: readonly ChecklistItem[] }
  | { shape: "table"; columns: readonly string[]; rows: readonly (readonly string[])[] }
  | { shape: "date"; date: string | null };

export interface SectionInputProps {
  label: string;
  required?: boolean;
  /** 見出しの補足（薄い字） */
  hint?: string;
  /** 欄の中の薄い手がかり（空のときだけ見える） */
  placeholder?: string;
  value: SectionValue;
  /** 理由（書かないと作れない など） */
  error?: string;
  onChange?: (v: SectionValue) => void;
  /** 日付の欄を押したとき（日付を決める小窓を開く） */
  onPickDate?: () => void;
}

interface BodyProps {
  name: string;
  labelId: string;
  required: boolean;
  placeholder: string | undefined;
  describedBy: string | undefined;
  invalid: boolean;
}
const aria = (b: BodyProps) => ({
  "aria-labelledby": b.labelId,
  "aria-required": b.required || undefined,
  "aria-invalid": b.invalid || undefined,
  "aria-describedby": b.describedBy,
});
const replaceAt = <T,>(xs: readonly T[], i: number, x: T): T[] => xs.map((v, j) => (j === i ? x : v));
const removeAt = <T,>(xs: readonly T[], i: number): T[] => xs.filter((_, j) => j !== i);

function RemoveButton({ label, onClick }: { label: string; onClick: (() => void) | undefined }) {
  return (
    <button type="button" className="k-f4-in-remove" aria-label={label} title={label} onClick={onClick}>
      <X size={14} aria-hidden="true" />
    </button>
  );
}

function TextBody({ b, text, onChange }: { b: BodyProps; text: string; onChange: SectionInputProps["onChange"] }) {
  return (
    <textarea
      className="k-input"
      name={b.name}
      rows={3}
      placeholder={b.placeholder}
      value={text}
      readOnly={!onChange}
      onChange={(e) => onChange?.({ shape: "text", text: e.target.value })}
      {...aria(b)}
    />
  );
}

function BulletsBody({
  b,
  items,
  onChange,
}: {
  b: BodyProps;
  items: readonly string[];
  onChange: SectionInputProps["onChange"];
}) {
  const rows = items.length ? items : [""];
  return (
    <>
      <ul className="k-f4-in-list" aria-labelledby={b.labelId}>
        {rows.map((t, i) => (
          <li key={i} className="k-f4-in-row">
            <span className="k-f4-in-mark" aria-hidden="true">
              ・
            </span>
            <input
              className="k-input"
              name={`${b.name}.${i}`}
              aria-label={`${i + 1} 行目`}
              placeholder={i === 0 ? b.placeholder : undefined}
              value={t}
              readOnly={!onChange}
              onChange={(e) => onChange?.({ shape: "bullets", items: replaceAt(rows, i, e.target.value) })}
            />
            <RemoveButton
              label={`${i + 1} 行目を外す`}
              onClick={onChange && (() => onChange({ shape: "bullets", items: removeAt(rows, i) }))}
            />
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="k-f4-in-add"
        onClick={onChange && (() => onChange({ shape: "bullets", items: [...items, ""] }))}
      >
        ＋ 行を足す
      </button>
    </>
  );
}

function ChecklistBody({
  b,
  items,
  onChange,
}: {
  b: BodyProps;
  items: readonly ChecklistItem[];
  onChange: SectionInputProps["onChange"];
}) {
  const rows = items.length ? items : [{ text: "", done: false }];
  const emit = (next: readonly ChecklistItem[]) => onChange?.({ shape: "checklist", items: next });
  return (
    <>
      <ul className="k-f4-in-list" aria-labelledby={b.labelId}>
        {rows.map((it, i) => (
          <li key={i} className="k-f4-in-row" data-done={it.done}>
            <input
              type="checkbox"
              className="k-f4-in-check"
              aria-label={`${i + 1} 件目を済みにする`}
              checked={it.done}
              readOnly={!onChange}
              onChange={(e) => emit(replaceAt(rows, i, { ...it, done: e.target.checked }))}
            />
            <input
              className="k-input"
              name={`${b.name}.${i}`}
              aria-label={`${i + 1} 件目`}
              placeholder={i === 0 ? b.placeholder : undefined}
              value={it.text}
              readOnly={!onChange}
              onChange={(e) => emit(replaceAt(rows, i, { ...it, text: e.target.value }))}
            />
            <RemoveButton label={`${i + 1} 件目を外す`} onClick={onChange && (() => emit(removeAt(rows, i)))} />
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="k-f4-in-add"
        onClick={onChange && (() => emit([...items, { text: "", done: false }]))}
      >
        ＋ 項目を足す
      </button>
    </>
  );
}

function TableBody({
  b,
  columns,
  rows,
  onChange,
}: {
  b: BodyProps;
  columns: readonly string[];
  rows: readonly (readonly string[])[];
  onChange: SectionInputProps["onChange"];
}) {
  const emit = (next: readonly (readonly string[])[]) => onChange?.({ shape: "table", columns, rows: next });
  const cells = rows.length ? rows : [columns.map(() => "")];
  return (
    <div className="k-f4-in-table" role="table" aria-labelledby={b.labelId}>
      <div className="k-f4-in-tr" role="row" data-head="true">
        {columns.map((c, j) => (
          <span key={c} role="columnheader" data-num={j > 0}>
            {c}
          </span>
        ))}
        <span aria-hidden="true" />
      </div>
      {cells.map((row, i) => (
        <div key={i} className="k-f4-in-tr" role="row">
          {columns.map((c, j) => (
            <span key={c} role="cell">
              <input
                className="k-input"
                name={`${b.name}.${i}.${j}`}
                aria-label={`${i + 1} 行目の${c}`}
                inputMode={j > 0 ? "numeric" : undefined}
                data-num={j > 0}
                value={row[j] ?? ""}
                readOnly={!onChange}
                onChange={(e) => emit(replaceAt(cells, i, replaceAt(row, j, e.target.value)))}
              />
            </span>
          ))}
          <RemoveButton label={`${i + 1} 行目を外す`} onClick={onChange && (() => emit(removeAt(cells, i)))} />
        </div>
      ))}
      <div className="k-f4-in-addrow">
        <button
          type="button"
          className="k-f4-in-add"
          onClick={onChange && (() => emit([...rows, columns.map(() => "")]))}
        >
          ＋ 行を足す
        </button>
      </div>
    </div>
  );
}

function DateBody({ b, date, onPick }: { b: BodyProps; date: string | null; onPick: (() => void) | undefined }) {
  return (
    <button
      type="button"
      className="k-select-trigger k-f4-in-date"
      data-empty={!date}
      aria-haspopup="dialog"
      onClick={onPick}
      {...aria(b)}
    >
      <span>{date ? mmddWeek(date) : "日付を選ぶ"}</span>
      <span aria-hidden="true">▾</span>
    </button>
  );
}

function body(p: SectionInputProps, b: BodyProps): ReactNode {
  const v = p.value;
  if (v.shape === "text") return <TextBody b={b} text={v.text} onChange={p.onChange} />;
  if (v.shape === "bullets") return <BulletsBody b={b} items={v.items} onChange={p.onChange} />;
  if (v.shape === "checklist") return <ChecklistBody b={b} items={v.items} onChange={p.onChange} />;
  if (v.shape === "table") return <TableBody b={b} columns={v.columns} rows={v.rows} onChange={p.onChange} />;
  return <DateBody b={b} date={v.date} onPick={p.onPickDate} />;
}

/** 区画 1 つ：見出し（名前・必須の印・補足）・5 つの形の欄・理由。文書（.k-create-doc）の直下に並べる */
export function SectionInput(p: SectionInputProps) {
  const base = useId();
  const labelId = `${base}-name`;
  const errId = `${base}-err`;
  const b: BodyProps = {
    name: `sections.${p.label}`,
    labelId,
    required: p.required === true,
    placeholder: p.placeholder,
    describedBy: p.error ? errId : undefined,
    invalid: Boolean(p.error),
  };
  return (
    <Fragment>
      <h2>
        <span id={labelId}>{p.label}</span>
        {p.required ? (
          <>
            {" "}
            <b>必須</b>
          </>
        ) : null}
        {p.hint ? (
          <>
            {" "}
            <span>{p.hint}</span>
          </>
        ) : null}
      </h2>
      <div className="k-field">
        {body(p, b)}
        {p.error ? (
          <p className="k-err" id={errId}>
            {p.error}
          </p>
        ) : null}
      </div>
    </Fragment>
  );
}
