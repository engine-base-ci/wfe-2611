"use client";
// 消す前の確認の小窓 2 つ（F7・段 8・A116）。口とはまだつながず、値と押した結果を props で受けて描くだけ。
//   DeletePreview … 子・孫が無いチケット（キャンバス TdDelete）。DeleteChildrenDialog … 子・孫がいる親（3 択・D-125.62・字は案）。
//   口が断ったときは小窓の上の橙の箱（権限が無い・同時に直された。書いた理由は消さない）。消せない人には「消す」を押せない形で出す
import { Button, Callout, Dialog, NoticeBox } from "@/components/k";
import { DeleteBody, type ChildChoice, type DeletePreviewData } from "./delete-body";
import "./delete.css";

const noop = () => undefined;

interface Common {
  open: boolean;
  data: DeletePreviewData;
  reason: string;
  /** 口が断った・失敗した（書いた中身は消さない） */
  notice?: string | undefined;
  busy?: boolean;
  onReasonChange?: ((v: string) => void) | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  onConfirm?: (() => void) | undefined;
}

function Actions({
  busy,
  disabled,
  onCancel,
  onConfirm,
}: {
  busy: boolean;
  disabled: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <>
      <Button variant="outlined" disabled={busy} onClick={onCancel}>
        やめる
      </Button>
      <Button
        variant="danger"
        loading={busy}
        {...(disabled ? { "aria-disabled": true, tabIndex: -1 } : { onClick: onConfirm })}
      >
        消す
      </Button>
    </>
  );
}

/** 消す前の確認（子・孫が無いとき） */
export function DeletePreview({
  open,
  data,
  reason,
  notice,
  busy = false,
  onReasonChange,
  onOpenChange,
  onConfirm,
}: Common) {
  return (
    <Dialog
      title="このチケットを消しますか"
      open={open}
      onOpenChange={(o) => onOpenChange?.(o)}
      target={`${data.number} ${data.title}`}
      actions={
        <Actions busy={busy} disabled={false} onCancel={() => onOpenChange?.(false)} onConfirm={onConfirm ?? noop} />
      }
    >
      <div className="k-dialog-stack">
        {notice ? <NoticeBox tone="warn">{notice}</NoticeBox> : null}
        <DeleteBody data={data} reason={reason} onReasonChange={onReasonChange} />
      </div>
    </Dialog>
  );
}

const CHOICES: readonly { key: ChildChoice; label: string; sub: (d: DeletePreviewData) => string }[] = [
  {
    key: "move",
    label: "別の親へ移す",
    sub: (d) =>
      `子チケット ${d.children} 件${d.grandchildren ? `・孫 ${d.grandchildren} 件` : ""}を、選んだ親の下へ移します`,
  },
  {
    key: "cascade",
    label: "一緒に消す",
    sub: (d) => `子チケット ${d.children} 件${d.grandchildren ? `・孫 ${d.grandchildren} 件` : ""}も一緒に消えます`,
  },
  {
    key: "detach",
    label: "親を外して単体にする",
    sub: (d) => `子チケット ${d.children} 件は親なしのチケットとして残ります。孫は子の下のままです`,
  },
];

export interface DeleteChildrenProps extends Common {
  choice: ChildChoice;
  /** 「別の親へ移す」で選んだ親（本番は F4 の親を決める小窓で選ぶ） */
  parent?: { number: string; title: string } | undefined;
  /** 移す先を選んでいないときの赤い字 */
  parentError?: string | undefined;
  onChoice?: ((c: ChildChoice) => void) | undefined;
  onPickParent?: (() => void) | undefined;
}

/** 子・孫がいる親を消す（別の親へ移す・一緒に消す・親を外して単体にする を選ぶ段） */
export function DeleteChildrenDialog({
  open,
  data,
  choice,
  parent,
  parentError,
  reason,
  notice,
  busy = false,
  onChoice,
  onPickParent,
  onReasonChange,
  onOpenChange,
  onConfirm,
}: DeleteChildrenProps) {
  const parentLabel = parent ? `${parent.number} ${parent.title}` : undefined;
  const needParent = choice === "move" && !parent;
  return (
    <Dialog
      title="このチケットを消しますか"
      open={open}
      onOpenChange={(o) => onOpenChange?.(o)}
      target={`${data.number} ${data.title}`}
      actions={
        <Actions
          busy={busy}
          disabled={needParent}
          onCancel={() => onOpenChange?.(false)}
          onConfirm={onConfirm ?? noop}
        />
      }
    >
      <div className="k-dialog-stack">
        {notice ? <NoticeBox tone="warn">{notice}</NoticeBox> : null}
        <Callout tone="info">
          {`このチケットには子チケット ${data.children} 件${data.grandchildren ? `・孫 ${data.grandchildren} 件` : ""}があります。どう扱うか選んでください`}
        </Callout>
        <fieldset className="k-dialog-group k-f7-del-choices">
          <legend>子・孫の扱い</legend>
          {CHOICES.map((c) => (
            <label key={c.key} className="k-dialog-check k-f7-del-choice">
              <input type="radio" name="del-children" checked={choice === c.key} onChange={() => onChoice?.(c.key)} />
              <span className="k-f7-del-choice-text">
                <b>{c.label}</b>
                <span className="k-f7-del-sub">{c.sub(data)}</span>
                {c.key === "move" && choice === "move" ? (
                  <span className="k-f7-del-parent">
                    <span>{parentLabel ? `移す先：${parentLabel}` : "移す先：まだ選んでいません"}</span>
                    <Button variant="ghost" size="sm" onClick={onPickParent}>
                      {parent ? "変える" : "選ぶ"}
                    </Button>
                  </span>
                ) : null}
              </span>
            </label>
          ))}
        </fieldset>
        {parentError ? (
          <p className="k-err" role="alert">
            {parentError}
          </p>
        ) : null}
        <DeleteBody data={data} choice={choice} parent={parentLabel} reason={reason} onReasonChange={onReasonChange} />
      </div>
    </Dialog>
  );
}
