// Claude 自身がチケットの仕事をする口（K-1532・MCP の道具 M7 が中で呼ぶ）の契約の口。振る舞いの本体は apps/api/src/features/F5/claude-run/。
//   ここは「作った口」の一覧（生成の試験と目録がこのフォルダを見る）。材料は appPool だけ。
//   入口の行の守りが「見えない・無い」と判定したら 404 E-PAGE-001（在るかを漏らさない）。入口の形（必須・値域）は契約に任せる
import type { Hook } from "../contract/deps.js";
import {
  createFinishClaudeRun,
  createGetClaudeRun,
  createReportClaudeRunProgress,
  createStartClaudeRun,
  notFound,
} from "../features/F5/claude-run/index.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function claudeRunHooks(d: HookDeps): Record<string, Hook> {
  return {
    getTicketClaudeRun: { before: createGetClaudeRun(d.appPool), rowMissing: notFound, contractAtEntry: true },
    startTicketClaudeRun: { before: createStartClaudeRun(d.appPool), rowMissing: notFound, contractAtEntry: true },
    reportClaudeRunProgress: {
      before: createReportClaudeRunProgress(d.appPool),
      rowMissing: notFound,
      contractAtEntry: true,
    },
    finishClaudeRun: { before: createFinishClaudeRun(d.appPool), rowMissing: notFound, contractAtEntry: true },
  };
}

export const register = defineHooks({
  name: "claudeRunHooks",
  make: (d) => claudeRunHooks(d),
  fuzz: "same",
});
