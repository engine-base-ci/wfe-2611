"use client";
// 段 6（F5 AI に任せて、確かめて、終える）の下絵のモック（部品先行・枝 c/段6）。状態は束ごとのファイル（states/）が持ち、ここは集めるだけ。
//   core＝止める・取り下げる・確認の表・自分で直す・差し戻し・試し打ち・承認待ち・完了・作る／room＝分身の部屋（ようす・やったこと・話す）とチケットの中で話す
import type { Theme } from "@/lib/theme";
import { CORE } from "./states/core";
import { ROOM } from "./states/room";
import type { MockEntry } from "./types";

const GROUPS = [CORE, ROOM] as const;

export const MOCKS: readonly MockEntry[] = GROUPS.flatMap((g) => g.entries);

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  const entry = MOCKS.find((m) => m.id === id);
  if (!entry) return <p>この状態はまだありません</p>;
  for (const g of GROUPS) {
    const node = g.view(id, theme);
    if (node !== null) return <div data-ps={entry.ps}>{node}</div>;
  }
  return <p>この状態はまだありません</p>;
}
