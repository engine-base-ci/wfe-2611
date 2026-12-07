"use client";
// 会社の項目の丸・四角の見本（K-1310・開発用）。会社の項目の入力（CustomInput）の「複数選ぶ」（選択肢 2 つ）と「チェック」と、
//   色の無い文書の読む形（DocView）の実施事項 2 行を描く（置き場のどの状態にも色の無い文書の実施事項が出ないため）。
//   印と字のずれを tests/k/k1310-choice-f4-doc.spec.ts（K1310-UI-002）が測る。値は頁の状態で持つ・口は呼ばない
import { useState } from "react";
import type { Doc } from "@kaname/contracts";
import { CustomInput } from "@/features/F4/items/custom-input";
import type { FieldValue, TicketField } from "@/features/F4/items/field-values";
import { DocView } from "@/features/F4/doc/editor/doc-view";
import "@/features/F4/doc/doc.css";

const MULTI: TicketField = {
  id: "choice-f4-multi",
  name: "送る書類",
  field_type: "multi_select",
  required: false,
  description: null,
  options: [
    { id: "estimate", name: "見積", position: 0 },
    { id: "invoice", name: "請求", position: 1 },
  ],
  position: 0,
};

const CHECK: TicketField = {
  id: "choice-f4-check",
  name: "社内の確認",
  field_type: "check",
  required: false,
  description: "社内で確認した",
  options: [],
  position: 1,
};

const task = (text: string) => ({
  type: "taskItem",
  attrs: { checked: false },
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
/** 色の印を付けない文書（tiptap でなく doc-view.tsx の TaskItem で描かれる） */
const DOC = {
  type: "doc",
  content: [{ type: "taskList", content: [task("見積を送った"), task("請求書を控えた")] }],
} as unknown as Doc;

export default function ChoiceF4Page() {
  const [multi, setMulti] = useState<FieldValue>([]);
  const [check, setCheck] = useState<FieldValue>(false);
  return (
    <main className="k-root k-page" aria-labelledby="choice-f4-h">
      <h1 id="choice-f4-h">会社の項目の丸・四角（K-1310）</h1>
      <form className="k-f4d-page" noValidate onSubmit={(e) => e.preventDefault()}>
        <CustomInput field={MULTI} value={multi} onChange={setMulti} />
        <CustomInput field={CHECK} value={check} onChange={setCheck} />
        <DocView doc={DOC} ariaLabel="文書の実施事項（見本）" />
      </form>
    </main>
  );
}
