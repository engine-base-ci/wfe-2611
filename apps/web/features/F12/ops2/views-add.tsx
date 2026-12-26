// 配るもの › プラン の［プランを足す］の小窓（DEV-18・K-1932・K-1935・D-192.18）。値を受け取って描くだけ（口は呼ばない）。
//   ［ひな形を足す］［操作を上げる］は出さない決め（D-192.19・D-192.20・K-1933）なので、小窓も持たない。
//   form を渡すと欄は渡した値で動く（本体）。渡さなければ見本の値（下絵）
import { Button, Callout, Dialog, Select, TextArea, TextField } from "@/components/k";
import type { PlanAddField, PlanAddForm } from "./plan-add-shape";
import "@/features/F12/ops/ops.css";

const noop = () => undefined;

export interface PlanAddDialogProps {
  onClose?: () => void;
  onSubmit?: () => void;
  busy?: boolean;
  /** 送れなかったときの文（小窓の中の赤い箱） */
  error?: string | null;
  /** 欄の値（本体）。無ければ見本 */
  form?: PlanAddForm;
  onChange?: (f: PlanAddForm) => void;
  /** 欄ごとの誤りの字（送ろうとした後に出す） */
  errors?: Partial<Record<PlanAddField, string>>;
  /** 元にするプランの選び肢（今あるプラン） */
  bases?: readonly { value: string; label: string }[];
}
const SAMPLE: PlanAddForm = {
  name: "スタート",
  price: "8000",
  members: "5",
  trial: "14",
  base: "team",
  reason: "無料とチームの間の、少人数向けのプランを足す",
};
const BASE_SAMPLE = [
  { value: "free", label: "無料" },
  { value: "team", label: "チーム" },
  { value: "business", label: "ビジネス" },
] as const;

/** プランを足す：新しいプランの案を出す。今あるプランを変えるときと同じく、別の人が決めてから出る */
export function PlanAddDialog({
  onClose = noop,
  onSubmit = noop,
  busy = false,
  error,
  form,
  onChange = noop,
  errors = {},
  bases = BASE_SAMPLE,
}: PlanAddDialogProps = {}) {
  const f = form ?? SAMPLE;
  const set = (k: PlanAddField) => (v: string) => onChange({ ...f, [k]: v });
  const text = (k: PlanAddField) =>
    form
      ? { value: f[k], onChange: (e: { target: { value: string } }) => set(k)(e.target.value) }
      : { defaultValue: f[k] };
  const err = (k: PlanAddField) => (errors[k] ? { error: errors[k] } : {});
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="connect"
      title="プランを足す"
      actions={
        <>
          <Button variant="outlined" onClick={onClose}>
            やめる
          </Button>
          <Button loading={busy} onClick={onSubmit}>
            案として出す
          </Button>
        </>
      }
    >
      <div className="k-op-form">
        <TextField
          label="名前"
          name="name"
          maxLength={40}
          description="顧客の画面と請求書に出る"
          {...text("name")}
          {...err("name")}
        />
        <TextField
          label="月の値段（税別・円）"
          name="price_monthly"
          inputMode="numeric"
          {...text("price")}
          {...err("price")}
        />
        <TextField
          label="人数の上限"
          name="member_limit"
          inputMode="numeric"
          {...text("members")}
          {...err("members")}
        />
        <TextField
          label="お試しの日数"
          name="trial_days"
          inputMode="numeric"
          description="0 ならお試しなし"
          {...text("trial")}
          {...err("trial")}
        />
        <Select
          label="元にするプラン"
          name="base_plan_key"
          description="使えるものは、選んだプランと同じになる"
          {...(form ? { value: f.base, onValueChange: (v) => set("base")(v ?? f.base) } : { defaultValue: f.base })}
          options={[...bases]}
          {...err("base")}
        />
        <TextArea label="理由" name="reason" rows={2} {...text("reason")} {...err("reason")} />
        <Callout tone="info">
          足すのは案です。「値段を決める」ができる別の運営の人が、本人確認を取り直して決めると、顧客の「プランを変える」に出ます
        </Callout>
        {error ? <Callout tone="danger">{error}</Callout> : null}
      </div>
    </Dialog>
  );
}
