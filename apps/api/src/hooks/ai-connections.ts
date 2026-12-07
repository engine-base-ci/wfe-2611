// つないだ AI の口（K-1524・D-191.8）：listMyAiConnections・revokeMyAiConnection（本人）・listAiConnections・revokeAiConnection（管理者）。
//   振る舞いの本体は apps/api/src/features/F10/ai/connections.ts（DB の関数を 1 回ずつ呼ぶだけ・形は K-836 の端末の口）
import type { Hook } from "../contract/deps.js";
import {
  createListAiConnections,
  createListMyAiConnections,
  createRevokeAiConnection,
  createRevokeMyAiConnection,
  type AiConnectionsDeps,
} from "../features/F10/ai/connections.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function aiConnectionsHooks(d: HookDeps): Record<string, Hook> {
  const deps: AiConnectionsDeps = { appPool: d.appPool };
  return {
    listMyAiConnections: { before: createListMyAiConnections(deps) },
    revokeMyAiConnection: { before: createRevokeMyAiConnection(deps) },
    listAiConnections: { before: createListAiConnections(deps) },
    revokeAiConnection: { before: createRevokeAiConnection(deps) },
  };
}

export const register = defineHooks({
  name: "aiConnectionsHooks",
  make: (d) => aiConnectionsHooks(d),
  fuzz: "same",
});
