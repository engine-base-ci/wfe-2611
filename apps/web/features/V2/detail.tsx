"use client";
// 「選んだ 1 件の詳細」と三画面の箱（K-2000）。タスク・目標・ふりかえり・仮説など、一覧から 1 件を選ぶ画面が同じ物を使う（写しを作らない）。
//   読む順番：何の件か（札と題名）→ 何をする所か（1 行）→ 中身（区切りごとの小さい見出し）→ 押す物は下の端に残る
//   三画面（D-072）：左に一覧（頭は動かない）／中央に選んだ 1 件。広い幅は列ごとに別々にスクロールする（頁の根に PageBody fixed）
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { Badge, Row, TextLink, type BadgeTone } from "@/components/k";
import { Bar } from "@/features/V2/parts";
import "./detail.css";

/** 札（字と色の組） */
export interface TagData {
  label: string;
  tone: BadgeTone;
}
/** 動きの 1 つ（いつ・誰が・何を）。mark：済み・差し戻し・いま・待ち（無ければ済み） */
export interface StepData {
  at: string;
  who: string;
  what: string;
  mark?: "done" | "back" | "now" | "wait";
}

/** 詳細の枠：札・題名・「何をする所か」の 1 行 → 中身 → 下の端に残る押す物 */
export function Detail({
  tags,
  title,
  ask,
  acts,
  children,
}: {
  tags: readonly TagData[];
  title: string;
  /** 何を決めるか・次の一手（題名のすぐ下の 1 行） */
  ask?: string;
  /** 下の端に残る押す物 */
  acts?: ReactNode;
  children: ReactNode;
}) {
  return (
    <article className="k-v2d" aria-label={title}>
      <header className="k-v2d-head">
        <Row>
          {tags.map((t) => (
            <Badge key={t.label} tone={t.tone}>
              {t.label}
            </Badge>
          ))}
        </Row>
        <h2 className="k-v2d-title">{title}</h2>
        {ask ? <p className="k-v2d-ask">{ask}</p> : null}
      </header>
      {children}
      {acts ? <div className="k-v2d-acts">{acts}</div> : null}
    </article>
  );
}

/** 詳細の中の区切り（小さい見出し・右に操作） */
export function DetailSection({ title, acts, children }: { title: string; acts?: ReactNode; children: ReactNode }) {
  return (
    <section className="k-v2d-sec" aria-label={title}>
      <Bar left={<h3 className="k-v2d-h">{title}</h3>} right={acts} />
      {children}
    </section>
  );
}

/** 名前と値の升（小さい名前の下に値） */
export function Facts({ items }: { items: readonly { k: string; v: ReactNode }[] }) {
  return (
    <dl className="k-v2d-facts">
      {items.map((f) => (
        <div key={f.k}>
          <dt>{f.k}</dt>
          <dd>{f.v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 文面の紙の箱 */
export function Paper({ children }: { children: ReactNode }) {
  return <div className="k-v2d-paper">{children}</div>;
}

/** この件の動き：レーンの流れ図（行＝誰・列＝いつ・箱＝何を。色：済み・差し戻し・いま・待ち） */
export function Lanes({ label, log }: { label: string; log: readonly StepData[] }) {
  const lanes = [...new Set(log.map((l) => l.who))];
  return (
    <div className="k-v2d-lanes" role="group" aria-label={label} tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">誰が</th>
            {log.map((l, i) => (
              <th key={`${i}-${l.at}`} scope="col">
                {l.at}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lanes.map((who) => (
            <tr key={who}>
              <th scope="row">{who}</th>
              {log.map((l, i) => (
                <td key={`${i}-${l.at}`}>
                  {l.who === who ? (
                    <span className="k-v2d-step" data-mark={l.mark ?? "done"}>
                      {l.what}
                    </span>
                  ) : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 三画面の箱：左に一覧（頭は動かない）・中央に選んだ 1 件。広い幅は列ごとに別々にスクロールする（頁の根に PageBody fixed）。
 *  wide＝左を広めに取る・top＝左右の箱の上の動かない段。
 *  1023 以下は mview の側だけを出す（一覧 → 行を押すと中身 → 「一覧へ」で戻る）。mview が無ければ縦に積む */
export function Panes({
  label,
  head,
  list,
  detail,
  mview,
  back,
  wide = false,
  top,
}: {
  label: string;
  /** 左右の箱の上に置く、動かない段（知らせ など。幅いっぱい） */
  top?: ReactNode;
  /** 左の一覧を広めに取る（列の多い表を左に入れる時）。true＝左 5：右 6／"half"＝半分ずつ */
  wide?: boolean | "half";
  /** 一覧の上の、動かない段 */
  head?: ReactNode;
  list: ReactNode;
  detail: ReactNode;
  mview?: "list" | "detail";
  /** 狭い幅で中身から一覧へ戻る先 */
  back?: string;
}) {
  return (
    <div
      className="k-v2d-panes"
      data-mview={mview}
      data-wide={wide === "half" ? "half" : wide ? "" : undefined}
      data-top={top ? "" : undefined}
    >
      {top ? <div className="k-v2d-top">{top}</div> : null}
      <div className="k-v2d-pane" data-pane="list" role="group" aria-label={`${label}の一覧`}>
        {head ? <div className="k-v2d-pane-head">{head}</div> : null}
        <div className="k-v2d-pane-scroll" tabIndex={0}>
          {list}
        </div>
      </div>
      <div className="k-v2d-pane" data-pane="detail" role="group" aria-label="選んだ 1 件">
        <div className="k-v2d-pane-scroll" tabIndex={0}>
          {back ? (
            <span className="k-v2d-back">
              <ChevronLeft aria-hidden="true" size={16} />
              <TextLink href={back}>一覧へ</TextLink>
            </span>
          ) : null}
          {detail}
        </div>
      </div>
    </div>
  );
}
