"use client";
// テスト仕様の表の見た目（段 5・K-450。枝 c/段5 の下絵・部品先行）。口とはまだつながず、値と押したときの関数を props で受けて描くだけ。
//   代表に聞くことのおすすめ（07_functional/段5-F4/代表に聞くこと.md）：種類は ① 機械 ② AI ③ 人。① のときは判定の型を選ぶ（8 つ）。
//   使わない（OFF）にするときは理由が必須。AI の案・AI の点検は押せない形（まだ使えません）。
//   ③ の項目を「誰が見るか未定」と出す行（キャンバスの △）は出さない。確認の結果の列は段 6 なので出さない。
import type { ChangeEvent } from "react";
import { Badge, Button, Confirm, Dialog, Select, Table, TextArea, TextField, type Column } from "@/components/k";
import { InertButton } from "@/features/F4/create-ticket/detail-head";
import "./test-spec.css";

const noop = (): void => undefined;

export type SpecKind = "machine" | "ai" | "human";

export const SPEC_KIND_LABEL: Record<SpecKind, string> = {
  machine: "① 機械",
  ai: "② AI",
  human: "③ 人",
};
/** 種類の説明（キャンバス TdCheck） */
export const SPEC_KIND_HELP =
  "① 機械：決まった調べ方で白黒つく ・ ② AI：別のセッションが根拠つきで判定 ・ ③ 人：人が見て決める";
/** ② ③ の判定のしかた（キャンバスの字） */
export const SPEC_JUDGE_AI = "別のセッションで 2 回判定・引用つき";
export const SPEC_JUDGE_HUMAN = "承認する人がチェック";

/** ① 機械の判定の型（8 つ） */
export const SPEC_JUDGE_TYPES: readonly string[] = [
  "必須の欄",
  "数値の一致と計算",
  "日付の前後と範囲",
  "登録値との照合",
  "禁止語と必須語",
  "形式",
  "文字数と添付",
  "他の成果物や前回との一致",
];

export interface SpecRow {
  id: string;
  title: string;
  kind: SpecKind;
  /** 判定のしかた（表に出す字。① は「型（対象）」・型が無ければ空） */
  judge: string;
  /** 使う（ON） */
  on: boolean;
  /** 使わない理由（OFF のとき） */
  offReason?: string;
}

export interface SpecActions {
  onAdd?: () => void;
  onLint?: () => void;
  onToggle?: (id: string) => void;
  onEdit?: (id: string) => void;
  onRemove?: (id: string) => void;
}

function KindBadge({ kind }: { kind: SpecKind }) {
  return <Badge tone={kind === "ai" ? "ai" : "neutral"}>{SPEC_KIND_LABEL[kind]}</Badge>;
}

function columns(a: SpecActions): Column<SpecRow>[] {
  return [
    {
      key: "use",
      header: "使う",
      cell: (r) => (
        <input
          type="checkbox"
          className="k-f4-spec-use"
          aria-label={`${r.title || "題名の無い項目"}を使う`}
          checked={r.on}
          onChange={() => a.onToggle?.(r.id)}
        />
      ),
    },
    {
      key: "title",
      header: "確認項目",
      cell: (r) => (
        <span className="k-f4-spec-title" data-off={r.on ? undefined : true}>
          <span>{r.title || "（題名が空です）"}</span>
          {r.on || !r.offReason ? null : <span className="k-f4-spec-off">{`使わない理由：${r.offReason}`}</span>}
        </span>
      ),
    },
    { key: "kind", header: "種類", cell: (r) => <KindBadge kind={r.kind} /> },
    {
      key: "judge",
      header: "判定のしかた",
      cell: (r) => (
        <span className="k-f4-spec-judge" data-off={r.on ? undefined : true}>
          {r.judge || "（判定の型が決まっていません）"}
        </span>
      ),
    },
    {
      key: "acts",
      header: <span className="sr-only">操作</span>,
      cell: (r) => (
        <span className="k-f4-spec-row-acts">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`${r.title || "題名の無い項目"}を直す`}
            onClick={() => a.onEdit?.(r.id)}
          >
            直す
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`${r.title || "題名の無い項目"}を消す`}
            onClick={() => a.onRemove?.(r.id)}
          >
            消す
          </Button>
        </span>
      ),
    },
  ];
}

const nameOf = (r: SpecRow): string => r.title || "題名の無い項目";

/** 幅 767 以下：表をやめ、1 項目 1 枚のカードを縦に並べる（768 以上は出さない） */
function SpecCards({ rows, actions, used }: { rows: readonly SpecRow[]; actions: SpecActions; used: number }) {
  return (
    <ul className="k-f4-spec-cards" aria-label={`項目 ${rows.length} 件（使う ${used} 件）`}>
      {rows.map((r) => (
        <li key={r.id} className="k-f4-spec-card">
          <label className="k-f4-spec-card-head">
            <input
              type="checkbox"
              className="k-f4-spec-use"
              checked={r.on}
              aria-label={`${nameOf(r)}を使う`}
              onChange={() => actions.onToggle?.(r.id)}
            />
            <span className="k-f4-spec-title" data-off={r.on ? undefined : true}>
              <span>{r.title || "（題名が空です）"}</span>
              {r.on || !r.offReason ? null : <span className="k-f4-spec-off">{`使わない理由：${r.offReason}`}</span>}
            </span>
          </label>
          <div className="k-f4-spec-card-meta">
            <KindBadge kind={r.kind} />
            <span className="k-f4-spec-judge" data-off={r.on ? undefined : true}>
              {r.judge || "（判定の型が決まっていません）"}
            </span>
          </div>
          <span className="k-f4-spec-row-acts">
            <Button variant="ghost" size="sm" aria-label={`${nameOf(r)}を直す`} onClick={() => actions.onEdit?.(r.id)}>
              直す
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`${nameOf(r)}を消す`}
              onClick={() => actions.onRemove?.(r.id)}
            >
              消す
            </Button>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** 項目が無いとき */
export function SpecEmpty({ onAdd }: { onAdd?: (() => void) | undefined }) {
  return (
    <div className="k-f4-spec-empty" role="status">
      <strong>テスト仕様の項目がありません</strong>
      <p>完了の条件に合わせて、確かめることを足してください。</p>
      <Button variant="outlined" size="sm" onClick={onAdd}>
        項目を足す
      </Button>
    </div>
  );
}

/** 詳細の本文のテスト仕様の区画（見出し・道具の行・表／空） */
export function SpecSection({ rows, ...actions }: { rows: readonly SpecRow[] } & SpecActions) {
  const used = rows.filter((r) => r.on).length;
  return (
    <section className="k-section k-f4-spec" aria-labelledby="k-f4-spec-title">
      <h2 id="k-f4-spec-title">
        テスト仕様
        <span className="k-f4-spec-hint">種類と判定のしかたを確かめる</span>
      </h2>
      <div className="k-f4-spec-box">
        <div className="k-f4-spec-acts">
          <Button variant="outlined" size="sm" onClick={actions.onAdd}>
            ＋ 項目を足す
          </Button>
          <Button variant="outlined" size="sm" onClick={actions.onLint}>
            抜けを点検する
          </Button>
          <InertButton size="sm" label="AI の案を出す（まだ使えません）">
            AI の案を出す
          </InertButton>
        </div>
        {rows.length === 0 ? (
          <SpecEmpty onAdd={actions.onAdd} />
        ) : (
          <>
            <div className="k-f4-spec-table">
              <Table
                caption={`項目 ${rows.length} 件（使う ${used} 件）`}
                columns={columns(actions)}
                rows={[...rows]}
                rowKey={(r) => r.id}
              />
            </div>
            <SpecCards rows={rows} actions={actions} used={used} />
          </>
        )}
      </div>
    </section>
  );
}

export interface SpecDraft {
  title: string;
  kind: SpecKind;
  /** ① のときの判定の型（空なら決めていない） */
  judgeType: string;
  /** ① のときの対象・条件（「EG-097 の月額」など） */
  judgeDetail: string;
}
export interface SpecDraftErrors {
  title?: string;
}

/** 項目を足す・直す小窓の中身（点検の小窓の「自分で項目を足す」も同じ形を使う） */
export function SpecFields({
  draft,
  errors = {},
  onChange,
}: {
  draft: SpecDraft;
  errors?: SpecDraftErrors;
  onChange?: (next: SpecDraft) => void;
}) {
  const set = (patch: Partial<SpecDraft>): void => onChange?.({ ...draft, ...patch });
  const machine = draft.kind === "machine";
  return (
    <div className="k-dialog-stack">
      <TextField
        label="確認すること"
        name="spec-title"
        required
        value={draft.title}
        error={errors.title}
        placeholder="例：振込先が正しい"
        {...(onChange
          ? { onChange: (e: ChangeEvent<HTMLInputElement>) => set({ title: e.target.value }) }
          : { readOnly: true })}
      />
      <Select
        label="種類"
        name="spec-kind"
        value={draft.kind}
        options={(Object.keys(SPEC_KIND_LABEL) as SpecKind[]).map((k) => ({ value: k, label: SPEC_KIND_LABEL[k] }))}
        description={SPEC_KIND_HELP}
        onValueChange={(v) => {
          if (v) set({ kind: v as SpecKind });
        }}
      />
      {machine ? (
        <>
          <Select
            label="判定の型"
            name="spec-judge-type"
            value={draft.judgeType || null}
            placeholder="選ぶ"
            options={SPEC_JUDGE_TYPES.map((t) => ({ value: t, label: t }))}
            description="決めておかないと、抜けの点検で「判定の型が無い」と出ます"
            onValueChange={(v) => set({ judgeType: v ?? "" })}
          />
          <TextField
            label="調べる対象・条件"
            name="spec-judge-detail"
            value={draft.judgeDetail}
            placeholder="例：EG-097 の月額"
            {...(onChange
              ? { onChange: (e: ChangeEvent<HTMLInputElement>) => set({ judgeDetail: e.target.value }) }
              : { readOnly: true })}
          />
        </>
      ) : (
        <p className="k-f4-spec-note">{draft.kind === "ai" ? SPEC_JUDGE_AI : SPEC_JUDGE_HUMAN}</p>
      )}
    </div>
  );
}

/** 項目を足す・直す小窓 */
export function SpecEditDialog({
  open,
  mode,
  draft,
  errors,
  busy = false,
  onChange,
  onSubmit,
  onCancel,
}: {
  open: boolean;
  mode: "add" | "edit";
  draft: SpecDraft;
  errors?: SpecDraftErrors;
  busy?: boolean;
  onChange?: (next: SpecDraft) => void;
  onSubmit?: () => void;
  onCancel?: () => void;
}) {
  return (
    <Dialog
      title={mode === "add" ? "テスト項目を足す" : "テスト項目を直す"}
      open={open}
      onOpenChange={(o) => {
        if (!o) onCancel?.();
      }}
      target="EG-119 問い合わせ（山田様）に一次返信する"
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={onCancel}>
            やめる
          </Button>
          <Button loading={busy} onClick={onSubmit}>
            {mode === "add" ? "足す" : "直す"}
          </Button>
        </>
      }
    >
      <SpecFields draft={draft} {...(errors ? { errors } : {})} {...(onChange ? { onChange } : {})} />
    </Dialog>
  );
}

/** 項目を使わない（OFF）小窓。理由が必須 */
export function SpecOffDialog({
  open,
  title,
  reason,
  error,
  busy = false,
  onReasonChange,
  onSubmit,
  onCancel,
}: {
  open: boolean;
  /** 使わなくする項目の題名 */
  title: string;
  reason: string;
  error?: string | undefined;
  busy?: boolean;
  onReasonChange?: (reason: string) => void;
  onSubmit?: () => void;
  onCancel?: () => void;
}) {
  return (
    <Dialog
      title="この項目を使わない"
      open={open}
      onOpenChange={(o) => {
        if (!o) onCancel?.();
      }}
      target={title}
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={onCancel}>
            やめる
          </Button>
          <Button loading={busy} onClick={onSubmit}>
            使わない
          </Button>
        </>
      }
    >
      <TextArea
        label="使わない理由"
        name="spec-off-reason"
        required
        rows={3}
        value={reason}
        error={error}
        description="使わない項目も表に残り、理由が一緒に出ます。あとで使うに戻せます。"
        {...(onReasonChange
          ? { onChange: (e: ChangeEvent<HTMLTextAreaElement>) => onReasonChange(e.target.value) }
          : { readOnly: true })}
      />
    </Dialog>
  );
}

/** 項目を消す確かめ */
export function SpecRemoveConfirm({
  open,
  title,
  busy = false,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  title: string;
  busy?: boolean;
  onOpenChange?: (open: boolean) => void;
  onConfirm?: () => void;
}) {
  return (
    <Confirm
      title={`「${title || "題名の無い項目"}」を消しますか`}
      description="表からなくなります。使わないだけにしたいときは、「使う」のチェックを外してください。"
      confirmLabel="消す"
      open={open}
      busy={busy}
      onOpenChange={onOpenChange ?? noop}
      onConfirm={onConfirm ?? noop}
    />
  );
}
