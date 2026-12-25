"use client";
// ひな形の新しい版の 1 つを直す・足す小窓（K-1111）。種別＝名前・色・本文のひな形／状態＝名前・色／項目＝名前・必須・説明（足すときだけ種類）。
//   ［保存する］は直し（Edits）に入れるだけで口は呼ばない。入れられないとき（名前が空・種別は 10 まで）は小窓を閉じず中身を残し、小窓の中に赤字を出す。
//   段 10 の部品（TextField・Select・DocEditor）を使う。色の選びは共通の ColorPick（契約の 16 色・K-1625）。
//   小窓の中身の下絵は無い（仮・下絵が来たら字と並びだけを合わせる）
import { useState } from "react";
import { COLOR_NAMES, toColorKey, type ColorKey, type Doc } from "@kaname/contracts";
import { Button, Checkbox, ColorPick, Dialog, NoticeBox, Select, TextArea, TextField, colorOf } from "@/components/k";
import { DocEditor } from "@/features/F4/doc/editor";
import "@/features/F9/settings/settings.css";
import type { Part, TemplateItem } from "./template-edit-shape";

/** 色の名前（契約の COLOR_NAMES。無い・16 の外は「—」） */
export const toneName = (key: string | undefined): string => {
  const known = toColorKey(key);
  return known ? COLOR_NAMES[known] : "—";
};

/** 項目の種類（段 10 の 7 つと金額・K-1010 の契約の字と画面の字・金額は answer=6280a4739b6e） */
export const FIELD_TYPES: readonly { key: string; name: string }[] = [
  { key: "short_text", name: "1 行" },
  { key: "long_text", name: "複数行" },
  { key: "number", name: "数" },
  { key: "money", name: "金額" },
  { key: "date", name: "日付" },
  { key: "select", name: "1 つ選ぶ" },
  { key: "multi_select", name: "複数選ぶ" },
  { key: "check", name: "チェック" },
];
export const fieldTypeName = (key: string | undefined): string => FIELD_TYPES.find((t) => t.key === key)?.name ?? "—";

/** 足すときの初めの色 */
const NEW_COLOR: ColorKey = "indigo";
const NAME_MAX = 40;
const DESC_MAX = 200;
const NAME_INVALID = `名前を 1〜${NAME_MAX} 字で入れてください`; // （仮）
const DESC_INVALID = `説明は ${DESC_MAX} 字までです`; // （仮）
const EMPTY_DOC: Doc = { type: "doc", content: [{ type: "paragraph" }] } as Doc;
const isDoc = (v: unknown): v is Doc =>
  v !== null &&
  typeof v === "object" &&
  (v as { type?: unknown }).type === "doc" &&
  Array.isArray((v as { content?: unknown }).content);

export interface TemplateItemDialogProps {
  open: boolean;
  part: Part;
  partName: string;
  /** 直す物（無ければ足す） */
  item: TemplateItem | null;
  /** 足すときの鍵（足した物の key） */
  newKey: string;
  /** 直しに入れる。入れられなければ小窓の中に出す字を返す（入れたら null） */
  onSave: (item: TemplateItem) => string | null;
  onClose: () => void;
}

/** 開くたびに中身を作り直す（key を変えて渡す） */
export function TemplateItemDialog(p: TemplateItemDialogProps) {
  const base = p.item;
  const [name, setName] = useState(base?.name ?? "");
  const [tone, setTone] = useState<ColorKey>(base ? colorOf(base) : NEW_COLOR);
  const [doc, setDoc] = useState<Doc | null>(isDoc(base?.body_template) ? base.body_template : null);
  const [fieldType, setFieldType] = useState(base?.field_type ?? FIELD_TYPES[0]!.key);
  const [required, setRequired] = useState(base?.required ?? false);
  const [desc, setDesc] = useState(base?.description ?? "");
  const [nameError, setNameError] = useState<string | null>(null);
  const [descError, setDescError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const adding = base === null;
  const title = adding ? `${p.partName}を足す` : `${p.partName}「${base.name}」を直す`;

  const itemOf = (n: string): TemplateItem => {
    const key = base?.key ?? p.newKey;
    if (p.part === "kind")
      return { ...base, key, name: n, color_key: tone, body_template: doc ?? base?.body_template ?? null };
    if (p.part === "state") return { ...base, key, name: n, color_key: tone };
    return {
      options: [],
      kind_keys: [],
      ...base,
      key,
      name: n,
      field_type: base?.field_type ?? fieldType,
      required,
      description: desc,
    };
  };
  const submit = () => {
    const n = name.trim();
    const badName = n.length < 1 || n.length > NAME_MAX;
    const badDesc = p.part === "field" && desc.length > DESC_MAX;
    setNameError(badName ? NAME_INVALID : null);
    setDescError(badDesc ? DESC_INVALID : null);
    if (badName || badDesc) return;
    setNotice(p.onSave(itemOf(n)));
  };

  return (
    <Dialog
      open={p.open}
      onOpenChange={(o) => (o ? undefined : p.onClose())}
      title={title}
      actions={
        <>
          <Button variant="outlined" onClick={p.onClose}>
            やめる
          </Button>
          <Button onClick={submit}>保存する</Button>
        </>
      }
    >
      <form
        className="k-dialog-stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {notice ? (
          <div role="alert">
            <NoticeBox>{notice}</NoticeBox>
          </div>
        ) : null}
        <TextField
          label="名前"
          name="template_item_name"
          value={name}
          required
          maxLength={NAME_MAX}
          error={nameError}
          onChange={(e) => setName(e.target.value)}
        />
        {p.part !== "field" ? (
          <ColorPick
            role="radiogroup"
            value={tone}
            name="template_item_tone"
            lookOf={(color) => ({ kind: p.part === "kind" ? "kind" : "stage", name, color })}
            onChange={setTone}
          />
        ) : null}
        {p.part === "kind" ? (
          <div className="k-field">
            <p className="k-label">本文のひな形</p>
            <DocEditor doc={doc ?? EMPTY_DOC} onChange={setDoc} ariaLabel="本文のひな形の中身" />
          </div>
        ) : null}
        {p.part === "field" && adding ? (
          <Select
            label="種類"
            name="template_item_type"
            options={FIELD_TYPES.map((t) => ({ value: t.key, label: t.name }))}
            value={fieldType}
            onValueChange={(v) => setFieldType(v ?? FIELD_TYPES[0]!.key)}
          />
        ) : null}
        {p.part === "field" ? (
          <>
            <Checkbox
              className="k-f9s-check"
              checked={required}
              onChange={(e) => setRequired(e.target.checked)}
              data-choice="f12-template-item"
            >
              必須
            </Checkbox>
            <TextArea
              label="説明"
              name="template_item_desc"
              value={desc}
              error={descError}
              onChange={(e) => setDesc(e.target.value)}
            />
          </>
        ) : null}
      </form>
    </Dialog>
  );
}
