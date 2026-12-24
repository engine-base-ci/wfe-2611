"use client";
// 読み込み中の形（v1.0.4 の下絵・R9・R13）。どの頁でも同じ 1 つの仕組みで、まっさらな画面にしない：
//   ・外枠（左のメニュー・会社名・上の帯・いまの場所）は外枠が持つ（Shell の pending と、前に読んだ外枠の答えを先に出す）
//   ・頁の外枠（見出し・会社の帯・第 2 ナビ・見え方のタブ・木）は頁が読み込み中も出したままにし、
//     データの入る所だけを LoadingBody（棒）にする。共通の Loading はこの LoadingBody を出す（頁ごとに写さない）
//   ・頁の外枠を持たない頁だけ PageLoading（見出し＋LoadingBody）
//   置き方は 1 つ（K-1576）：LoadingBody は頁の枠（.k-page など）の中の、データが入る所にだけ置く。外枠の本文（#k-main）へ直に置かない
//     （上の帯と端にくっつく）。頁の枠をまだ描けない間（役・設定の段・最初の答えを待つ間）は PageLoading を返す。
//     幅は置かれた所いっぱい（横に並べる枠の中でも縮まない・skeleton.css）。余白の無い箱の中に置くときだけ inset
//     見張り：apps/web/tests/k/k1576-loading-placement.spec.ts が全部の道を実際の画面で測る
//   読み上げには「読み込んでいます」を 1 回だけ伝える（棒は読ませない）
import type { ReactNode } from "react";
import "./skeleton.css";

export type SkelWidth = "full" | "wide" | "half" | "short" | "chip" | "dot";

export function SkelBar({ w }: { w: SkelWidth }) {
  return <span className="k-skel-bar" data-w={w} aria-hidden="true" />;
}

/** table：表（箱 1 つに行）・list：箱の並び・lines：頁の箱の中に置く行だけ（箱の中に箱を作らない） */
export type PageShape = "table" | "list" | "lines";

function TableSkel() {
  return (
    <div className="k-skel-box">
      <div className="k-skel-row">
        <SkelBar w="short" />
        <span className="k-skel-push">
          <SkelBar w="chip" />
          <SkelBar w="chip" />
        </span>
      </div>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="k-skel-row">
          <SkelBar w="dot" />
          <SkelBar w="chip" />
          <SkelBar w={i % 2 ? "half" : "wide"} />
        </div>
      ))}
    </div>
  );
}

function ListSkel() {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <div key={i} className="k-skel-box">
          <SkelBar w="half" />
          <SkelBar w="full" />
          <SkelBar w="wide" />
        </div>
      ))}
    </>
  );
}

function LinesSkel() {
  return (
    <div className="k-skel-lines">
      <SkelBar w="half" />
      <SkelBar w="full" />
      <SkelBar w="wide" />
      <SkelBar w="full" />
      <SkelBar w="half" />
    </div>
  );
}

/** データの入る所の読み込み中（頁の外枠の中に置く・共通の Loading が出す物）。label は読み上げの字・根の data-state は読み込み中の箱の印。
 *  inset：余白の無い箱（帯のすぐ下・縁まで中身が届く箱）の中に置くとき、頁と同じ余白を自分で持つ */
export function LoadingBody({
  label = "読み込んでいます…",
  shape = "table",
  inset = false,
}: {
  label?: string;
  shape?: PageShape;
  inset?: boolean;
}) {
  return (
    <div className="k-page-loading-body" data-state="loading" data-inset={inset ? "" : undefined} aria-busy="true">
      <p className="sr-only" role="status">
        {label}
      </p>
      {shape === "table" ? <TableSkel /> : shape === "list" ? <ListSkel /> : <LinesSkel />}
    </div>
  );
}

/** 頁の外枠を持たない頁の読み込み中（見出し＋LoadingBody）。題名がまだ分からない頁は見出しの字の所を棒にする */
export function PageLoading({
  title,
  head,
  shape = "table",
  label,
}: {
  title?: string;
  head?: ReactNode;
  shape?: PageShape;
  label?: string;
}) {
  return (
    <section className="k-root k-page" data-k-page-loading="" aria-label={title ?? "読み込んでいます"}>
      {head ?? (
        <header className="k-page-head">
          <h1>{title ?? <SkelBar w="short" />}</h1>
        </header>
      )}
      <LoadingBody shape={shape} {...(label ? { label } : {})} />
    </section>
  );
}

/** 左のメニューの読み込み中の 1 行（Shell が pending のときに並べる） */
export function NavSkel({ w = "half" }: { w?: SkelWidth }) {
  return (
    <span className="k-nav-skel" aria-hidden="true">
      <SkelBar w="dot" />
      <SkelBar w={w} />
    </span>
  );
}
