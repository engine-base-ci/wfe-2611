"use client";
// 段 6 core の下絵（チケットの詳細の側）：止める・取り下げる・確認の表・自分で直す・差し戻す・試し打ち・完了の後・作って AI に任せる。
//   どの状態も代表に聞くことの ★（勧め）の形で描く。ticket はその状態を本物にする画面の葉（切り方.md 1 章）。
import type { ReactNode } from "react";
import { Band, BandLine, Button, Prose, Shell, Toaster } from "@/components/k";
import { ArtifactCardMore, SelfEditSurface } from "@/features/F5/more/artifact";
import {
  ApprovalBand,
  CannotDelegateBand,
  CompletedBand,
  DryBand,
  ExecutingBand,
  QueuedBand,
  Refused,
  RunningBand,
  StoppedBand,
  TrailLine,
} from "@/features/F5/more/bands";
import { ChecksTable, checksSummary, type CheckRow } from "@/features/F5/more/checks";
import {
  ApproveConfirmMore,
  DryConfirm,
  ReturnMoreDialog,
  StopApprovalConfirm,
  StopRunConfirm,
  WithdrawConfirm,
} from "@/features/F5/more/dialogs";
import "@/features/F4/create-ticket/create-ticket.css";
import type { Theme } from "@/lib/theme";
import type { MockEntry } from "../types";
import { ME, TicketPage } from "./core-page";

export const TICKET_ENTRIES: readonly MockEntry[] = [
  { id: "stop-running-band", screen: "tickets", ps: "PS2", label: "任せる帯：作っているとき［止める］が押せる", ticket: "K-734" },
  { id: "stop-running-confirm", screen: "tickets", ps: "PS2", label: "AI を止める確かめの小窓", ticket: "K-734" },
  { id: "stop-running-busy", screen: "tickets", ps: "PS2", label: "止めています（小窓の主ボタンが処理中）", ticket: "K-734" },
  { id: "stop-approval-band", screen: "tickets", ps: "PS2", label: "承認の帯：［止める］が押せる", ticket: "K-734" },
  { id: "stop-approval-confirm", screen: "tickets", ps: "PS2", label: "承認待ちの成果物を使わずに止める確かめの小窓", ticket: "K-734" },
  { id: "stop-stopped-band", screen: "tickets", ps: "PS2", label: "止めた後の帯（AI に任せ直せる）", ticket: "K-734" },
  { id: "stop-approval-stopped", screen: "tickets", ps: "PS2", label: "承認待ちを止めた後（成果物は残り作業中に戻る）", ticket: "K-734" },
  { id: "stop-ignored-result", screen: "tickets", ps: "PS2", label: "止めた後に届いた結果を使わなかった 1 行", ticket: "K-734" },
  { id: "stop-conflict", screen: "tickets", ps: "PS2", label: "止める口が断った：もう止まっていた（409）", ticket: "K-734" },
  { id: "stop-denied", screen: "tickets", ps: "PS2", label: "止める権限が無い人に断られた", ticket: "K-734" },
  { id: "withdraw-band", screen: "tickets", ps: "PS2", label: "実行待ちの帯：［承認を取り下げる］が押せる", ticket: "K-735" },
  { id: "withdraw-confirm", screen: "tickets", ps: "PS2", label: "承認を取り下げる確かめの小窓", ticket: "K-735" },
  { id: "withdraw-done", screen: "tickets", ps: "PS2", label: "取り下げた後（承認待ちに戻る・やり取りに 1 行）", ticket: "K-735" },
  { id: "withdraw-late", screen: "tickets", ps: "PS2", label: "間に合わなかった：実行が始まっていた（409）", ticket: "K-735" },
  { id: "checks-table", screen: "tickets", ps: "PS2", label: "承認の帯の下の確認の表（AI が確かめた 3 ・ 人 1 ・ まだ 1）", ticket: "K-740" },
  { id: "checks-failed", screen: "tickets", ps: "PS2", label: "止まった帯の確認の表（AI が確かめた物だけチェック）", ticket: "K-740" },
  { id: "checks-queue-column", screen: "approvals", ps: "PS2", label: "承認待ちの列「確認」の新しい形", ticket: "K-740" },
  { id: "checks-approve-modal", screen: "tickets", ps: "PS2", label: "承認の確かめ：チェックの無い確認項目が 2 件（聞くこと 4）", ticket: "K-740" },
  { id: "checks-none", screen: "tickets", ps: "PS2", label: "確認項目を使わない（検査なしと理由）", ticket: "K-740" },
  { id: "selfedit-band", screen: "tickets", ps: "PS2", label: "承認の帯：［自分で直す］が押せる", ticket: "K-743" },
  { id: "selfedit-editing", screen: "tickets", ps: "PS2", label: "成果物を直す面", ticket: "K-743" },
  { id: "selfedit-saving", screen: "tickets", ps: "PS2", label: "保存しています", ticket: "K-743" },
  { id: "selfedit-saved", screen: "tickets", ps: "PS2", label: "保存できた（版 3・成果物は高本が直しました）", ticket: "K-743" },
  { id: "selfedit-conflict", screen: "tickets", ps: "PS2", label: "先にほかの人が直していた（409）", ticket: "K-743" },
  { id: "return-modal", screen: "tickets", ps: "PS2", label: "差し戻す小窓：次は AI が直す（聞くこと 7）", ticket: "K-745" },
  { id: "return-modal-self", screen: "tickets", ps: "PS2", label: "差し戻す小窓：次は自分で直すを選んだ", ticket: "K-745" },
  { id: "return-error", screen: "tickets", ps: "PS2", label: "差し戻す小窓：理由が空で押した", ticket: "K-745" },
  { id: "return-self-band", screen: "tickets", ps: "PS2", label: "自分で直すを選んで差し戻した後の帯", ticket: "K-745" },
  { id: "return-knowledge", screen: "tickets", ps: "PS2", label: "差し戻した後のやり取りの［ナレッジに残す］（聞くこと 7）", ticket: "K-768" },
  { id: "dry-card", screen: "tickets", ps: "PS2", label: "成果物のカード：［試し打ち（自分宛）］が押せる", ticket: "K-747" },
  { id: "dry-confirm", screen: "tickets", ps: "PS2", label: "試し打ちの確かめ（あなた宛て・本来の宛先には送らない）", ticket: "K-747" },
  { id: "dry-running", screen: "tickets", ps: "PS2", label: "試し打ち中", ticket: "K-747" },
  { id: "dry-done", screen: "tickets", ps: "PS2", label: "試し打ちが届いた", ticket: "K-747" },
  { id: "dry-stopped", screen: "tickets", ps: "PS2", label: "試し打ちが止まった（宛先を差し替えられない操作）", ticket: "K-747" },
  { id: "complete-done-band", screen: "tickets", ps: "PS2", label: "完了した後の帯：［ナレッジに残す］（聞くこと 13）", ticket: "K-768" },
  { id: "create-delegate-form", screen: "tickets", ps: "PS2", label: "作る面の［作って AI に任せる］（聞くこと 15）", ticket: "K-767" },
  { id: "create-delegate-failed", screen: "tickets", ps: "PS2", label: "作ったが任せられなかった：詳細の帯に理由", ticket: "K-767" },
];

const ROWS: readonly CheckRow[] = [
  { text: "金額が見積の月額と一致している", who: "ai", at: "11/01 09:12", basis: "PDF の合計 1,716,000 円 ＝ 見積 EG-097 の月額と追加対応の合計" },
  { text: "インボイスの必須記載事項を満たしている", who: "ai", at: "11/01 09:12", basis: "登録番号・税率ごとの金額と税額が PDF にある" },
  { text: "宛名と CC が取引先のルールどおり", who: "ai", at: "11/01 09:12", basis: "宛先は経理部 山田様・CC は鈴木様" },
  { text: "送る前に PDF を目で見る", who: { human: ME }, at: "11/01 10:18" },
  { text: "山田様へのメールの文面を確かめる", who: null },
];
const ROWS_PENDING: readonly CheckRow[] = [
  ...ROWS.slice(0, 3),
  { text: "送る前に PDF を目で見る", who: null },
  ROWS[4]!,
];
const ROWS_FAILED: readonly CheckRow[] = [
  { text: "金額が見積の月額と一致している", who: null },
  { text: "インボイスの必須記載事項を満たしている", who: "ai", at: "11/01 09:10", basis: "登録番号・税率ごとの金額と税額が PDF にある" },
  { text: "送る前に PDF を目で見る", who: null },
];

const summary = (rows: readonly CheckRow[]) => `成果物は 11/01 09:12 に作成 ・ 確認 ${checksSummary(rows)}`;
const REASON = "10/19 の追加対応は無償なので外してください";

type ApprovalOpts = { extra?: ReactNode; card?: ReactNode; rows?: readonly CheckRow[]; edited?: string };
type Parts = { band: ReactNode; below: ReactNode };

/** 承認待ちの帯の並び：帯・成果物のカード・確認の表 */
function approval({ extra, card, rows = ROWS, edited }: ApprovalOpts = {}): Parts {
  return {
    band: (
      <>
        <ApprovalBand summary={summary(rows)} />
        {extra}
      </>
    ),
    below: (
      <>
        {card ?? <ArtifactCardMore version={1} />}
        <ChecksTable rows={rows} {...(edited ? { edited } : {})} />
      </>
    ),
  };
}

export function ticketView(id: string, theme: Theme): ReactNode | null {
  const page = (stage: "doing" | "awaiting_approval" | "done", band: ReactNode, below?: ReactNode, dialog?: ReactNode) => (
    <TicketPage theme={theme} ps="PS2" stage={stage} band={band} below={below} dialog={dialog} />
  );
  const aw = (o: ApprovalOpts = {}, dialog?: ReactNode) => {
    const p = approval(o);
    return page("awaiting_approval", p.band, p.below, dialog);
  };
  const stopped = (title: string, sub: string, line?: string) => <StoppedBand title={title} sub={sub} {...(line ? { line } : {})} />;
  switch (id) {
    case "stop-running-band":
      return page("doing", <RunningBand />);
    case "stop-running-confirm":
      return page("doing", <RunningBand />, undefined, <StopRunConfirm />);
    case "stop-running-busy":
      return page("doing", <RunningBand busy />, undefined, <StopRunConfirm busy />);
    case "stop-approval-band":
      return aw();
    case "stop-approval-confirm":
      return aw({}, <StopApprovalConfirm />);
    case "stop-stopped-band":
      return page("doing", stopped("高本のAI を止めました", "高本が 11/01 10:40 に止めました。止める前にできていた物は残っています"));
    case "stop-approval-stopped":
      return page(
        "doing",
        stopped("承認待ちの成果物を止めました", "この成果物は送っていません。チケットは作業中に戻りました"),
        <TrailLine time="11/01 10:42">高本が承認待ちを止めました（成果物の版 1 は残っています）</TrailLine>,
      );
    case "stop-ignored-result":
      return page(
        "doing",
        stopped("高本のAI を止めました", "高本が 11/01 10:40 に止めました。止める前にできていた物は残っています"),
        <TrailLine time="11/01 10:52">止めたので、届いた結果は使いませんでした</TrailLine>,
      );
    case "stop-conflict":
      return page(
        "doing",
        <>
          <Refused>この AI はもう止まっていました。表示を読み直しました</Refused>
          <RunningBand />
        </>,
      );
    case "stop-denied":
      return page(
        "doing",
        <>
          <Refused>この AI を止められるのは、任せた人と担当者です</Refused>
          <RunningBand />
        </>,
      );
    case "withdraw-band":
      return page("doing", <QueuedBand />);
    case "withdraw-confirm":
      return page("doing", <QueuedBand />, undefined, <WithdrawConfirm />);
    case "withdraw-done":
      return aw({ extra: <TrailLine time="11/01 10:24">高本が承認を取り下げました（承認待ちに戻りました）</TrailLine> });
    case "withdraw-late":
      return page(
        "doing",
        <>
          <Refused>もう実行が始まっています。止めるには［止める］を押してください</Refused>
          <ExecutingBand />
        </>,
      );
    case "checks-table":
      return aw();
    case "checks-failed":
      return page(
        "doing",
        <Band tone="danger" role="alert" title="高本のAI が止まりました" acts={<Button>AI に任せる</Button>}>
          <BandLine>金額が見積 EG-097 の月額と合いませんでした</BandLine>
        </Band>,
        <ChecksTable rows={ROWS_FAILED} />,
      );
    case "checks-approve-modal":
      return aw(
        { rows: ROWS_PENDING },
        <ApproveConfirmMore pending={["送る前に PDF を目で見る", "山田様へのメールの文面を確かめる"]} picked={[true, false]} />,
      );
    case "checks-none":
      return page(
        "awaiting_approval",
        <ApprovalBand summary="成果物は 11/01 09:12 に作成 ・ 確認 検査なし" />,
        <>
          <ArtifactCardMore version={1} />
          <ChecksTable rows={[]} noneReason="社内の確認だけで済む作業なので、確認項目は使わないと決めました" />
        </>,
      );
    case "selfedit-band":
      return aw();
    case "selfedit-editing":
      return aw({ card: <SelfEditSurface state="editing" /> });
    case "selfedit-saving":
      return aw({ card: <SelfEditSurface state="saving" /> });
    case "selfedit-saved":
      return aw({
        card: <ArtifactCardMore version={3} />,
        edited: "成果物は 高本 が直しました（版 3）",
        extra: <TrailLine time="11/01 10:48">高本が成果物を直しました（版 3）。AI のチェックは残っています</TrailLine>,
      });
    case "selfedit-conflict":
      return aw({
        card: <SelfEditSurface state="conflict" />,
        extra: <Refused>先にほかの人が成果物を直していました（版 2）。開き直して、続きから直してください</Refused>,
      });
    case "return-modal":
      return aw({}, <ReturnMoreDialog who="ai" note={REASON} />);
    case "return-modal-self":
      return aw({}, <ReturnMoreDialog who="self" note={REASON} />);
    case "return-error":
      return aw({}, <ReturnMoreDialog who="ai" note="" error="差し戻す理由を書いてください" />);
    case "return-self-band":
      return page(
        "doing",
        stopped("差し戻しました。次は 高本 が直します", `理由：${REASON}`),
        <TrailLine time="11/01 10:50">高本が差し戻しました（直すのは自分）</TrailLine>,
      );
    case "return-knowledge":
      return page(
        "doing",
        <RunningBand />,
        <p className="k-more-trail">
          <time>11/01 10:50</time>
          <span>{`高本が差し戻しました（直すのは AI）。理由：${REASON}`}</span>
          <Button size="sm" variant="outlined">
            ナレッジに残す
          </Button>
        </p>,
      );
    case "dry-card":
      return aw();
    case "dry-confirm":
      return aw({}, <DryConfirm />);
    case "dry-running":
      return aw({ extra: <DryBand kind="running" /> });
    case "dry-done":
      return aw({ extra: <DryBand kind="done" /> });
    case "dry-stopped":
      return aw({ extra: <DryBand kind="stopped" /> });
    case "complete-done-band":
      return page("done", <CompletedBand />);
    case "create-delegate-form":
      return <CreateFace theme={theme} />;
    case "create-delegate-failed":
      return page(
        "doing",
        <CannotDelegateBand />,
        <TrailLine time="11/01 17:44">高本がチケットを作り、AI に任せようとしました</TrailLine>,
      );
    default:
      return null;
  }
}

/** 作る面の足：［作って AI に任せる］が押せる（面の中身は F4 の作る面。ここは下の足と、見出しの 1 枚だけ） */
function CreateFace({ theme }: { theme: Theme }) {
  return (
    <Toaster>
      <Shell
        role="R1"
        screen="tickets"
        crumbs={[{ label: "チケット", href: "/tickets" }, { label: "作る" }]}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={{ name: ME, initial: "高" }}
        bridgeConnected
        theme={theme}
      >
        <section className="k-root k-page" aria-label="チケットを作る">
          <div className="k-create-card">
            <h2>セイコー様へ 12 月分の請求書を送る</h2>
            <Prose>目的：セイコー様に 12 月分の保守費を請求し、12/31 までに入金してもらう。</Prose>
          </div>
          <div className="k-create-foot">
            <p>作るとチケットになり、担当者に知らせが届きます</p>
            <div className="k-create-foot-acts">
              <Button variant="outlined">下書きのまま閉じる</Button>
              <Button variant="outlined">作る</Button>
              <Button>作って AI に任せる</Button>
            </div>
          </div>
        </section>
      </Shell>
    </Toaster>
  );
}
