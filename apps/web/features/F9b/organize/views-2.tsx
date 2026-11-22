"use client";
// 段 10b の一覧・探す欄・小さな知らせの部品（繰り返しの気づき・探す欄の小さな板・元にしたチケットの帯・消す確かめの 1 行）。
//   値を受け取って描くだけ（口は呼ばない）。字は全部仮（キャンバスに絵が無い）。
import type { ReactNode } from "react";
import { Badge, Band, Button, Callout, type BadgeTone } from "@/components/k";
import "./organize.css";

export interface RepeatView {
  id: string;
  /** 「請求書は必要ないですか？」 */
  ask: string;
  /** 「毎月月末に セイコー株式会社 へ請求書を作っています（前回：10 月 31 日・K-123）」 */
  why: string;
  /** 保存できなかった（選んだことが届かなかった） */
  failed?: boolean;
}

/** 繰り返しの気づき 1 件。主＝チケットを切る・副＝今回は切らない・文字だけ＝今後は出さない */
export function RepeatCard({ r }: { r: RepeatView }) {
  const head = `k-f9b-repeat-${r.id}`;
  return (
    <section className="k-f9b-repeat" aria-labelledby={head}>
      <h2 id={head}>今日やることではありませんが、もしかすると</h2>
      <p className="k-f9b-repeat-ask">{r.ask}</p>
      <p className="k-f9b-repeat-why">{r.why}</p>
      {r.failed ? (
        <>
          <Callout tone="danger">選んだことを保存できませんでした。もう一度お試しください。</Callout>
          <div className="k-f9b-acts">
            <Button size="sm">もう一度</Button>
          </div>
        </>
      ) : (
        <div className="k-f9b-acts">
          <Button size="sm">チケットを切る</Button>
          <Button variant="outlined" size="sm">
            今回は切らない
          </Button>
          <Button variant="ghost" size="sm">
            今後は出さない
          </Button>
        </div>
      )}
    </section>
  );
}

/** 繰り返しの気づきの並び（一覧のいちばん上） */
export function RepeatList({ items }: { items: readonly RepeatView[] }) {
  return (
    <div className="k-f9b-repeats">
      {items.map((r) => (
        <RepeatCard key={r.id} r={r} />
      ))}
    </div>
  );
}

/** 作る面の上の「元にしたチケット」の帯。from＝チケットから／repeat＝繰り返しの気づきから */
export function FromBand({
  title,
  openLabel,
}: {
  title: ReactNode;
  /** 右のボタン（無ければ出さない） */
  openLabel?: string;
}) {
  return (
    <div className="k-f9b-from">
      <Band
        tone="info"
        title={title}
        {...(openLabel
          ? {
              acts: (
                <Button variant="outlined" size="sm">
                  {openLabel}
                </Button>
              ),
            }
          : {})}
      />
    </div>
  );
}

export interface SearchHit {
  number: string;
  title: string;
  state: string;
  tone: BadgeTone;
  /** 一致した本文の一部（前・一致した言葉・後） */
  before: string;
  match: string;
  after: string;
}

/** 探す欄の小さな板。hits が空なら「見つからなかった」 */
export function SearchPanel({ q, hits }: { q: string; hits: readonly SearchHit[] }) {
  return (
    <section className="k-f9b-search" aria-label="探した結果">
      {hits.length === 0 ? (
        <p className="k-f9b-search-q" role="status">
          「{q}」に合うチケットはありません。題名・番号・本文で探しました。
        </p>
      ) : (
        <>
          <p className="k-f9b-search-q">「{q}」で探しました</p>
          <h2 className="k-f9b-search-kind">
            <Badge>チケット</Badge>
            <span>{hits.length} 件</span>
          </h2>
          <ul>
            {hits.map((h) => (
              <li key={h.number} className="k-f9b-hit">
                <div className="k-f9b-hit-head">
                  <span className="k-f9b-card-no">{h.number}</span>
                  <strong>{h.title}</strong>
                  <Badge tone={h.tone}>{h.state}</Badge>
                </div>
                <p className="k-f9b-hit-text">
                  本文：…{h.before}
                  <b>{h.match}</b>
                  {h.after}…
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** 小さな知らせ（本物の Toaster と同じ見た目の静止画）。［元に戻す］つき */
export function SoftToast({ text, undo }: { text: string; undo: string }) {
  return (
    <div className="k-f9b-toast-wrap">
      <div className="k-toast" role="status">
        <span>{text}</span>
        <button type="button" className="k-f9b-toast-undo">
          {undo}
        </button>
      </div>
    </div>
  );
}

/** 消す確かめの小窓に足す 1 行 */
export function DeleteNote() {
  return <p className="k-f9b-del-note">消すと、前のチケットを探す仕組みからも外れます。</p>;
}
