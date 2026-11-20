"use client";
// 見出しを足す・並べ替える・消す の見た目（段 5・K-448。枝 c/段5 の下絵・部品先行）。口とはまだつながず、値と押したときの関数を props で受けて描くだけ。
//   足せる見出し：相手・成果物・決定ログ・申し送り・自由欄（キャンバス Create の「＋ 見出しを足す」）。自由欄は名前を付けて足す。区画は 20 まで（キャンバス EdSection）。
//   必須の区画は消せない（押せない形・理由の字）。消すときは確かめを挟む（中身は版に残る）。
import { GripVertical } from "lucide-react";
import { useId, type ChangeEvent, type KeyboardEvent, type ReactNode } from "react";
import { Badge, Button, Confirm, Dialog, Menu, MenuItem, MenuPopup, MenuTrigger, TextField } from "@/components/k";
import "./add.css";

const noop = (): void => undefined;

/** 区画の数の上限（キャンバス EdSection「区画は種別ごとに 20 まで」） */
export const SECTION_LIMIT = 20;

export interface AddOption {
  key: string;
  label: string;
  hint: string;
  /** もうその区画がある（自由欄はいくつでも足せるので付けない） */
  exists?: boolean;
  /** ここでは足せない（口が書けない区画：成果物は実行が作り、決定ログは別の口が持つ）。押せない形で出す */
  locked?: boolean;
}

/** 足せない区画の title */
export const ADD_LOCKED_TITLE = "ここでは足せません";

/** 足せる見出し（キャンバス Create・EdSection の字） */
export const ADD_OPTIONS: readonly AddOption[] = [
  { key: "party", label: "相手", hint: "宛先・CC・先方の担当" },
  { key: "artifact", label: "成果物", hint: "作ったもの（請求書・見積・メール など）", locked: true },
  { key: "decision", label: "決定ログ", hint: "決まったこと", locked: true },
  { key: "handover", label: "申し送り", hint: "完了にするときに書く" },
  { key: "free", label: "自由欄", hint: "名前を付けて、自由に書く" },
];

/** 見出しの左のつまみ。つかんで動かす（↑↓ キーでも 1 つずつ動かせる） */
export function SectionGrip({
  label,
  disabled = false,
  onMove,
}: {
  /** 区画の名前（読み上げ「〈名前〉を並べ替える」） */
  label: string;
  disabled?: boolean;
  onMove?: ((direction: -1 | 1) => void) | undefined;
}) {
  const key = (e: KeyboardEvent<HTMLButtonElement>): void => {
    if (disabled || !onMove) return;
    if (e.key === "ArrowUp") onMove(-1);
    else if (e.key === "ArrowDown") onMove(1);
    else return;
    e.preventDefault();
  };
  return (
    <button
      type="button"
      className="k-f4-add-grip"
      aria-label={`${label}を並べ替える`}
      title="つかんで並べ替える（↑↓ キーでも動かせる）"
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      onKeyDown={key}
    >
      <GripVertical size={16} aria-hidden="true" />
    </button>
  );
}

/** 区画の「消す」。必須の区画は押せない形 */
export function RemoveSectionButton({
  label,
  required = false,
  onRemove,
}: {
  label: string;
  required?: boolean;
  onRemove?: (() => void) | undefined;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`${label}を消す`}
      {...(required ? { "aria-disabled": true, tabIndex: -1, title: "必須の区画は消せません" } : { onClick: onRemove })}
    >
      消す
    </Button>
  );
}

/** 並べ替え・消すの区画 1 つ（見出し：つまみ・名前・必須の印・消す。中身は children） */
export function ArrangeSection({
  label,
  required = false,
  writable = true,
  onMove,
  onRemove,
  children,
}: {
  label: string;
  required?: boolean;
  /** 書ける区画か。書けない区画（成果物・決定ログ・実行の記録など）は読むだけで、つまみも消すも出さない */
  writable?: boolean;
  onMove?: (direction: -1 | 1) => void;
  onRemove?: () => void;
  children: ReactNode;
}) {
  const nameId = useId();
  return (
    <section className="k-f4-add-sec" aria-labelledby={nameId}>
      <h2 className="k-f4-add-head">
        {writable ? <SectionGrip label={label} onMove={onMove} /> : null}
        <span id={nameId}>{label}</span>
        {required ? <Badge tone="neutral">必須</Badge> : null}
        {writable ? <RemoveSectionButton label={label} required={required} onRemove={onRemove} /> : null}
      </h2>
      {children}
    </section>
  );
}

/** 「＋ 見出しを足す（…）」と、足す区画の一覧。上限に着いたら押せない形で理由を出す */
export function AddSectionMenu({
  options = ADD_OPTIONS,
  count,
  limit = SECTION_LIMIT,
  defaultOpen = false,
  onPick,
}: {
  options?: readonly AddOption[];
  /** いまの区画の数 */
  count: number;
  limit?: number;
  defaultOpen?: boolean;
  onPick?: (key: string) => void;
}) {
  const full = count >= limit;
  const names = options
    .filter((o) => !o.locked)
    .map((o) => o.label)
    .join("・");
  return (
    <div>
      <Menu defaultOpen={defaultOpen && !full}>
        <MenuTrigger className="k-f4-add-trigger" disabled={full}>
          {`＋ 見出しを足す（${names} など）`}
        </MenuTrigger>
        <MenuPopup align="start" className="k-f4-add-popup">
          <div className="k-f4-add-caption">足す見出しを選ぶ</div>
          {options.map((o) => (
            <MenuItem
              key={o.key}
              className="k-f4-add-item"
              disabled={Boolean(o.exists) || Boolean(o.locked)}
              onSelect={o.exists || o.locked ? undefined : () => onPick?.(o.key)}
            >
              <span className="k-f4-add-main" {...(o.locked ? { title: ADD_LOCKED_TITLE } : {})}>
                <span>{o.label}</span>
                <small>{o.exists ? "もうあります" : o.hint}</small>
              </span>
            </MenuItem>
          ))}
        </MenuPopup>
      </Menu>
      {full ? (
        <p className="k-f4-add-limit">{`区画は ${limit} までです。足すには、使わない区画を消してください。`}</p>
      ) : null}
    </div>
  );
}

/** 自由欄の名前を付ける小窓 */
export function FreeSectionNameDialog({
  open,
  name,
  error,
  busy = false,
  onNameChange,
  onSubmit,
  onCancel,
}: {
  open: boolean;
  name: string;
  /** 名前の理由（空・同じ名前がある など） */
  error?: string | undefined;
  busy?: boolean;
  onNameChange?: (name: string) => void;
  onSubmit?: () => void;
  onCancel?: () => void;
}) {
  return (
    <Dialog
      title="自由欄に名前を付ける"
      open={open}
      onOpenChange={(o) => {
        if (!o) onCancel?.();
      }}
      description="この名前が見出しになります。"
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={onCancel}>
            やめる
          </Button>
          <Button loading={busy} onClick={onSubmit}>
            足す
          </Button>
        </>
      }
    >
      <TextField
        label="区画の名前"
        name="free-section-name"
        required
        value={name}
        error={error}
        placeholder="例：お客様への説明"
        {...(onNameChange
          ? { onChange: (e: ChangeEvent<HTMLInputElement>) => onNameChange(e.target.value) }
          : { readOnly: true })}
      />
    </Dialog>
  );
}

/** 区画を消す確かめ（中身は版に残るので、版と差分から戻せる） */
export function RemoveSectionConfirm({
  open,
  label,
  busy = false,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  label: string;
  busy?: boolean;
  onOpenChange?: (open: boolean) => void;
  onConfirm?: () => void;
}) {
  return (
    <Confirm
      title={`「${label}」を消しますか`}
      description="この区画の中身も一緒に消えます。中身は版に残るので、版と差分から戻せます。"
      confirmLabel="消す"
      open={open}
      busy={busy}
      onOpenChange={onOpenChange ?? noop}
      onConfirm={onConfirm ?? noop}
    />
  );
}
