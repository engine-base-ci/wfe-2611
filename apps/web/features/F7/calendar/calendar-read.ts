// カレンダーの口の読みと、覚える鍵（K-1679）。どれも一覧の口 listTickets を呼ぶだけ。hook は use-calendar-data.ts・use-day-tickets.ts。
//   月：格子の最初の日を days_from に付けて 1 回だけ読む（日ごとに先の 2 件＋meta.days の件数・続きは無い）。動かした後は同じ読みを 1 日分だけ出す
//   日：期限がその日のものを 50 件ずつ（並びは月と同じ sort=due_on なので、先の 2 件は 1 ページ目の頭と同じ）
//   期限なし：due=none・done=false（帯の done は上書き）を 50 件ずつ
//   どの読みにも、帯の欄と言葉（narrowOf）を同じ形で足す
import { CALENDAR_KEY } from "@/lib/api/master-keys";
import type { InfiniteData } from "@tanstack/react-query";
import { PAGE_ERROR, errorCodeOf } from "@/components/k";
import { call } from "@/lib/api/call";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import { gridRange } from "./month";

const PAGE_LIMIT = 50;
/** 続きの鍵が今の状態では読めない（409）。続きだけをやり直しても同じなので、最初の分から読み直す */
const RESTART = "E-LST-001";
/** 自分で読み直す（窓に戻った・つながり直したで勝手に読まない・失敗を勝手にやり直さない） */
export const OWN = { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;

export interface CalendarQuery {
  scopeId: string | null;
  year: number;
  month: number;
  /** 検索条件の帯の欄（BAND_KEYS の欄だけ・値は URL の字のまま） */
  band: Readonly<Record<string, string>>;
  /** 帯の言葉（空ならどの読みにも付けない） */
  q: string;
}

/** 月の答え：日ごとに先の 2 件の行と、日ごとの件数（YYYY-MM-DD → 件数・0 件の日は無い） */
export interface MonthDays {
  rows: readonly ListItem[];
  counts: Readonly<Record<string, number>>;
}
export interface TicketPage {
  rows: readonly ListItem[];
  next: string | null;
}
export type TicketPages = InfiniteData<TicketPage, string | null>;

/** 口の断りを番号にして投げる（読む側は番号で文を引く） */
class ReadError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
export const codeOf = (e: unknown): string => (e instanceof ReadError ? e.code : PAGE_ERROR.loadFailed);

const listOf = (data: unknown): ListItem[] => (Array.isArray(data) ? (data as ListItem[]) : []);
const nextOf = (meta: Record<string, unknown>): string | null =>
  typeof meta["next_cursor"] === "string" && meta["next_cursor"] ? meta["next_cursor"] : null;

/** 帯の欄と言葉（全部の読みに同じ物を足す） */
const narrowOf = (q: CalendarQuery): Record<string, string> => {
  const word = q.q.trim();
  return { ...q.band, ...(word ? { q: word } : {}) };
};
const baseOf = (q: CalendarQuery): Record<string, string> => {
  const scope: Record<string, string> = q.scopeId ? { scope_id: q.scopeId } : {};
  return { view: "all", ...scope, ...narrowOf(q) };
};

/** 読みの鍵に入れる帯の字（欄の名前の順に並べる＝同じ条件なら同じ鍵） */
const bandSig = (band: Readonly<Record<string, string>>): string =>
  Object.keys(band)
    .sort()
    .map((k) => `${k}=${band[k] ?? ""}`)
    .join("&");
const keyOf = (kind: string, q: CalendarQuery, at: readonly string[]) =>
  [...CALENDAR_KEY, kind, q.scopeId, ...at, bandSig(q.band), q.q.trim()] as const;
export const monthKey = (q: CalendarQuery) => {
  const { from, to } = gridRange(q.year, q.month);
  return keyOf("month", q, [from, to]);
};
export const noneKey = (q: CalendarQuery) => keyOf("none", q, []);
export const dayKey = (q: CalendarQuery, day: string) => keyOf("day", q, [day]);

/** meta.days を日 → 件数にする。形が違えば読めなかった扱い（件数を行の数で埋めて、少ない数を出さない） */
export function countsOf(meta: Record<string, unknown>): Record<string, number> {
  const days = meta["days"];
  if (!Array.isArray(days)) throw new ReadError(PAGE_ERROR.loadFailed);
  return Object.fromEntries(
    days.map((d: unknown) => {
      const { due_on, count } = (d ?? {}) as { due_on?: unknown; count?: unknown };
      if (typeof due_on !== "string" || typeof count !== "number") throw new ReadError(PAGE_ERROR.loadFailed);
      return [due_on, count] as const;
    }),
  );
}

/** from から to まで（両端を含む・42 日まで）の、日ごとの先の 2 件と件数。1 回で読み切る */
export async function readDays(q: CalendarQuery, from: string, to: string): Promise<MonthDays> {
  const r = await call("listTickets", {
    query: { ...baseOf(q), due_from: from, due_to: to, sort: "due_on", days_from: from },
    screenId: "tickets",
  });
  if (!r.ok) throw new ReadError(errorCodeOf(r));
  return { rows: listOf(r.data), counts: countsOf(r.meta) };
}

async function readPage(query: Record<string, string>, cursor: string | null): Promise<TicketPage> {
  const r = await call("listTickets", {
    query: { ...query, limit: PAGE_LIMIT, ...(cursor ? { cursor } : {}) },
    screenId: "tickets",
  });
  if (!r.ok) throw new ReadError(errorCodeOf(r));
  return { rows: listOf(r.data), next: nextOf(r.meta) };
}
export const readNone = (q: CalendarQuery, cursor: string | null): Promise<TicketPage> =>
  readPage({ ...baseOf(q), due: "none", done: "false" }, cursor);
export const readDay = (q: CalendarQuery, day: string, cursor: string | null): Promise<TicketPage> =>
  readPage({ ...baseOf(q), due_from: day, due_to: day, sort: "due_on" }, cursor);

/** 月の答えのうち、days の日だけを読み直した分（parts）に差し替える。行は期限の近い順のまま */
export function mergeDays(old: MonthDays, days: readonly string[], parts: readonly MonthDays[]): MonthDays {
  const again = new Set(days);
  const rows = [...old.rows.filter((r) => !r.due_on || !again.has(r.due_on)), ...parts.flatMap((p) => p.rows)];
  const kept = Object.entries(old.counts).filter(([d]) => !again.has(d));
  return {
    rows: rows.sort((a, b) => (a.due_on ?? "").localeCompare(b.due_on ?? "")),
    counts: Object.fromEntries([...kept, ...parts.flatMap((p) => Object.entries(p.counts))]),
  };
}

/** 読んだページから 1 行を外す（続きの鍵はそのまま使える） */
export const withoutRow = (old: TicketPages, id: string): TicketPages => ({
  ...old,
  pages: old.pages.map((p) => ({ ...p, rows: p.rows.filter((r) => r.id !== id) })),
});

/** 50 件ずつの読みの見え方。loadingMore は続きか、失敗のやり直しを読んでいる間 */
export type PagedState =
  | { state: "loading" }
  | { state: "error"; code: string }
  | { state: "ok"; rows: readonly ListItem[]; more: boolean; loadingMore: boolean; moreError: string | null };

/** useInfiniteQuery の答えのうち使う所 */
export interface PagedQuery {
  data: { pages: readonly TicketPage[] } | undefined;
  error: unknown;
  isError: boolean;
  isFetching: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => unknown;
  refetch: () => unknown;
}

/** 読んだページを 1 本の行にする。読む間に行が動いて次のページにも出た物は、先に出た方だけ残す */
export function pagedState(p: PagedQuery): PagedState {
  if (!p.data) return p.isError ? { state: "error", code: codeOf(p.error) } : { state: "loading" };
  const seen = new Set<string>();
  const rows = p.data.pages
    .flatMap((x) => x.rows)
    .filter((r) => {
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    });
  return {
    state: "ok",
    rows,
    more: p.hasNextPage,
    loadingMore: p.isFetchingNextPage || (p.isError && p.isFetching),
    moreError: p.isError ? codeOf(p.error) : null,
  };
}

/** 「もっと見る」「もう一度」：続きを読む。続きでない読み直しの失敗と、続きの鍵が読めない断りは、最初の分から読み直す */
export function readMore(p: PagedQuery): void {
  if (p.isFetchingNextPage) return;
  if (p.isError && (!p.isFetchNextPageError || codeOf(p.error) === RESTART)) void p.refetch();
  else void p.fetchNextPage();
}
