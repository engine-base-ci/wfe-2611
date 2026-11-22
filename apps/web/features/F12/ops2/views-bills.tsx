"use client";
// 運営の請求：月ごと・入金を記録（段 13・領域 ops2・キャンバス OpBills・OpPay）。値を受け取って描くだけ
import { Download, Fingerprint } from "lucide-react";
import { Button, Confirm, Dialog, PageBody, PageHeader, Select, Table, TextField, type Column } from "@/components/k";
import { Chip, Note, Stat, StatGrid, StatusBadge } from "@/features/F12/ops/ops-parts";
import { BILL_ROWS, type BillRow } from "./ops2-sample";
import "@/features/F12/ops/ops.css";
import "./ops2.css";

const COLS: Column<BillRow>[] = [
  { key: "ws", header: "ワークスペース", cell: (r) => r.ws },
  { key: "plan", header: "プラン", cell: (r) => r.plan },
  { key: "amount", header: "金額（税込）", num: true, cell: (r) => r.amount },
  { key: "state", header: "状態", cell: (r) => <StatusBadge tone={r.tone}>{r.state}</StatusBadge> },
  { key: "paid", header: "入金", cell: (r) => r.paid },
  {
    key: "act",
    header: <span className="sr-only">操作</span>,
    cell: (r) =>
      r.canPay ? (
        <Button size="sm" variant="outlined" aria-label={`${r.ws} の入金を記録`}>
          入金を記録
        </Button>
      ) : null,
  },
];

/** 請求：月ごと・お支払い待ち・払われた・期限を過ぎた（前の月の分も上）・書き出す */
export function BillsPage() {
  return (
    <PageBody labelledBy="oq-bills-title">
      <PageHeader
        id="oq-bills-title"
        title="請求"
        sub="請求書払い ・ 月末締め 翌月 1 日に出す ・ 月末払い ・ 10 月分は 11/01 に出した（46 件）"
        actions={
          <Button variant="outlined" icon={<Download size={14} />}>
            書き出す（CSV）
          </Button>
        }
      />
      <div className="k-op-body">
        <Select
          label="月"
          name="month"
          defaultValue="oct"
          options={[
            { value: "oct", label: "10 月分（11/01 に出した）" },
            { value: "sep", label: "9 月分（10/01 に出した）" },
            { value: "nov", label: "11 月分（下書き）", disabled: true },
          ]}
        />
        <div className="k-op-chips" role="group" aria-label="絞り込み">
          <Chip on count={46}>すべて</Chip>
          <Chip count={34}>お支払い待ち</Chip>
          <Chip count={12}>払われた</Chip>
          <Chip count={2}>期限を過ぎた（前の月の分）</Chip>
        </div>
        <StatGrid>
          <Stat label="10 月分" value="¥ 1,207,800" sub="税込 ・ 46 件 ・ 無料は請求なし" />
          <Stat label="お支払い待ち" value="34 件" sub="期限 11/30 ・ 払われた 12 件" />
          <Stat label="期限を過ぎた" value="¥ 49,500" sub="2 件 ・ 前の月の分" tone="danger" />
        </StatGrid>
        <div className="k-oq-scroll"><Table caption="請求の一覧（期限を過ぎたものが上）" columns={COLS} rows={[...BILL_ROWS]} rowKey={(r) => r.id} /></div>
        <Note>
          月の初めに、前の月の請求書がまとめて下書きになる（プランの版と人数から）。確かめて「まとめて出す」と、各ワークスペースの請求書の画面と請求先のメールに届く。期限を過ぎたものは前の月の分も上に出す。入金は 1 件ずつ記録する（銀行とつないだ自動の消し込み・カード払いは後のフェーズ）。値段は仮
        </Note>
        <div className="k-oq-end">
          <Button variant="secondary">11 月分をまとめて出す</Button>
        </div>
      </div>
    </PageBody>
  );
}

/** 今月の請求書をまとめて出す確かめ：件数・合計・本人確認 */
export function BillsIssueConfirm({ onClose, onConfirm }: { onClose?: () => void; onConfirm?: () => void }) {
  return (
    <Confirm
      open
      onOpenChange={(o) => !o && onClose?.()}
      onConfirm={() => onConfirm?.()}
      tone="primary"
      confirmLabel="本人確認をして出す"
      title="11 月分の請求書をまとめて出す"
      description="下書きの請求書を、各ワークスペースの請求書の画面と請求先のメールに出します。出したあとは取り消せません"
    >
      <div className="k-op-form">
        <StatGrid>
          <Stat label="件数" value="46 件" sub="無料の 2 か所は請求なし" />
          <Stat label="合計（税込）" value="¥ 1,207,800" sub="期限 12/31" />
        </StatGrid>
        <Note>
          <Fingerprint size={14} aria-hidden="true" /> 出す前に本人確認を取り直します（パスキー）。出した人・時刻・件数は運営の記録に残ります。値段は仮
        </Note>
      </div>
    </Confirm>
  );
}

/** 入金を記録する小窓：入金日・金額・振込名義・差。diff を渡すと差がある形（足りないので未入金のまま） */
export function PayDialog({ diff = false, onClose }: { diff?: boolean; onClose?: () => void }) {
  const amount = diff ? "¥10,000" : "¥16,500";
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose?.()}
      title="入金を記録"
      target="北村デザイン事務所 ・ 9 月分 ¥16,500（期限 10/31）"
      actions={
        <>
          <Button variant="outlined" onClick={onClose}>
            やめる
          </Button>
          <Button>記録する</Button>
        </>
      }
    >
      <div className="k-op-form">
        <TextField label="入金日" name="date" type="date" readOnly defaultValue="2026-11-02" />
        <TextField label="金額" name="amount" readOnly defaultValue={amount} />
        <TextField label="振込名義" hint="任意" name="payer" readOnly defaultValue="キタムラデザイン" />
        {diff ? (
          <p className="k-op-alert" role="status">
            差 ¥6,500 ・ 請求額より足りません。差を残して「未入金」のままにします
          </p>
        ) : (
          <Note>差 ¥0 ・ 請求額と同じ → 払われた にする</Note>
        )}
        <Note>
          足りないときは差を残して「未入金」のまま。多いときは次の請求から引くかを選ぶ。記録すると、顧客の請求書の画面も「払われた」になり、運営の記録に残る
        </Note>
      </div>
    </Dialog>
  );
}
