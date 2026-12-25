"use client";
// 中を見ている間の、見るだけの箱と小窓（K-1934・D-192.17）。値を受け取って描くだけ（口は呼ばない・K-941 の部品と同じ形）。
//   PeekPanel … 見られる物 3 つ（チケット・承認待ち・分身の実行の記録）と［開く（見るだけ）］
//   PeekListDialog … その種類の一覧（題と、状態 ・ 人 ・ 日）。行の［開く］で 1 件へ
//   PeekItemDialog … 1 件（本文まで）。［一覧へ戻る］で一覧へ
//   変えるボタンは 1 つも置かない。読めない・閉じた（期限が切れた）は小窓の中に文を出す
import { Button, Callout, Dialog } from "@/components/k";
import { Card, Note } from "./ops-parts";
import {
  PEEK_KINDS,
  PEEK_KIND_EMPTY,
  PEEK_KIND_LABEL,
  PEEK_KIND_SUB,
  type PeekKind,
  type PeekRowView,
} from "./peek-shape";
import "./ops.css";

const noop = () => undefined;
const TRACE = "開いた事は、運営の記録と顧客のワークスペースの記録に残ります";
const CLOSED = "中を見る時間が終わりました。もう一度「中を見る」から開いてください";
const FAILED = "読めませんでした。少し待ってから開き直してください";

/** 読んでいる・読めた・閉じた（その会社をいま開いていない）・読めなかった */
export type PeekReadState = "loading" | "ok" | "closed" | "failed";

/** 中を見ている間に見られる物（見るだけ）。onOpen が無ければ開く行は押せない形（値を渡さない下絵） */
export function PeekPanel({ onOpen }: { onOpen?: ((kind: PeekKind) => void) | undefined } = {}) {
  return (
    <Card title="いま見られる物（見るだけ）" aside="預けたログイン情報の値は運営にも見えない">
      <ul className="k-op-reasons">
        {PEEK_KINDS.map((k) => (
          <li key={k}>
            <span className="k-op-reason-text">
              <b>{PEEK_KIND_LABEL[k]}</b>
              <span>{PEEK_KIND_SUB[k]}</span>
            </span>
            {onOpen ? (
              <Button
                size="sm"
                variant="outlined"
                aria-label={`${PEEK_KIND_LABEL[k]}を開く（見るだけ）`}
                onClick={() => onOpen(k)}
              >
                開く（見るだけ）
              </Button>
            ) : (
              <Button size="sm" variant="outlined" aria-disabled="true" tabIndex={-1} title="まだ使えません">
                開く（見るだけ）
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Refused({ state }: { state: PeekReadState }) {
  if (state === "closed") return <Callout tone="warn">{CLOSED}</Callout>;
  if (state === "failed") return <Callout tone="danger">{FAILED}</Callout>;
  return null;
}

const PEEK_LIST_SAMPLE: readonly PeekRowView[] = [
  { id: "t1", title: "MN-41 請求書の送付先を変えて送る", sub: "承認待ち ・ 湊 さくら ・ 11/02" },
  { id: "t2", title: "MN-40 10 月分の経費をまとめる", sub: "作業中 ・ 湊 航 ・ 11/01" },
  { id: "t3", title: "MN-38 取引先の一覧を直す", sub: "未着手 ・ 南 恵 ・ 10/30" },
  { id: "t4", title: "MN-35 月次の報告を出す", sub: "完了 ・ 湊 さくら ・ 10/28" },
];

export interface PeekListDialogProps {
  onClose?: () => void;
  kind?: PeekKind;
  /** 頭の下の対象（会社の名前） */
  target?: string;
  state?: PeekReadState;
  rows?: readonly PeekRowView[];
  /** 行の［開く］を押したとき（1 件の小窓へ） */
  onPick?: (id: string) => void;
}

/** 中を見ている間の［開く（見るだけ）］の小窓：その会社のチケット・承認待ち・実行の記録を読むだけで並べる */
export function PeekListDialog({
  onClose = noop,
  kind = "tickets",
  target = "合同会社ミナト企画",
  state = "ok",
  rows = PEEK_LIST_SAMPLE,
  onPick = noop,
}: PeekListDialogProps = {}) {
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="connect"
      title={`${PEEK_KIND_LABEL[kind]}（見るだけ）`}
      target={target}
      actions={<Button onClick={onClose}>閉じる</Button>}
    >
      <div className="k-op-form" aria-busy={state === "loading"}>
        <Refused state={state} />
        {state === "loading" ? <p className="k-op-note-text">読んでいます…</p> : null}
        {state === "ok" && rows.length === 0 ? <p className="k-op-note-text">{PEEK_KIND_EMPTY[kind]}</p> : null}
        {state === "ok" && rows.length > 0 ? (
          <ul className="k-op-reasons">
            {rows.map((r) => (
              <li key={r.id}>
                <span className="k-op-reason-text">
                  <b>{r.title}</b>
                  <span>{r.sub}</span>
                </span>
                <Button size="sm" variant="outlined" aria-label={`${r.title} を開く`} onClick={() => onPick(r.id)}>
                  開く
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <Note>見るだけです。何も変えられません。{TRACE}</Note>
      </div>
    </Dialog>
  );
}

export interface PeekItemDialogProps {
  onClose?: () => void;
  /** ［一覧へ戻る］を押したとき */
  onBack?: () => void;
  kind?: PeekKind;
  target?: string;
  state?: PeekReadState;
  title?: string;
  sub?: string;
  /** 本文（無ければ「本文はありません」） */
  body?: string | null;
}

/** 1 件を読むだけで開く小窓（本文まで・D-192.17） */
export function PeekItemDialog({
  onClose = noop,
  onBack = noop,
  kind = "tickets",
  target = "合同会社ミナト企画",
  state = "ok",
  title = "MN-41 請求書の送付先を変えて送る",
  sub = "承認待ち ・ 湊 さくら ・ 11/02",
  body = "10 月分から、請求書の送付先を経理の担当に変える。\n\n・ 送付先のメールを確かめる\n・ 10 月分を送り直す",
}: PeekItemDialogProps = {}) {
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="connect"
      title={`${PEEK_KIND_LABEL[kind]}（見るだけ）`}
      target={target}
      actions={
        <>
          <Button variant="outlined" onClick={onBack}>
            一覧へ戻る
          </Button>
          <Button onClick={onClose}>閉じる</Button>
        </>
      }
    >
      <div className="k-op-form" aria-busy={state === "loading"}>
        <Refused state={state} />
        {state === "loading" ? <p className="k-op-note-text">読んでいます…</p> : null}
        {state === "ok" ? (
          <>
            <p className="k-op-reason-text">
              <b>{title}</b>
              <span>{sub}</span>
            </p>
            {body ? <p className="k-op-peek-body">{body}</p> : <p className="k-op-note-text">本文はありません</p>}
          </>
        ) : null}
        <Note>見るだけです。何も変えられません。{TRACE}</Note>
      </div>
    </Dialog>
  );
}
