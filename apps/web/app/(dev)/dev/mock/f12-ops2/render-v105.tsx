"use client";
// v1.0.5：段 13 の下絵（配るもの › プラン）に足す札「Claude から使う」の状態（oq-plan-mcp-*・持ち主 K-1518）。
//   外枠は render.tsx の Ops（OpsShell）と道しるべ PLANS をそのまま使い、ここは中身と道しるべの最後の字だけを返す。
//   中身は本番の部品（features/F12/ops-plan-mcp/plan-mcp-views の PlanMcpPage・McpSaveConfirm と features/F12/ops2/views-plans の PlanLogPage）で描く。
//   下絵の中で押して試せるよう、表だけを小さな包み（useState と toggleCell・revertGrid）で持つ（口は呼ばない）
import { useState, type ReactNode } from "react";
import {
  changeRows,
  conflictText,
  happenings,
  impactView,
  revertGrid,
  savedText,
  toggleCell,
  type McpGrid,
  type McpPlanRow,
} from "@/features/F12/ops-plan-mcp/plan-mcp-shape";
import {
  McpSaveConfirm,
  PlanMcpPage,
  type McpNotice,
  type PlanMcpPageProps,
} from "@/features/F12/ops-plan-mcp/plan-mcp-views";
import { PlanLogPage } from "@/features/F12/ops2/views-plans";
import {
  CHANGES,
  CONFLICT_DETAIL,
  GRID_DEFAULT,
  GRID_DIRTY,
  GRID_SAVED,
  GRID_TOGGLED,
  GROUPS,
  IMPACT,
  LOG_ITEMS,
  PLANS,
  PLANS_NONE,
  PLANS_SAVED,
  REASON_TEXT,
  SAVED_META,
} from "./plan-mcp-v105-data";

export interface V105State {
  /** 道しるべの最後の字（配るもの › プラン › <これ>） */
  crumb: string;
  body: ReactNode;
}

const MCP = "Claude から使う";
const READONLY_NOTE = "「配るもの」ができる運営の人だけが変えられます";
const SAVING_NOTE = "保存しています";

/** 下絵の頁：表だけを持ち、トグルと元に戻すがその場で効く */
function MockPage({
  grid,
  plans = PLANS,
  notice = null,
  lockedNote,
  load = "ready",
}: {
  grid: McpGrid;
  plans?: readonly McpPlanRow[];
  notice?: McpNotice | null;
  lockedNote?: string;
  load?: PlanMcpPageProps["load"];
}) {
  const [g, setG] = useState<McpGrid>(grid);
  return (
    <PlanMcpPage
      load={load}
      groups={GROUPS}
      plans={plans}
      grid={g}
      notice={notice}
      lockedNote={lockedNote}
      onToggle={(p, k) => setG((cur) => toggleCell(cur, p, k))}
      onRevert={() => setG((cur) => revertGrid(cur))}
      onRetry={() => undefined}
    />
  );
}

/** 下絵の確かめの小窓（開いたまま） */
function MockConfirm({ reason = REASON_TEXT, busy = false }: { reason?: string; busy?: boolean }) {
  return (
    <McpSaveConfirm
      open
      changes={changeRows(CHANGES, GROUPS)}
      impact={impactView(IMPACT, GROUPS, PLANS)}
      places={IMPACT.places}
      steps={happenings(IMPACT.places)}
      reason={reason}
      busy={busy}
    />
  );
}

const SAVED: McpNotice = { kind: "saved", ...savedText(CHANGES, SAVED_META) };
const CONFLICT: McpNotice = { kind: "conflict", text: conflictText(CONFLICT_DETAIL) };

/** id が v1.0.5 で足した状態なら中身を返す。前の状態の id は null（render.tsx が描く） */
export function planMcpV105(id: string): V105State | null {
  switch (id) {
    case "oq-plan-mcp":
      return { crumb: MCP, body: <MockPage grid={GRID_DEFAULT} /> };
    case "oq-plan-mcp-loading":
      return { crumb: MCP, body: <MockPage load="loading" grid={GRID_DEFAULT} /> };
    case "oq-plan-mcp-empty":
      return { crumb: MCP, body: <MockPage grid={GRID_DEFAULT} plans={PLANS_NONE} notice={{ kind: "empty" }} /> };
    case "oq-plan-mcp-toggled":
      return { crumb: MCP, body: <MockPage grid={GRID_TOGGLED} /> };
    case "oq-plan-mcp-dirty":
      return { crumb: MCP, body: <MockPage grid={GRID_DIRTY} /> };
    case "oq-plan-mcp-confirm":
      return {
        crumb: MCP,
        body: (
          <>
            <MockPage grid={GRID_DIRTY} />
            <MockConfirm />
          </>
        ),
      };
    case "oq-plan-mcp-noreason":
      return {
        crumb: MCP,
        body: (
          <>
            <MockPage grid={GRID_DIRTY} />
            <MockConfirm reason="" />
          </>
        ),
      };
    case "oq-plan-mcp-saving":
      return {
        crumb: MCP,
        body: (
          <>
            <MockPage grid={GRID_DIRTY} lockedNote={SAVING_NOTE} />
            <MockConfirm busy />
          </>
        ),
      };
    case "oq-plan-mcp-saved":
      return { crumb: MCP, body: <MockPage grid={GRID_SAVED} plans={PLANS_SAVED} notice={SAVED} /> };
    case "oq-plan-mcp-conflict":
      return { crumb: MCP, body: <MockPage grid={GRID_DIRTY} notice={CONFLICT} /> };
    case "oq-plan-mcp-error":
      return { crumb: MCP, body: <MockPage load="error" grid={GRID_DEFAULT} /> };
    case "oq-plan-mcp-readonly":
      return {
        crumb: MCP,
        body: (
          <MockPage grid={GRID_SAVED} plans={PLANS_SAVED} notice={{ kind: "readonly" }} lockedNote={READONLY_NOTE} />
        ),
      };
    case "oq-plan-mcp-log":
      return { crumb: "記録", body: <PlanLogPage items={LOG_ITEMS} /> };
    default:
      return null;
  }
}
