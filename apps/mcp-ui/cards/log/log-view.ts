// K-1523 カード「記録」：道具の答え（list_audit_events・get_ticket）→ カードの行・範囲・頭の字・呼び直す入力（純粋な関数だけ）。
//   読み分けは K-1519 の outcomeOf の上に足すだけ。字の正本は LOG_TEXT（この 1 か所）。日付は日本の時刻（Asia/Tokyo）。
import { outcomeOf, type ToolResultLike } from "../../build/outcome";

export interface LogInput {
  ticket_id?: string;
  member_id?: string;
  kind?: string;
  q?: string;
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
}
export type Scope = "all" | "groups" | "self";
export type Range = "me" | "tickets" | "all";
export interface LogTarget {
  id: string;
  label: string;
  open: boolean;
}
export interface LogRow {
  id: string;
  day: string;
  when: string;
  who: string;
  via: boolean;
  text: string;
  target: LogTarget | null;
}
export interface TicketHead {
  number: string;
  title: string;
}
export interface RangeBar {
  on: Range;
  off: Range | null;
}
export type LogRead =
  | { kind: "ok"; entries: unknown[]; nextCursor: string | null; scope: Scope }
  | { kind: "auth" }
  | { kind: "plan" }
  | { kind: "closed"; text: string }
  | { kind: "bad"; text: string }
  | { kind: "error" };

const CLAUDE_NOTE = "Claude からの操作は名前のあとに札";

export const LOG_TEXT = {
  open: "Kaname で開く",
  via: "Claude から",
  actorNone: "Kaname",
  ranges: [
    { key: "me", label: "自分の操作" },
    { key: "tickets", label: "見られるチケット" },
    { key: "all", label: "会社全体" },
  ] as const satisfies readonly { key: Range; label: string }[],
  rangesLabel: "記録の範囲",
  whyAll: "会社全体の記録は管理者とマネージャーが見られます",
  nothingToday: "今日の記録はまだありません",
  nothingAny: "記録はまだありません",
  nothingBody: "チケットを作る・直す・渡すと、ここに新しい順に並びます",
  nohitTitle: "条件に合う記録はありません",
  nohitBody: "範囲を変えるか、Kaname で探してください",
  errorTitle: "記録を読めませんでした",
  errorBody: "Kaname とつながりませんでした。少し待ってから、もう一度読んでください",
  retry: "もう一度読む",
  closedTitle: "記録を開けません",
  planBody: "今のプランでは、Claude から記録を見られません。プランは管理者が Kaname で変えられます",
  badFallback: "入力を受け付けられませんでした",
  authTitle: "Kaname へのログインが切れました",
  authBody: "もう一度ログインすると、記録をこのまま見られます",
  login: "Kaname にログインする",
  switchFailed: "記録を読めませんでした。もう一度押してください。",
  meFailed: "自分の操作を読めませんでした。もう一度押してください。",
  openFailed: "Kaname を開けませんでした。もう一度押してください。",
  fullFailed: "広い形で開けませんでした。Kaname で開いてください。",
  fullOff: "この画面では全画面にできません。",
  loadMore: "続きを読む",
  more: "全部を見る",
  cancelledTitle: "読み込みを取りやめました",
  cancelledBody: "もう一度読むと、記録を表示します。",
  noWeb: "Kaname の場所を受け取れませんでした。会話でもう一度記録を頼んでください。",
  failedTitle: "カードを表示できませんでした",
  failedBody: "Claude の会話の中で開き直してください。",
} as const;

export const LOGIN_PATH = "/login";
export const INLINE_ROWS = 4;
export const PAGE_LIMIT = 50;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const filled = (v: unknown): boolean => v !== undefined && v !== null && v !== "";

/** 器から来た道具の入力（形の分からない物）を LogInput に寄せる */
export function toLogInput(raw: Record<string, unknown> | null | undefined): LogInput {
  if (!raw) return {};
  const keys = ["ticket_id", "member_id", "kind", "q", "from", "to", "cursor"] as const;
  const picked = keys.reduce<LogInput>((acc, k) => (isStr(raw[k]) ? { ...acc, [k]: raw[k] } : acc), {});
  return typeof raw.limit === "number" ? { ...picked, limit: raw.limit } : picked;
}

function firstText(r: ToolResultLike): string | null {
  const c = Array.isArray(r.content) ? r.content[0] : undefined;
  return isObj(c) && isStr(c.text) && c.text !== "" ? c.text : null;
}

const SCOPES: readonly Scope[] = ["all", "groups", "self"];
const isEntry = (e: unknown): boolean => isObj(e) && isStr(e.id) && isStr(e.occurred_at) && isStr(e.text);

/** list_audit_events の答えの読み分け（outcomeOf の順のまま・data の取り出しと closed・bad を足すだけ） */
export function readLog(r: ToolResultLike | null | undefined): LogRead {
  if (!r) return { kind: "error" };
  const o = outcomeOf(r);
  if (o === "auth") return { kind: "auth" };
  if (o === "plan") return { kind: "plan" };
  if (o === "forbidden" || o === "notfound") return { kind: "closed", text: firstText(r) ?? LOG_TEXT.badFallback };
  if (o === "error") {
    const status = r.structuredContent?.status;
    if (status === 400 || status === 409 || status === 422)
      return { kind: "bad", text: firstText(r) ?? LOG_TEXT.badFallback };
    return { kind: "error" };
  }
  const data = r.structuredContent?.data;
  if (!isObj(data) || !Array.isArray(data.entries)) return { kind: "error" };
  const scope = data.scope;
  if (!isStr(scope) || !(SCOPES as readonly string[]).includes(scope)) return { kind: "error" };
  if (!data.entries.every(isEntry)) return { kind: "error" };
  return {
    kind: "ok",
    entries: data.entries,
    nextCursor: isStr(data.next_cursor) && data.next_cursor !== "" ? data.next_cursor : null,
    scope: scope as Scope,
  };
}

interface JstParts {
  y: string;
  m: string;
  d: string;
  hh: string;
  mm: string;
}
const JST = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
function jst(at: Date): JstParts {
  const p = Object.fromEntries(JST.formatToParts(at).map((x) => [x.type, x.value]));
  return { y: p.year ?? "", m: p.month ?? "", d: p.day ?? "", hh: p.hour ?? "", mm: p.minute ?? "" };
}
const dayOf = (p: JstParts): string => `${p.y}-${p.m}-${p.d}`;
const WEEK = ["日", "月", "火", "水", "木", "金", "土"] as const;
function weekdayOf(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return WEEK[new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1)).getUTCDay()] ?? "";
}

function whenOf(at: JstParts, now: JstParts): string {
  const time = `${at.hh}:${at.mm}`;
  if (dayOf(at) === dayOf(now)) return time;
  if (at.y === now.y) return `${at.m}/${at.d} ${time}`;
  return `${at.y}/${at.m}/${at.d} ${time}`;
}

function targetOf(e: Record<string, unknown>): LogTarget | null {
  const t = e.target;
  if (!isObj(t) || t.type !== "tickets" || !isStr(t.label) || !isStr(t.id)) return null;
  return { id: t.id, label: t.label, open: e.deleted !== true };
}

/** 口の 1 行（AuditEntry＋via）→ カードの 1 行 */
export function shapeEntry(e: unknown, now: Date): LogRow {
  const r = isObj(e) ? e : {};
  const actor = r.actor;
  const name = isObj(actor) && isStr(actor.name) && actor.name !== "" ? actor.name : LOG_TEXT.actorNone;
  const at = jst(new Date(isStr(r.occurred_at) ? r.occurred_at : 0));
  return {
    id: isStr(r.id) ? r.id : "",
    day: dayOf(at),
    when: whenOf(at, jst(now)),
    who: name,
    via: r.via === "claude",
    text: isStr(r.text) ? r.text : "",
    target: targetOf(r),
  };
}

export function pickRows(entries: readonly unknown[], ticketsOnly: boolean, now: Date): LogRow[] {
  const rows = entries.map((e) => shapeEntry(e, now));
  return ticketsOnly ? rows.filter((r) => r.target !== null) : rows;
}

const narrowed = (input: LogInput): boolean =>
  filled(input.ticket_id) || filled(input.member_id) || filled(input.kind) || filled(input.q);

/** 範囲の切り替え：Claude が絞った・1 本なら null */
export function rangesFor(scope: Scope, input: LogInput): RangeBar | null {
  if (narrowed(input)) return null;
  return scope === "self" ? { on: "tickets", off: "all" } : { on: "all", off: null };
}

/** 切り替えで呼び直す入力（期間は Claude の入力のまま・limit 50） */
export function queryFor(
  range: Range,
  input: LogInput,
  scope: Scope,
  meId: string | null,
): { args: Record<string, unknown>; ticketsOnly: boolean } {
  const period = {
    ...(isStr(input.from) ? { from: input.from } : {}),
    ...(isStr(input.to) ? { to: input.to } : {}),
  };
  if (range === "me")
    return { args: { ...period, ...(meId ? { member_id: meId } : {}), limit: PAGE_LIMIT }, ticketsOnly: false };
  if (range === "tickets") return { args: { ...period, limit: PAGE_LIMIT }, ticketsOnly: scope !== "self" };
  return { args: { ...period, limit: PAGE_LIMIT }, ticketsOnly: false };
}

/** 「全部を見る」の字（口は合計を返さないので読んだ行から数える） */
export function moreLabel(total: number, hasCursor: boolean): string | null {
  const n = total - INLINE_ROWS;
  if (n > 0) return `${LOG_TEXT.more}（ほか ${n} 件${hasCursor ? "以上" : ""}）`;
  return hasCursor ? LOG_TEXT.more : null;
}

function subOf(range: Range | null, scope: Scope): string {
  if (range === null) return `新しい順。${CLAUDE_NOTE}`;
  if (range === "me") return `自分の操作・新しい順。${CLAUDE_NOTE}`;
  if (range === "tickets") {
    return scope === "self"
      ? "自分の操作と、見られるチケットの記録・新しい順"
      : `チケットの記録・新しい順。${CLAUDE_NOTE}`;
  }
  return scope === "groups" ? `管理するグループの記録・新しい順。${CLAUDE_NOTE}` : `会社全体・新しい順。${CLAUDE_NOTE}`;
}

export interface HeadArgs {
  input: LogInput;
  range: Range | null;
  scope: Scope;
  ticket: TicketHead | null;
  rows: readonly LogRow[];
  now: Date;
}

export function headOf({ input, range, scope, ticket, rows, now }: HeadArgs): { title: string; sub: string } {
  if (filled(input.ticket_id)) {
    const number = ticket?.number ?? rows.find((r) => r.target !== null)?.target?.label ?? null;
    return {
      title: number ? `${number} の記録` : "チケットの記録",
      sub: ticket ? `${ticket.title}・新しい順` : "新しい順",
    };
  }
  const today = isStr(input.from) && dayOf(jst(new Date(input.from))) === dayOf(jst(now));
  return { title: today ? "今日の記録" : "記録", sub: subOf(range, scope) };
}

/** get_ticket の答え → 1 本の頭（読めなければ null） */
export function readTicketHead(r: ToolResultLike | null | undefined): TicketHead | null {
  if (!r || outcomeOf(r) !== "ok") return null;
  const data = r.structuredContent?.data;
  const t = isObj(data) ? data.ticket : undefined;
  return isObj(t) && isStr(t.number) && isStr(t.title) ? { number: t.number, title: t.title } : null;
}

/** 広い形の日ごとの分け（新しい日から・並びのまま） */
export function groupByDay(rows: readonly LogRow[], now: Date): { label: string; rows: LogRow[] }[] {
  const today = dayOf(jst(now));
  const days = [...new Set(rows.map((r) => r.day))];
  return days.map((day) => {
    const [, m, d] = day.split("-");
    const base = `${m}/${d}（${weekdayOf(day)}）`;
    return { label: day === today ? `今日 ${base}` : base, rows: rows.filter((r) => r.day === day) };
  });
}

export function ticketPath(id: string): string {
  return `/tickets/${encodeURIComponent(id)}`;
}

export function openPath(input: LogInput): string {
  return isStr(input.ticket_id) && input.ticket_id !== "" ? ticketPath(input.ticket_id) : "/audit";
}
