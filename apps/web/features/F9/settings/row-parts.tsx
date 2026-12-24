"use client";
// チケットの設定の並びの行が共通に使う組み立て（K-1426 で出した・状態 views.tsx・優先度 priority-panel.tsx・マイルストーン milestone-panel.tsx が読む）：
//   直す行の外枠（下絵の見た目だけの MockEditRow・値と動きを持つ EditRowForm）・並びの下の「〜を足す」（AddRowButton）
import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/k";

/** 直す行（下絵＝値と動きを渡さない呼び方）：欄の下に押しても何もしない［やめる］［保存する］ */
export function MockEditRow({ children }: { children: ReactNode }) {
  return (
    <div className="k-f9s-stage-edit">
      {children}
      <div className="k-f9s-acts">
        <Button variant="outlined">やめる</Button>
        <Button>保存する</Button>
      </div>
    </div>
  );
}

/** 直す行（値と動きを持つ）：Enter で送ると、保存できるときだけ onSave */
export function EditRowForm({
  label,
  canSave,
  onSave,
  children,
}: {
  /** 読み上げの名前（「状態「…」を直す」など） */
  label: string;
  canSave: boolean;
  onSave: () => void;
  children: ReactNode;
}) {
  return (
    <form
      className="k-f9s-stage-edit"
      aria-label={label}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) onSave();
      }}
    >
      {children}
    </form>
  );
}

/** 並びの下の「〜を足す」：上限に達したら押せない形（訳は title）・onAdd が無い呼び方（下絵）は押しても何もしない */
export function AddRowButton({
  label,
  full,
  fullTitle,
  onAdd,
}: {
  label: string;
  full: boolean;
  fullTitle: string;
  onAdd?: (() => void) | undefined;
}) {
  return (
    <div>
      <Button
        variant="outlined"
        size="sm"
        icon={<Plus size={14} />}
        {...(full ? { "aria-disabled": true, title: fullTitle } : onAdd ? { onClick: onAdd } : {})}
      >
        {label}
      </Button>
    </div>
  );
}
