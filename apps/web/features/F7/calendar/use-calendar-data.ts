"use client";
// カレンダーの読み（K-481・K-1679）：月の格子と、期限が決まっていないもの。口の呼び方と鍵は calendar-read.ts。
//   月は 1 回で、日ごとの先の 2 件と件数。月を替えた・帯か言葉を替えたら読む（前に見た月へ戻ったときも読み直す）
//   期限なしは 50 件ずつ。帯か言葉を替えたら読み直す（月を替えても読み直さない）。続きは「もっと見る」
//   期限を動かした後（moved）は、前の日と後の日だけを読み直して月の答えに差し替え、動いた行を期限なし・前の日の一覧から外す
//   問い合わせの鍵ごとに覚えるので、遅れて届いた前の月の答えで今の月を描かない
import { useInfiniteQuery, useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import {
  OWN,
  codeOf,
  dayKey,
  mergeDays,
  monthKey,
  noneKey,
  pagedState,
  readDays,
  readMore,
  readNone,
  withoutRow,
  type CalendarQuery,
  type MonthDays,
  type PagedState,
  type TicketPages,
} from "./calendar-read";
import { CALENDAR_KEY } from "@/lib/api/master-keys";
import { gridRange } from "./month";

export type { CalendarQuery } from "./calendar-read";
export type ReadState<T> = { state: "loading" } | { state: "error"; code: string } | ({ state: "ok" } & T);

/** 期限を動かした行（from は前の期限・無かったなら null） */
export interface Moved {
  id: string;
  from: string | null;
  to: string;
}
export interface CalendarData {
  month: ReadState<MonthDays>;
  none: PagedState;
  reloadMonth: () => void;
  reloadNone: () => void;
  /** 期限なしの続きを読む（失敗の後は「もう一度」） */
  moreNone: () => void;
  /** 期限を動かせた：前と後の日だけを読み直す */
  moved: (m: Moved) => Promise<void>;
  /** 手元の期限が古かった（ほかの人が先に変えた・消えた）：月・開いている日・期限の無かった行なら期限なしを読み直す */
  stale: (from: string | null) => void;
}

/** 途中の読み（動かす前に始めたかもしれない）を捨てて、画面に出ている物だけ読み直す */
async function fresh(client: QueryClient, queryKey: QueryKey): Promise<void> {
  await client.cancelQueries({ queryKey });
  await client.refetchQueries({ queryKey, type: "active" });
}
/** 50 件ずつの一覧から 1 行を外す。読んでいる途中なら捨てて読み直す（古い答えで外した行を戻さない） */
async function dropRow(client: QueryClient, queryKey: QueryKey, id: string): Promise<void> {
  const reading = client.isFetching({ queryKey }) > 0;
  await client.cancelQueries({ queryKey });
  client.setQueryData<TicketPages>(queryKey, (old) => (old ? withoutRow(old, id) : old));
  if (reading) await client.refetchQueries({ queryKey, type: "active" });
}

export function useCalendarData(q: CalendarQuery): CalendarData {
  const client = useQueryClient();
  const { from, to } = gridRange(q.year, q.month);
  const month = useQuery({
    queryKey: monthKey(q),
    queryFn: () => readDays(q, from, to),
    ...OWN,
    // 前に見た月へ戻ったときは読み直す（覚えた答えを先に出し、裏で読み直す・K481-UI-003）。全体の既定の 5 秒は使わない
    staleTime: 0,
  });
  const none = useInfiniteQuery({
    queryKey: noneKey(q),
    queryFn: ({ pageParam }) => readNone(q, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
    ...OWN,
  });
  /** 今の問い合わせ（送っている間に月や帯が替わっても、答えの後は今の画面の分を直す） */
  const latest = useRef(q);
  useEffect(() => {
    latest.current = q;
  });
  /** 日ごとの読み直しの番（続けて動かしたとき、遅れて届いた前の答えで新しい日を上書きしない） */
  const turn = useRef(0);
  const turns = useRef<ReadonlyMap<string, number>>(new Map());

  const rereadDays = async (now: CalendarQuery, m: Moved): Promise<void> => {
    const key = monthKey(now);
    const grid = gridRange(now.year, now.month);
    const days = [...new Set([m.from, m.to])].filter((d): d is string => d !== null && d >= grid.from && d <= grid.to);
    if (days.length === 0) return;
    // 月を読んでいる途中なら、その答えは動かす前かもしれないので月ごと読み直す
    if (client.isFetching({ queryKey: key }) > 0 || !client.getQueryData(key)) return fresh(client, key);
    const mine = ++turn.current;
    const at = (d: string) => `${JSON.stringify(key)}|${d}`;
    turns.current = new Map([...turns.current, ...days.map((d) => [at(d), mine] as const)]);
    try {
      const parts = await Promise.all(days.map((d) => readDays(now, d, d)));
      const live = days.flatMap((d, i) => {
        const part = parts[i];
        return part && turns.current.get(at(d)) === mine ? [{ d, part }] : [];
      });
      client.setQueryData<MonthDays>(key, (old) =>
        old
          ? mergeDays(
              old,
              live.map((x) => x.d),
              live.map((x) => x.part),
            )
          : old,
      );
    } catch {
      // 日の読みが落ちた：前の格子を黙って残さず、月ごと読み直す（それも落ちたら月の失敗の形と「もう一度」）
      await client.resetQueries({ queryKey: key });
    }
  };

  return {
    month: month.data
      ? { state: "ok", ...month.data }
      : month.isError
        ? { state: "error", code: codeOf(month.error) }
        : { state: "loading" },
    none: pagedState(none),
    reloadMonth: () => void month.refetch(),
    reloadNone: () => void none.refetch(),
    moreNone: () => readMore(none),
    moved: async (m) => {
      const now = latest.current;
      await Promise.all([
        rereadDays(now, m),
        dropRow(client, m.from === null ? noneKey(now) : dayKey(now, m.from), m.id),
        fresh(client, dayKey(now, m.to)),
      ]);
    },
    stale: (was) => {
      void month.refetch();
      void fresh(client, [...CALENDAR_KEY, "day"]);
      if (was === null) void fresh(client, noneKey(latest.current));
    },
  };
}
