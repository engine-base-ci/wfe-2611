// チケットの設定のつまみ（並べ替え）の button と落とす先の li に付ける動き（状態 K-708・節目 K-1493 が同じ物を使う・写さない）。
//   見た目は持たない（views.tsx の StagesPanel と milestone-panel.tsx の MilestonesPanel が付ける）
import type { DragEvent, KeyboardEvent } from "react";

/** つまみの動き（状態 K-708・節目 K-1493 が同じ物を渡す） */
export interface GripLive {
  /** キーボードでつかんでいる行 */
  grabbed?: string | undefined;
  /** 並べ替えの答えを待つ間（つまみは押せない） */
  gripBusy: boolean;
  /** つまみの動き：Enter でつかむ・↑↓ で動かす・Enter で落とす・Esc で戻す */
  onGrab: (id: string) => void;
  onMove: (id: string, by: -1 | 1) => void;
  onDrop: (id: string) => void;
  onRelease: () => void;
  /** マウスで掴んで落とす（落とした行と、その下半分か） */
  onDragStart: (id: string) => void;
  onDropOn: (targetId: string, after: boolean) => void;
}

const GRIP_KEYS = new Set(["Enter", " ", "ArrowUp", "ArrowDown", "Escape"]);

/** つまみの button に付ける動き（消せない・動かせない行は locked に訳） */
export function gripProps(s: { id: string; locked?: string | undefined }, live: GripLive | undefined) {
  if (!live) return {};
  if (s.locked) return { "aria-disabled": true as const, title: s.locked, draggable: false };
  const held = live.grabbed === s.id;
  return {
    "data-stage-grip": s.id,
    "aria-pressed": held,
    disabled: live.gripBusy,
    draggable: !live.gripBusy,
    onDragStart: (e: DragEvent<HTMLButtonElement>) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", s.id);
      live.onDragStart(s.id);
    },
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
      if (!GRIP_KEYS.has(e.key)) return;
      if (!held && e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Enter" || e.key === " ") return held ? live.onDrop(s.id) : live.onGrab(s.id);
      if (e.key === "Escape") return live.onRelease();
      live.onMove(s.id, e.key === "ArrowUp" ? -1 : 1);
    },
  };
}

/** 落とす先の行（li）に付ける動き */
export function dropProps(id: string, live: GripLive | undefined) {
  if (!live) return {};
  return {
    onDragOver: (e: DragEvent<HTMLLIElement>) => e.preventDefault(),
    onDrop: (e: DragEvent<HTMLLIElement>) => {
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      live.onDropOn(id, e.clientY > r.top + r.height / 2);
    },
  };
}
