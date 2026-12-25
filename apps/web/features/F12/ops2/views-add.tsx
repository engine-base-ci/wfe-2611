// 配るもの › プラン の［プランを足す］の小窓（DEV-18・K-1932・D-192.18）。値を受け取って描くだけ（口は呼ばない）。
//   ［ひな形を足す］［操作を上げる］は出さない決め（D-192.19・D-192.20・K-1933）なので、小窓も持たない。
import { Fingerprint } from "lucide-react";
import { Button, Callout, Dialog, TextArea, TextField } from "@/components/k";
import "@/features/F12/ops/ops.css";

const noop = () => undefined;

interface AddDialogProps {
  onClose?: () => void;
  onSubmit?: () => void;
  busy?: boolean;
  error?: string | null;
}
function Actions({ label, onClose, onSubmit, busy }: { label: string } & Required<Omit<AddDialogProps, "error">>) {
  return (
    <>
      <Button variant="outlined" onClick={onClose}>
        やめる
      </Button>
      <Button icon={<Fingerprint size={14} />} loading={busy} onClick={onSubmit}>
        {label}
      </Button>
    </>
  );
}
const Failed = ({ error }: { error?: string | null | undefined }) =>
  error ? <Callout tone="danger">{error}</Callout> : null;

/** プランを足す：新しいプランの案を作る。今あるプランを変えるときと同じく、別の人が決めてから出る */
export function PlanAddDialog({ onClose = noop, onSubmit = noop, busy = false, error }: AddDialogProps = {}) {
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="connect"
      title="プランを足す"
      actions={<Actions label="案として出す" onClose={onClose} onSubmit={onSubmit} busy={busy} />}
    >
      <div className="k-op-form">
        <TextField
          label="名前"
          name="name"
          maxLength={40}
          defaultValue="スタート"
          description="顧客の画面と請求書に出る"
        />
        <TextField label="月の値段（税別・円）" name="price_monthly" inputMode="numeric" defaultValue="8000" />
        <TextField label="人数の上限" name="member_limit" inputMode="numeric" defaultValue="5" />
        <TextField
          label="お試しの日数"
          name="trial_days"
          inputMode="numeric"
          defaultValue="14"
          description="0 ならお試しなし"
        />
        <TextArea label="理由" name="reason" rows={2} defaultValue="無料とチームの間の、少人数向けのプランを足す" />
        <Callout tone="info">
          足すのは案です。別の運営の人が決めると、顧客の「プランを変える」に出ます。出す前に本人確認を取り直します（パスキー）
        </Callout>
        <Failed error={error} />
      </div>
    </Dialog>
  );
}
