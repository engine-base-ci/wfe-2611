"use client";
// 確認項目の行（K-450・下絵 f4v2-specs・f4v2-spec-edit・f4v2-create-specs）。箱＋文＋「外す」。見た目は features/F4/doc/detail-extra.tsx の SpecsItemV3 と同じ class と並び。
//   詳細：文を押すとその場で入力に替わる（Enter で決める・Esc でやめる）。直せるのはチェックが付いていない間だけ（D-150.55）。
//   出どころ knowledge の行は文と「外す」が押せない形（箱は押せる）。can_edit が false なら全部押せない形。
//   作る面：箱は押せない形（作る前に確かめた事は無い）・文は字だけ・「外す」で画面の中から消える。
//   押せない形（D-145.9）：在る・aria-disabled・薄さは正本の CSS・押しても Enter でも何も起きない
//   K-1459：本文の中のチェックの行の作法（下絵 v104-notion-specs）。行の間に線を出さない・済は字を薄く線で消す。
//     ホバーで行の左に「＋」（前からの足す小窓を開く・足した順の末尾に入る）と「⋮⋮」（並べ替えの口が無いので押せない形・D-128.207）。
//     印はどちらも tabindex -1（キーボードの順は 箱・文・外す のまま）。溝と印の部品は notion.css（K-1450）
import { GripVertical, Plus } from "lucide-react";
import { useEffect, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Button, Checkbox, TextField } from "@/components/k";
import "@/features/F4/doc/notion/notion.css";
import "./specs.css";
import { SpecFromOf } from "@/features/F9/knowledge/spec-from";
import type { EditResult } from "./use-test-specs";
import { TEXT, titleProblem, trimTitle } from "./spec-text";

export interface SpecLineView {
  title: string;
  checked: boolean;
  /** 出どころ（manual・knowledge・ai）。作る面は無い */
  source?: string;
  /** 必ず守るから入った行の出どころのページ（K-726・印は F9 の部品が出す） */
  source_page?: { id: string; title: string } | null;
}
export interface SpecRowProps {
  line: SpecLineView;
  mode: "create" | "detail";
  /** 書ける（口の答えの meta.can_edit）。作る面は true */
  canEdit: boolean;
  /** この行に送っている途中 */
  busy?: boolean;
  /** 入力に替わっている */
  editing?: boolean;
  onCheck?: (checked: boolean) => void;
  onStartEdit?: () => void;
  onEndEdit?: () => void;
  onEdit?: (title: string) => Promise<EditResult>;
  onRemove: () => void;
  /** 行の左の「＋」：前からの足す小窓を開く */
  onAddRow?: () => void;
  /** 「＋」が押せない間（「＋ 確認項目を足す」と同じ） */
  addOff?: boolean;
  /** 押せない間の「＋」の title */
  addTitle?: string;
}

const ICON_SIZE = 14;
const PLUS_TITLE = "確認項目を足す（足した順の末尾に入ります）";
const GRIP_TITLE = "確認項目は足した順に並びます（動かせません）";

const stop = (e: MouseEvent): void => e.preventDefault();

function SpecEditor({
  initial,
  onEdit,
  onEndEdit,
}: {
  initial: string;
  onEdit: SpecRowProps["onEdit"];
  onEndEdit: () => void;
}) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const commit = async (): Promise<void> => {
    if (sending || !onEdit) return;
    const problem = titleProblem(text);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setSending(true);
    const r = await onEdit(trimTitle(text));
    setSending(false);
    if (r === "ok" || r === "close") onEndEdit();
    else if (typeof r === "object") setError(r.field);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      void commit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onEndEdit();
    }
  };
  return (
    <div className="k-f4d-spec-edit">
      <TextField
        label="確認項目の文"
        name="spec_edit"
        value={text}
        autoFocus
        readOnly={sending}
        onChange={(e) => {
          setText(e.target.value);
          if (error) setError(null);
        }}
        onKeyDown={onKeyDown}
        error={error}
      />
    </div>
  );
}

/** 行の左の印（「＋」が先・「⋮⋮」が後：狭い幅で「＋」を消す notion.css の :first-child が頼る並び） */
function LineHandle({
  title,
  onAddRow,
  addOff,
  addTitle,
}: {
  title: string;
  onAddRow: (() => void) | undefined;
  addOff: boolean;
  addTitle: string | undefined;
}) {
  return (
    <span className="k-nblock-handle">
      <button
        type="button"
        className="k-nblock-btn"
        aria-label="行を足す"
        tabIndex={-1}
        title={addOff ? (addTitle ?? PLUS_TITLE) : PLUS_TITLE}
        {...(addOff ? { "aria-disabled": true } : {})}
        onClick={(e) => {
          if (addOff) return stop(e);
          onAddRow?.();
        }}
      >
        <Plus size={ICON_SIZE} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="k-nblock-btn"
        aria-label={`${title}を動かす`}
        aria-disabled="true"
        tabIndex={-1}
        title={GRIP_TITLE}
        onClick={stop}
      >
        <GripVertical size={ICON_SIZE} aria-hidden="true" />
      </button>
    </span>
  );
}

export function SpecRow({
  line,
  mode,
  canEdit,
  busy = false,
  editing = false,
  onCheck,
  onStartEdit,
  onEndEdit,
  onEdit,
  onRemove,
  onAddRow,
  addOff = false,
  addTitle,
}: SpecRowProps) {
  const create = mode === "create";
  const knowledge = line.source === "knowledge";
  const boxOff = create || !canEdit;
  const textOff = !canEdit || line.checked || knowledge;
  const removeOff = !create && (!canEdit || knowledge);
  const textTitle = knowledge ? TEXT.knowledgeLock : line.checked ? TEXT.checkedLock : undefined;

  // 直せない形になった行（読み直しでチェックが付いた・出どころが替わった）は入力を閉じる
  useEffect(() => {
    if (editing && textOff) onEndEdit?.();
  }, [editing, textOff, onEndEdit]);

  return (
    <li className="k-nblock k-f4d-spec-line" data-done={line.checked}>
      <LineHandle title={line.title} onAddRow={onAddRow} addOff={addOff} addTitle={addTitle} />
      <div className="k-nblock-body k-f4d-spec-row">
        <Checkbox
          className="k-f4d-spec-box"
          data-choice="f4-spec-row"
          checked={line.checked}
          aria-label={line.title}
          {...(boxOff ? { "aria-disabled": true } : {})}
          {...(create ? { title: TEXT.afterCreate } : {})}
          onChange={() => undefined}
          onClick={(e) => {
            if (boxOff || busy) {
              e.preventDefault();
              return;
            }
            onCheck?.(!line.checked);
          }}
        />
        {create ? (
          <span className="k-f4d-spec-text">{line.title}</span>
        ) : editing && !textOff ? (
          <SpecEditor initial={line.title} onEdit={onEdit} onEndEdit={() => onEndEdit?.()} />
        ) : (
          <button
            type="button"
            className="k-f4d-spec-btn"
            aria-label={`${line.title}を直す`}
            {...(textOff ? { "aria-disabled": true } : {})}
            {...(textTitle ? { title: textTitle } : {})}
            onClick={(e) => {
              if (textOff || busy) return stop(e);
              onStartEdit?.();
            }}
          >
            {line.title}
          </button>
        )}
        <SpecFromOf line={line} />
        <Button
          variant="ghost"
          size="sm"
          aria-label={`${line.title}を外す`}
          {...(removeOff ? { "aria-disabled": true } : {})}
          {...(knowledge && !create ? { title: TEXT.knowledgeLock } : {})}
          onClick={(e) => {
            if (removeOff || busy) return stop(e);
            onRemove();
          }}
        >
          外す
        </Button>
      </div>
    </li>
  );
}
