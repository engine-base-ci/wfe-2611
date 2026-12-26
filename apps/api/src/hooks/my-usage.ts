// 自分の AI の使った量を読む（K-1960）の契約の口の振る舞い。中身は apps/api/src/features/F3/usage/。
//   上限・認証・同意し直しの止めは契約の入口（op.ts）が先に確かめる。読むだけの口（本人の分だけ）
import type { Hook } from "../contract/deps.js";
import { myUsageFeature, type MyUsageDeps } from "../features/F3/usage/index.js";
import { defineHooks } from "./registry.js";

export function myUsageHooks(d: MyUsageDeps): Record<string, Hook> {
  const f = myUsageFeature(d);
  return {
    getMyUsage: { before: f.read },
  };
}

export const register = defineHooks({
  name: "myUsageHooks",
  make: (d) => myUsageHooks({ appPool: d.appPool }),
  fuzz: "same",
});
