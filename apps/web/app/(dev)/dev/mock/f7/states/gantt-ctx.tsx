"use client";
// K-1592 の下絵の状態 f7-gantt-ctx（下絵 gantt-range-parents・案 A）：帯で担当者を鈴木に絞ったガント。
//   絞り込みの外の親（EG-201 → EG-202）は字を薄く・点線の帯で子の上に残す（親子の段はそのまま）。押すと開くが期間は動かせない。
//   期間は出す物の一番早い開始から一番遅い期限まで（前へ・次へは無い）。中身は本番と同じ部品 GanttChart（features/F7/gantt）。
import { useState } from "react";
import { GanttChart, type GanttRow, type GanttScale } from "@/features/F7/gantt/views";
import type { MockEntry } from "../types";
import { painted } from "./gantt-data";
import { STAGES } from "./masters";
import { Frame, GroupHead, TODAY, groupCrumbs } from "./overview";

const d = (m: number, day: number, y = 2026): Date => new Date(y, m - 1, day);

const ROWS: GanttRow[] = painted([
  {
    id: "x1",
    number: "EG-201",
    title: "EG-201 セイコー様 来期の契約",
    owner: "高本",
    stage: "作業中",
    kind: "parent",
    start: d(11, 5),
    end: d(11, 12),
    ctx: true,
    clip: "both",
  },
  {
    id: "x2",
    number: "EG-202",
    title: "EG-202 更新の段取り",
    owner: "高本",
    stage: "作業中",
    kind: "parent",
    parentId: "x1",
    start: d(11, 5),
    end: d(11, 12),
    ctx: true,
    clip: "end",
  },
  {
    id: "c1",
    number: "EG-203",
    title: "EG-203 更新の見積を作る",
    owner: "鈴木",
    stage: "作業中",
    kind: "task",
    parentId: "x2",
    start: d(11, 5),
    end: d(11, 12),
  },
  {
    id: "t1",
    number: "EG-204",
    title: "EG-204 一次返信する",
    owner: "鈴木",
    stage: "未着手",
    kind: "task",
    start: d(11, 9),
    end: d(11, 20),
  },
]);

const RANGE = { start: d(10, 26), end: d(11, 29) };
const SUMMARY = "2 件（ほかに絞り込みの外の親 2 件）・2026/11/5〜2026/11/20";

function GanttCtxBody() {
  // 目盛りは押して替えられる（週の目盛りでも切った端の点線と矢印が見えるかを試験が見る・K1592-MK-002）
  const [scale, setScale] = useState<GanttScale>("day");
  return (
    <div className="k-root k-list-page">
      <GroupHead view="gantt" />
      <GanttChart
        rows={ROWS}
        stages={STAGES}
        scale={scale}
        onScale={setScale}
        range={RANGE}
        today={TODAY}
        groupBy="親子"
        noDateCount={0}
        summary={SUMMARY}
      />
    </div>
  );
}

export const GANTT_CTX_MOCKS: readonly MockEntry[] = [
  {
    id: "f7-gantt-ctx",
    screen: "tickets",
    label:
      "絞り込みの外の親（字を薄く・点線の帯・親子の段はそのまま・押すと開く・期間は動かせない・期間は開始から期限まで）",
    ticket: "K-1592",
    leaf: "K-1592",
    widths: [1440],
    render: (theme) => (
      <Frame theme={theme} crumbs={groupCrumbs("ガント")}>
        <GanttCtxBody />
      </Frame>
    ),
  },
];
