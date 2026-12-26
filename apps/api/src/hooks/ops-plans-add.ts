// 配るもの › プラン の［プランを足す］（K-1935・D-192.18）の契約の口 proposeOpsPlanAdd。
//   振る舞いの本体は apps/api/src/features/F12/ops/plans/add.ts。値段を変える案（K-988）は ops-plans-write.ts（同じファイルに足さない）。
//   ここは「作った口」の一覧（生成の試験と目録がこのフォルダを見る）。材料は appPool だけ
import type { Hook } from "../contract/deps.js";
import { createProposeOpsPlanAdd } from "../features/F12/ops/plans/add.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function opsPlansAddHooks(d: HookDeps): Record<string, Hook> {
  return {
    proposeOpsPlanAdd: { before: createProposeOpsPlanAdd(d.appPool) },
  };
}

export const register = defineHooks({
  name: "opsPlansAddHooks",
  make: (d) => opsPlansAddHooks(d),
  fuzz: "same",
});
