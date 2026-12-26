// 確認項目を並べ替える口（K-1945）の契約の口。振る舞いの本体は apps/api/src/features/F4/test-spec/reorder.ts。
//   読む・足す（K-434）・直す・外す（K-435）のファイルには足さない（それぞれの葉が自分の hooks のファイルを持つ）
import type { Hook } from "../contract/deps.js";
import { createReorderTestSpecs } from "../features/F4/test-spec/reorder.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function testSpecsOrderHooks(d: HookDeps): Record<string, Hook> {
  return {
    reorderTestSpecs: { before: createReorderTestSpecs(d.appPool) },
  };
}

export const register = defineHooks({
  name: "testSpecsOrderHooks",
  make: (d) => testSpecsOrderHooks(d),
  fuzz: "same",
});
