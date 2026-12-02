"use client";
// お知らせを書く面の丸・四角（K-1314）。開発用の置き場（(dev)/layout.tsx・本番には出ない）。tests/k/k1314-choice-f11-f12.spec.ts の的
//   置き場の f12-ops2 は NoticeNewPage を live 無しで描き NoticeWriteView を描かないので、ここで空のフォームの NoticeWriteView を描く。
//   誰に＝全員なのでプランと組の四角は押せない形で出る。口は呼ばない（下書き・出すは何もしない）
import { useState } from "react";
import { emptyForm, PLAN_KEYS, PLAN_LABEL } from "@/features/F12/ops2/notice-form";
import { NoticeWriteView } from "@/features/F12/ops2/notice-write-view";

const PLANS = PLAN_KEYS.map((v) => ({ value: v, label: PLAN_LABEL[v]! }));
const WORKSPACES = [{ id: "ws-1", name: "見本の組" }];

export default function KChoiceNoticePage() {
  const [form, setForm] = useState(emptyForm);
  return (
    <main className="k-root k-page" aria-labelledby="choice-notice-h">
      <h1 id="choice-notice-h">お知らせを書く面の丸・四角（K-1314）</h1>
      <NoticeWriteView
        form={form}
        onForm={setForm}
        plans={PLANS}
        workspaces={WORKSPACES}
        onDraft={() => undefined}
        publishLabel="出す"
      />
    </main>
  );
}
