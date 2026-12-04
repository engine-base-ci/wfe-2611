// 節目のマスタの口（v1.0.4 K-1490 読む口 listTicketMilestones・D-128.210）の契約の口。振る舞いの本体は apps/api/src/features/F9/settings/milestones.ts。
//   書く 4 本（K-1491）は同じファイルに足す
import type { Hook } from "../contract/deps.js";
import { createListTicketMilestones } from "../features/F9/settings/milestones.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function ticketMilestonesHooks(d: HookDeps): Record<string, Hook> {
  return {
    listTicketMilestones: { before: createListTicketMilestones(d.appPool) },
  };
}

export const register = defineHooks({
  name: "ticketMilestonesHooks",
  make: (d) => ticketMilestonesHooks(d),
  fuzz: "same",
});
