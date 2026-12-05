"use client";
// v1.0.5 T9 の下絵の 1 つの状態を描く（id → 部品の組み合わせ）。運営の外枠 OpsShell の中
import type { ReactNode } from "react";
import type { Crumb } from "@/components/k";
import { OpsShell } from "@/features/F12/ops/ops-shell";
import { GRID_DEFAULT, GRID_DIRTY, GRID_SAVED, GRID_TOGGLED, PLANS_NONE } from "./data";
import { McpLogPage, McpSaveConfirm, PlanMcpPage } from "./views";

const CRUMBS: Crumb[] = [
  { label: "配るもの", href: "/dev/mock/f12-ops2/oq-plans" },
  { label: "プラン", href: "/dev/mock/f12-ops2/oq-plans" },
  { label: "Claude から使う" },
];

function Ops({ children, crumbs = CRUMBS }: { children: ReactNode; crumbs?: Crumb[] }) {
  return (
    <OpsShell
      screen="ops-skills"
      crumbs={crumbs}
      badges={{ support: 3, billing: 2 }}
      operator={{ name: "高本 聖斗", initial: "高" }}
      notices={3}
    >
      {children}
    </OpsShell>
  );
}

export function MockView({ id }: { id: string }): ReactNode {
  switch (id) {
    case "pm-now":
      return <Ops><PlanMcpPage state="now" grid={GRID_DEFAULT} /></Ops>;
    case "pm-loading":
      return <Ops><PlanMcpPage state="loading" grid={GRID_DEFAULT} /></Ops>;
    case "pm-empty":
      return <Ops><PlanMcpPage state="empty" grid={GRID_DEFAULT} plans={PLANS_NONE} /></Ops>;
    case "pm-toggled":
      return <Ops><PlanMcpPage state="toggled" grid={GRID_TOGGLED} /></Ops>;
    case "pm-dirty":
      return <Ops><PlanMcpPage state="dirty" grid={GRID_DIRTY} /></Ops>;
    case "pm-confirm":
      return (
        <Ops>
          <PlanMcpPage state="dirty" grid={GRID_DIRTY} />
          <McpSaveConfirm />
        </Ops>
      );
    case "pm-confirm-noreason":
      return (
        <Ops>
          <PlanMcpPage state="dirty" grid={GRID_DIRTY} />
          <McpSaveConfirm reasonEmpty />
        </Ops>
      );
    case "pm-saving":
      return (
        <Ops>
          <PlanMcpPage state="saving" grid={GRID_DIRTY} />
          <McpSaveConfirm busy />
        </Ops>
      );
    case "pm-saved":
      return <Ops><PlanMcpPage state="saved" grid={GRID_SAVED} /></Ops>;
    case "pm-conflict":
      return <Ops><PlanMcpPage state="conflict" grid={GRID_DIRTY} /></Ops>;
    case "pm-error":
      return <Ops><PlanMcpPage state="error" grid={GRID_DEFAULT} /></Ops>;
    case "pm-readonly":
      return <Ops><PlanMcpPage state="readonly" grid={GRID_SAVED} /></Ops>;
    case "pm-log":
      return (
        <Ops crumbs={[...CRUMBS.slice(0, 2), { label: "記録" }]}>
          <McpLogPage />
        </Ops>
      );
    default:
      return <p>この状態はまだありません：{id}</p>;
  }
}
