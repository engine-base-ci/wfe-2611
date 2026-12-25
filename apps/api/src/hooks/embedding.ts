// 本人の PC（Bridge）で埋め込みを作る（K-1613）の契約の口。振る舞いの本体は apps/api/src/features/F3/embedding/。
// ここは「作った口」の一覧（生成の試験と目録がこのフォルダを見る）
import type { Hook } from "../contract/deps.js";
import { embeddingHooks as featureHooks, type EmbeddingDeps } from "../features/F3/embedding/hooks.js";
import { defineHooks } from "./registry.js";

export function embeddingHooks(d: EmbeddingDeps): Record<string, Hook> {
  const h = featureHooks(d);
  return {
    getBridgeEmbeddingModel: { ...h["getBridgeEmbeddingModel"] },
    takeEmbeddingTargets: { ...h["takeEmbeddingTargets"] },
    putTicketEmbedding: { ...h["putTicketEmbedding"] },
    takeEmbeddingQueries: { ...h["takeEmbeddingQueries"] },
  };
}

export const register = defineHooks({
  name: "embeddingHooks",
  make: (d) =>
    embeddingHooks({ appPool: d.appPool, model: { base: d.config.bridgeModelBase ?? "" }, objects: d.objects }),
  fuzz: "same",
});
