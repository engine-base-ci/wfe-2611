// 今日 /today は、タスク /tasks にまとめた（K-2001・決める人 2026-12-26「今日やることはいらない。タスクにする」）。
//   この画面だけの部品は持たない。前に在った物（申し送り・朝の計画・朝の候補・夕方の整理・承認待ちの群・昨日の会話）はタスクの画面の中に移した
//   （features/V2/tasks/day.tsx・others.tsx）。下絵の入口 v2-today は残し、同じ部品（TasksView）に「まとめた」の知らせを付けて出す
export { TasksView as TodayView } from "@/features/V2/tasks/views";
export type { TasksViewProps as TodayViewProps } from "@/features/V2/tasks/views";
