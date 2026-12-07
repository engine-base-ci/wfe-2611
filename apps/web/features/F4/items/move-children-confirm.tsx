"use client";
// 子のあるチケットをほかのグループへ移すときの確かめの小窓（K-1501・answer=2914417f515d・answer=391710f74fb2・D-128.214）。
//   共通の Confirm（tone primary・主ボタン「移す」）に共通の RadioGroup（見出し「移し方」・size="sm"）を入れる。正の絵は v104-notion-move-children。
//   丸は「子も一緒に移す」（with）・「このチケットだけ移す」（only）。開くたびにどちらも選ばない形から始め、選ぶまで「移す」は押せない。
//   「やめる」・Esc は onCancel（答えを待つ間は Confirm が閉じさせない）。送るのは呼び手（kind-group-fields.tsx の GroupField）
import { useState, type ReactNode } from "react";
import { Confirm, Radio, RadioGroup, type ConfirmProps } from "@/components/k";

export type MoveMode = "with" | "only";

const isMode = (v: string): v is MoveMode => v === "with" || v === "only";

export interface MoveChildrenConfirmProps {
  open: boolean;
  /** 見える直接の子の数（詳細の child_count） */
  count: number;
  /** 答えを待っている間 */
  busy: boolean;
  onPick: (mode: MoveMode) => void;
  onCancel: () => void;
  /** 閉じた後に焦点を戻す所（グループの欄。開く前の焦点は選ぶ欄の項目で、閉じた時には無い） */
  finalFocus?: ConfirmProps["finalFocus"];
}

export function MoveChildrenConfirm({
  open,
  count,
  busy,
  onPick,
  onCancel,
  finalFocus,
}: MoveChildrenConfirmProps): ReactNode {
  const [mode, setMode] = useState<MoveMode | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  // 開き直したら前に選んだ物を残さない（描く途中で前の値から直す）
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setMode(null);
  }
  return (
    <Confirm
      title={`子のチケットが ${count} 件あります。どう移しますか？`}
      confirmLabel="移す"
      tone="primary"
      open={open}
      onOpenChange={(o) => {
        if (!o) onCancel();
      }}
      onConfirm={() => {
        if (mode) onPick(mode);
      }}
      busy={busy}
      confirmDisabled={mode === null}
      {...(finalFocus === undefined ? {} : { finalFocus })}
    >
      <RadioGroup
        legend="移し方"
        name="move-children"
        size="sm"
        value={mode ?? ""}
        onValueChange={(v) => {
          if (isMode(v)) setMode(v);
        }}
      >
        <Radio value="with">子も一緒に移す</Radio>
        <Radio value="only">このチケットだけ移す</Radio>
      </RadioGroup>
    </Confirm>
  );
}
