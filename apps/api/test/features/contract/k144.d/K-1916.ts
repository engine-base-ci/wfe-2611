// 葉 K-1916・K-1917・K-1918（一覧から招待を受ける・新しいワークスペースを作る・グループのお気に入り）が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   共有の試験のログインは偽（Bearer）で、ログインの部品（auth）の本物のセッションは無い。「部品のセッションが無い」auth を渡し、
//   ログインの印を読む 2 つの口の答えは 401（契約どおり）になる（K-851 と同じ置き方）。本物のログインの上の振る舞いは
//   apps/api/test/features/F10/me-workspaces.test.ts
import type { HookDeps } from "../../../../src/hooks/registry.js";
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    const m = await import("../../../../src/hooks/me-workspaces.js");
    const noSession = { api: { getSession: async () => null } };
    Object.assign(f.hooks, m.register.make({ appPool: f.pool, auth: noSession } as unknown as HookDeps));
  },
  UUID_PARAM_CASES: [
    ["K144-API-1916", "acceptMyInvitation", "path", "id"], // K-1916
    ["K144-API-1917", "setScopeFavorite", "path", "id"], // K-1918
    ["K144-API-1918", "unsetScopeFavorite", "path", "id"], // K-1918
  ],
  BODIES: {
    acceptMyInvitation: {}, // K-1916
    createMyWorkspace: { name: "新しい会社" }, // K-1917
    setScopeFavorite: {}, // K-1918
  },
};
