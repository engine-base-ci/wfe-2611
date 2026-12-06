// プランごとの MCP の道具の可否の運営の口 3 本（v1.0.5 K-1517・getOpsMcpPlanCaps・previewOpsMcpPlanCaps・updateOpsMcpPlanCaps）の契約の口。
//   振る舞いの本体は apps/api/src/features/F12/ops/mcp-plan-caps.ts。ops の印・本人確認の取り直し・入力の形・上限は契約の入口が先に見る
import type { Hook } from "../contract/deps.js";
import {
  createGetOpsMcpPlanCaps,
  createPreviewOpsMcpPlanCaps,
  createUpdateOpsMcpPlanCaps,
  type OpsMcpPlanCapsDeps,
} from "../features/F12/ops/mcp-plan-caps.js";
import { defineHooks } from "./registry.js";

export function opsMcpPlanCapsHooks(d: OpsMcpPlanCapsDeps): Record<string, Hook> {
  return {
    // 読む（運営の人なら誰でも・直せるかは can_edit）
    getOpsMcpPlanCaps: { before: createGetOpsMcpPlanCaps(d) },
    // 閉じる影響を見る（何も書かない）
    previewOpsMcpPlanCaps: { before: createPreviewOpsMcpPlanCaps(d), contractAtEntry: true },
    // 保存（版で取り合いを止める・同じ中身なら書かない・閉じたら使っていた会社の管理者に鈴・運営の記録）
    updateOpsMcpPlanCaps: { before: createUpdateOpsMcpPlanCaps(d), contractAtEntry: true },
  };
}

export const register = defineHooks({
  name: "opsMcpPlanCapsHooks",
  make: (d) => opsMcpPlanCapsHooks({ appPool: d.appPool }),
  fuzz: "same",
});
