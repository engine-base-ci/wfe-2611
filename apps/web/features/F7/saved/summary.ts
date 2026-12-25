// 保存の小窓の「条件」の札の字（K-479）と、閉じた検索条件の帯の札（conditionsOf・K-1730）。順は 担当者・期限・状態・種別・優先度（K-1446）・マイルストーン（K-1495）・親子・AI に任せている・言葉・列。
//   担当者・種別は帯の並びの欄と前の 1 個の欄（listOf）の名前を「・」でつなぐ。優先度はマスタの名前（K-1446）
//   名前は K-478 の useListNames（人・種別）と useStageNames（段・小窓を開いたとき 1 回）の答えから引く。引けなければ「指定あり」
import { listOf } from "@/features/F4/ticket-list/band-params";
import {
  CF_KEY,
  MISSING_OPTION,
  formatCf,
  parseCf,
  type CustomFieldDef,
} from "@/features/F4/ticket-list/custom-fields";
import { without, withParams } from "./filter-params";
import type { Density } from "./open-view";

export interface NamedItem {
  id: string;
  name: string;
}
/** 効いている条件 1 つ。drop は、この条件だけを外した組を返す */
export interface Condition {
  id: string;
  text: string;
  drop: (extra: Readonly<Record<string, string>>) => Record<string, string>;
}
export interface ConditionInput {
  extra: Readonly<Record<string, string>>;
  people: readonly NamedItem[];
  kinds: readonly NamedItem[];
  /** 段の名前（まだ読んでいない・読めないときは null） */
  stages: readonly NamedItem[] | null;
  /** 優先度のマスタ（key と名前）。引けない key は「指定あり」 */
  priorities?: readonly { key: string; name: string }[];
  /** マイルストーンのマスタ（K-1493 の useTicketMilestones の答え。読めていなければ無し＝「指定あり」） */
  milestones?: readonly NamedItem[];
  /** 会社の追加項目のマスタ（K-1596）。引けない項目は「追加項目：指定あり」・引けない選択肢は「（見つからない選択肢）」 */
  customFields?: readonly CustomFieldDef[];
}
export interface SummaryInput extends ConditionInput {
  q: string;
  columns: readonly string[];
  density: Density;
}

const DAY_MS = 86_400_000;
/** 日本時間の日付（YYYY-MM-DD） */
const ymd = (d: Date): string => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(d);

/** 今日を含む週（月曜〜日曜）と次の週 */
function weeks(now: Date): { thisWeek: [string, string]; nextWeek: [string, string] } {
  const today = new Date(`${ymd(now)}T00:00:00Z`);
  const back = (today.getUTCDay() + 6) % 7;
  const mon = today.getTime() - back * DAY_MS;
  const iso = (t: number): string => new Date(t).toISOString().slice(0, 10);
  return {
    thisWeek: [iso(mon), iso(mon + 6 * DAY_MS)],
    nextWeek: [iso(mon + 7 * DAY_MS), iso(mon + 13 * DAY_MS)],
  };
}

const nameOf = (list: readonly NamedItem[] | null, id: string): string =>
  list?.find((x) => x.id === id)?.name ?? "指定あり";

function dueText(from: string | undefined, to: string | undefined, now: Date): string | null {
  if (!from && !to) return null;
  const { thisWeek, nextWeek } = weeks(now);
  if (from && from === to && from === ymd(now)) return "今日";
  if (from === thisWeek[0] && to === thisWeek[1]) return "今週";
  if (from === nextWeek[0] && to === nextWeek[1]) return "来週";
  return `${from ?? ""}〜${to ?? ""}`;
}

const namesOf = (list: readonly NamedItem[] | null, ids: readonly string[]): string =>
  ids.map((id) => nameOf(list, id)).join("・");

const prioritiesText = (list: readonly { key: string; name: string }[], keys: readonly string[]): string =>
  keys.map((k) => list.find((p) => p.key === k)?.name ?? "指定あり").join("・");

/** 追加項目の絞り込み（URL の cf）の札の字：「<項目の名前>：<選択肢の名前>・…」を項目ごとに 1 つ（cf に書いた順） */
function customText(
  fieldId: string,
  options: readonly string[],
  fields: readonly CustomFieldDef[] | undefined,
): string {
  const def = fields?.find((f) => f.id === fieldId);
  if (!def) return "追加項目：指定あり";
  const names = options.map((o) => def.options.find((x) => x.id === o)?.name ?? MISSING_OPTION);
  return `${def.name}：${names.join("・")}`;
}

/** 追加項目を 1 つだけ外した組 */
const dropCustom =
  (fieldId: string): Condition["drop"] =>
  (extra) => {
    const rest = Object.entries(parseCf(extra[CF_KEY])).filter(([id]) => id !== fieldId);
    return withParams(extra, { [CF_KEY]: formatCf(Object.fromEntries(rest)) });
  };

/** 効いている条件（URL の組）を、1 つずつ外せる形で。言葉・列は含まない */
export function conditionsOf(input: ConditionInput, now: Date = new Date()): Condition[] {
  const { extra, people, kinds, stages, priorities = [], milestones } = input;
  const out: Condition[] = [];
  const add = (id: string, text: string, keys: readonly string[]) =>
    out.push({ id, text, drop: (from) => without(from, keys) });
  const assignees = listOf(extra, "assignee_ids", "assignee_id");
  if (assignees.length > 0) add("assignee", `担当者：${namesOf(people, assignees)}`, ["assignee_ids", "assignee_id"]);
  const due = dueText(extra["due_from"], extra["due_to"], now);
  if (due) add("due", `期限：${due}`, ["due_from", "due_to"]);
  if (extra["stage_id"]) add("stage", `状態：${nameOf(stages, extra["stage_id"])}`, ["stage_id", "done"]);
  else if (extra["done"] === "false") add("stage", "状態：完了でない", ["done"]);
  const kindIds = listOf(extra, "kind_ids", "kind_id");
  if (kindIds.length > 0) add("kind", `種別：${namesOf(kinds, kindIds)}`, ["kind_ids", "kind_id"]);
  const prio = (extra["priority"] ?? "").split(",").filter((k) => k !== "");
  if (prio.length > 0) add("priority", `優先度：${prioritiesText(priorities, prio)}`, ["priority"]);
  // マイルストーンは優先度（K-1446）の後ろ
  if (extra["milestone_id"])
    add("milestone", `マイルストーン：${nameOf(milestones ?? null, extra["milestone_id"])}`, ["milestone_id"]);
  if (extra["parent"] === "none") add("parent", "親子：親だけ", ["parent"]);
  else if (extra["parent"] === "any") add("parent", "親子：子だけ", ["parent"]);
  // 追加項目は親子の後ろ（K-1596）
  for (const [fieldId, options] of Object.entries(parseCf(extra[CF_KEY])))
    out.push({
      id: `cf:${fieldId}`,
      text: customText(fieldId, options, input.customFields),
      drop: dropCustom(fieldId),
    });
  if (extra["delegated"] === "true") add("delegated", "AI に任せている", ["delegated"]);
  else if (extra["delegated"] === "false") add("delegated", "AI に任せていない", ["delegated"]);
  return out;
}

export function summaryOf(input: SummaryInput, now: Date = new Date()): string[] {
  const { q, columns, density } = input;
  const text = q.trim();
  return [
    ...conditionsOf(input, now).map((c) => c.text),
    ...(text ? [`言葉：「${text}」`] : []),
    `列：${columns.length}${density === "compact" ? "（行を詰める）" : ""}`,
  ];
}
