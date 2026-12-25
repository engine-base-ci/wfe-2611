"use client";
// 一覧の木の題名の列の中身（K-1594・下絵 tickets-list-tree の案 A：題名の列で下げる）。
//   並び：字下げ → つまみ（子のある行だけ。無い行は同じ幅を空けて題名をそろえる）→ 題名のリンク → 子の数「子 N」→「n 段目」→ 札「絞り込みの外」。
//   つまみは <button aria-expanded>、名前は「EG-100 の子 3 件を閉じる／開く」。押す・Enter・Space で開け閉め、
//     右の矢印で開く・左の矢印で閉じる（もう閉じている・子の行のつまみなら、親のつまみに焦点を戻す）。表は table のまま（treegrid にしない）。
//     aria-controls は開いているときだけ、すぐ下の最初の子の行の id を 1 つ（閉じた子の行は DOM に無い・子が多い親で id の長い並びにしない）。
//   段：字下げは行の data-depth（0〜2・list-tree.css）が決める（style は書かない）。2・3 段目は読み上げに「n 段目」を足す（sr-only）。
//     4 段目からは同じ字を見える形で出す。
//   札「絞り込みの外」はガントの案 A と同じ点線（state-empty の線）。見える字（aria-hidden）と読み上げの字（sr-only）を分けて持ち、
//     スマホの幅では見える字を隠して印だけにする（読み上げは「絞り込みの外」のまま）。
//   行ごとに渡す物（node・uid・open・setOpen）は開け閉めで替わらない物だけ（ほかの行を描き直さない・list-table.tsx の Row は memo）
import { ChevronRight, FilterX } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import { LIST_CTX_HINT, LIST_CTX_LABEL, deepLabelOf, levelLabelOf, toggleLabelOf, type TreeRow } from "./list-tree";

/** 行の id・つまみの id（aria-controls・焦点を戻す先） */
export const treeRowId = (uid: string, id: string): string => `${uid}-row-${id}`;
export const treeToggleId = (uid: string, id: string): string => `${uid}-toggle-${id}`;

/** 木の行が題名の列に渡す物。open はその行（親）が開いているか・setOpen は開け閉め（どの行にも同じ関数） */
export interface TreeCellProps {
  node: TreeRow;
  /** 行とつまみの id の頭 */
  uid: string;
  open: boolean;
  setOpen: (id: string, open: boolean) => void;
}

function Toggle({ node, uid, open, setOpen }: TreeCellProps) {
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === "ArrowRight" && !open) {
      e.preventDefault();
      setOpen(node.id, true);
    } else if (e.key === "ArrowLeft" && open) {
      e.preventDefault();
      setOpen(node.id, false);
    } else if (e.key === "ArrowLeft" && node.parentId !== null) {
      e.preventDefault();
      document.getElementById(treeToggleId(uid, node.parentId))?.focus();
    }
  };
  const first = node.kids[0];
  return (
    <button
      type="button"
      id={treeToggleId(uid, node.id)}
      className="k-list-tree-toggle"
      aria-expanded={open}
      aria-controls={open && first !== undefined ? treeRowId(uid, first) : undefined}
      aria-label={toggleLabelOf(node.row.number, node.kids.length, open)}
      onClick={() => setOpen(node.id, !open)}
      onKeyDown={onKey}
    >
      <ChevronRight aria-hidden="true" />
    </button>
  );
}

/** 題名の列の中身。link は題名のリンク（表の側が作る） */
export function TreeTitle({ link, ...cell }: TreeCellProps & { link: ReactNode }) {
  const { node } = cell;
  const deep = deepLabelOf(node.depth);
  const level = levelLabelOf(node.depth);
  return (
    <span className="k-list-tree-line">
      <span className="k-list-tree-indent" aria-hidden="true" />
      {node.kids.length > 0 ? <Toggle {...cell} /> : <span className="k-list-tree-spacer" aria-hidden="true" />}
      {level ? <span className="sr-only">{level}</span> : null}
      {link}
      {node.kids.length > 0 ? (
        <span className="k-list-tree-kids">
          子 {node.kids.length}
          <span className="sr-only"> 件</span>
        </span>
      ) : null}
      {deep ? <span className="k-list-tree-deep">{deep}</span> : null}
      {node.ctx ? (
        <span className="k-list-tree-ctx" title={LIST_CTX_HINT}>
          <FilterX aria-hidden="true" />
          <span className="k-list-tree-ctx-label" aria-hidden="true">
            {LIST_CTX_LABEL}
          </span>
          <span className="sr-only">{LIST_CTX_LABEL}</span>
        </span>
      ) : null}
    </span>
  );
}
