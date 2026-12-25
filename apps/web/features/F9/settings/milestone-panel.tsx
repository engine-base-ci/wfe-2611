"use client";
// チケットの設定 › マイルストーンのマスタ（v1.0.4・D-128.210・代表の答え answer=64c4dc682019・K-1493）。会社ごとにマイルストーン（名前と期日）を足す・直す・並べる・消す。
//   並びと形は状態・優先度のタブと同じ：左のつまみで並べ替え・直す・消す。マイルストーンの見え方は選ぶ欄の顔（Face・milestone：旗のついた色のタグと期日）と同じ。
//   色は 16 色から選ぶ（ColorPick・K-1626）。下の「見え方」に、そのマイルストーンのタグが出る
//   消す：使っているチケットがあるマイルストーンは「別のマイルストーンに移す」か「マイルストーンを外す」を選んでから消す（Confirm の中）。
//   値を受け取って描くだけ（口は呼ばない）。live を渡すと値と動きを持つ（入れ物 milestones-container.tsx）・渡さない呼び方（下絵）は見た目だけ
import { GripVertical } from "lucide-react";
import {
  Button,
  ColorPick,
  Confirm,
  DateField,
  Face,
  KSelect,
  NoticeBox,
  Radio,
  RadioGroup,
  TextArea,
  TextField,
  type ColorKey,
} from "@/components/k";
import {
  deletePlan,
  type DeleteHow,
  type MilestoneDraft,
  type MilestoneProblems,
  type MilestoneRow,
} from "./milestones-shape";
import { AddRowButton } from "./row-parts";
import { AddDialog } from "./settings-dialogs";
import { dropProps, gripProps, type GripLive } from "./use-grip-order";

const DESC_PLACEHOLDER = "例：この日までに 12 月分の請求をすべて送る";
const LIMIT_TITLE = "マイルストーンは 200 までです";

const lookOf = (m: MilestoneRow) => ({
  kind: "milestone" as const,
  name: m.name,
  color: m.tone,
  due: m.dueMmdd,
});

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

/** 名前・期日・説明・色の 4 つの欄（直す欄と足す小窓で同じ物）。saved は、まだ選び直していないときの色 */
function MilestoneFields({
  d,
  today,
  prefix,
  saved,
  onColor,
}: {
  d: MilestoneDraftLive;
  today: string;
  prefix: string;
  saved: ColorKey;
  onColor?: ((color: ColorKey) => void) | undefined;
}) {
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
      <ColorPick
        name={`${prefix}_color`}
        value={d.draft.tone ?? saved}
        onChange={onColor}
        lookOf={(color) => ({ kind: "milestone", name: d.draft.name, color })}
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
      aria-label={`マイルストーン「${m.name}」を直す`}
      noValidate
      onSubmit={(ev) => {
        ev.preventDefault();
        if (live && shown.canSave && !shown.busy) live.onSave();
      }}
    >
      <MilestoneFields
        d={shown}
        today={today}
        prefix="milestone"
        saved={m.tone}
        onColor={e ? (tone) => e.onDraft({ tone }) : undefined}
      />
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
        上から順に、マイルストーンを選ぶ所に並びます。左のつまみで並べ替えます。期日を過ぎたマイルストーンも、消すまでは選べます。
      </p>
      {rows.length === 0 ? (
        <p className="k-f9s-hint">マイルストーンはまだありません</p>
      ) : (
        <ol className="k-f9s-stages" aria-label="マイルストーン">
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
                <Face look={lookOf(m)} />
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
      <AddRowButton
        label="マイルストーンを足す"
        full={Boolean(live?.full)}
        fullTitle={LIMIT_TITLE}
        onAdd={live?.onAdd}
      />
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

/** マイルストーンを消す：使っていなければ確かめだけ・使っていれば別のマイルストーンに移すか、マイルストーンを外すかを選んでから消す */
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
      title={`マイルストーン「${target.name}」を消す`}
      {...(used
        ? {
            description: `「${target.name}」は ${plan.used} 件のチケットで使われています。そのチケットをどうするかを選んでください。`,
          }
        : {})}
      caution={[
        used
          ? "消したマイルストーンは元に戻せません。チケットの記録にはマイルストーンを替えたことが残ります。"
          : "消したマイルストーンは元に戻せません。",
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
              別のマイルストーンに移す
            </Radio>
            <Radio value="clear">マイルストーンを外す（マイルストーンなしにする）</Radio>
          </RadioGroup>
          <KSelect
            label="移す先のマイルストーン"
            name="milestone_move_to"
            required
            disabled={plan.how !== "move"}
            value={plan.how === "move" ? moveTo : null}
            onChange={(v) => (v && live ? live.onTo(v) : undefined)}
            options={others.map((r) => ({
              value: r.id,
              label: r.name,
              look: lookOf(r),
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

/** 足すときの初めの色（口の既定と同じ藍。選び直さなければ送らない） */
export const NEW_MILESTONE_COLOR: ColorKey = "indigo";

/** マイルストーンを足す小窓（名前・期日〔初めは空〕・説明・色〔初めは藍〕） */
export function MilestoneAddDialog({ today, live }: { today: string; live: MilestoneAddLive }) {
  return (
    <AddDialog
      open={live.open}
      title="マイルストーンを足す"
      notice={live.notice}
      busy={live.busy}
      onSubmit={live.onSubmit}
      onClose={live.onClose}
    >
      {live.error ? <p className="k-err">{live.error}</p> : null}
      <MilestoneFields
        d={live}
        today={today}
        prefix="new_milestone"
        saved={NEW_MILESTONE_COLOR}
        onColor={(tone) => live.onDraft({ tone })}
      />
    </AddDialog>
  );
}
