// K-1519 カード「一覧」の読み（純粋な関数だけ）。道具 list_tickets の答え（listTickets の体 { data, meta }）を画面の字にする。
//   字はチケット K-1519 の「一覧の決めた字」のとおり。期限切れは口の overdue だけで決め、画面で今日と比べ直さない
import type { BadgeTone } from "@/components/k/badge";
import type { ToolResultLike } from "../../build/outcome";
import { kanameUrl } from "../../build/links";

/** 会話の中で見せる行の数 */
export const INLINE_MAX = 5;

export type RowView = {
  id: string;
  number: string;
  title: string;
  stage: string;
  tone: BadgeTone;
  who: string;
  /** 会話の中の期限の字 */
  due: string;
  /** 全画面の期限の列の字（「まで」を付けない） */
  dueFull: string;
  late: boolean;
};

export type ListShape =
  | {
      kind: "rows";
      all: RowView[];
      rows: RowView[];
      note: string;
      /** 会話の中で見せない行が在る（行の数が 5 を超えるか next_cursor が在る） */
      more: boolean;
      /** next_cursor が在る（全画面にもまだある） */
      moreThanReturned: boolean;
      scopes: string[];
      /** 期限切れの数（meta.counts.overdue を先に・無ければ行の overdue の数） */
      overdue: number;
    }
  | { kind: "empty" }
  | { kind: "nohit" }
  | { kind: "broken" };

type Input = Record<string, unknown>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
/** 道具の入力の真偽の欄は字（"true"・"false"）。真偽の値で来ても同じに読む */
const flag = (v: unknown): "true" | "false" | null =>
  v === "true" || v === true ? "true" : v === "false" || v === false ? "false" : null;

const DUE_RX = /^(\d{4})-(\d{2})-(\d{2})/;

/** 期限の字。同じ年は MM/DD・違う年は YYYY/MM/DD。期限切れは口の overdue だけで決める */
export function dueText(due_on: string | null, overdue: boolean, today: Date): { text: string; late: boolean } {
  if (due_on === null || due_on === "") return { text: "期限なし", late: false };
  const date = dateText(due_on, today);
  return overdue ? { text: `${date} 期限切れ`, late: true } : { text: `${date} まで`, late: false };
}

function dateText(due_on: string, today: Date): string {
  const m = DUE_RX.exec(due_on);
  if (!m) return due_on;
  const [, y, mm, dd] = m;
  return Number(y) === today.getFullYear() ? `${mm}/${dd}` : `${y}/${mm}/${dd}`;
}

const TONE_BY_KEY: Readonly<Record<string, BadgeTone>> = {
  todo: "neutral",
  doing: "progress",
  checking: "ai",
  awaiting_approval: "warning",
  running: "progress",
  done: "success",
  hold: "neutral",
};
const TONE_BY_NAME: Readonly<Record<string, BadgeTone>> = {
  未着手: "neutral",
  作業中: "progress",
  確認中: "ai",
  承認待ち: "warning",
  実行中: "progress",
  完了: "success",
};

/** 状態の札の色：鍵 → 名前 → neutral */
export function stageTone(key: string | null, name: string): BadgeTone {
  if (key !== null && Object.hasOwn(TONE_BY_KEY, key)) return TONE_BY_KEY[key] ?? "neutral";
  if (Object.hasOwn(TONE_BY_NAME, name)) return TONE_BY_NAME[name] ?? "neutral";
  return "neutral";
}

/** 1 行を読む。形が違えば null（壊れた答え） */
function rowOf(v: unknown, today: Date): RowView | null {
  if (!isObj(v)) return null;
  const { id, number, title, stage } = v;
  if (!isStr(id) || !isStr(number) || !isStr(title) || !isObj(stage)) return null;
  const stageName = isStr(stage["name"]) ? stage["name"] : "";
  const key = isStr(stage["key"]) ? stage["key"] : null;
  const assignee = v["assignee"];
  const who = isObj(assignee) && isStr(assignee["display_name"]) ? assignee["display_name"] : "担当なし";
  const dueOn = isStr(v["due_on"]) ? v["due_on"] : null;
  const overdue = v["overdue"] === true;
  const due = dueText(dueOn, overdue, today);
  const dueFull = dueOn === null || dueOn === "" ? "期限なし" : overdue ? due.text : dateText(dueOn, today);
  return {
    id,
    number,
    title,
    stage: stageName,
    tone: stageTone(key, stageName),
    who,
    due: due.text,
    dueFull,
    late: due.late,
  };
}

/** 道具の答えを読む。壊れた答えは行を黙って落とさず broken */
export function readList(result: ToolResultLike, input: Input, today: Date): ListShape {
  const sc = result.structuredContent;
  if (!isObj(sc)) return { kind: "broken" };
  const data = sc["data"];
  if (!Array.isArray(data)) return { kind: "broken" };
  const all: RowView[] = [];
  for (const v of data) {
    const r = rowOf(v, today);
    if (r === null) return { kind: "broken" };
    all.push(r);
  }
  if (all.length === 0) return { kind: isBare(input) ? "empty" : "nohit" };
  const meta = isObj(sc["meta"]) ? sc["meta"] : {};
  const next = meta["next_cursor"];
  const moreThanReturned = isStr(next) && next !== "";
  const shown = Math.min(INLINE_MAX, all.length);
  const more = all.length > INLINE_MAX || moreThanReturned;
  const counts = meta["counts"];
  const counted = isObj(counts) && typeof counts["overdue"] === "number" ? counts["overdue"] : null;
  const overdue = counted ?? data.filter((v) => isObj(v) && v["overdue"] === true).length;
  const base = more ? `${shown} 件を表示・ほかにもあります` : `${shown} 件`;
  return {
    kind: "rows",
    all,
    rows: all.slice(0, INLINE_MAX),
    note: overdue >= 1 ? `${base} ・ 期限切れ ${overdue} 件` : base,
    more,
    moreThanReturned,
    scopes: scopesOf(data),
    overdue,
  };
}

function scopesOf(data: readonly unknown[]): string[] {
  const out: string[] = [];
  for (const v of data) {
    const s = isObj(v) ? v["scope"] : null;
    const name = isObj(s) ? s["name"] : null;
    if (isStr(name) && name !== "" && !out.includes(name)) out.push(name);
  }
  return out;
}

/** 条件の字（終わっていない物・終わった物・期限切れ・「<q>」を含む） */
function conditions(input: Input): string[] {
  const out: string[] = [];
  const done = flag(input["done"]);
  if (done === "false") out.push("終わっていない物");
  if (done === "true") out.push("終わった物");
  if (flag(input["overdue"]) === "true") out.push("期限切れ");
  const q = input["q"];
  if (isStr(q) && q !== "") out.push(`「${q}」を含む`);
  return out;
}

const isAll = (input: Input) => input["view"] === "all";

/** 会話の中の頭。副題は条件 → グループの名前（3 つまで＋ほか・重ねない・名前どうしは「・」）。無ければ "" */
export function headOf(input: Input, scopes: string[]): { title: string; sub: string } {
  const parts = conditions(input);
  const uniq = scopes.filter((s, i) => s !== "" && scopes.indexOf(s) === i);
  if (uniq.length > 0) {
    const names = uniq.slice(0, 3);
    if (uniq.length > 3) names.push("ほか");
    parts.push(names.join("・"));
  }
  return { title: isAll(input) ? "チケット" : "自分が担当のチケット", sub: parts.join(" ・ ") };
}

/** 全画面の頭。副題は「自分が担当｜グループ全部」と条件と件数 */
export function fullHeadOf(input: Input, count: number): { title: string; sub: string } {
  const parts = [isAll(input) ? "グループ全部" : "自分が担当", ...conditions(input)];
  return { title: "チケット", sub: `${parts.join(" ・ ")} ${count} 件` };
}

/** 全画面の表の名前 */
export function captionOf(input: Input): string {
  const done = flag(input["done"]);
  const state = done === "false" ? "終わっていない" : done === "true" ? "終わった" : "";
  if (isAll(input)) return `${state}チケット`;
  return state === "" ? "自分が担当のチケット" : `自分が担当で${state}チケット`;
}

/** 条件を持たない入力（グループ全部で条件の欄が空）。空の答えの empty と nohit を分ける */
const FILTER_KEYS = [
  "q",
  "scope_id",
  "kind_id",
  "stage_id",
  "assignee_id",
  "kind_ids",
  "assignee_ids",
  "done",
  "due",
  "delegated",
  "approving",
  "due_from",
  "due_to",
  "start_from",
  "start_to",
  "overdue",
  "fire",
  "parent",
  "milestone_id",
  "priority",
] as const;

const hasValue = (v: unknown): boolean => {
  if (v === undefined || v === null) return false;
  if (isStr(v)) return v !== "";
  if (Array.isArray(v)) return v.length > 0;
  return true;
};

export function isBare(input: Input): boolean {
  return isAll(input) && FILTER_KEYS.every((k) => !hasValue(input[k]));
}

/** 「Kaname で開く」の道：/tickets に view と帯の欄だけを決めた並びで（q・overdue・limit・cursor・sort は付けない） */
const OPEN_KEYS = [
  "stage_id",
  "done",
  "kind_ids",
  "kind_id",
  "assignee_ids",
  "assignee_id",
  "priority",
  "delegated",
  "milestone_id",
] as const;

const queryValue = (v: unknown): string | undefined => {
  if (v === undefined || v === null) return undefined;
  if (Array.isArray(v)) return v.map(String).join(",");
  return String(v);
};

export function openUrlOf(base: string, input: Input): string {
  const query: [string, string | undefined][] = [["view", isAll(input) ? "all" : "mine"]];
  for (const k of OPEN_KEYS) query.push([k, queryValue(input[k])]);
  return kanameUrl(base, "/tickets", query);
}

/** 会話に送る字（題名を入れない） */
export function pickText(number: string): string {
  return `${number} を確かめて`;
}

export type ListFilter = "mine" | "all" | "overdue";

/** 全画面の絞りを押した時の道具の引数。cursor は外す・期限切れは押すたびに付け外し（元の入力は替えない） */
export function filterArgs(input: Input, f: ListFilter): Record<string, unknown> {
  const rest = Object.fromEntries(Object.entries(input).filter(([k]) => k !== "cursor"));
  if (f === "mine") return { ...rest, view: "mine" };
  if (f === "all") return { ...rest, view: "all" };
  if (flag(rest["overdue"]) === "true")
    return Object.fromEntries(Object.entries(rest).filter(([k]) => k !== "overdue"));
  return { ...rest, overdue: "true" };
}
