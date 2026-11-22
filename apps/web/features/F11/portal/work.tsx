"use client";
// 見せてもらったチケットの 1 件（本文・期限・やり取り）・見られない画面・招待を受けた直後の画面・ログインの有効期限切れ。
//   どれもキャンバスに絵が無いので、画面に出る字は仮
import { Button, Empty, ErrorState, PAGE_ERROR, TextArea } from "@/components/k";
import { Msg } from "./request";
import "./portal.css";

const noop = () => undefined;

/** 見せてもらったチケットの 1 件（2026-11-23 代表の言葉）：見えるのは本文と期限と、このチケットのやり取り（チャット）だけ。
 *  担当・承認する人などの項目は出さない。確認項目・決定ログ・分身の記録は見せられない。成果物は検収を頼まれた物だけ */
export function WorkDetail() {
  return (
    <>
      <Button variant="ghost" size="sm" className="k-f11p-back">
        ← 戻る
      </Button>
      <div className="k-f11p-titlebar">
        <h1>11月分の請求書を送る</h1>
      </div>
      <p className="k-f11p-sub">期限 11/01 ・ ここに出るのは、このチケットの本文と期限と、やり取りだけです</p>
      <section className="k-f11p-card" aria-label="本文">
        <div className="k-f11p-card-head">
          <b>本文</b>
        </div>
        <div className="k-f11p-body">
          <p>セイコー様に 11 月分の保守費を請求し、11/30 までに入金していただく。</p>
          <p>請求書は 11 月分の保守費（1,500,000 円）と追加対応 2 回分（60,000 円）。宛名は経理部 山田様。</p>
        </div>
      </section>
      <section className="k-f11p-card" aria-label="このチケットのやり取り">
        <div className="k-f11p-card-head">
          <b>やり取り</b>
        </div>
        <div className="k-f11p-thread">
          <Msg from="we" name="高本さん（ENGINE BASE）" when="10/30 17:50">
            11 月分の請求書を作ります。宛名は経理部の山田様でよろしいでしょうか。
          </Msg>
          <Msg from="they" name="山田 花子 様" when="10/31 09:12">
            はい、山田宛でお願いします。
          </Msg>
        </div>
        <div className="k-f11p-form">
          <TextArea name="ticket-reply" label="やり取りに書く" rows={3} />
          <div className="k-f11p-acts">
            <Button variant="primary">送る</Button>
          </div>
        </div>
      </section>
      <section className="k-f11p-card" data-tone="ask" aria-label="確認してほしい成果物">
        <div className="k-f11p-card-head">
          <b>確認してほしい成果物</b>
        </div>
        <div className="k-f11p-row">
          <span className="k-f11p-kind" aria-hidden="true">
            P
          </span>
          <span className="k-f11p-row-main">
            <b>請求書 No.2026-1101.pdf</b>
            <span className="k-f11p-row-meta">高本さんから ・ 11/02 ・ 返事の期限 11/04</span>
          </span>
          <Button size="sm" variant="primary">
            中身を見て返事する
          </Button>
        </div>
      </section>
    </>
  );
}

/** 見られない：見せられていない依頼や仕事を直接開いたとき。あるかどうかも伝えない */
export function NotVisible({ what = "このページ" }: { what?: string }) {
  return (
    <Empty title={`${what}は見られません`} action={<Button variant="primary">やり取りに戻る</Button>}>
      この場所で見られるのは、セイコー株式会社（ゲスト）の依頼と、ENGINE BASE
      が見せると決めたものだけです。リンクが正しいか、もう一度確かめてください。
    </Empty>
  );
}

/** 招待を受けた直後（ゲストの文）。名前とパスワードを決めたあとの最初の画面 */
export function Welcome() {
  return (
    <div className="k-f11p-center">
      <section className="k-f11p-welcome" aria-labelledby="k-f11p-welcome-h">
        <h1 id="k-f11p-welcome-h" className="k-f11p-h1">
          ようこそ、山田さん
        </h1>
        <p className="k-f11p-sub">高本 聖斗 さんが、ENGINE BASE とのやり取りに招きました。あなたの権限：先方の人</p>
        <ul className="k-f11p-list">
          <li>ENGINE BASE にお願いしたいことを、依頼として出せます</li>
          <li>見せてもらった仕事の進みを見て、やり取りできます</li>
          <li>確認をお願いされたものに、見て返事ができます</li>
        </ul>
        <div className="k-f11p-acts">
          <Button variant="primary" size="lg">
            やり取りを始める
          </Button>
        </div>
      </section>
    </div>
  );
}

/** ログインの有効期限切れ（共通の 1 件） */
export function SessionExpired() {
  return <ErrorState code={PAGE_ERROR.sessionExpired} acts={[noop]} />;
}
