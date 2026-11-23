"use client";
// 届いた依頼の小窓：チケットを作る・断る（理由を返す）・返事を送って詳しく聞く。キャンバスには小窓の絵が無い（ボタンの字だけ）ので、字は仮。値を渡して描くだけ
import { Badge, Button, Callout, Dialog, Select, TextArea, TextField } from "@/components/k";
import "../choice.css";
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

export type CreatePhase = "input" | "bad" | "saving" | "failed";

/** 届いた依頼から「チケットを作る」小窓。題・本文は依頼から入る。期限・担当など必須の欄は社内が入れる（ゲストには見えない）。
 *  見せる相手は依頼を出したゲストのグループが最初から入っている。普通のチケットを作るだけで、違いは依頼のやり取りがチャットの頭に残ること */
export function CreateTicketDialog({ phase = "input" }: { phase?: CreatePhase }) {
  const bad = phase === "bad";
  return (
    <Dialog
      open
      onOpenChange={noop}
      title="チケットを作る"
      target="12 月分の作業報告書もほしい ・ 鈴木 様"
      actions={
        <>
          <Button variant="outlined" disabled={phase === "saving"}>
            やめる
          </Button>
          <Button loading={phase === "saving"}>作る</Button>
        </>
      }
    >
      {phase === "failed" ? (
        <Callout tone="danger" title="チケットを作れませんでした">
          もう一度押してください。入れた内容は、この小窓に残っています。
        </Callout>
      ) : null}
      <TextField name="tk-title" label="題" required defaultValue="セイコー様 12 月分の作業報告書を作って送る" />
      <TextArea
        name="tk-body"
        label="本文"
        rows={3}
        defaultValue="11 月分と同じ形で、12 月分の作業報告書をお送りする。年内に先方の社内に回したいとのこと。"
      />
      <Select
        label="担当"
        name="tk-owner"
        required
        placeholder="担当の人を選ぶ"
        {...(bad ? {} : { defaultValue: "takamoto" })}
        options={[
          { value: "takamoto", label: "高本 聖斗" },
          { value: "sato", label: "佐藤 花子" },
          { value: "kimura", label: "木村 翔" },
        ]}
        error={bad ? "担当の人を選んでください" : undefined}
      />
      <TextField
        name="tk-due"
        label="期限"
        required
        placeholder="例：12/26"
        {...(bad ? {} : { defaultValue: "12/26" })}
        error={bad ? "期限を入れてください" : undefined}
      />
      <Select
        label="グループ"
        name="tk-group"
        defaultValue="eg"
        options={[
          { value: "eg", label: "営業（EG）" },
          { value: "jd", label: "受託開発（JD）" },
          { value: "kr", label: "経理（KR）" },
        ]}
      />
      <div className="k-f11c-fieldset">
        <span className="k-label">ゲストに見せる相手</span>
        <ul className="k-f11v-vis" aria-label="見せる相手">
          <li>
            <label>
              <input type="checkbox" defaultChecked />
              <span>
                セイコー株式会社（ゲスト）
                <span className="k-f11c-sub-text">依頼を出したゲストのグループ。最初から入っている</span>
              </span>
            </label>
          </li>
        </ul>
      </div>
      <p className="k-f11c-sub-text">
        <Badge tone="progress">ゲストに見える</Badge>{" "}
        題・本文・詳細・チャットと、段の札だけ。担当・期限などはゲストに見えません。
        依頼のやり取りは、チケットのチャットの頭に残ります。
      </p>
    </Dialog>
  );
}
