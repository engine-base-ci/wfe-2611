"use client";
// つまみで並べ替える動き（K-1426・状態のタブ K-708 から出した・状態と優先度で同じ物を使う）：
//   キーボード＝Enter（空白）でつかむ・↑↓ で動かす・Enter で落とす・Esc で元に戻す／マウス＝掴んで行に落とす（行の下半分なら後ろ）。
//   つかんでいる間は並べ替えた並び（order）を返し、画面はその並びで行を出す。落としたら onDrop(id, 行き先) を 1 回。
//   口を呼ぶのは呼び手（押した直後に並べて見せ、失敗で戻すのも呼び手の口の hook）
import { useEffect, useRef, useState } from "react";

/** キーボードでつかんでいる間の並び（一覧の id） */
interface Grab {
  id: string;
  order: readonly string[];
}

export interface GripOrderOptions {
  /** 今の一覧の id（並びの順） */
  ids: readonly string[];
  /** キーボードで行き先 toIndex（並びの数の中）へ動かせるか（状態は始めと終わりの所へは動かさない） */
  canMove: (toIndex: number, size: number) => boolean;
  /** 落とした：id を行き先 toIndex（一覧の中の位置）へ */
  onDrop: (id: string, toIndex: number) => void;
  /** 並べ替えの答えを待つ間（つかめない） */
  busy?: boolean;
}

export interface GripOrder {
  /** キーボードでつかんでいる行 */
  grabbed: string | undefined;
  /** つかんでいる間の並び（つかんでいなければ null） */
  order: readonly string[] | null;
  onGrab: (id: string) => void;
  onMove: (id: string, by: -1 | 1) => void;
  onDrop: (id: string) => void;
  onRelease: () => void;
  onDragStart: (id: string) => void;
  onDropOn: (targetId: string, after: boolean) => void;
}

/** つかんでいる行のつまみに焦点を戻す（並びが替わって作り直されても） */
function focusGrip(id: string): void {
  const el = document.querySelector<HTMLButtonElement>(`button[data-grip-id="${CSS.escape(id)}"]`);
  if (el && document.activeElement !== el) el.focus();
}

export function useGripOrder({ ids, canMove, onDrop, busy = false }: GripOrderOptions): GripOrder {
  const [grab, setGrab] = useState<Grab | null>(null);
  const dragging = useRef<string | null>(null);

  // キーボードで動かしたら、作り直されたつまみに焦点を戻す
  useEffect(() => {
    if (grab) focusGrip(grab.id);
  }, [grab]);

  return {
    grabbed: grab?.id,
    order: grab ? grab.order : null,
    onGrab: (id) => {
      if (!busy) setGrab({ id, order: ids });
    },
    onMove: (id, by) =>
      setGrab((g) => {
        if (!g || g.id !== id) return g;
        const to = g.order.indexOf(id) + by;
        if (!canMove(to, g.order.length)) return g;
        const rest = g.order.filter((x) => x !== id);
        return { id, order: [...rest.slice(0, to), id, ...rest.slice(to)] };
      }),
    onDrop: (id) => {
      const g = grab;
      setGrab(null);
      if (g && g.id === id) onDrop(id, g.order.indexOf(id));
    },
    onRelease: () => setGrab(null),
    onDragStart: (id) => {
      dragging.current = id;
    },
    onDropOn: (targetId, after) => {
      const id = dragging.current;
      dragging.current = null;
      if (!id || id === targetId) return;
      const from = ids.indexOf(id);
      const t = ids.indexOf(targetId);
      if (from < 0 || t < 0) return;
      const at = after ? t + 1 : t;
      onDrop(id, from < at ? at - 1 : at);
    },
  };
}
