"use client";
// 届いた依頼の小窓：断る（理由を返す）・返事を送って詳しく聞く。キャンバスには小窓の絵が無い（ボタンの字だけ）ので、字は仮。値を渡して描くだけ
import { Badge, Button, Callout, Dialog, TextArea } from "@/components/k";
import "./requests.css";

const noop = () => undefined;

export function DeclineDialog({ phase = "input" }: { phase?: "input" | "error" | "saving" | "failed" }) {
  return (
    <Dialog
      open
      onOpenChange={noop}
      title="この依頼を断る"
      target="12 月分の作業報告書もほしい ・ セイコー ・ 鈴木 様"
      actions={
        <>
          <Button variant="outlined" disabled={phase === "saving"}>
            やめる
          </Button>
          <Button variant="danger" loading={phase === "saving"}>
            断る
          </Button>
        </>
      }
    >
      {phase === "failed" ? (
        <Callout tone="danger" title="断れませんでした">
          もう一度押してください。書いた理由は、この小窓に残っています。
        </Callout>
      ) : null}
      <TextArea
        name="decline-reason"
        label="先方に返す理由"
        required
        rows={4}
        defaultValue={
          phase === "error"
            ? ""
            : "作業報告書は四半期ごとにまとめてお送りしているため、12 月分だけではお出しできません。1 月に 10〜12 月分をまとめてお送りします。"
        }
        error={phase === "error" ? "理由を書いてください（先方に届きます）" : undefined}
        description="この理由は先方に見えます。"
      />
      <p className="k-f11c-sub-text">
        <Badge tone="progress">先方に見える</Badge> 断った依頼は「さばいたもの」に移ります。
      </p>
    </Dialog>
  );
}

export function AskDialog({ phase = "input" }: { phase?: "input" | "error" | "saving" }) {
  return (
    <Dialog
      open
      onOpenChange={noop}
      title="返事を送って詳しく聞く"
      target="12 月分の作業報告書もほしい ・ セイコー ・ 鈴木 様"
      actions={
        <>
          <Button variant="outlined" disabled={phase === "saving"}>
            やめる
          </Button>
          <Button loading={phase === "saving"}>送る</Button>
        </>
      }
    >
      <TextArea
        name="ask-body"
        label="先方に送る返事"
        required
        rows={5}
        defaultValue={
          phase === "error"
            ? ""
            : "鈴木様 承知しました。報告書の形は 11 月分と同じでよいでしょうか。宛先は山田様か鈴木様か、教えてください。"
        }
        error={phase === "error" ? "送る返事を書いてください" : undefined}
        description="先方の返事が来るまで、この依頼は「聞いている」に入ります。"
      />
    </Dialog>
  );
}
