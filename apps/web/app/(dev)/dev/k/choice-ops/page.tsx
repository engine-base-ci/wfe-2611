"use client";
// ひな形の項目の小窓の丸・四角（K-1314）。開発用の置き場（(dev)/layout.tsx・本番には出ない）。tests/k/k1314-choice-f11-f12.spec.ts の的
//   ?part=kind|state|field（既定 field）で TemplateItemDialog を開いて描く。口は呼ばない（保存は何もしない・閉じても開いたまま）
import { use } from "react";
import { TemplateItemDialog } from "@/features/F12/ops2/template-item-dialog";
import { partOf } from "@/features/F12/ops2/template-edit-shape";

export default function KChoiceOpsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = use(searchParams);
  const raw = q["part"];
  const part = partOf(typeof raw === "string" ? raw : "field");
  return (
    <main className="k-root k-page" aria-labelledby="choice-ops-h">
      <h1 id="choice-ops-h">ひな形の追加項目の丸・四角（K-1314）</h1>
      <TemplateItemDialog
        open
        part={part}
        partName="追加項目"
        item={null}
        newKey="new"
        onSave={() => null}
        onClose={() => undefined}
      />
    </main>
  );
}
