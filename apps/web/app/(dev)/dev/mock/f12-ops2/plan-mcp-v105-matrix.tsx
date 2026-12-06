"use client";
// v1.0.5 T9 の下絵（f12-ops2 に足す）：可否の表（行＝道具・列＝プラン・マス＝トグル）。代表の指摘（2026-12-06）「できる・できないはトグルで変える感じでいい」で四角からトグルへ。
//   共通の部品の候補（印）：
//   ④ Switch：本番に既にある入り切り（features/F3/connect-pc/pc-cards.tsx の k-pc-switch・features/F7/saved/parts.tsx の k-f7-saved-switch-btn）と
//      同じ形（button role="switch"・aria-checked・トークン --k-c-pc-switch-*）。共通の部品が無いので components/k/switch.tsx に 1 つにまとめる候補
//   ② CapMatrix：押せる可否の表（変えたマスは淡い橙の地と「変える」の札）
import { Badge } from "@/components/k";
import { RespTable, type RespColumn } from "@/features/F12/shared/resp-table";
import { PLANS, TOOLS, type McpCell, type McpGrid, type McpPlan, type McpTool, type PlanKey, type ToolKey } from "./plan-mcp-v105-data";

/** 共通の部品の候補 ④：入り切り（玉が右＝できる）。字はトグルの右に、トグルと中心をそろえて出す */
export function McpSwitch({
  on,
  label,
  lockedNote,
  onToggle,
}: {
  on: boolean;
  /** 読み上げの名前（例「無料でチケットを作る」） */
  label: string;
  /** 押せない訳（title と読み上げに出す）。あれば押せない */
  lockedNote?: string | undefined;
  onToggle?: (() => void) | undefined;
}) {
  const locked = lockedNote !== undefined;
  return (
    <span className="k-v105m-sw" data-on={on ? "" : undefined}>
      <button
        type="button"
        role="switch"
        className="k-v105m-sw-btn"
        aria-checked={on}
        aria-label={locked ? `${label}（${lockedNote}）` : label}
        {...(locked ? { "aria-disabled": true, tabIndex: -1, title: lockedNote } : { onClick: onToggle })}
        data-choice="v105-mcp"
      >
        <span aria-hidden="true" />
      </button>
      <span className="k-v105m-sw-text" aria-hidden="true">
        {on ? "できる" : "できない"}
      </span>
    </span>
  );
}

function ToolCell({ t }: { t: McpTool }) {
  return (
    <span className="k-v105m-tool">
      <b>{t.name}</b>
      <Badge tone={t.kind === "読む" ? "neutral" : "progress"}>{t.kind}</Badge>
      <span className="k-v105m-desc">{t.desc}</span>
    </span>
  );
}

function PlanHead({ p }: { p: McpPlan }) {
  return (
    <span className="k-v105m-planhead">
      <b>{p.name}</b>
      <span>
        {p.places} か所 ・ Claude {p.active_places}
      </span>
    </span>
  );
}

export const isChanged = (c: McpCell) => c.was !== undefined && c.was !== c.on;

/** 変えたマスの数 */
export const countChanged = (g: McpGrid) =>
  Object.values(g).reduce((n, row) => n + Object.values(row).filter(isChanged).length, 0);

/** 1 マスを押した後の表（元の表は変えず、新しい表を返す）。保存前の値は was に残す */
export function toggleCell(g: McpGrid, plan: PlanKey, tool: ToolKey): McpGrid {
  const c = g[plan][tool];
  const next: McpCell = { on: !c.on, was: c.was ?? c.on };
  return { ...g, [plan]: { ...g[plan], [tool]: next } };
}

/** 元に戻す：全部のマスを保存前の値に */
export function revertGrid(g: McpGrid): McpGrid {
  const back = (row: Record<ToolKey, McpCell>) =>
    Object.fromEntries(Object.entries(row).map(([k, c]) => [k, { on: c.was ?? c.on }])) as Record<ToolKey, McpCell>;
  return { free: back(g.free), team: back(g.team), business: back(g.business) };
}

/** 共通の部品の候補 ②：押せる可否の表。押すと即その場で切り替わる（会社に効くのは保存してから）。狭い幅は RespTable が 1 道具 1 枚にする */
export function McpMatrix({
  grid,
  plans = PLANS,
  lockedNote,
  onToggle,
}: {
  grid: McpGrid;
  plans?: readonly McpPlan[];
  /** 押せない訳（見るだけの人・保存中）。あれば全部のトグルが押せない */
  lockedNote?: string | undefined;
  onToggle?: ((plan: PlanKey, tool: ToolKey) => void) | undefined;
}) {
  const columns: RespColumn<McpTool>[] = [
    { key: "tool", header: "道具", card: "title", cell: (t) => <ToolCell t={t} /> },
    ...plans.map(
      (p): RespColumn<McpTool> => ({
        key: p.key,
        header: <PlanHead p={p} />,
        cardLabel: p.name,
        nowrap: true,
        cell: (t) => {
          const c = grid[p.key][t.key];
          const changed = isChanged(c);
          return (
            <span className="k-v105m-cell" data-changed={changed ? "" : undefined}>
              <McpSwitch
                on={c.on}
                label={`${p.name}で${t.name}`}
                lockedNote={lockedNote}
                onToggle={onToggle ? () => onToggle(p.key, t.key) : undefined}
              />
              {changed ? <Badge tone="warning">変える</Badge> : null}
            </span>
          );
        },
      }),
    ),
  ];
  return <RespTable caption="プランごとの Claude から使える道具" columns={columns} rows={[...TOOLS]} rowKey={(t) => t.key} />;
}
