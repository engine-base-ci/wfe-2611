// 配るものを足す小窓の下絵（DEV-18・K-1932）：プランを足す・ひな形を足す・操作を上げる。値を受け取って描くだけ（口は呼ばない）。
//   3 つとも書く口がまだ無い（契約と migration を足す・決める人の承認 2026-12-26）。形を決める人が見てから口を作り、この部品をそのまま本体に使う。
//   頁のボタン（プランを足す・ひな形を足す・操作を上げる）は、口ができるまで押せない形のまま。
import { Fingerprint } from "lucide-react";
import { Button, Callout, Dialog, Select, TextArea, TextField } from "@/components/k";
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

/** ひな形を足す：名前と、元にする中身を決めて作る。作ったら中身を直す頁へ移り、そこから最初の版を出す */
export function TemplateAddDialog({ onClose = noop, onSubmit = noop, busy = false, error }: AddDialogProps = {}) {
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="connect"
      title="ひな形を足す"
      actions={<Actions label="作って中身を直す" onClose={onClose} onSubmit={onSubmit} busy={busy} />}
    >
      <div className="k-op-form">
        <TextField label="名前" name="name" maxLength={40} defaultValue="節目" />
        <TextField label="ひとこと" name="summary" maxLength={80} defaultValue="節目の名前と色の既定" />
        <Select
          label="元にする中身"
          name="base"
          defaultValue="empty"
          description="今あるひな形を写して直すか、空から作る"
          options={[
            { value: "empty", label: "空から作る" },
            { value: "kind", label: "「種別」を写す" },
            { value: "stage", label: "「状態」を写す" },
            { value: "field", label: "「項目」を写す" },
          ]}
        />
        <Callout tone="info">
          作っただけでは顧客に出ません。中身を直してから最初の版を出すと、新しく入るワークスペースが使います
        </Callout>
        <Failed error={error} />
      </div>
    </Dialog>
  );
}

/** 操作を上げる：名前・種類・説明・版の字。検査が通るまで顧客には出ない */
export function OperationAddDialog({ onClose = noop, onSubmit = noop, busy = false, error }: AddDialogProps = {}) {
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="connect"
      title="操作を上げる"
      actions={<Actions label="上げる" onClose={onClose} onSubmit={onSubmit} busy={busy} />}
    >
      <div className="k-op-form">
        <TextField label="名前" name="name" maxLength={40} defaultValue="表計算に書き込む" />
        <Select
          label="種類"
          name="kind"
          defaultValue="api"
          options={[
            { value: "browser", label: "ブラウザで動かす" },
            { value: "mcp", label: "MCP でつなぐ" },
            { value: "api", label: "API を呼ぶ" },
          ]}
        />
        <TextArea
          label="説明"
          name="description"
          rows={2}
          defaultValue="決めた表の決めた列に、1 行ずつ書き足す"
          description="顧客にはこの説明と欄だけが見える（中の作りは見えない）"
        />
        <TextField label="版の字" name="version_label" maxLength={20} defaultValue="v1.0" />
        <Callout tone="info">
          上げた操作は、検査が通るまで顧客には出ません。上げる前に本人確認を取り直します（パスキー）
        </Callout>
        <Failed error={error} />
      </div>
    </Dialog>
  );
}
