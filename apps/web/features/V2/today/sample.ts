// 今日 /today の仮の値（K-2001）。今日はタスクにまとめたので、タスクの画面の仮の値に「まとめた」の知らせを足すだけ。
//   狭い幅で行を押す先・「一覧へ」の先は、この下絵の状態の字に合わせる
import { TASKS, TASKS_EVENING, TASKS_MORNING } from "@/features/V2/tasks/sample-day";
import type { TodayViewProps } from "./views";

const MOVED =
  "今日のタスク・承認待ち・朝の計画・夕方の整理・自分のAIの申し送りは、タスクの一覧の中に在ります。前の「今日」の道を開くと、この画面が出ます。";

const moved = (base: TodayViewProps, list: string, detail: string): TodayViewProps => ({
  ...base,
  moved: MOVED,
  mview: "list",
  openHref: `?state=${detail}`,
  backHref: `?state=${list}`,
});

/** いつもの形：今日を確定した後の日中 */
export const TODAY: TodayViewProps = moved(TASKS, "default", "detail");
/** 朝：候補から今日のタスクを決める */
export const TODAY_MORNING: TodayViewProps = moved(TASKS_MORNING, "morning", "morning-detail");
/** 夕方：残りを整理する */
export const TODAY_EVENING: TodayViewProps = moved(TASKS_EVENING, "evening", "evening-detail");

/** 1023 以下で行を押して中身を開いた所（広い幅は元の状態と同じ見え方） */
export const TODAY_DETAIL: TodayViewProps = { ...TODAY, mview: "detail" };
export const TODAY_MORNING_DETAIL: TodayViewProps = { ...TODAY_MORNING, mview: "detail" };
export const TODAY_EVENING_DETAIL: TodayViewProps = { ...TODAY_EVENING, mview: "detail" };
