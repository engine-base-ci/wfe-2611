// 探す（⌘K の探す欄・K-468）の契約の口 search。振る舞いの本体は apps/api/src/features/F7/search/（種類ごとのファイル）。
//   ここは「作った口」の一覧（生成の試験と目録がこのフォルダを見る）
import type { Hook } from "../contract/deps.js";
import { createSearch } from "../features/F7/search/index.js";
import { defineHooks, type HookDeps } from "./registry.js";

/** embedQuery：検索語のベクトルを作る境界（K-1614。本物は K-1613 の Bridge の取り口）。無ければ言葉の一致だけで答える。
 *  embedWaitMs：境界を待つ長さ（試験だけが替える） */
export type SearchHookDeps = Pick<HookDeps, "appPool" | "embedQuery"> & { embedWaitMs?: number };

export function searchHooks(d: SearchHookDeps): Record<string, Hook> {
  return {
    search: { before: createSearch(d.appPool, { embedQuery: d.embedQuery, embedWaitMs: d.embedWaitMs }) },
  };
}

export const register = defineHooks({
  name: "searchHooks",
  make: (d) => searchHooks(d),
  fuzz: "same",
});
