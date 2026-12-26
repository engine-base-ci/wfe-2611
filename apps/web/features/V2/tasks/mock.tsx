// タスク /tasks の下絵（K-2001）。見た目だけの部品 views.tsx に仮の値 sample.ts を渡すだけ
import type { V2Screen } from "@/features/V2/types";
import { TASKS, TASKS_ADD, TASKS_BLOCKED, TASKS_EMPTY_BODY } from "./sample";
import { TASKS_FINISHED, TASKS_HANDOVER, TASKS_MEMBER } from "./sample";
import { TASKS_ORPHAN, TASKS_POOL, TASKS_STOPPED } from "./sample";
import { TasksBlockedView, TasksEmptyView, TasksMemberView } from "./views";
import { TasksNoAccessView, TasksQueueView, TasksView } from "./views";

export const SCREEN: V2Screen = {
  id: "tasks",
  frame: "work",
  crumbs: [{ label: "タスク" }],
  states: [
    { key: "default", label: "リスト（今日のタスク・1 件を開いている）", render: () => <TasksView {...TASKS} /> },
    { key: "board", label: "カンバン", render: () => <TasksView {...TASKS} view="board" /> },
    { key: "calendar", label: "カレンダー", render: () => <TasksView {...TASKS} view="calendar" /> },
    { key: "gantt", label: "ガント", render: () => <TasksView {...TASKS} view="gantt" /> },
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
    { key: "stopped", label: "AI が止まっている", render: () => <TasksView {...TASKS_STOPPED} /> },
    { key: "noaccess", label: "閲覧のみの人が開いた（見られない）", render: () => <TasksNoAccessView /> },
  ],
};
