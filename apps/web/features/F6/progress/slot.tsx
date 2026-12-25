"use client";
// 段・保留・予定・実績の差し込み口の先（K-395）。値は詳細の答え（ticket.detail・progress-detail.ts）から作り、押したときの口は use-progress.ts に任せる
//   （この中に口も lib/api も書かない・K382-SL-001）。見た目は views.tsx の部品に値と押す関数を渡すだけ。
//   段は属性の「状態」の行の選ぶ欄 KSelect（K-1455・下絵 v104-notion-prop-stage）。頁と右の窓の両方で直せる（帯と知らせも窓に出す）。
//   一覧の右に開く詳細（layout が "side"）で今のままなのは予定・実績だけ（窓にはパネルが無い）。
//   知らせ（口の失敗）は notice.ts で分け合い、帯の入れ物の中（F5 の帯の後）に HoldBandSlot が描く（帯ではないので onWant は呼ばず yieldTo にも従わない）
import { useEffect, useState, type ReactNode } from "react";
import { KSelect, NoticeBox, colorOf, type KOption } from "@/components/k";
import { bandYieldTo, type BandSlotProps, type SlotTicket } from "@/features/F4/create-ticket/detail-slots";
import { catalogMessage } from "@/features/F5/approve-complete/message";
import { useComplete } from "@/features/F5/approve-complete/use-complete";
import { OpenWatch } from "@/features/F4/items/kind-group-fields";
import { clearProgressState } from "./notice";
import { holdErrorsOf, type HoldErrors } from "./hold-fields";
import { holdByLine, LOCKED_STAGES, progressOf, type ProgressView } from "./progress-detail";
import { TIME_ERROR_ID, toMinutes } from "./to-minutes";
import { useProgress } from "./use-progress";
import { useStageColors, type StageColors } from "./use-stage-colors";
import {
  ActualTime,
  ActualTimeEdit,
  HoldBand,
  HoldDialog,
  HoldReason,
  STAGES,
  StageMenu,
  hm,
  withColor,
  type StageView,
} from "./views";

interface Wrap {
  ticket: SlotTicket;
  children: ReactNode;
}

/** 会社が足した段（鍵が null）の選び肢の値 */
const CUSTOM_STAGE = "custom";
/** getTicket の答えの本文の木（K-560 の body.doc）。前の形の答えは undefined */
const bodyDocOf = (detail: SlotTicket["detail"]): unknown => {
  const body = detail["body"];
  return typeof body === "object" && body !== null ? (body as { doc?: unknown }).doc : undefined;
};
const targetOf = (number: string | null, title: string | null): string | undefined =>
  [number, title].filter(Boolean).join(" ") || undefined;

const optionOf = (s: StageView, disabled = false): KOption => ({
  value: s.key,
  label: s.name,
  look: { kind: "stage", name: s.name, color: colorOf(s) },
  disabled,
});

/** 今の段ごとの選び肢（上から）。完了は作業中で完了にできる人だけ押せる。完了の段は 完了・作業中（開き直す）だけ。
 *  色：今の段は詳細の答え（current）・ほかは会社の状態のマスタ（colors） */
function stageOptions(v: ProgressView, current: StageView, colors: StageColors): KOption[] {
  const of = (s: StageView, disabled = false) =>
    optionOf(s.key === current.key ? { ...s, color_key: current.color_key ?? null } : withColor(s, colors), disabled);
  if (v.stageKey === "done") return [of(STAGES.done), of(STAGES.doing)];
  const canDone = v.stageKey === "doing" && v.canComplete;
  const base = [of(STAGES.todo), of(STAGES.doing), of(STAGES.hold), of(STAGES.done, !canDone)];
  return v.stageKey === null ? [optionOf(current), ...base] : base;
}

/** 属性の「状態」の行の値（children＝今の段の字の札）。書ける人には選ぶ欄・仕組みの段は鍵の札・それ以外は字の札のまま */
export function StageSlot({ ticket, children }: Wrap): ReactNode {
  const v = progressOf(ticket.detail);
  const { busy, send } = useProgress(ticket);
  const { colors, load } = useStageColors();
  const [holding, setHolding] = useState(false);
  const [holdErrors, setHoldErrors] = useState<HoldErrors | undefined>(undefined);
  // 「完了」は F5 の完了の流れ（K-572・確認項目を読んで未チェックの注意の小窓か、そのまま完了）。小窓と知らせは F5 の帯が出す
  const complete = useComplete({ ticketId: ticket.id, doc: bodyDocOf(ticket.detail), onChanged: ticket.reload });
  if (!v.hasStage) return children;

  const current: StageView = { key: v.stageKey ?? CUSTOM_STAGE, name: v.stageName, color_key: v.stageColor };
  const locked = v.stageKey !== null && LOCKED_STAGES.has(v.stageKey);
  const target = targetOf(v.number, v.title);
  // 選んだ後は今の動きのまま：保留は小窓・完了は F5 の完了の流れ・ほかは段の組を 1 回（今の段と同じなら何もしない）
  const pick = (to: string | null) => {
    if (busy || to === null || to === current.key) return;
    if (to === STAGES.hold.key) {
      setHoldErrors(undefined);
      setHolding(true);
      return;
    }
    if (to === STAGES.done.key) {
      if (v.stageKey === "doing" && v.canComplete) void complete.start();
      return;
    }
    if (to === STAGES.todo.key || to === STAGES.doing.key) void send({ stage_key: to });
  };
  const submitHold = async (reason: string, resume: string) => {
    setHoldErrors(undefined);
    const sent = await send({ stage_key: "hold", hold_reason: reason, resume_condition: resume });
    if (sent.skipped) return;
    if (sent.ok || sent.close) setHolding(false);
    else setHoldErrors(holdErrorsOf(sent.details));
  };
  const showReason = v.stageKey === "hold" && v.hold !== null && bandYieldTo("hold", ticket.bands) !== null;
  return (
    <>
      {locked ? (
        <StageMenu stage={current} canChange locked />
      ) : v.canProgress ? (
        // 欄を開く手前でマスタの色を読み始める（種別の欄と同じ形・items/kind-group-fields.tsx の OpenWatch）
        <OpenWatch onOpen={load}>
          <KSelect
            label="状態"
            labelHidden
            name="prop-stage"
            size="row"
            options={stageOptions(v, current, colors)}
            value={current.key}
            disabled={busy}
            onChange={pick}
          />
        </OpenWatch>
      ) : (
        children
      )}
      {showReason && v.hold ? (
        <HoldReason reason={v.hold.reason} resume={v.hold.resume} by={holdByLine(v.hold)} />
      ) : null}
      {holding ? (
        <HoldDialog
          open
          errors={holdErrors}
          busy={busy}
          {...(target ? { target } : {})}
          onCancel={() => setHolding(false)}
          onSubmit={(reason, resume) => void submitHold(reason, resume)}
        />
      ) : null}
    </>
  );
}

/** 題名の下の帯の入れ物の中・渡しの帯の後。保留の帯（前の帯が出ている間は譲る）と、口の失敗の知らせ */
export function HoldBandSlot({ ticket, yieldTo, onWant }: BandSlotProps): ReactNode {
  const v = progressOf(ticket.detail);
  const { busy, notice, send } = useProgress(ticket);
  const want = v.stageKey === "hold" && v.hold !== null;
  useEffect(() => {
    onWant(want);
  }, [want, onWant]);
  const { id } = ticket;
  useEffect(() => () => clearProgressState(id), [id]);
  return (
    <>
      {notice ? <NoticeBox>{notice}</NoticeBox> : null}
      {want && v.hold && yieldTo === null ? (
        <HoldBand
          reason={v.hold.reason}
          resume={v.hold.resume}
          by={holdByLine(v.hold)}
          canChange={v.canProgress}
          busy={busy}
          onResume={() => void send({ stage_key: "doing" })}
        />
      ) : null}
    </>
  );
}

/** 「日付と時間」の「実績」の値。人の分は「時間」と「分」で書き直せる（口が書ける人だけ） */
export function ActualTimeSlot({ ticket, children }: Wrap): ReactNode {
  const v = progressOf(ticket.detail);
  const { busy, send } = useProgress(ticket);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  if (ticket.layout !== "page" || !v.time) return children;
  const { human, ai } = v.time;
  const save = async (hours: string, minutes: string) => {
    setError(undefined);
    const m = toMinutes(hours, minutes);
    if (!m.ok) {
      setError(catalogMessage(TIME_ERROR_ID));
      return;
    }
    const sent = await send({ actual_minutes: m.minutes });
    if (sent.skipped) return;
    if (sent.ok || sent.close) setEditing(false);
    else setError(sent.details.find((d) => d.field === "actual_minutes")?.message);
  };
  if (editing && v.canActual)
    return (
      <ActualTimeEdit
        hours={Math.floor(human / 60)}
        minutes={human % 60}
        ai={ai}
        error={error}
        busy={busy}
        onCancel={() => setEditing(false)}
        onSave={(h, m) => void save(h, m)}
      />
    );
  return (
    <ActualTime
      human={human}
      ai={ai}
      canEdit={v.canActual}
      onEdit={() => {
        setError(undefined);
        setEditing(true);
      }}
    />
  );
}

/** 「日付と時間」の「予定」の値（出すだけ）。予定が無ければ children（空） */
export function EstimateSlot({ ticket, children }: Wrap): ReactNode {
  const v = progressOf(ticket.detail);
  if (ticket.layout !== "page" || v.time === null || v.time.estimate === null) return children;
  return <>{hm(v.time.estimate)}</>;
}
