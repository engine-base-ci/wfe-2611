// 運営が 1 社の中を見ている間に、その会社の物を見るだけで読む（K-1934・D-192.17）の契約の口 listOpsPeekItems・getOpsPeekItem。
//   振る舞いの本体は apps/api/src/features/F12/ops/peek-items.ts。開く・閉じる（openPeek・closePeek）は ops-peek.ts（同じファイルに足さない）。
//   ここは「作った口」の一覧（生成の試験と目録がこのフォルダを見る）。材料は appPool だけ
import type { Hook } from "../contract/deps.js";
import { createGetOpsPeekItem, createListOpsPeekItems } from "../features/F12/ops/peek-items.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function opsPeekItemsHooks(d: HookDeps): Record<string, Hook> {
  return {
    listOpsPeekItems: { before: createListOpsPeekItems(d.appPool) },
    getOpsPeekItem: { before: createGetOpsPeekItem(d.appPool) },
  };
}

export const register = defineHooks({
  name: "opsPeekItemsHooks",
  make: (d) => opsPeekItemsHooks(d),
  fuzz: "same",
});
