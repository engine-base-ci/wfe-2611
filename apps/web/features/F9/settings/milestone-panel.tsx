"use client";
// チケットの設定 › 節目のマスタ（v1.0.4・D-128.210・代表の答え answer=64c4dc682019・K-1493）。会社ごとに節目（名前と期日）を足す・直す・並べる・消す。
//   並びと形は状態・優先度のタブと同じ：左のつまみで並べ替え・直す・消す。節目の見え方は選ぶ欄の顔（Face・milestone：旗の印と期日）と同じ。
//   消す：使っているチケットがある節目は「別の節目に移す」か「節目を外す」を選んでから消す（Confirm の中）。
//   値を受け取って描くだけ（口は呼ばない）。live を渡すと値と動きを持つ（入れ物 milestones-container.tsx）・渡さない呼び方（下絵）は見た目だけ
import { GripVertical, Plus } from "lucide-react";
import {
  Button,
  Confirm,
  DateField,
  Dialog,
  Face,
  KSelect,
  NoticeBox,
  Radio,
  RadioGroup,
  TextArea,
  TextField,
} from "@/components/k";
import {
  deletePlan,
  type DeleteHow,
  type MilestoneDraft,
  type MilestoneProblems,
  type MilestoneRow,
} from "./milestones-shape";
import { dropProps, gripProps, type GripLive } from "./use-grip-order";

const DESC_PLACEHOLDER = "例：この日までに 12 月分の請求をすべて送る";
const LIMIT_TITLE = "節目は 200 までです";

const face = (m: MilestoneRow) => <Face look={{ kind: "milestone", name: m.name, due: m.dueMmdd }} />;

/** 直す欄・足す小窓の値と動き */
export interface MilestoneDraftLive {
  draft: MilestoneDraft;
  problems: MilestoneProblems;
  onDraft: (p: Partial<MilestoneDraft>) => void;
}

/** 直す欄の動き */
export interface MilestoneEditLive extends MilestoneDraftLive {
  /** 保存できる（変えた所がある） */
  canSave: boolean;
  busy: boolean;
}

/** 一覧の動き（入れ物が渡す） */
export interface MilestonesLive {
  edit?: MilestoneEditLive | undefined;
  onEdit: (id: string) => void;
  onCancel: () => void;
  onSave: () => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
  /** 200 に達して足せない */
  full: boolean;
  grip: GripLive;
}

/** 名前・期日・説明の 3 つの欄（直す欄と足す小窓で同じ物） */
function MilestoneFields({ d, today, prefix }: { d: MilestoneDraftLive; today: string; prefix: string }) {
  return (
    <>
      <TextField
        label="名前"
        name={`${prefix}_name`}
        value={d.draft.name}
        required
        error={d.problems.name}
        onChange={(e) => d.onDraft({ name: e.target.value })}
      />
      <DateField
        label="期日"
        name={`${prefix}_due`}
        value={d.draft.due || null}
        today={today}
        required
        error={d.problems.due ?? null}
        onChange={(ymd) => d.onDraft({ due: ymd ?? "" })}
      />
      <TextArea
        label="説明"
        name={`${prefix}_desc`}
        rows={2}
        value={d.draft.description}
        placeholder={DESC_PLACEHOLDER}
        error={d.problems.description}
        onChange={(e) => d.onDraft({ description: e.target.value })}
      />
    </>
  );
}

function MilestoneEdit({ m, today, live }: { m: MilestoneRow; today: string; live: MilestonesLive | undefined }) {
  const e = live?.edit;
  const shown: MilestoneEditLive = e ?? {
    draft: { name: m.name, due: m.due, description: m.description },
    problems: {},
    onDraft: () => undefined,
    canSave: false,
    busy: false,
  };
  return (
    <form
      className="k-f9s-stage-edit"
      aria-label={`節目「${m.name}」を直す`}
      noValidate
      onSubmit={(ev) => {
        ev.preventDefault();
        if (live && shown.canSave && !shown.busy) live.onSave();
      }}
    >
      <MilestoneFields d={shown} today={today} prefix="milestone" />
      <div className="k-f9s-acts">
        <Button variant="outlined" {...(live ? { onClick: live.onCancel } : {})}>
          やめる
        </Button>
        <Button type="submit" loading={shown.busy} {...(shown.canSave ? {} : { "aria-disabled": true })}>
          保存する
        </Button>
      </div>
    </form>
  );
}

export function MilestonesPanel({
  rows,
  editing = "",
  today,
  live,
}: {
  rows: readonly MilestoneRow[];
  editing?: string;
  today: string;
  live?: MilestonesLive | undefined;
}) {
  const grip = live?.grip;
  return (
    <div className="k-f9s-stack">
      <p className="k-f9s-hint">
        上から順に、節目を選ぶ所に並びます。左のつまみで並べ替えます。期日を過ぎた節目も、消すまでは選べます。
      </p>
      {rows.length === 0 ? (
        <p className="k-f9s-hint">節目はまだありません</p>
      ) : (
        <ol className="k-f9s-stages" aria-label="節目">
          {rows.map((m) => (
            <li
              key={m.id}
              className="k-f9s-stage"
              data-editing={m.id === editing || undefined}
              {...dropProps(m.id, grip)}
            >
              <div className="k-f9s-stage-row">
                <button
                  type="button"
                  className="k-f9s-grip"
                  aria-label={`${m.name}を並べ替える`}
                  {...gripProps({ id: m.id }, grip)}
                >
                  <GripVertical size={16} aria-hidden="true" />
                </button>
                {face(m)}
                <span className="k-f9s-lock">{m.used ? `${m.used} 件で使用中` : "まだ使われていません"}</span>
                <span className="k-f9s-stage-acts">
                  {m.id === editing ? null : (
                    <Button
                      variant="outlined"
                      size="sm"
                      aria-label={`${m.name}を直す`}
                      {...(live ? { onClick: () => live.onEdit(m.id) } : {})}
                    >
                      直す
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${m.name}を消す`}
                    {...(live ? { onClick: () => live.onDelete(m.id) } : {})}
                  >
                    消す
                  </Button>
                </span>
              </div>
              {m.id === editing ? <MilestoneEdit m={m} today={today} live={live} /> : null}
            </li>
          ))}
        </ol>
      )}
      <div>
        <Button
          variant="outlined"
          size="sm"
          icon={<Plus size={14} />}
          {...(live?.full ? { "aria-disabled": true, title: LIMIT_TITLE } : {})}
          {...(live ? { onClick: () => (live.full ? undefined : live.onAdd()) } : {})}
        >
          節目を足す
        </Button>
      </div>
    </div>
  );
}

/** 消す小窓の値と動き（入れ物が渡す） */
export interface MilestoneDeleteLive {
  open: boolean;
  how?: DeleteHow | undefined;
  /** 選んだ移す先（無ければ並びの先頭） */
  to?: string | undefined;
  /** 口の断り（使われた・移す先が消された）の赤字 */
  error?: string | undefined;
  /** そのほかの失敗の赤い箱 */
  notice?: string | undefined;
  busy: boolean;
  onHow: (how: DeleteHow) => void;
  onTo: (id: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}

/** 節目を消す：使っていなければ確かめだけ・使っていれば別の節目に移すか、節目を外すかを選んでから消す */
export function MilestoneDeleteDialog({
  target,
  rows,
  to,
  live,
}: {
  target: MilestoneRow;
  rows: readonly MilestoneRow[];
  to?: string;
  live?: MilestoneDeleteLive | undefined;
}) {
  const plan = deletePlan(rows, target.id, live?.how);
  const others = rows.filter((r) => r.id !== target.id);
  const moveTo = live?.to ?? to ?? plan.moveTo;
  const used = plan.used > 0;
  return (
    <Confirm
      open={live?.open ?? true}
      onOpenChange={(o) => (o || !live ? undefined : live.onClose())}
      onConfirm={() => live?.onConfirm()}
      busy={live?.busy ?? false}
      title={`節目「${target.name}」を消す`}
      {...(used
        ? {
            description: `「${target.name}」は ${plan.used} 件のチケットで使われています。そのチケットをどうするかを選んでください。`,
          }
        : {})}
      caution={[
        used
          ? "消した節目は元に戻せません。チケットの記録には節目を替えたことが残ります。"
          : "消した節目は元に戻せません。",
      ]}
      confirmLabel={plan.label}
    >
      {live?.notice ? <NoticeBox>{live.notice}</NoticeBox> : null}
      {live?.error ? <p className="k-err">{live.error}</p> : null}
      {used ? (
        <>
          <RadioGroup
            legend="使っているチケット"
            name="milestone_delete_how"
            value={plan.how ?? "clear"}
            onValueChange={(v) => live?.onHow(v as DeleteHow)}
            size="sm"
          >
            <Radio value="move" disabled={!plan.canMove}>
              別の節目に移す
            </Radio>
            <Radio value="clear">節目を外す（節目なしにする）</Radio>
          </RadioGroup>
          <KSelect
            label="移す先の節目"
            name="milestone_move_to"
            required
            disabled={plan.how !== "move"}
            value={plan.how === "move" ? moveTo : null}
            onChange={(v) => (v && live ? live.onTo(v) : undefined)}
            options={others.map((r) => ({
              value: r.id,
              label: r.name,
              look: { kind: "milestone", name: r.name, due: r.dueMmdd },
            }))}
          />
        </>
      ) : null}
    </Confirm>
  );
}

/** 足す小窓の値と動き（入れ物が渡す） */
export interface MilestoneAddLive extends MilestoneDraftLive {
  open: boolean;
  /** 口の断り（200 まで）の赤字 */
  error?: string | undefined;
  /** そのほかの失敗の赤い箱 */
  notice?: string | undefined;
  busy: boolean;
  onSubmit: () => void;
  onClose: () => void;
}

/** 節目を足す小窓（名前・期日〔初めは空〕・説明） */
export function MilestoneAddDialog({ today, live }: { today: string; live: MilestoneAddLive }) {
  const close = () => (live.busy ? undefined : live.onClose());
  const submit = () => (live.busy ? undefined : live.onSubmit());
  return (
    <Dialog
      open={live.open}
      onOpenChange={(o) => (o ? undefined : close())}
      title="節目を足す"
      actions={
        <>
          <Button variant="outlined" onClick={close} disabled={live.busy}>
            やめる
          </Button>
          <Button onClick={submit} loading={live.busy}>
            足す
          </Button>
        </>
      }
    >
      <form
        className="k-dialog-stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {live.notice ? <NoticeBox>{live.notice}</NoticeBox> : null}
        {live.error ? <p className="k-err">{live.error}</p> : null}
        <MilestoneFields d={live} today={today} prefix="new_milestone" />
      </form>
    </Dialog>
  );
}
