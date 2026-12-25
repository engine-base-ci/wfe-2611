"use client";
// カレンダー・概要・ガントの色の下絵（K-1624・D-192.13）。本番の部品（GanttChart・CalendarGrid・DayRow・OverviewPanels・MobileTicketRow）に、
//   例の会社（下絵 ticket-colors の 5）の状態・種別を、口の答えと同じ形（color_key つき）で渡すだけ（口は呼ばない）。色は colorOf(参照) だけで決まる。
//   例の会社：状態「未着手」＝浅葱・「作業中」＝藍・「確認中」＝桃・「差し戻し」＝赤・「完了」＝緑、種別「タスク」＝青緑・「請求」＝茶
import type { ReactNode } from "react";
import { colorOf } from "@/components/k";
import { CalendarGrid, DayRow, buildMonthCells, type CalItem, type DayItem } from "@/features/F7/calendar/views";
import { GanttChart, type GanttRow, type LegendStage } from "@/features/F7/gantt/views";
import { MobileTicketRow, OverviewPanels } from "@/features/F7/overview/views";

const TODO = { id: "s1", key: "todo", name: "未着手", color_key: "teal-light" };
const DOING = { id: "s2", key: "doing", name: "作業中", color_key: "indigo" };
const CHECKING = { id: "s3", key: "checking", name: "確認中", color_key: "pink" };
const RETURNED = { id: "s4", key: null, name: "差し戻し", color_key: "red" };
const DONE = { id: "s5", key: "done", name: "完了", color_key: "green" };
const STAGES: readonly LegendStage[] = [TODO, DOING, CHECKING, RETURNED, DONE];
const TASK = { name: "タスク", color_key: "teal" };
const BILL = { name: "請求", color_key: "brown" };

const day = (m: number, d: number): Date => new Date(2026, m - 1, d);
const TODAY = day(11, 2);

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v1061-colors-state">
      <header className="k-page-head">
        <h1 id="mock-v1061-colors-state">{title}</h1>
      </header>
      {children}
    </main>
  );
}

const bar = (
  n: number,
  title: string,
  stage: LegendStage,
  start: Date,
  end: Date,
  o: Partial<GanttRow> = {},
): GanttRow => ({
  id: `t${n}`,
  number: `EG-${n}`,
  title: o.kind === "parent" ? `【親】${title}` : `EG-${n} ${title}`,
  owner: "鈴木",
  stage: stage.name,
  color: colorOf(stage),
  done: stage.key === "done",
  kind: "task",
  start,
  end,
  ...o,
});
const BARS: readonly GanttRow[] = [
  bar(200, "来期の契約", DOING, day(10, 28), day(11, 24), { kind: "parent", ctx: true }),
  bar(124, "保守契約の更新", DOING, day(10, 28), day(11, 14), { kind: "parent", parentId: "t200" }),
  bar(125, "更新の条件をすり合わせる", DONE, day(10, 28), day(10, 30), { parentId: "t124" }),
  bar(126, "更新の見積を作る", CHECKING, day(10, 31), day(11, 6), { parentId: "t124" }),
  bar(128, "11月分の請求書を送る", RETURNED, day(10, 29), day(11, 1), { parentId: "t124", late: true }),
  bar(129, "契約書の更新版を送る", TODO, day(11, 7), day(11, 14), { parentId: "t124" }),
];

function GanttColors() {
  return (
    <Frame title="ガントの棒の色">
      <GanttChart
        rows={BARS}
        stages={STAGES}
        scale="day"
        range={{ start: day(10, 26), end: day(11, 29) }}
        today={TODAY}
        groupBy="親子"
        noDateCount={0}
      />
    </Frame>
  );
}

const cal = (number: string, title: string, kind: typeof TASK, late = false): CalItem => ({
  number,
  title,
  kindColor: colorOf(kind),
  ...(late ? { late } : {}),
});
const CELLS = buildMonthCells({
  year: 2026,
  month: 11,
  today: TODAY,
  byDay: {
    1: [cal("EG-128", "11月分の請求書", BILL, true), cal("EG-125", "条件のすり合わせ", TASK)],
    5: [cal("EG-126", "更新の見積", TASK), cal("EG-131", "請求の締め", BILL)],
    14: [cal("EG-129", "契約書の更新版", TASK)],
  },
});
const dayRow = (number: string, title: string, kind: typeof TASK, stage: LegendStage): DayItem => ({
  number,
  title,
  kind: kind.name,
  kindColor: colorOf(kind),
  stage: stage.name,
  stageColor: colorOf(stage),
  owner: "鈴木",
});
const DAY_ROWS: readonly DayItem[] = [
  dayRow("EG-126", "更新の見積", TASK, CHECKING),
  dayRow("EG-131", "請求の締め", BILL, TODO),
];

function CalendarColors() {
  return (
    <Frame title="カレンダーの色">
      <CalendarGrid monthLabel="2026年 11月" span="月" basis="期限" cells={CELLS} />
      <section aria-label="日の小窓の行（11/5）">
        <h2>日の小窓の行（11/5）</h2>
        <ul className="k-f7-calendar-day-list">
          {DAY_ROWS.map((i) => (
            <li key={i.number}>
              <DayRow item={i} />
            </li>
          ))}
        </ul>
      </section>
    </Frame>
  );
}

const count = (stage: LegendStage, n: number) => ({ label: stage.name, count: n, color: colorOf(stage) });
const MINE: readonly { number: string; title: string; stage: LegendStage; due: string; late?: boolean }[] = [
  { number: "EG-128", title: "11月分の請求書を送る", stage: RETURNED, due: "11/01", late: true },
  { number: "EG-126", title: "更新の見積を作る", stage: CHECKING, due: "11/05" },
];

function OverviewColors() {
  return (
    <Frame title="概要の色">
      <OverviewPanels
        feed={{ filters: [{ label: "すべて", current: true }], days: [] }}
        status={{
          summary: "70% 完了（64 件中 45）",
          counts: [count(TODO, 6), count(DOING, 7), count(CHECKING, 4), count(RETURNED, 2), count(DONE, 45)],
        }}
        milestones={[
          { name: "10 月の締め", percent: 100, end: "10/31 終了", color: "violet" },
          { name: "保守契約の更新", percent: 40, end: "01/15 まで ・ 残り 9 件", color: "sage" },
        ]}
      />
      <section aria-label="自分の行（スマホ）">
        <h2>自分の行（スマホ）</h2>
        {MINE.map((r) => (
          <MobileTicketRow
            key={r.number}
            number={r.number}
            title={r.title}
            stage={r.stage.name}
            color={colorOf(r.stage)}
            who="鈴木"
            due={r.due}
            late={r.late ?? false}
          />
        ))}
      </section>
    </Frame>
  );
}

const VIEWS: Readonly<Record<string, () => ReactNode>> = {
  "v1061-colors-gantt": GanttColors,
  "v1061-colors-calendar": CalendarColors,
  "v1061-colors-overview": OverviewColors,
};

/** この区画の状態（ほかの id なら null） */
export function ViewsSample({ id }: { id: string }) {
  const View = VIEWS[id];
  return View ? <View /> : null;
}
