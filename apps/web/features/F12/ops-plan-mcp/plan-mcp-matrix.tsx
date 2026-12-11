"use client";
// 配るもの › プラン › Claude から使う（K-1518）：可否の表（行＝まとまり・列＝プラン・マス＝入り切り）。下絵 plan-mcp-v105-matrix.tsx の McpMatrix を本番へ移した。
//   値を受け取って描くだけ（口を呼ばない・状態を持たない）。狭い幅は RespTable が 1 まとまり 1 枚にする。入り切りは共通の部品 Switch
import { Badge } from "@/components/k";
import { Switch } from "@/components/k/switch";
import { RespTable, type RespColumn } from "@/features/F12/shared/resp-table";
import { groupKind, isChanged, planHead, type McpGrid, type McpGroup, type McpPlanRow } from "./plan-mcp-shape";

const CAN_TEXT = { on: "できる", off: "できない" } as const;

function ToolCell({ g }: { g: McpGroup }) {
  const kind = groupKind(g.key);
  return (
    <span className="k-pm-tool">
      <b>{g.label}</b>
      <Badge tone={kind === "読む" ? "neutral" : "progress"}>{kind}</Badge>
      <span className="k-pm-desc">{g.description}</span>
    </span>
  );
}

function PlanHead({ p }: { p: McpPlanRow }) {
  return (
    <span className="k-pm-planhead">
      <b>{p.name}</b>
      <span>{planHead(p)}</span>
    </span>
  );
}

export interface McpMatrixProps {
  groups: readonly McpGroup[];
  plans: readonly McpPlanRow[];
  grid: McpGrid;
  /** 押せない訳（見るだけの人・保存中）。あれば全部のトグルが押せない */
  lockedNote?: string | undefined;
  onToggle?: ((plan: string, group: string) => void) | undefined;
}

/** 押せる可否の表。押すと即その場で切り替わる（会社に効くのは保存してから） */
export function McpMatrix({ groups, plans, grid, lockedNote, onToggle }: McpMatrixProps) {
  const columns: RespColumn<McpGroup>[] = [
    { key: "tool", header: "道具", card: "title", cell: (g) => <ToolCell g={g} /> },
    ...plans.map((p): RespColumn<McpGroup> => ({
      key: p.plan_key,
      header: <PlanHead p={p} />,
      cardLabel: p.name,
      nowrap: true,
      cell: (g) => {
        const c = grid[p.plan_key]?.[g.key] ?? { on: true };
        const changed = isChanged(c);
        return (
          <span className="k-pm-cell" data-changed={changed ? "" : undefined}>
            <Switch
              checked={c.on}
              label={`${p.name}で${g.label}`}
              text={CAN_TEXT}
              lockedNote={lockedNote}
              onToggle={onToggle ? () => onToggle(p.plan_key, g.key) : undefined}
            />
            {changed ? <Badge tone="warning">変える</Badge> : null}
          </span>
        );
      },
    })),
  ];
  return (
    <RespTable
      caption="プランごとの Claude から使える道具"
      columns={columns}
      rows={[...groups]}
      rowKey={(g) => g.key}
    />
  );
}
