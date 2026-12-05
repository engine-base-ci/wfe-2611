// 優先度の段の口（K-1422 の読む口 listTicketPriorities・K-1423 の書く口 4 本・D-150.62）の契約の口。振る舞いの本体は apps/api/src/features/F9/settings/priorities.ts
import type { Hook } from "../contract/deps.js";
import {
  createCreateTicketPriority,
  createDeleteTicketPriority,
  createListTicketPriorities,
  createReorderTicketPriorities,
  createUpdateTicketPriority,
} from "../features/F9/settings/priorities.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function ticketPrioritiesHooks(d: HookDeps): Record<string, Hook> {
  return {
    listTicketPriorities: { before: createListTicketPriorities(d.appPool) },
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
