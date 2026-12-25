"use client";
// 所属を外す 2 つの小窓（K-1702・T-67）。主でないグループは確かめだけ、主のグループは次の主を選んでから外す（主は必ず 1 つ）。値は props で受けて描くだけ
import { Button, Confirm, Dialog, KSelect, NoticeBox } from "@/components/k";
import "./member.css";

const NOTE = "担当しているチケットはそのまま持ち、引き続き見られます";

interface CommonProps {
  open: boolean;
  /** 人の名前 */
  name: string;
  /** 外すグループの名前 */
  group: string;
  /** 外した後に見える範囲の 1 文（belong-body.ts の removeEffect） */
  effect: string;
  busy?: boolean;
  error?: string | null;
  onCancel?: () => void;
  onSubmit?: () => void;
}

export function RemoveGroupConfirm({
  open,
  name,
  group,
  effect,
  busy = false,
  error,
  onCancel,
  onSubmit,
}: CommonProps) {
  return (
    <Confirm
      open={open}
      title={`${name} さんを ${group} から外しますか`}
      description={`${effect}。${NOTE}。ほかのグループはそのままです`}
      confirmLabel="本人確認して外す"
      busy={busy}
      onOpenChange={(o) => (o ? undefined : onCancel?.())}
      onConfirm={() => onSubmit?.()}
    >
      {error ? <NoticeBox>{error}</NoticeBox> : null}
    </Confirm>
  );
}

export function RemoveMainDialog({
  open,
  name,
  group,
  effect,
  busy = false,
  error,
  onCancel,
  onSubmit,
  next,
  options,
  onNext,
}: CommonProps & {
  /** 次の主のグループの id と選び肢 */
  next: string;
  options: readonly { value: string; label: string }[];
  onNext?: (id: string) => void;
}) {
  return (
    <Dialog
      open={open}
      title={`${group} から外す`}
      subtitle={`${name} の主のグループです。次の主を選ぶと外せます`}
      onOpenChange={(o) => (o || busy ? undefined : onCancel?.())}
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={onCancel}>
            やめる
          </Button>
          <Button variant="danger" loading={busy} onClick={onSubmit}>
            本人確認して外す
          </Button>
        </>
      }
    >
      <div className="k-dialog-stack">
        {error ? <NoticeBox>{error}</NoticeBox> : null}
        <KSelect
          label="次の主のグループ"
          name="next-main"
          value={next}
          options={options.map((o) => ({ ...o, look: { kind: "plain", name: o.label } as const }))}
          disabled={busy}
          onChange={(v) => (v ? onNext?.(v) : undefined)}
        />
        <p className="k-f10d-sub">{`${effect}。${NOTE}`}</p>
      </div>
    </Dialog>
  );
}
