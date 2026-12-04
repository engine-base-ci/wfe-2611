// 優先度のマスタの口（v1.0.4 K-1422 読む口 listTicketPriorities・D-150.62）の契約の口。振る舞いの本体は apps/api/src/features/F9/settings/priorities.ts。
//   書く 4 本（K-1423）は同じファイルに足す
import type { Hook } from "../contract/deps.js";
import { createListTicketPriorities } from "../features/F9/settings/priorities.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function ticketPrioritiesHooks(d: HookDeps): Record<string, Hook> {
  return {
    listTicketPriorities: { before: createListTicketPriorities(d.appPool) },
  };
}

export const register = defineHooks({
  name: "ticketPrioritiesHooks",
  make: (d) => ticketPrioritiesHooks(d),
  fuzz: "same",
});
