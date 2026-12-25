"use client";
// v1.0.4 の検索条件の帯の下絵（D2・R1・R8）。一覧・カレンダー・ガントの 3 つの見え方の上に、同じ帯（FilterBar）を置く。
//   見え方の中身は段 8 の下絵の見本（../f7/states/overview.tsx）をそのまま使う
import { useState } from "react";
import { OverviewPanels, ScopeHead, ViewTabs, type MilestoneRow, type ViewKey } from "@/features/F7/overview/views";
import { CalendarGrid, NoDateTray } from "@/features/F7/calendar/views";
import { GanttChart } from "@/features/F7/gantt/views";
import { ListTable } from "@/features/F4/ticket-list/list-table";
import type { CustomFieldDef } from "@/features/F4/ticket-list/custom-fields";
import { FilterBar, type FilterOpen, type FilterValue } from "@/features/F4/ticket-list/filter-bar";
import "@/features/F4/ticket-list/ticket-list.css";
import "@/features/F4/ticket-list/ticket-list-fixed.css";
import type { Theme } from "@/lib/theme";
import { CAL_CELLS, CAL_NO_DATE, COLUMNS, mineRows, OVERVIEW, TODAY } from "../f7/states/overview";
import { GANTT_NO_DATE, GANTT_RANGE, GANTT_ROWS } from "../f7/states/gantt-data";
import { STAGES } from "../f7/states/masters";
import { Frame } from "../f4/frame";
import { FILTER_CHOICES, FILTER_EMPTY } from "./data";

const BASE = "/dev/mock/v104-controls";
const HREFS: Partial<Record<ViewKey, string>> = {
  overview: `${BASE}/overview-milestones`,
  list: `${BASE}/list-filter`,
  calendar: `${BASE}/calendar-filter`,
  gantt: `${BASE}/gantt-filter`,
};

export interface ViewMockProps {
  theme: Theme;
  view: "list" | "calendar" | "gantt" | "overview";
  open?: FilterOpen;
  value?: Partial<FilterValue>;
  /** ガントの目盛り（無ければ日） */
  ganttScale?: "day" | "week" | "month";
  /** 読んでいる間（前の並びを薄く出したまま）。一覧だけ：印は答えの表の箱（ListTable の stale → .k-list-scroll）だけに付け、面の箱・道具・帯は薄くしない（K-1400） */
  stale?: boolean;
  /** 会社の追加項目（選ぶ形）を帯に出す見本（K-1596）。無ければ帯に何も出さない */
  customFields?: readonly CustomFieldDef[];
}

/** 担当者の id を見本の人の id にそろえる（人の色が画面をまたいで同じになるように・高本＝taka・佐藤＝sato） */
const WHO_ID: Readonly<Record<string, string>> = { 高本: "taka", 佐藤: "sato" };
/** 表の行は描くたびに作る（見本の日付は今日から作るので、ファイルの頭で 1 回だけ作るとサーバーと画面で日付が食い違う・React #418） */
const rows = () =>
  mineRows()
    .slice(0, 8)
    .map((r) =>
      r.assignee ? { ...r, assignee: { ...r.assignee, id: WHO_ID[r.assignee.display_name] ?? r.assignee.id } } : r,
    );

/** 帯で絞ったガントの行：マイルストーン（会社のマイルストーンの旗）は絞っても残す。状態の札で絞ると、その状態の行と親だけ */
function ganttRows(v: FilterValue) {
  if (v.stage === "すべて" || v.stage === "完了以外") return GANTT_ROWS;
  return GANTT_ROWS.filter((r) => r.kind === "milestone" || r.kind === "parent" || r.stage === v.stage);
}

/** 中の箱だけが流れる見え方（ticket-list-fixed.css）。概要は本文がまるごと流れる */
const PANES: Partial<Record<ViewKey, "all" | "wide">> = { list: "all", calendar: "wide", gantt: "all" };

const WHERE = { list: "一覧", calendar: "カレンダー", gantt: "ガント", overview: "概要" } as const;

/** 概要のマイルストーンの進み（期日の早い順。全部完了なら「MM/DD 終了」） */
const OVERVIEW_MILESTONES: readonly MilestoneRow[] = [
  { name: "11 月の締め", percent: 100, end: "11/30 終了", color: "violet" },
  { name: "12 月の締め", percent: 62, end: "12/25 まで ・ 残り 13 件", color: "indigo" },
  { name: "保守契約の更新", percent: 40, end: "01/15 まで ・ 残り 9 件", color: "sage" },
  { name: "新年度の準備", percent: 0, end: "03/31 まで ・ 残り 4 件", color: "orange" },
];

export function ViewMock({
  theme,
  view,
  open = null,
  value = {},
  stale = false,
  ganttScale = "day",
  customFields,
}: ViewMockProps) {
  const choices = customFields ? { ...FILTER_CHOICES, customFields } : FILTER_CHOICES;
  const [v, setV] = useState<FilterValue>({ ...FILTER_EMPTY, ...value });
  const crumbs = [{ label: "営業", href: "#" }, { label: WHERE[view] }];
  // 本番の入れ子（list-page・calendar-view・gantt-view）と同じ：表だけ .k-list-panel で包み、カレンダーとガントは部品が自分の箱を持つ
  const body =
    view === "overview" ? (
      <OverviewPanels {...OVERVIEW} milestones={OVERVIEW_MILESTONES} />
    ) : view === "list" ? (
      <div className="k-list-panel">
        <ListTable
          rows={rows()}
          columns={COLUMNS.visible}
          sections={false}
          hasMore={false}
          loadingMore={false}
          moreError={null}
          onMore={() => undefined}
          stale={stale}
        />
      </div>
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
        rows={ganttRows(v)}
        stages={STAGES}
        scale={ganttScale}
        range={GANTT_RANGE}
        today={TODAY}
        groupBy="親子"
        noDateCount={GANTT_NO_DATE.length}
        tray={<NoDateTray variant="gantt" items={GANTT_NO_DATE} />}
      />
    );
  return (
    <Frame theme={theme} crumbs={crumbs}>
      <div className="k-root k-list-page k-fixed">
        <ScopeHead
          title="営業"
          mark={{ code: "EG", tone: "teal" }}
          sub="（EG）"
          tabs={<ViewTabs current={view} hrefs={HREFS} />}
        />
        <div className="k-list-body k-fixed-scroll" {...(PANES[view] ? { "data-panes": PANES[view] } : {})}>
          <section className="k-list-main" aria-label={WHERE[view]}>
            {view === "overview" ? null : (
              <FilterBar where={WHERE[view]} value={v} choices={choices} onChange={setV} open={open} />
            )}
            {body}
          </section>
        </div>
      </div>
    </Frame>
  );
}
