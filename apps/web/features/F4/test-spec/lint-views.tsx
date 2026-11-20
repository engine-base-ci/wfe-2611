"use client";
// 抜けを点検する小窓の見た目（段 5・K-451・キャンバス TdCheck。枝 c/段5 の下絵・部品先行）。口とはまだつながず、値と押したときの関数を props で受けて描くだけ。
//   代表に聞くことのおすすめ：点検は機械で見られる形だけ（空の項目・判定の型が無い・同じ題名・必須の確認が無い）。中身の良し悪しは見ない。
//   AI の点検は押せない形。「足した項目を業務の型にも入れる」は、型を作る側がまだ無いので押せない形。
import type { ReactNode } from "react";
import { Badge, Button, Dialog } from "@/components/k";
import { InertButton } from "@/features/F4/create-ticket/detail-head";
import { SpecFields, type SpecFieldsProps } from "./spec-fields";
import type { SpecDraft, SpecDraftErrors } from "./spec-types";
import "./test-spec.css";

export type LintKind = "empty-title" | "no-judge" | "same-title" | "no-required";

export const LINT_LABEL: Record<LintKind, string> = {
  "empty-title": "空の項目",
  "no-judge": "判定の型が無い",
  "same-title": "同じ題名",
  "no-required": "必須の確認が無い",
};
/** 引っかからなかった点検の字 */
export const LINT_OK_TEXT: Record<LintKind, string> = {
  "empty-title": "題名が空の項目は無い",
  "no-judge": "① 機械の項目に、判定の型が決まっていないものは無い",
  "same-title": "同じ題名の項目は無い",
  "no-required": "必須の確認はそろっている",
};

export interface LintFinding {
  kind: LintKind;
  /** 何が引っかかったか 1 文 */
  message: string;
  /** 引っかかった項目の id（直す先）。引っかかった項目が無い（足りない）ときは空＝ボタンは「足す」。必須の確認が OFF のときは項目の id が入る＝「直す」 */
  rowIds: readonly string[];
}

export interface LintDialogProps {
  open: boolean;
  /** 引っかかった点検（足りないかも） */
  found: readonly LintFinding[];
  /** 引っかからなかった点検（今ので足りている） */
  ok: readonly LintKind[];
  /** 「自分で項目を足す」の下書き */
  draft: SpecDraft;
  draftErrors?: SpecDraftErrors;
  busy?: boolean;
  /** 点検の結果を待っている間（結果の札と一覧の代わりに「点検しています」を出す） */
  loading?: boolean;
  /** 小窓の上の赤い箱（口の断り・「もう一度点検」など） */
  notice?: ReactNode;
  judgeTypes?: SpecFieldsProps["judgeTypes"];
  paramFields?: SpecFieldsProps["paramFields"];
  onDraftChange?: (next: SpecDraft) => void;
  /** 引っかかった項目を直す（「必須の確認が無い」は足す） */
  onFix?: (finding: LintFinding) => void;
  onSubmit?: () => void;
  onCancel?: () => void;
}

function Finding({ f, onFix }: { f: LintFinding; onFix?: ((f: LintFinding) => void) | undefined }) {
  return (
    <li className="k-f4-lint-item">
      <Badge tone="warning">{LINT_LABEL[f.kind]}</Badge>
      <span className="k-f4-lint-body">{f.message}</span>
      <Button variant="outlined" size="sm" onClick={() => onFix?.(f)}>
        {f.rowIds.length === 0 ? "足す" : "直す"}
      </Button>
    </li>
  );
}

/** 結果：足りないかも／今ので足りている */
function Results({
  found,
  ok,
  onFix,
}: {
  found: readonly LintFinding[];
  ok: readonly LintKind[];
  onFix?: ((f: LintFinding) => void) | undefined;
}) {
  return (
    <>
      <div className="k-f4-lint-chips">
        <Badge tone="warning">{`足りないかも ${found.length}`}</Badge>
        <Badge tone="success">{`今ので足りている ${ok.length}`}</Badge>
      </div>
      {found.length > 0 ? (
        <ul className="k-f4-lint-list" aria-label="足りないかも">
          {found.map((f) => (
            <Finding key={`${f.kind}:${f.rowIds.join(",")}:${f.message}`} f={f} onFix={onFix} />
          ))}
        </ul>
      ) : (
        <p className="k-f4-spec-note" role="status">
          足りないかもしれない所は見つかりませんでした。
        </p>
      )}
      <ul className="k-f4-lint-ok" aria-label="今ので足りている">
        {ok.map((k) => (
          <li key={k}>{`✓ ${LINT_OK_TEXT[k]}`}</li>
        ))}
      </ul>
    </>
  );
}

/** 抜けを点検する小窓 */
export function LintDialog(p: LintDialogProps) {
  return (
    <Dialog
      title="抜けを点検する"
      subtitle="機械で見られる点検の結果（中身の良し悪しは見ません）"
      open={p.open}
      onOpenChange={(o) => {
        if (!o) p.onCancel?.();
      }}
      actions={
        <>
          <Button variant="outlined" disabled={p.busy} onClick={p.onCancel}>
            やめる
          </Button>
          <Button loading={p.busy} onClick={p.onSubmit}>
            項目を足す
          </Button>
        </>
      }
    >
      <div className="k-dialog-stack">
        {p.notice}
        {p.loading ? (
          <p className="k-f4-spec-note" role="status" aria-busy="true">
            点検しています
          </p>
        ) : (
          <Results found={p.found} ok={p.ok} onFix={p.onFix} />
        )}
        <InertButton size="sm" label="AI でも点検する（まだ使えません）">
          AI でも点検する
        </InertButton>
        <p className="k-f4-lint-sub">自分で項目を足す</p>
        <SpecFields
          draft={p.draft}
          {...(p.draftErrors ? { errors: p.draftErrors } : {})}
          {...(p.judgeTypes ? { judgeTypes: p.judgeTypes } : {})}
          {...(p.paramFields ? { paramFields: p.paramFields } : {})}
          {...(p.onDraftChange ? { onChange: p.onDraftChange } : {})}
        />
        <label className="k-dialog-check k-f4-lint-off" aria-disabled="true" title="まだ使えません">
          <input type="checkbox" disabled />
          足した項目を業務の型にも入れる（次から最初から入る）
        </label>
        <p className="k-f4-spec-note">足すと本文の版が上がり、確認がやり直される</p>
      </div>
    </Dialog>
  );
}
