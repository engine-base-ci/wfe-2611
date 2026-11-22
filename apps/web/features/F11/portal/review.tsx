"use client";
// 検収（キャンバス CpReview）：成果物を見て OK／直してほしいを返す。値は見本を受け取って描くだけ。
//   キャンバスに絵が無い（どこを書いていない誤り・送っている間・送れなかった・返事したあと・もう返事済み・取り下げ・期限切れ・見るだけの人）の字は仮
import { Band, BandLine, Button, Callout, TextArea } from "@/components/k";
import "./portal.css";
import "../choice.css";

export type ReviewPhase = "ok" | "fix" | "fix-bad" | "saving" | "failed";
export type ReviewDone = "ok" | "fix" | "answered" | "withdrawn" | "expired";

const FIX_TEXT = "10/19 の追加対応はお約束どおり無償のはずなので、外していただけますか。";

function Head() {
  return (
    <>
      <Button variant="ghost" size="sm" className="k-f11p-back">
        ← 戻る
      </Button>
      <h1 className="k-f11p-h1">11月分の請求書</h1>
      <p className="k-f11p-sub">
        高本さんから ・ 「11 月分の請求書です。内容をご確認ください。問題なければ OK を押してください」
      </p>
    </>
  );
}

function Paper() {
  return (
    <section className="k-f11p-paper" aria-label="請求書">
      <b>請求書</b>
      <span>セイコー株式会社 経理部 山田 様</span>
      <div className="k-f11p-paper-total">
        ご請求金額 <b>¥1,716,000</b>（税込）
      </div>
      <div className="k-f11p-paper-line">
        <span>システム保守（11月分）</span>
        <span>1 式</span>
        <span>1,500,000</span>
      </div>
      <div className="k-f11p-paper-line">
        <span>追加対応</span>
        <span>2 回</span>
        <span>60,000</span>
      </div>
      <span>お支払期日 2026/12/31</span>
    </section>
  );
}

function Choice({ on, title, sub, disabled }: { on: boolean; title: string; sub: string; disabled?: boolean }) {
  return (
    <label className="k-f11p-choice" data-on={on} {...(disabled ? { "aria-disabled": true } : {})}>
      <input type="radio" name="answer" defaultChecked={on} disabled={Boolean(disabled)} />
      <span>
        <b>{title}</b>
        <small>{sub}</small>
      </span>
    </label>
  );
}

function ReplyBox({ phase, locked }: { phase: ReviewPhase; locked?: boolean }) {
  const fix = phase !== "ok";
  return (
    <section className="k-f11p-reply" aria-label="返事">
      <b>返事</b>
      {phase === "failed" ? (
        <Callout tone="danger" title="返事を送れませんでした">
          もう一度押してください。書いた内容は、この画面に残っています。
        </Callout>
      ) : null}
      <Choice
        on={!fix}
        title="OK（このままで大丈夫）"
        sub="ENGINE BASE の仕事が完了になる"
        {...(locked ? { disabled: true } : {})}
      />
      <Choice on={fix} title="直してほしい" sub="どこをどう直すか書く" {...(locked ? { disabled: true } : {})} />
      {fix ? (
        <TextArea
          name="fix"
          label="どこをどう直すか"
          rows={3}
          {...(phase === "fix-bad" ? {} : { defaultValue: FIX_TEXT })}
          error={phase === "fix-bad" ? "どこをどう直すか書いてください" : undefined}
          disabled={Boolean(locked)}
        />
      ) : null}
      <div className="k-f11p-acts">
        <Button variant="primary" loading={phase === "saving"} disabled={Boolean(locked)}>
          返事を送る
        </Button>
      </div>
    </section>
  );
}

/** 返事を書く形（返事の前）。locked は期限切れで送れない形 */
export function ReviewReply({ phase = "ok", locked = false }: { phase?: ReviewPhase; locked?: boolean }) {
  return (
    <>
      <Head />
      {locked ? (
        <Band
          tone="danger"
          title="返事の期限が過ぎています"
          sub="期限は 11/04 でした。返事は ENGINE BASE の高本さんにお伝えください"
        />
      ) : null}
      <div className="k-f11p-two-col">
        <Paper />
        <ReplyBox phase={phase} {...(locked ? { locked: true } : {})} />
      </div>
    </>
  );
}

/** 返事したあと・もう返事済み・取り下げ・見るだけの人。成果物は読めるが、返事の欄は出ない */
export function ReviewRead({ done, viewer = false }: { done?: ReviewDone; viewer?: boolean }) {
  return (
    <>
      <Head />
      {viewer ? (
        <Callout tone="info" title="見るだけの役割です">
          この確認には、「依頼できる」役割の人が返事をします。成果物の中身は、ここで見られます。
        </Callout>
      ) : null}
      {done === "ok" ? (
        <Band
          tone="ok"
          title="OK を送りました"
          sub="山田 花子 様 ・ 今日 14:20 ・ ENGINE BASE に届き、この仕事は完了になりました"
        />
      ) : null}
      {done === "fix" ? (
        <Band
          tone="wait"
          title="直してほしいことを送りました"
          sub="山田 花子 様 ・ 今日 14:20 ・ ENGINE BASE が直して、また確認をお願いします"
        >
          <BandLine>書いたこと：{FIX_TEXT}</BandLine>
        </Band>
      ) : null}
      {done === "answered" ? (
        <Band
          tone="plain"
          title="この確認は、もう返事が済んでいます"
          sub="鈴木 健太 様が 11/03 14:20 に OK を返しています。もう一度返事する必要はありません"
        />
      ) : null}
      {done === "withdrawn" ? (
        <Band
          tone="plain"
          title="この確認は取り下げられました"
          sub="ENGINE BASE が確認のお願いを取り下げました。返事は要りません。新しいお願いが来たら、またお知らせします"
        />
      ) : null}
      <div className="k-f11p-two-col">
        <Paper />
      </div>
    </>
  );
}
