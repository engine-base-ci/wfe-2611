// マイルストーンを読む・足す・直す・消す・並べる口（v1.0.4 K-1490・K-1491）の契約の口。振る舞いの本体は apps/api/src/features/F9/settings/milestones.ts。
//   読む口 listTicketMilestones は K-1490（D-128.210）。書く 4 本（K-1491）は契約の形の確かめを入口に任せる（問い合わせ move_to・clear の形も入口が 422）
import type { Hook } from "../contract/deps.js";
import {
  createCreateTicketMilestone,
  createDeleteTicketMilestone,
  createListTicketMilestones,
  createReorderTicketMilestones,
  createUpdateTicketMilestone,
} from "../features/F9/settings/milestones.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function ticketMilestonesHooks(d: HookDeps): Record<string, Hook> {
  return {
    listTicketMilestones: { before: createListTicketMilestones(d.appPool) },
    createTicketMilestone: { contractAtEntry: true, before: createCreateTicketMilestone(d.appPool) },
    updateTicketMilestone: { contractAtEntry: true, before: createUpdateTicketMilestone(d.appPool) },
    deleteTicketMilestone: { contractAtEntry: true, before: createDeleteTicketMilestone(d.appPool) },
    reorderTicketMilestones: { contractAtEntry: true, before: createReorderTicketMilestones(d.appPool) },
  };
}

export const register = defineHooks({
  name: "ticketMilestonesHooks",
  make: (d) => ticketMilestonesHooks(d),
  fuzz: "same",
});
