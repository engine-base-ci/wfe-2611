"use client";
// 項目を足す・直す小窓の中の欄（段 5・K-450・K-451 の下絵）。① 機械のときだけ判定の型と、型ごとの設定値の欄が出る。
//   型を選ぶ前は欄が増えない。② ③ のときは判定のしかたの字だけ。誤りは欄ごと（title・judgeType・params の鍵）。
import type { ChangeEvent } from "react";
import { Select, TextField } from "@/components/k";
import {
  PARAM_FIELDS,
  SPEC_JUDGE_AI,
  SPEC_JUDGE_HUMAN,
  SPEC_JUDGE_TYPES,
  SPEC_KIND_HELP,
  SPEC_KIND_LABEL,
  type JudgeTypeOption,
  type ParamField,
  type SpecDraft,
  type SpecDraftErrors,
  type SpecKind,
} from "./spec-types";
import "./test-spec.css";

export interface SpecFieldsProps {
  draft: SpecDraft;
  errors?: SpecDraftErrors;
  /** 口の meta.judge_types（無ければ 8 つの既定） */
  judgeTypes?: readonly JudgeTypeOption[];
  /** 型の key → 設定値の欄（無ければ既定の表） */
  paramFields?: Readonly<Record<string, readonly ParamField[]>>;
  onChange?: (next: SpecDraft) => void;
}

function ParamInput({
  f,
  value,
  error,
  first,
  onChange,
}: {
  f: ParamField;
  value: string;
  error?: string | undefined;
  /** 同じ「どちらか 1 つ」の組の先頭（説明を出す） */
  first: boolean;
  onChange?: ((v: string) => void) | undefined;
}) {
  if (f.kind === "choice") {
    return (
      <Select
        label={f.label}
        name={`spec-param-${f.key}`}
        value={value || null}
        placeholder="選ぶ"
        options={(f.options ?? []).map((o) => ({ value: o.value, label: o.label }))}
        error={error}
        onValueChange={(v) => onChange?.(v ?? "")}
      />
    );
  }
  return (
    <TextField
      label={f.label}
      name={`spec-param-${f.key}`}
      type={f.kind === "text" ? "text" : f.kind}
      {...(f.kind === "number" ? { inputMode: "numeric" as const } : {})}
      value={value}
      error={error}
      {...(f.placeholder ? { placeholder: f.placeholder } : {})}
      {...(f.anyOf && first ? { description: f.anyOf } : {})}
      {...(onChange
        ? { onChange: (e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value) }
        : { readOnly: true })}
    />
  );
}

/** 項目を足す・直す小窓の中身（点検の小窓の「自分で項目を足す」も同じ形を使う） */
export function SpecFields({
  draft,
  errors = {},
  judgeTypes = SPEC_JUDGE_TYPES,
  paramFields = PARAM_FIELDS,
  onChange,
}: SpecFieldsProps) {
  const set = (patch: Partial<SpecDraft>): void => onChange?.({ ...draft, ...patch });
  const fields = draft.kind === "machine" ? (paramFields[draft.judgeType] ?? []) : [];
  const pickType = (key: string): void => {
    const target = draft.params.target;
    const keep: Record<string, string> = target ? { target } : {};
    set({ judgeType: key, params: keep });
  };
  return (
    <div className="k-dialog-stack">
      <TextField
        label="確認すること"
        name="spec-title"
        required
        value={draft.title}
        error={errors.title}
        placeholder="例：振込先が正しい"
        {...(onChange
          ? { onChange: (e: ChangeEvent<HTMLInputElement>) => set({ title: e.target.value }) }
          : { readOnly: true })}
      />
      <Select
        label="種類"
        name="spec-kind"
        value={draft.kind}
        options={(Object.keys(SPEC_KIND_LABEL) as SpecKind[]).map((k) => ({ value: k, label: SPEC_KIND_LABEL[k] }))}
        description={SPEC_KIND_HELP}
        onValueChange={(v) => {
          if (v) set({ kind: v as SpecKind });
        }}
      />
      {draft.kind === "machine" ? (
        <Select
          label="判定の型"
          name="spec-judge-type"
          value={draft.judgeType || null}
          placeholder="選ぶ"
          options={judgeTypes.map((t) => ({ value: t.key, label: t.label }))}
          error={errors.judgeType}
          description="決めておかないと、抜けの点検で「判定の型が無い」と出ます"
          onValueChange={(v) => pickType(v ?? "")}
        />
      ) : (
        <p className="k-f4-spec-note">{draft.kind === "ai" ? SPEC_JUDGE_AI : SPEC_JUDGE_HUMAN}</p>
      )}
      {fields.map((f, i) => (
        <ParamInput
          key={`${draft.judgeType}-${f.key}`}
          f={f}
          value={draft.params[f.key] ?? ""}
          error={errors.params?.[f.key]}
          first={!fields.slice(0, i).some((p) => p.anyOf === f.anyOf)}
          onChange={onChange ? (v) => set({ params: { ...draft.params, [f.key]: v } }) : undefined}
        />
      ))}
    </div>
  );
}
