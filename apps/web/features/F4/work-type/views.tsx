"use client";
// 業務の型（K-445・段 5 の下絵・部品先行）。値と押したときの関数を受け取って描くだけで、口は呼ばない。
//   決め（代表に聞くことのおすすめ）：候補が 0 ＝「使える型がまだありません。このまま作れます」／1 ＝ 自動で入る（承認までは変えられる）／
//   複数 ＝ 選ぶ小窓（親の小窓と同じ検索の形・出どころと使った回数の字）。「スキル」「ひな形」の言葉は画面に出さない（型は名前だけ）
import { useId } from "react";
import { Button, Dialog } from "@/components/k";
import { PickList, PickSearch, type PickItem } from "../parent/views";
import "./work-type.css";

export interface WorkTypeOption {
  id: string;
  /** 型の名前（「請求書を作る」） */
  name: string;
  /** 版（「v3」） */
  version: string;
  /** 出どころ（ワークスペース・自分） */
  origin: string;
  /** 使った回数 */
  uses: number;
}

export type WorkTypeState =
  /** 候補が 1 つで自動で入った */
  | { kind: "auto"; option: WorkTypeOption }
  /** 候補が複数で、まだ選んでいない（count ＝ 候補の数） */
  | { kind: "pick"; count: number }
  /** 選んだ */
  | { kind: "picked"; option: WorkTypeOption }
  /** 使える型が無い */
  | { kind: "none" };

const labelOf = (o: WorkTypeOption): string => `${o.name} ${o.version}`;

function Value({
  state,
  onOpen,
  labelId,
}: {
  state: WorkTypeState;
  onOpen: (() => void) | undefined;
  labelId: string;
}) {
  if (state.kind === "pick")
    return (
      <button
        type="button"
        className="k-select-trigger k-f4-wt-pick"
        aria-haspopup="dialog"
        aria-labelledby={labelId}
        onClick={onOpen}
      >
        <span>{`選んでください（候補 ${state.count}）`}</span>
        <span aria-hidden="true">▾</span>
      </button>
    );
  if (state.kind === "none") return <span className="k-f4-wt-note">使える型がまだありません。このまま作れます</span>;
  return (
    <span className="k-f4-wt-value">
      <span className="k-f4-wt-name">{labelOf(state.option)}</span>
      {state.kind === "auto" ? <span className="k-f4-wt-note">自動で入りました。承認までは変えられます</span> : null}
      {state.kind === "picked" ? (
        <button type="button" className="k-f4-wt-again" onClick={onOpen}>
          選び直す
        </button>
      ) : null}
    </span>
  );
}

/** 作る面の振り分けの行の「業務の型」の欄 */
export function WorkTypeField({ state, onOpen }: { state: WorkTypeState; onOpen?: () => void }) {
  const id = useId();
  return (
    <div className="k-create-assign-row">
      <div className="k-field">
        <span className="k-label" id={`${id}-l`}>
          業務の型
        </span>
        <Value state={state} onOpen={onOpen} labelId={`${id}-l`} />
      </div>
    </div>
  );
}

export interface WorkTypeDialogProps {
  open: boolean;
  query: string;
  options: readonly WorkTypeOption[];
  /** 選んでいる型の id */
  selectedId: string | null;
  onQuery?: (v: string) => void;
  onPick?: (id: string) => void;
  onClose?: () => void;
  onConfirm?: () => void;
}

export function WorkTypeDialog(p: WorkTypeDialogProps) {
  const items: PickItem[] = p.options.map((o) => ({
    id: o.id,
    lead: o.origin,
    title: labelOf(o),
    meta: `使った回数 ${o.uses} 回`,
    selected: o.id === p.selectedId,
  }));
  return (
    <Dialog
      title="業務の型を選ぶ"
      description="使える型が複数あります。このチケットに使う型を 1 つ選んでください"
      open={p.open}
      onOpenChange={(o) => (o ? undefined : p.onClose?.())}
      actions={
        <>
          <Button variant="outlined" onClick={p.onClose}>
            やめる
          </Button>
          <Button disabled={p.selectedId === null} onClick={p.onConfirm}>
            この型にする
          </Button>
        </>
      }
    >
      <div className="k-dialog-stack">
        <PickSearch label="型の名前で探す" value={p.query} onChange={p.onQuery} />
        <PickList label="業務の型の候補" items={items} onPick={p.onPick} />
      </div>
    </Dialog>
  );
}
