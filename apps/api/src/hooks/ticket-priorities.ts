// 優先度の段の口（K-1422 の読む口 listTicketPriorities・K-1423 の書く口 4 本）の契約の口。振る舞いの本体は apps/api/src/features/F9/settings/priorities.ts
import type { Hook } from "../contract/deps.js";
import {
  createCreateTicketPriority,
  createDeleteTicketPriority,
  createReorderTicketPriorities,
  createUpdateTicketPriority,
} from "../features/F9/settings/priorities.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function ticketPrioritiesHooks(d: HookDeps): Record<string, Hook> {
  return {
    createTicketPriority: { before: createCreateTicketPriority(d.appPool) },
    updateTicketPriority: { before: createUpdateTicketPriority(d.appPool) },
    deleteTicketPriority: { before: createDeleteTicketPriority(d.appPool) },
    reorderTicketPriorities: { before: createReorderTicketPriorities(d.appPool) },
  };
}

export const register = defineHooks({
  name: "ticketPrioritiesHooks",
  make: (d) => ticketPrioritiesHooks(d),
  fuzz: "same",
});
