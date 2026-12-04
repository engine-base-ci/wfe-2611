"use client";
// チケットの設定 › 優先度のマスタ（v1.0.4・D2・代表の答え answer=08ef99a9aba9・K-1426）。会社ごとに優先度の段を足す・名前・色・印・並び・
//   「理由を必須にする」を決める。既定は 高・中・低で、高は理由が必須。並びと形は状態のタブ（StagesPanel）と同じ：左のつまみで並べ替え・直す・消す。
//   段の見え方は選ぶ欄の顔（components/k の Face・priority）と同じ物を出す（作る面・詳細・一覧の検索条件で同じ札になる）。
//   消す：使っているチケットがある段は、移す先の段を選んでから消す（Confirm の中に KSelect）。最後の 1 段と「既定」の段は消せない。
//   値を受け取って描くだけ（口は呼ばない）。live を渡すと値と動きを持つ（priorities-container.tsx）・渡さない呼び方（下絵）は見た目だけ
import { GripVertical, Plus } from "lucide-react";
import {
  Badge,
  Button,
  Checkbox,
  Confirm,
  Dialog,
  Face,
  KSelect,
  NoticeBox,
  Radio,
  RadioGroup,
  TextField,
} from "@/components/k";
import {
  PRIORITY_MAX,
  type PriorityDir,
  type PriorityDraft,
  type PriorityRow,
  type PriorityTone,
} from "./priorities-shape";
import { dropProps, gripProps, type GripLive } from "./use-grip-order";
import { ColorPick, TONES } from "./views";

export type { PriorityRow, PriorityTone } from "./priorities-shape";

/** 優先度で選べる色（見分けの色 8 つ ＋ 赤・灰） */
const PRIORITY_TONES: readonly { tone: PriorityTone; name: string }[] = [
  { tone: "danger", name: "赤" },
  ...TONES,
  { tone: "neutral", name: "灰" },
];
const DIRS: readonly { dir: PriorityDir; name: string }[] = [
  { dir: "up2", name: "二重の上向き" },
  { dir: "up", name: "上向き" },
  { dir: "flat", name: "横" },
  { dir: "down", name: "下向き" },
];
const REASON_HINT = "この段にするとき、理由の欄が必須になります";
const REASON_LOCKED = "既定の段は理由を必須にできません";
const ADD_FULL = "優先度は 8 つまでです";

const face = (p: PriorityRow) => (
  <Face look={{ kind: "priority", key: p.id, name: p.name, tone: p.tone, dir: p.dir }} />
);

/** 直している（足している）値と動き */
export interface PriorityDraftLive extends PriorityDraft {
  /** 名前の欄の下の赤字 */
  nameError?: string | undefined;
  /** 理由の欄の所の赤字（口の E-PRI-007） */
  reasonError?: string | undefined;
  /** 保存できる（変えた所がある・答えを待っていない） */
  canSave: boolean;
  onChange: (p: Partial<PriorityDraft>) => void;
}

/** 優先度の欄の動き（priorities-container.tsx が渡す。渡さない呼び方（下絵）は今の見た目のまま） */
export interface PrioritiesLive extends GripLive {
  draft?: PriorityDraftLive | undefined;
  onEdit: (id: string) => void;
  onCancel: () => void;
  onSave: () => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
}

/** 名前・色・印・理由を必須にする（直す欄と足す小窓で同じ欄） */
function PriorityFields({
  d,
  fieldKey,
  isDefault,
}: {
  d: PriorityDraftLive;
  /** ラジオの名前の頭（画面の中で一意） */
  fieldKey: string;
  isDefault: boolean;
}) {
  return (
    <>
      <TextField
        label="名前"
        name={`${fieldKey}_name`}
        value={d.name}
        required
        error={d.nameError}
        onChange={(e) => d.onChange({ name: e.target.value })}
      />
      <ColorPick<PriorityTone>
        value={d.tone}
        name={`${fieldKey}_tone`}
        tones={PRIORITY_TONES}
        onChange={(tone) => d.onChange({ tone })}
      />
      <RadioGroup
        legend="印"
        name={`${fieldKey}_dir`}
        value={d.dir}
        onValueChange={(v) => d.onChange({ dir: v as PriorityDir })}
        className="k-f9s-dirs"
      >
        {DIRS.map((x) => (
          <Radio key={x.dir} value={x.dir}>
            <Face look={{ kind: "priority", key: fieldKey, name: x.name, tone: d.tone, dir: x.dir }} />
          </Radio>
        ))}
      </RadioGroup>
      <Checkbox
        checked={isDefault ? false : d.reasonRequired}
        disabled={isDefault}
        onChange={(e) => d.onChange({ reasonRequired: e.target.checked })}
        data-choice="f9-priority"
        description={isDefault ? REASON_LOCKED : REASON_HINT}
      >
        理由を必須にする
      </Checkbox>
      {d.reasonError ? <p className="k-err">{d.reasonError}</p> : null}
    </>
  );
}

function PriorityEdit({ p, live }: { p: PriorityRow; live: PrioritiesLive | undefined }) {
  const d = live?.draft;
  if (!live || !d) {
    return (
      <div className="k-f9s-stage-edit">
        <TextField label="名前" name="priority_name" defaultValue={p.name} required />
        <ColorPick value={p.tone} name="priority_tone" tones={PRIORITY_TONES} />
        <RadioGroup legend="印" name="priority_dir" defaultValue={p.dir} className="k-f9s-dirs">
          {DIRS.map((x) => (
            <Radio key={x.dir} value={x.dir}>
              <Face look={{ kind: "priority", key: p.id, name: x.name, tone: p.tone, dir: x.dir }} />
            </Radio>
          ))}
        </RadioGroup>
        <Checkbox defaultChecked={p.reasonRequired} data-choice="f9-priority" description={REASON_HINT}>
          理由を必須にする
        </Checkbox>
        <div className="k-f9s-acts">
          <Button variant="outlined">やめる</Button>
          <Button>保存する</Button>
        </div>
      </div>
    );
  }
  return (
    <form
      className="k-f9s-stage-edit"
      aria-label={`優先度「${p.name}」を直す`}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (d.canSave) live.onSave();
      }}
    >
      <PriorityFields d={d} fieldKey="priority" isDefault={Boolean(p.isDefault)} />
      <div className="k-f9s-acts">
        <Button variant="outlined" onClick={live.onCancel}>
          やめる
        </Button>
        <Button type="submit" {...(d.canSave ? {} : { "aria-disabled": true })}>
          保存する
        </Button>
      </div>
    </form>
  );
}

const lockOf = (p: PriorityRow, size: number): string =>
  p.isDefault ? "新しいチケットの既定の段なので消せません" : size === 1 ? "最後の 1 段は消せません" : "";

export function PrioritiesPanel({
  rows,
  editing = "",
  live,
}: {
  rows: readonly PriorityRow[];
  editing?: string;
  live?: PrioritiesLive | undefined;
}) {
  const full = rows.length >= PRIORITY_MAX;
  return (
    <div className="k-f9s-stack">
      <p className="k-f9s-hint">
        上から順に、優先度を選ぶ所に並びます。左のつまみで並べ替えます。「理由が必須」の段にすると、理由を書かないとチケットを保存できません。
      </p>
      <ol className="k-f9s-stages" aria-label="優先度">
        {rows.map((p) => {
          const locked = lockOf(p, rows.length);
          return (
            <li
              key={p.id}
              className="k-f9s-stage"
              data-editing={p.id === editing || undefined}
              {...dropProps(p.id, live)}
            >
              <div className="k-f9s-stage-row">
                <button
                  type="button"
                  className="k-f9s-grip"
                  aria-label={`${p.name}を並べ替える`}
                  {...gripProps({ id: p.id }, live)}
                >
                  <GripVertical size={16} aria-hidden="true" />
                </button>
                {face(p)}
                {p.reasonRequired ? <Badge tone="warning">理由が必須</Badge> : null}
                {p.isDefault ? <Badge tone="neutral">既定</Badge> : null}
                <span className="k-f9s-lock">{`${p.used} 件で使用中`}</span>
                <span className="k-f9s-stage-acts">
                  {p.id === editing ? null : (
                    <Button
                      variant="outlined"
                      size="sm"
                      aria-label={`${p.name}を直す`}
                      {...(live ? { onClick: () => live.onEdit(p.id) } : {})}
                    >
                      直す
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${p.name}を消す`}
                    {...(locked
                      ? { "aria-disabled": true, tabIndex: -1, title: locked }
                      : live
                        ? { onClick: () => live.onDelete(p.id) }
                        : {})}
                  >
                    消す
                  </Button>
                </span>
              </div>
              {p.id === editing ? <PriorityEdit p={p} live={live} /> : null}
            </li>
          );
        })}
      </ol>
      <div>
        <Button
          variant="outlined"
          size="sm"
          icon={<Plus size={14} />}
          {...(full ? { "aria-disabled": true, title: ADD_FULL } : live ? { onClick: live.onAdd } : {})}
        >
          優先度を足す
        </Button>
      </div>
    </div>
  );
}

/** 優先度を足す小窓（状態のタブの足す小窓と同じ形・欄は直す欄と同じ） */
export function PriorityAddDialog({
  open,
  d,
  notice,
  busy,
  onSubmit,
  onClose,
}: {
  open: boolean;
  d: PriorityDraftLive;
  /** 小窓の上の赤い箱 */
  notice?: string | undefined;
  busy: boolean;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const close = () => {
    if (!busy) onClose();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => (o ? undefined : close())}
      title="優先度を足す"
      actions={
        <>
          <Button variant="outlined" onClick={close} disabled={busy}>
            やめる
          </Button>
          <Button onClick={() => (busy ? undefined : onSubmit())} loading={busy}>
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
          if (!busy) onSubmit();
        }}
      >
        {notice ? <NoticeBox>{notice}</NoticeBox> : null}
        <PriorityFields d={d} fieldKey="new_priority" isDefault={false} />
      </form>
    </Dialog>
  );
}

/** 消す小窓の値と動き（渡さない呼び方（下絵）は開いた見た目だけ） */
export interface PriorityDeleteLive {
  open: boolean;
  /** 移すチケットの数（0 なら移す先の欄を出さない） */
  count: number;
  busy: boolean;
  /** 小窓の中の赤字（E-PRI-005・006） */
  error?: string | undefined;
  /** 小窓の中の赤い箱（503・網の切れ・403） */
  notice?: string | undefined;
  onTo: (id: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}

/** 段を消す：使っているチケットがある段は移す先を選んでから消す・無ければ確かめだけ */
export function PriorityDeleteDialog({
  target,
  rows,
  to,
  live,
}: {
  target: PriorityRow;
  rows: readonly PriorityRow[];
  to: string | null;
  live?: PriorityDeleteLive | undefined;
}) {
  const others = rows.filter((r) => r.id !== target.id);
  const toName = others.find((r) => r.id === to)?.name ?? "移す先";
  const count = live ? live.count : target.used;
  const body = (
    <>
      {live?.notice ? <NoticeBox>{live.notice}</NoticeBox> : null}
      {count > 0 ? (
        <KSelect
          label="移す先の段"
          name="priority_move_to"
          required
          value={to}
          {...(live ? { onChange: (v: string | null) => (v ? live.onTo(v) : undefined) } : {})}
          options={others.map((r) => ({
            value: r.id,
            label: r.name,
            look: { kind: "priority", key: r.id, name: r.name, tone: r.tone, dir: r.dir },
          }))}
        />
      ) : null}
      {live?.error ? <p className="k-err">{live.error}</p> : null}
    </>
  );
  return (
    <Confirm
      open={live ? live.open : true}
      onOpenChange={(o) => (o || !live ? undefined : live.onClose())}
      onConfirm={live ? live.onConfirm : () => undefined}
      busy={live?.busy ?? false}
      title={`優先度「${target.name}」を消す`}
      description={
        count > 0
          ? `「${target.name}」は ${count} 件のチケットで使われています。消す前に、そのチケットを移す先の段を選んでください。`
          : "消した段は元に戻せません。"
      }
      {...(count > 0
        ? { caution: [`消した段は元に戻せません。チケットの記録には「優先度を${toName}に替えた」と残ります。`] }
        : {})}
      confirmLabel={count > 0 ? `${count} 件を移して消す` : "消す"}
    >
      {body}
    </Confirm>
  );
}
