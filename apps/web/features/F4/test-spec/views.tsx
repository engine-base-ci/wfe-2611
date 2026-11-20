"use client";
// テスト仕様の表の見た目（段 5・K-450。枝 c/段5 の下絵・部品先行）。口とはまだつながず、値と押したときの関数を props で受けて描くだけ。
//   代表に聞くことのおすすめ（07_functional/段5-F4/代表に聞くこと.md）：種類は ① 機械 ② AI ③ 人。① のときは判定の型を選び、型ごとの設定値を入れる。
//   使わない（OFF）にするときは理由が必須。AI の案・AI の点検は押せない形（まだ使えません）。
//   書けない人（readOnly）には、足す・点検・AI の案・直す・消すを出さず、「使う」のチェックだけ押せない形で残す。
//   読めない・待つ・断りは notice（赤い箱など）で渡す。幅 767 以下は表をやめ、1 項目 1 枚のカードにする。
//   ③ の項目を「誰が見るか未定」と出す行（キャンバスの △）は出さない。確認の結果の列は段 6 なので出さない。
import type { ChangeEvent, ReactNode } from "react";
import { Badge, Button, Confirm, Dialog, Table, TextArea, type Column } from "@/components/k";
import { InertButton } from "@/features/F4/create-ticket/detail-head";
import { SpecFields, type SpecFieldsProps } from "./spec-fields";
import { SPEC_KIND_LABEL, type SpecDraft, type SpecDraftErrors, type SpecKind, type SpecRow } from "./spec-types";
import "./test-spec.css";

// 型・字・設定値の表は spec-types.ts。これまでの import 先（views）でも読めるように出し直す
export * from "./spec-types";
export { SpecFields, type SpecFieldsProps } from "./spec-fields";

const noop = (): void => undefined;
const nameOf = (r: SpecRow): string => r.title || "題名の無い項目";

export interface SpecActions {
  onAdd?: (() => void) | undefined;
  onLint?: (() => void) | undefined;
  onToggle?: ((id: string) => void) | undefined;
  onEdit?: ((id: string) => void) | undefined;
  onRemove?: ((id: string) => void) | undefined;
}

function KindBadge({ kind }: { kind: SpecKind }) {
  return <Badge tone={kind === "ai" ? "ai" : "neutral"}>{SPEC_KIND_LABEL[kind]}</Badge>;
}

function UseCheck({ r, readOnly, onToggle }: { r: SpecRow; readOnly: boolean; onToggle?: (() => void) | undefined }) {
  return (
    <input
      type="checkbox"
      className="k-f4-spec-use"
      aria-label={`${nameOf(r)}を使う`}
      checked={r.on}
      disabled={readOnly}
      onChange={() => onToggle?.()}
    />
  );
}

function TitleCell({ r }: { r: SpecRow }) {
  return (
    <span className="k-f4-spec-title" data-off={r.on ? undefined : true}>
      <span>{r.title || "（題名が空です）"}</span>
      {r.on || !r.offReason ? null : <span className="k-f4-spec-off">{`使わない理由：${r.offReason}`}</span>}
    </span>
  );
}

function JudgeCell({ r }: { r: SpecRow }) {
  return (
    <span className="k-f4-spec-judge" data-off={r.on ? undefined : true}>
      {r.judge || "（判定の型が決まっていません）"}
    </span>
  );
}

function RowActs({ r, a }: { r: SpecRow; a: SpecActions }) {
  return (
    <span className="k-f4-spec-row-acts">
      <Button variant="ghost" size="sm" aria-label={`${nameOf(r)}を直す`} onClick={() => a.onEdit?.(r.id)}>
        直す
      </Button>
      <Button variant="ghost" size="sm" aria-label={`${nameOf(r)}を消す`} onClick={() => a.onRemove?.(r.id)}>
        消す
      </Button>
    </span>
  );
}

function columns(a: SpecActions, readOnly: boolean): Column<SpecRow>[] {
  const cols: Column<SpecRow>[] = [
    {
      key: "use",
      header: "使う",
      cell: (r) => <UseCheck r={r} readOnly={readOnly} onToggle={() => a.onToggle?.(r.id)} />,
    },
    { key: "title", header: "確認項目", cell: (r) => <TitleCell r={r} /> },
    { key: "kind", header: "種類", cell: (r) => <KindBadge kind={r.kind} /> },
    { key: "judge", header: "判定のしかた", cell: (r) => <JudgeCell r={r} /> },
  ];
  if (readOnly) return cols;
  return [
    ...cols,
    { key: "acts", header: <span className="sr-only">操作</span>, cell: (r) => <RowActs r={r} a={a} /> },
  ];
}

/** 幅 767 以下：表をやめ、1 項目 1 枚のカードを縦に並べる（768 以上は出さない） */
function SpecCards({
  rows,
  actions,
  used,
  readOnly,
}: {
  rows: readonly SpecRow[];
  actions: SpecActions;
  used: number;
  readOnly: boolean;
}) {
  return (
    <ul className="k-f4-spec-cards" aria-label={`項目 ${rows.length} 件（使う ${used} 件）`}>
      {rows.map((r) => (
        <li key={r.id} className="k-f4-spec-card">
          <label className="k-f4-spec-card-head">
            <UseCheck r={r} readOnly={readOnly} onToggle={() => actions.onToggle?.(r.id)} />
            <TitleCell r={r} />
          </label>
          <div className="k-f4-spec-card-meta">
            <KindBadge kind={r.kind} />
            <JudgeCell r={r} />
          </div>
          {readOnly ? null : <RowActs r={r} a={actions} />}
        </li>
      ))}
    </ul>
  );
}

/** 項目が無いとき（書けない人には足すボタンを出さない） */
export function SpecEmpty({ onAdd, readOnly = false }: { onAdd?: (() => void) | undefined; readOnly?: boolean }) {
  return (
    <div className="k-f4-spec-empty" role="status">
      <strong>テスト仕様の項目がありません</strong>
      {readOnly ? null : (
        <>
          <p>完了の条件に合わせて、確かめることを足してください。</p>
          <Button variant="outlined" size="sm" onClick={onAdd}>
            項目を足す
          </Button>
        </>
      )}
    </div>
  );
}

export interface SpecSectionProps extends SpecActions {
  rows: readonly SpecRow[];
  /** 書けない人（口の答えの can_edit が false・完了したチケット）。道具の行と直す・消すを出さず、「使う」は押せない形 */
  readOnly?: boolean;
  /** 閉じた形（詳細を開いたときは件数だけ出し、「開く」を押したときに読む）。見出しの行だけを出す */
  collapsed?: boolean;
  /** 閉じた形の件数（まだ読んでいないので rows ではなく口の件数を渡す） */
  count?: number;
  onOpen?: (() => void) | undefined;
  /** 表の代わりに箱の中へ出す物（読めない赤い箱と「もう一度読む」など）。あれば道具の行も出さない */
  notice?: ReactNode;
}

/** 詳細の本文のテスト仕様の区画（見出し・道具の行・表／空） */
export function SpecSection({
  rows,
  readOnly = false,
  notice,
  collapsed = false,
  count,
  onOpen,
  ...actions
}: SpecSectionProps) {
  if (collapsed) {
    return (
      <section className="k-f4-spec-fold" aria-labelledby="k-f4-spec-title">
        <h2 id="k-f4-spec-title">テスト仕様</h2>
        <span className="k-f4-spec-fold-count">{`${count ?? rows.length} 件`}</span>
        <Button variant="outlined" size="sm" aria-expanded={false} onClick={onOpen}>
          開く
        </Button>
      </section>
    );
  }
  const used = rows.filter((r) => r.on).length;
  const tools = !readOnly && !notice;
  return (
    <section className="k-section k-f4-spec" aria-labelledby="k-f4-spec-title">
      <h2 id="k-f4-spec-title">
        テスト仕様
        <span className="k-f4-spec-hint">種類と判定のしかたを確かめる</span>
      </h2>
      <div className="k-f4-spec-box">
        {tools ? (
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
        ) : null}
        {notice ? (
          <div className="k-f4-spec-notice">{notice}</div>
        ) : rows.length === 0 ? (
          <SpecEmpty onAdd={actions.onAdd} readOnly={readOnly} />
        ) : (
          <>
            <div className="k-f4-spec-table">
              <Table
                caption={`項目 ${rows.length} 件（使う ${used} 件）`}
                columns={columns(actions, readOnly)}
                rows={[...rows]}
                rowKey={(r) => r.id}
              />
            </div>
            <SpecCards rows={rows} actions={actions} used={used} readOnly={readOnly} />
          </>
        )}
      </div>
    </section>
  );
}

/** 項目を足す・直す小窓 */
export function SpecEditDialog({
  open,
  mode,
  target,
  draft,
  errors,
  notice,
  busy = false,
  judgeTypes,
  paramFields,
  onChange,
  onSubmit,
  onCancel,
}: {
  open: boolean;
  mode: "add" | "edit";
  /** 小窓の対象の行（このチケットの番号と題名） */
  target: string;
  draft: SpecDraft;
  errors?: SpecDraftErrors;
  /** 小窓の上の赤い箱（口の断り・「読み直す」など） */
  notice?: ReactNode;
  busy?: boolean;
  judgeTypes?: SpecFieldsProps["judgeTypes"];
  paramFields?: SpecFieldsProps["paramFields"];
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
      target={target}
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
      {notice ? <div className="k-f4-spec-dialog-notice">{notice}</div> : null}
      <SpecFields
        draft={draft}
        {...(errors ? { errors } : {})}
        {...(judgeTypes ? { judgeTypes } : {})}
        {...(paramFields ? { paramFields } : {})}
        {...(onChange ? { onChange } : {})}
      />
    </Dialog>
  );
}

/** 項目を使わない（OFF）小窓。理由が必須 */
export function SpecOffDialog({
  open,
  target,
  title,
  reason,
  error,
  notice,
  busy = false,
  onReasonChange,
  onSubmit,
  onCancel,
}: {
  open: boolean;
  /** 小窓の対象の行（このチケットの番号と題名） */
  target: string;
  /** 使わなくする項目の題名 */
  title: string;
  reason: string;
  error?: string | undefined;
  notice?: ReactNode;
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
      target={target}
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
      <div className="k-dialog-stack">
        {notice}
        <p className="k-f4-spec-note">{`項目：${title || "題名の無い項目"}`}</p>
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
      </div>
    </Dialog>
  );
}

/** 項目を消す確かめ */
export function SpecRemoveConfirm({
  open,
  title,
  notice,
  busy = false,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  title: string;
  /** 確かめの中の赤い箱（口の断り・「読み直す」など） */
  notice?: ReactNode;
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
    >
      {notice}
    </Confirm>
  );
}
