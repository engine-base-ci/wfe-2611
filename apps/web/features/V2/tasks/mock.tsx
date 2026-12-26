// タスク /tasks の下絵（K-2001）。見た目だけの部品（views.tsx・others.tsx）に仮の値（sample*.ts）を渡すだけ。
//   前の「今日」の画面はここにまとめた（朝・夕方・承認待ち・昨日の会話）。スマホ幅（1023 以下）は 一覧 → 行を押すと中身 →「一覧へ」
import type { V2Screen } from "@/features/V2/types";
import { TasksBlockedView, TasksDigestView, TasksEmptyView } from "./others";
import { TasksMemberView, TasksNoAccessView, TasksQueueView } from "./others";
import { TasksSetupView } from "./others";
import { TASKS, TASKS_ADD, TASKS_APPROVAL, TASKS_APPROVAL_DETAIL } from "./sample-day";
import { TASKS_BOARD, TASKS_DATE, TASKS_DATE_OPEN, TASKS_DETAIL } from "./sample-day";
import { TASKS_DIGEST, TASKS_EVENING, TASKS_EVENING_DETAIL } from "./sample-day";
import { TASKS_FINISHED, TASKS_GANTT, TASKS_HANDOVER } from "./sample-day";
import { TASKS_MORNING, TASKS_MORNING_DETAIL, TASKS_STOPPED } from "./sample-day";
import { TASKS_BLOCKED, TASKS_EMPTY_BODY, TASKS_MEMBER } from "./sample-more";
import { TASKS_ORPHAN, TASKS_POOL, TASKS_SETUP_BODY } from "./sample-more";
import { TasksView } from "./views";

export const SCREEN: V2Screen = {
  id: "tasks",
  frame: "work",
  crumbs: [{ label: "タスク" }],
  states: [
    {
      key: "default",
      label: "リスト（日中・今日のタスクの 1 件を開いている）",
      render: () => <TasksView {...TASKS} />,
    },
    { key: "approval", label: "リスト：承認待ちの行を開いた所", render: () => <TasksView {...TASKS_APPROVAL} /> },
    { key: "date", label: "リスト：別の日を選んだ所（9/11）", render: () => <TasksView {...TASKS_DATE} /> },
    {
      key: "date-open",
      label: "リスト：日を選ぶカレンダーを開いた所",
      render: () => <TasksView {...TASKS_DATE_OPEN} />,
    },
    { key: "morning", label: "朝：候補から今日のタスクを決める", render: () => <TasksView {...TASKS_MORNING} /> },
    { key: "evening", label: "夕方：残りを整理する", render: () => <TasksView {...TASKS_EVENING} /> },
    { key: "digest", label: "昨日の会話をまとめた", render: () => <TasksDigestView {...TASKS_DIGEST} /> },
    { key: "board", label: "カンバン（列は状態の一覧から）", render: () => <TasksView {...TASKS_BOARD} /> },
    { key: "gantt", label: "ガント（チケットのガントと同じ部品）", render: () => <TasksView {...TASKS_GANTT} /> },
    { key: "blocked", label: "詰まっている", render: () => <TasksBlockedView {...TASKS_BLOCKED} /> },
    { key: "add", label: "足す（小窓を開いた形）", render: () => <TasksView {...TASKS_ADD} /> },
    {
      key: "handover",
      label: "引き継いでもらう（小窓を開いた形）",
      render: () => <TasksView {...TASKS_HANDOVER} />,
    },
    { key: "finished", label: "終わりにした直後", render: () => <TasksView {...TASKS_FINISHED} /> },
    { key: "pool", label: "引き継げる仕事", render: () => <TasksQueueView {...TASKS_POOL} /> },
    { key: "orphan", label: "行き先のないタスク", render: () => <TasksQueueView {...TASKS_ORPHAN} /> },
    { key: "member", label: "担当者の見え方（配られた分だけ）", render: () => <TasksMemberView {...TASKS_MEMBER} /> },
    {
      key: "empty",
      label: "まだ 1 件も無い（本番のデータが入る前）",
      render: () => <TasksEmptyView body={TASKS_EMPTY_BODY} />,
    },
    {
      key: "setup",
      label: "はじめの設定の前（AI もデータもまだ無い）",
      render: () => <TasksSetupView body={TASKS_SETUP_BODY} />,
    },
    { key: "stopped", label: "AI が止まっている", render: () => <TasksView {...TASKS_STOPPED} /> },
    { key: "noaccess", label: "閲覧のみの人が開いた（見られない）", render: () => <TasksNoAccessView /> },
    { key: "detail", label: "スマホ幅：行を押して中身を開いた所", render: () => <TasksView {...TASKS_DETAIL} /> },
    {
      key: "approval-detail",
      label: "スマホ幅：承認待ちの行を押して中身を開いた所",
      render: () => <TasksView {...TASKS_APPROVAL_DETAIL} />,
    },
    {
      key: "morning-detail",
      label: "スマホ幅：行を押して中身を開いた所（朝）",
      render: () => <TasksView {...TASKS_MORNING_DETAIL} />,
    },
    {
      key: "evening-detail",
      label: "スマホ幅：行を押して中身を開いた所（夕方）",
      render: () => <TasksView {...TASKS_EVENING_DETAIL} />,
    },
  ],
};
