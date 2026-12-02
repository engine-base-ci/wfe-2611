"use client";
// v1.0.4 の検索条件の帯の下絵（D2・R1・R8）。一覧・カレンダー・ガントの 3 つの見え方の上に、同じ帯（FilterBar）を置く。
//   見え方の中身は段 8 の下絵の見本（../f7/states/overview.tsx）をそのまま使う
import { useState } from "react";
import { ScopeHead, ViewTabs, type ViewKey } from "@/features/F7/overview/views";
import { CalendarGrid, NoDateTray } from "@/features/F7/calendar/views";
import { GanttChart } from "@/features/F7/gantt/views";
import { ListTable } from "@/features/F4/ticket-list/list-table";
import { FilterBar, type FilterOpen, type FilterValue } from "@/features/F4/ticket-list/filter-bar";
import "@/features/F4/ticket-list/ticket-list.css";
import type { Theme } from "@/lib/theme";
import {
  CAL_CELLS,
  CAL_NO_DATE,
  COLUMNS,
  GANTT_NO_DATE,
  GANTT_RANGE,
  GANTT_ROWS,
  MINE_ROWS,
  TODAY,
} from "../f7/states/overview";
import { Frame } from "../f4/frame";
import { FILTER_CHOICES, FILTER_EMPTY } from "./data";

const BASE = "/dev/mock/v104-controls";
const HREFS: Partial<Record<ViewKey, string>> = {
  list: `${BASE}/list-filter`,
  calendar: `${BASE}/calendar-filter`,
  gantt: `${BASE}/gantt-filter`,
};

export interface ViewMockProps {
  theme: Theme;
  view: "list" | "calendar" | "gantt";
  open?: FilterOpen;
  value?: Partial<FilterValue>;
  /** 読んでいる間（前の並びを薄く出したまま） */
  stale?: boolean;
}

/** 担当者の id を見本の人の id にそろえる（人の色が画面をまたいで同じになるように・高本＝taka・佐藤＝sato） */
const WHO_ID: Readonly<Record<string, string>> = { 高本: "taka", 佐藤: "sato" };
const ROWS = MINE_ROWS.slice(0, 8).map((r) =>
  r.assignee ? { ...r, assignee: { ...r.assignee, id: WHO_ID[r.assignee.display_name] ?? r.assignee.id } } : r,
);

const WHERE = { list: "一覧", calendar: "カレンダー", gantt: "ガント" } as const;

export function ViewMock({ theme, view, open = null, value = {}, stale = false }: ViewMockProps) {
  const [v, setV] = useState<FilterValue>({ ...FILTER_EMPTY, ...value });
  const crumbs = [{ label: "営業", href: "#" }, { label: WHERE[view] }];
  return (
    <Frame theme={theme} crumbs={crumbs}>
      <div className="k-root k-list-page">
        <ScopeHead
          title="営業"
          mark={{ code: "EG", tone: "teal" }}
          sub="（EG）"
          tabs={<ViewTabs current={view} hrefs={HREFS} />}
        />
        <div className="k-list-body">
          <section className="k-list-main" aria-label={WHERE[view]}>
            <FilterBar where={WHERE[view]} value={v} choices={FILTER_CHOICES} onChange={setV} open={open} />
            <div
              className={view === "list" ? "k-list-panel" : undefined}
              {...(stale ? { "data-stale": "", "aria-busy": true } : {})}
            >
              {view === "list" ? (
                <ListTable
                  rows={ROWS}
                  columns={COLUMNS.visible}
                  sections={false}
                  hasMore={false}
                  loadingMore={false}
                  moreError={null}
                  onMore={() => undefined}
                />
              ) : view === "calendar" ? (
                <CalendarGrid
                  monthLabel="2026年 11月"
                  span="月"
                  basis="期限"
                  cells={CAL_CELLS}
                  tray={<NoDateTray variant="calendar" items={CAL_NO_DATE} />}
                />
              ) : (
                <GanttChart
                  rows={GANTT_ROWS}
                  scale="day"
                  range={GANTT_RANGE}
                  today={TODAY}
                  groupBy="親子"
                  noDateCount={GANTT_NO_DATE.length}
                  tray={<NoDateTray variant="gantt" items={GANTT_NO_DATE} />}
                />
              )}
            </div>
          </section>
        </div>
      </div>
    </Frame>
  );
}
