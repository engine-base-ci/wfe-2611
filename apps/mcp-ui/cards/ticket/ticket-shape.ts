// K-1520 Claude の中のカード「1 本を確かめる」：道具の答え（get_ticket・run_get）→ カードの値・押せるか・会話に送る字。
//   純粋な関数だけ（画面・器を持たない）。読み分けは K-1519 の outcomeOf だけを使い、ここでは data の取り出しと forbidden → error の寄せだけを足す。
//   日付は日本の時刻（Asia/Tokyo）。字の正本は TICKET_TEXT の 1 か所。
import { colorOf, type ColorKey } from "@/components/k/color-of";
import { colorRef } from "../list/model";
import { outcomeOf, type ToolResultLike } from "../../lib/outcome";

export type ToolReply = ToolResultLike;

export type Reply =
  | { kind: "ok"; data: Record<string, unknown> }
  | { kind: "auth" }
  | { kind: "notfound" }
  | { kind: "plan" }
  | { kind: "error" };

export interface TicketView {
  id: string;
  number: string;
  title: string;
  stageKey: string | null;
  stageName: string;
  /** 状態の色の鍵（会社の状態のマスタの color_key・K-1623） */
  stageColor: ColorKey;
  assignee: string;
  due: string;
  late: boolean;
  specs: string;
  updated: string;
  done: boolean;
}

export type OffReason = "role" | "plan" | "busy" | "stage" | "empty" | "done";

export type Ask =
  | { kind: "wait" }
  | { kind: "ok" }
  | { kind: "off"; reason: OffReason; why: string }
  | { kind: "auth" }
  | { kind: "notfound" };

export const TICKET_TEXT = {
  whyRole: "閲覧のみの役割では Claude に頼めません。役割は管理者が変えられます。",
  whyPlan: "このワークスペースのプランでは、Claude にチケットを頼めません。プランは管理者が変えられます。",
  whyDone: "完了したチケットです。頼むことはありません。",
  whyEmpty: "実施事項がまだありません。Kaname で実施事項を書いてから頼んでください。",
  sendFailed: "会話に送れませんでした。もう一度押してください。",
  openFailed: "Kaname を開けませんでした。もう一度押してください。",
  notFoundTitle: "このチケットは開けません",
  notFoundBody: "番号を確かめてください。消されたか、見る権限がありません。",
  notFoundAct: "Kaname で一覧を開く",
  errorTitle: "チケットを読み込めませんでした",
  errorBody: "通信が切れたか、Kaname が混み合っています。もう一度読んでください。",
  retry: "もう一度読む",
  authTitle: "Kaname へのログインが切れました",
  authBody: "ログインし直すと、このまま続けられます。",
  login: "Kaname にログインする",
  viewPlanTitle: "このプランでは使えません",
  viewPlanBody: "このワークスペースのプランでは、Claude からチケットを見られません。プランは管理者が変えられます。",
  open: "Kaname で開く",
  ask: "Claude に頼む",
  headFallback: "チケット",
  cancelledTitle: "読み込みを取りやめました",
  cancelledBody: "もう一度読むと、チケットを表示します。",
  noWeb: "Kaname の場所を受け取れませんでした。会話でもう一度チケットを頼んでください。",
  failedTitle: "カードを表示できませんでした",
  failedBody: "Claude の会話の中で開き直してください。",
  busyTail: "1 本のチケットで頼めるのは 1 つずつです。",
  noValue: "なし",
  noStage: "—",
} as const;

const TZ = "Asia/Tokyo";
const DAY_MS = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const DATE_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const STAMP_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const CLOCK_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function partsOf(fmt: Intl.DateTimeFormat, d: Date): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of fmt.formatToParts(d)) out[p.type] = p.value;
  return out;
}
function validDate(iso: string): Date | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}
/** 日本の今日（YYYY-MM-DD の数の組） */
function tokyoDay(now: Date): number {
  const p = partsOf(DATE_FMT, now);
  return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day));
}

/** 道具の答えを読み分ける（outcomeOf の上に data の取り出しと forbidden → error の寄せだけ） */
export function readReply(r: ToolReply | null | undefined): Reply {
  if (!r) return { kind: "error" };
  const o = outcomeOf(r);
  if (o === "auth" || o === "notfound" || o === "plan") return { kind: o };
  if (o !== "ok") return { kind: "error" };
  const data = r.structuredContent?.["data"];
  return isRecord(data) ? { kind: "ok", data } : { kind: "error" };
}

function dueOf(dueOn: unknown, done: boolean, now: Date): { due: string; late: boolean } {
  const m = typeof dueOn === "string" ? DATE_RE.exec(dueOn) : null;
  if (!m) return { due: TICKET_TEXT.noValue, late: false };
  const md = `${m[2]}/${m[3]}`;
  if (done) return { due: md, late: false };
  const days = Math.round((Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - tokyoDay(now)) / DAY_MS);
  if (days === 0) return { due: `${md}（今日）`, late: false };
  if (days > 0) return { due: `${md}（あと ${days} 日）`, late: false };
  return { due: `${md}（期限切れ）`, late: true };
}

function specsOf(count: number, unchecked: number): string {
  if (count <= 0) return TICKET_TEXT.noValue;
  if (unchecked <= 0) return `${count} つ全部済み`;
  return `${count} つのうち ${Math.max(0, count - unchecked)} つ済み`;
}

function stampOf(iso: unknown): string {
  const d = typeof iso === "string" ? validDate(iso) : null;
  if (!d) return TICKET_TEXT.noStage;
  const p = partsOf(STAMP_FMT, d);
  return `${p.month}/${p.day} ${p.hour}:${p.minute}`;
}

/** getTicket の data → カードの値。形が違えば null（読めない） */
export function shapeTicket(data: unknown, now: Date): TicketView | null {
  if (!isRecord(data) || !isRecord(data["ticket"])) return null;
  const t = data["ticket"];
  const id = str(t["id"]);
  const number = str(t["number"]);
  const title = str(t["title"]);
  if (id === null || number === null || title === null) return null;
  const stage = isRecord(data["stage"]) ? data["stage"] : null;
  const stageKey = stage ? str(stage["key"]) : null;
  const assignee = isRecord(data["assignee"]) ? str(data["assignee"]["display_name"]) : null;
  const done = stageKey === "done" || data["completed"] != null;
  const { due, late } = dueOf(t["due_on"], done, now);
  return {
    id,
    number,
    title,
    stageKey,
    stageName: (stage ? str(stage["name"]) : null) ?? TICKET_TEXT.noStage,
    stageColor: colorOf(colorRef(stage)),
    assignee: assignee ?? TICKET_TEXT.noValue,
    due,
    late,
    specs: specsOf(num(data["spec_count"]), num(data["spec_unchecked"])),
    updated: stampOf(t["updated_at"]),
    done,
  };
}

function busyWhy(data: Record<string, unknown>): string {
  const busy = isRecord(data["busy"]) ? data["busy"] : null;
  if (busy?.["agent"] !== "claude") return `PC の AI が進めています。${TICKET_TEXT.busyTail}`;
  const run = isRecord(data["run"]) ? data["run"] : null;
  const started = run && run["id"] === busy["run_id"] ? str(run["started_at"]) : null;
  const at = started ? validDate(started) : null;
  if (!at) return `Claude が進めています。${TICKET_TEXT.busyTail}`;
  const p = partsOf(CLOCK_FMT, at);
  return `Claude が ${p.hour}:${p.minute} から進めています。${TICKET_TEXT.busyTail}`;
}

/** 「Claude に頼む」を押せるか（run_get の答え・"pending" は待つ間）。判定は口の can に任せ、カードは字に置き換えるだけ */
// 今（now）はチケットの md の型のまま受ける（字の決めに今は使わない・busy の時刻は run の started_at）
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function askOf(v: TicketView, run: ToolReply | null | "pending", _now: Date): Ask {
  if (v.done) return { kind: "off", reason: "done", why: TICKET_TEXT.whyDone };
  if (run === "pending") return { kind: "wait" };
  const r = readReply(run);
  if (r.kind === "plan") return { kind: "off", reason: "plan", why: TICKET_TEXT.whyPlan };
  if (r.kind === "auth" || r.kind === "notfound") return { kind: r.kind };
  if (r.kind === "error") return { kind: "ok" };
  const can = isRecord(r.data["can"]) ? r.data["can"] : null;
  if (!can || can["start"] === true) return { kind: "ok" };
  switch (can["why"]) {
    case "role":
      return { kind: "off", reason: "role", why: TICKET_TEXT.whyRole };
    case "stage":
      return { kind: "off", reason: "stage", why: `「${v.stageName}」のチケットは Claude に頼めません。` };
    case "busy":
      return { kind: "off", reason: "busy", why: busyWhy(r.data) };
    case "empty":
      return { kind: "off", reason: "empty", why: TICKET_TEXT.whyEmpty };
    default:
      return { kind: "ok" };
  }
}

export const askMessage = (v: TicketView): string => `${v.number}「${v.title}」を進めて`;
export const sentText = (v: TicketView): string => `「${v.number} を進めて」を会話に送りました`;
export const ticketPath = (id: string): string => `/tickets/${encodeURIComponent(id)}`;
