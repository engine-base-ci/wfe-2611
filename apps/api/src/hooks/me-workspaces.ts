// 一覧から招待を受ける・新しいワークスペースを作る・グループのお気に入り（K-1916・K-1917・K-1918）の契約の口：
//   acceptMyInvitation・createMyWorkspace・setScopeFavorite・unsetScopeFavorite（D-192.11〜D-192.13）。
//   振る舞いの本体は features/F10/me/accept-invitation.ts・create-workspace.ts と features/F7/shell/favorite.ts。
//   材料の auth は口を呼んだときに初めて触る（make では触らない・K-851 と同じ）
import type { Hook } from "../contract/deps.js";
import { createAcceptMyInvitation } from "../features/F10/me/accept-invitation.js";
import { createCreateMyWorkspace } from "../features/F10/me/create-workspace.js";
import { createScopeFavorite } from "../features/F7/shell/favorite.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function meWorkspacesHooks(d: HookDeps): Record<string, Hook> {
  const deps = {
    appPool: d.appPool,
    get auth() {
      return d.auth;
    },
  };
  return {
    acceptMyInvitation: { before: createAcceptMyInvitation(deps) },
    createMyWorkspace: { before: createCreateMyWorkspace(deps) },
    setScopeFavorite: { before: createScopeFavorite(deps, true) },
    unsetScopeFavorite: { before: createScopeFavorite(deps, false) },
  };
}

export const register = defineHooks({ name: "meWorkspacesHooks", make: (d) => meWorkspacesHooks(d), fuzz: "same" });
