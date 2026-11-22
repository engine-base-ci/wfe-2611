"use client";
// 進んでいる仕事の 1 件（見せると決めた項目だけ）・見られない画面・招待を受けた直後の画面・ログインの有効期限切れ。
//   どれもキャンバスに絵が無いので、画面に出る字は仮
import { Badge, Button, Empty, ErrorState, PAGE_ERROR } from "@/components/k";
import "./portal.css";

const noop = () => undefined;

/** 進んでいる仕事の 1 件。ENGINE BASE が「見せる」にした項目だけが並ぶ（決まっていない項目は出さない） */
export function WorkDetail() {
  return (
    <>
      <Button variant="ghost" size="sm" className="k-f11p-back">
        ← 戻る
      </Button>
      <div className="k-f11p-titlebar">
        <h1>11月分の請求書を送る</h1>
        <Badge tone="progress">確認中</Badge>
      </div>
      <p className="k-f11p-sub">ここに出るのは、ENGINE BASE が見せると決めた項目だけです</p>
      <section className="k-f11p-card" aria-label="見せている項目">
        <div className="k-f11p-card-head">
          <b>仕事の様子</b>
        </div>
        <dl className="k-f11p-dl k-f11p-row">
          <div>
            <dt>期限</dt>
            <dd>11/01</dd>
          </div>
          <div>
            <dt>いまの様子</dt>
            <dd>確認中（先方の返事を待っています）</dd>
          </div>
          <div>
            <dt>担当</dt>
            <dd>高本さん</dd>
          </div>
          <div>
            <dt>進み具合</dt>
            <dd>
              <progress className="k-f11p-bar" value={80} max={100} aria-label="進み具合 80%" />
            </dd>
          </div>
        </dl>
      </section>
      <section className="k-f11p-card" data-tone="ask" aria-label="成果物">
        <div className="k-f11p-card-head">
          <b>成果物</b>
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

/** 見られない：別の取引先の依頼や、見せていない仕事を直接開いたとき。あるかどうかも伝えない */
export function NotVisible({ what = "このページ" }: { what?: string }) {
  return (
    <Empty title={`${what}は見られません`} action={<Button variant="primary">やり取りに戻る</Button>}>
      この場所で見られるのは、セイコー株式会社の皆さんの依頼と、ENGINE BASE
      が見せると決めたものだけです。リンクが正しいか、もう一度確かめてください。
    </Empty>
  );
}

/** 招待を受けた直後（依頼する側の文）。名前とパスワードを決めたあとの最初の画面 */
export function Welcome({ viewer = false }: { viewer?: boolean }) {
  return (
    <div className="k-f11p-center">
      <section className="k-f11p-welcome" aria-labelledby="k-f11p-welcome-h">
        <h1 id="k-f11p-welcome-h" className="k-f11p-h1">
          ようこそ、山田さん
        </h1>
        <p className="k-f11p-sub">
          高本 聖斗 さんが、セイコー株式会社の場所に招きました。あなたの役割：{viewer ? "見るだけ" : "依頼できる"}
        </p>
        <ul className="k-f11p-list">
          <li>
            {viewer
              ? "ENGINE BASE が見せると決めた仕事の様子を見られます"
              : "ENGINE BASE にお願いしたいことを、依頼として出せます"}
          </li>
          <li>
            確認をお願いされたものに、見て返事ができます{viewer ? "（見るだけの役割では、返事は出せません）" : ""}
          </li>
          <li>同じセイコー株式会社の人の依頼も見えます</li>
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
