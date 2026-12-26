"use client";
// グレー表示の直しの下絵の描き手（K-1960・K-1961 と、案 K-1962・K-1963）：本番の部品に見本の値を渡すだけ（口は呼ばない）。
//   使った量の字は本番と同じ関数 meterOf（features/F3/connect-pc/usage-text.ts）で作る。時刻は 2026-12-06 12:00（日本時間）に固定
import type { ReactNode } from "react";
import { Button, Dialog, colorOf } from "@/components/k";
import "@/features/F3/connect-pc/connect-pc.css";
import { UsageMeters } from "@/features/F3/connect-pc/pc-cards";
import { meterOf } from "@/features/F3/connect-pc/usage-text";
import {
  CalendarGrid,
  DayDialog,
  buildMonthCells,
  type CalCell,
  type CalItem,
  type DayItem,
} from "@/features/F7/calendar/views";

const NOW = "2026-12-06T03:00:00Z";
const TODO = { id: "s1", key: "todo", name: "未着手", color_key: "gray" };
const CHECKING = { id: "s3", key: "checking", name: "確認中", color_key: "violet" };
const TASK = { name: "タスク", color_key: "teal" };
const BILL = { name: "請求", color_key: "brown" };

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-gray-state">
      <header className="k-page-head">
        <h1 id="mock-v107-gray-state">{title}</h1>
      </header>
      {children}
    </main>
  );
}

const meter = (percent: number, resets_at: string | null) => meterOf({ percent, resets_at, observed_at: NOW }, NOW);

function UsageValues() {
  return (
    <Frame title="PC と使った量：使った量">
      <UsageMeters usage={{ five_hour: meter(32, "2026-12-06T05:10:00Z"), month: null }} />
    </Frame>
  );
}

function UsageOver() {
  return (
    <Frame title="PC と使った量：枠を超えた">
      <UsageMeters usage={{ five_hour: meter(120, "2026-12-06T05:10:00Z"), month: null }} />
    </Frame>
  );
}

const dayRow = (number: string, title: string, kind: typeof TASK, stage: typeof TODO): DayItem => ({
  number,
  title,
  kind: kind.name,
  kindColor: colorOf(kind),
  stage: stage.name,
  stageColor: colorOf(stage),
  owner: "鈴木",
});
const DAY_ROWS: readonly DayItem[] = [
  dayRow("EG-126", "更新の見積を作る", TASK, CHECKING),
  dayRow("EG-131", "請求の締め", BILL, TODO),
];

function DayCreate() {
  return (
    <Frame title="カレンダーの日の小窓：この日が期限のチケットを作る">
      <DayDialog open title="11/5（木）" items={DAY_ROWS} create={{ onCreate: () => undefined }} />
    </Frame>
  );
}

const cal = (number: string, title: string, kind: typeof TASK, late = false): CalItem => ({
  number,
  title,
  kindColor: colorOf(kind),
  ...(late ? { late } : {}),
});
/** 11/1（日）〜 11/7（土）の週。週はその日の全部を出す（月の格子は 2 件まで） */
const WEEK_ITEMS: Readonly<Record<number, readonly CalItem[]>> = {
  1: [cal("EG-128", "11月分の請求書を送る", BILL, true)],
  2: [
    cal("EG-101", "山田様に一次返信", TASK),
    cal("EG-102", "見積の条件を確かめる", TASK),
    cal("EG-103", "10月分の経費をまとめる", BILL),
    cal("EG-104", "週次の報告を書く", TASK),
  ],
  5: [cal("EG-126", "更新の見積を作る", TASK), cal("EG-131", "請求の締め", BILL)],
  6: [cal("EG-108", "契約書の更新版を送る", TASK)],
};
const WEEK: readonly CalCell[] = buildMonthCells({ year: 2026, month: 11, today: new Date(2026, 10, 2), byDay: {} })
  .slice(0, 7)
  .map((c, i) => ({ ...c, items: WEEK_ITEMS[i + 1] ?? [], more: 0 }));

function CalendarWeek() {
  return (
    <Frame title="案：カレンダーの「週」">
      <CalendarGrid monthLabel="2026年 11/1 〜 11/7" span="週" onSpan={() => undefined} basis="期限" cells={WEEK} />
    </Frame>
  );
}

function MemberUsage() {
  return (
    <Frame title="案：メンバーの「詳しく」（使った量）">
      <Dialog
        open
        title="鈴木さんの使った量"
        subtitle="最後に届いた値 ・ 12/06 12:00"
        actions={<Button variant="outlined">閉じる</Button>}
      >
        <UsageMeters usage={{ five_hour: meter(64, "2026-12-06T05:10:00Z"), month: null }} />
      </Dialog>
    </Frame>
  );
}

const VIEWS: Readonly<Record<string, () => ReactNode>> = {
  "v107-gray-usage": UsageValues,
  "v107-gray-usage-over": UsageOver,
  "v107-gray-day-create": DayCreate,
  "v107-gray-calendar-week": CalendarWeek,
  "v107-gray-member-usage": MemberUsage,
};

export function MockView({ id }: { id: string }) {
  const View = VIEWS[id];
  return View ? <View /> : <p>この状態はまだありません：{id}</p>;
}
