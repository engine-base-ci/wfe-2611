"use client";
// v1.0.5 T9：段 13 の下絵（配るもの › プラン）に足す札「Claude から使う」の状態（oq-plan-mcp-*）。
//   外枠は render.tsx の Ops（OpsShell）と道しるべ PLANS をそのまま使い、ここは中身と道しるべの最後の字だけを返す
import type { ReactNode } from "react";
import { GRID_DEFAULT, GRID_DIRTY, GRID_SAVED, GRID_TOGGLED, PLANS_NONE } from "./plan-mcp-v105-data";
import { McpLogPage, McpSaveConfirm, PlanMcpPage } from "./plan-mcp-v105";

export interface V105State {
  /** 道しるべの最後の字（配るもの › プラン › <これ>） */
  crumb: string;
  body: ReactNode;
}

const MCP = "Claude から使う";

/** id が v1.0.5 で足した状態なら中身を返す。前の状態の id は null（render.tsx が描く） */
export function planMcpV105(id: string): V105State | null {
  switch (id) {
    case "oq-plan-mcp":
      return { crumb: MCP, body: <PlanMcpPage state="now" grid={GRID_DEFAULT} /> };
    case "oq-plan-mcp-loading":
      return { crumb: MCP, body: <PlanMcpPage state="loading" grid={GRID_DEFAULT} /> };
    case "oq-plan-mcp-empty":
      return { crumb: MCP, body: <PlanMcpPage state="empty" grid={GRID_DEFAULT} plans={PLANS_NONE} /> };
    case "oq-plan-mcp-toggled":
      return { crumb: MCP, body: <PlanMcpPage state="toggled" grid={GRID_TOGGLED} /> };
    case "oq-plan-mcp-dirty":
      return { crumb: MCP, body: <PlanMcpPage state="dirty" grid={GRID_DIRTY} /> };
    case "oq-plan-mcp-confirm":
      return {
        crumb: MCP,
        body: (
          <>
            <PlanMcpPage state="dirty" grid={GRID_DIRTY} />
            <McpSaveConfirm />
          </>
        ),
      };
    case "oq-plan-mcp-noreason":
      return {
        crumb: MCP,
        body: (
          <>
            <PlanMcpPage state="dirty" grid={GRID_DIRTY} />
            <McpSaveConfirm reasonEmpty />
          </>
        ),
      };
    case "oq-plan-mcp-saving":
      return {
        crumb: MCP,
        body: (
          <>
            <PlanMcpPage state="saving" grid={GRID_DIRTY} />
            <McpSaveConfirm busy />
          </>
        ),
      };
    case "oq-plan-mcp-saved":
      return { crumb: MCP, body: <PlanMcpPage state="saved" grid={GRID_SAVED} /> };
    case "oq-plan-mcp-conflict":
      return { crumb: MCP, body: <PlanMcpPage state="conflict" grid={GRID_DIRTY} /> };
    case "oq-plan-mcp-error":
      return { crumb: MCP, body: <PlanMcpPage state="error" grid={GRID_DEFAULT} /> };
    case "oq-plan-mcp-readonly":
      return { crumb: MCP, body: <PlanMcpPage state="readonly" grid={GRID_SAVED} /> };
    case "oq-plan-mcp-log":
      return { crumb: "記録", body: <McpLogPage /> };
    default:
      return null;
  }
}
